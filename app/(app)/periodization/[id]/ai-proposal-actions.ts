"use server";

/**
 * ai-proposal-actions.ts — Server actions for accepting, rejecting, or editing
 * AI plan proposals from the orchestrator (D4.3).
 *
 * These actions operate on ai_plan_proposals rows and, on acceptance, commit
 * the proposed structure to the DB:
 *
 * - micro: calls orchestrate_micro_commit to write workout assignments.
 * - macro: calls orchestrate_macro_materialize to create mesocycles inside the
 *          existing periodization (replacing any prior mesocycles).
 * - meso:  calls orchestrate_meso_commit to write microcycles.
 */

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { callMicroCommit, callMacroMaterialize, callMesoCommit } from "@/lib/orchestrator/db-helpers";
import { seedPlanVolumeCore } from "@/lib/periodization/seed-plan-volume-core";

// ---------------------------------------------------------------------------
// MacroConfirmationNeeded — returned when content would be lost
// ---------------------------------------------------------------------------

export interface MacroConfirmationNeeded {
  needsConfirmation: true;
  mesocycleCount: number;
  assignmentCount: number;
  /**
   * `true` cuando NO se ha podido verificar qué contiene el plan (la query de
   * conteo falló o devolvió `count` nulo: RLS, `statement_timeout 57014`…).
   * En ese caso `mesocycleCount`/`assignmentCount` son un suelo, no la verdad:
   * el diálogo debe decirlo en vez de afirmar "se eliminarán 0 mesociclos".
   */
  countsUncertain?: boolean;
}

// ---------------------------------------------------------------------------
// acceptAiProposal
// ---------------------------------------------------------------------------

/**
 * Marks a proposal as accepted and materializes the proposed structure.
 *
 * - macro: Before materializing, checks whether the periodization already has
 *          ANYTHING to lose (mesocycles or workout_assignments). The check is
 *          FAIL-CLOSED: unless it can prove there are 0 mesocycles and 0
 *          assignments, it returns a MacroConfirmationNeeded object so the UI
 *          can show a confirmation dialog — a failed/ambiguous count also asks.
 *          The caller must retry with confirmedReplace=true.
 * - meso:  Replaces microcycles for the mesocycle (DELETE + INSERT via RPC).
 * - micro: commits workout assignments via orchestrate_micro_commit.
 */
export async function acceptAiProposal(
  proposalId: string,
  confirmedReplace = false,
): Promise<void | MacroConfirmationNeeded> {
  const { id: coachId } = await requireUser();
  const supabase = await createClient();

  // Fetch the proposal (need input_snapshot to determine mode)
  const { data: proposalFull, error: fetchError } = await supabase
    .from("ai_plan_proposals")
    .select(
      "id, coach_decision, input_snapshot, proposed_assignments",
    )
    .eq("id", proposalId)
    .single();

  if (fetchError || !proposalFull) {
    throw new Error(`Propuesta ${proposalId} no encontrada`);
  }

  const p = proposalFull as {
    id: string;
    coach_decision: string | null;
    input_snapshot: Record<string, unknown>;
    proposed_assignments: Record<string, unknown> | Array<unknown> | null;
  };

  if (p.coach_decision !== "pending") {
    throw new Error(
      `La propuesta ${proposalId} ya fue decidida: ${p.coach_decision}`,
    );
  }

  const mode = String(p.input_snapshot?.mode ?? "micro");

  if (mode === "macro") {
    const periodizationId = String(p.input_snapshot.periodization_id ?? "");

    if (!confirmedReplace) {
      // ─── Guarda anti-borrado: FAIL-CLOSED ───────────────────────────────
      //
      // Aceptar un macro llama a orchestrate_macro_materialize, que BORRA los
      // mesociclos de la periodización. El DELETE CASCADE desde `mesocycles`
      // no se lleva solo las sesiones: arrastra también los microciclos, la
      // Foto entera (microcycle_plan_volume, microcycle_zone_targets) y los
      // objetivos de bloque (mesocycle_discipline_intent, coach_block_mode,
      // coach_block_objective, coach_limiter_discipline).
      //
      // Por eso la ÚNICA vía sin confirmación es demostrar POSITIVAMENTE que
      // no hay nada que perder: 0 mesociclos, con el conteo verificado. Todo
      // lo demás pide confirmación:
      //   · mesocycleCount > 0            → hay estructura (aunque no haya sesiones)
      //   · la query de conteo falla      → no sabemos si es seguro
      //   · `count` viene null            → tampoco lo sabemos
      //   · assignmentCount > 0           → hay sesiones asignadas
      //
      // Antes esta guarda era fail-OPEN por dos sitios: si la query de
      // assignments fallaba (doble filtro anidado de PostgREST, frágil ante
      // RLS/timeout) la condición era `false` y se materializaba sin avisar; y
      // un plan con mesociclos/foto/objetivos pero 0 sesiones se borraba en
      // silencio porque solo se miraban las sesiones.
      const { count: mesoCount, error: mesoErr } = await supabase
        .from("mesocycles")
        .select("id", { count: "exact", head: true })
        .eq("periodization_id", periodizationId);

      const { count: assignmentCount, error: assignmentErr } = await supabase
        .from("workout_assignments")
        .select(
          "id, microcycles!inner(mesocycles!inner(periodization_id))",
          { count: "exact", head: true },
        )
        .eq("microcycles.mesocycles.periodization_id", periodizationId);

      // "No lo sé" cuenta como "puede haber algo que perder".
      const mesoUnknown = !!mesoErr || mesoCount == null;
      const assignmentUnknown = !!assignmentErr || assignmentCount == null;
      const countsUncertain = mesoUnknown || assignmentUnknown;

      if (mesoErr) {
        console.error("[acceptAiProposal] conteo de mesociclos falló", mesoErr);
      }
      if (assignmentErr) {
        console.error("[acceptAiProposal] conteo de sesiones falló", assignmentErr);
      }

      const hasSomethingToLose =
        countsUncertain || (mesoCount ?? 0) > 0 || (assignmentCount ?? 0) > 0;

      if (hasSomethingToLose) {
        return {
          needsConfirmation: true,
          mesocycleCount: mesoCount ?? 0,
          assignmentCount: assignmentCount ?? 0,
          countsUncertain,
        } satisfies MacroConfirmationNeeded;
      }
    }

    // Macro: materialize mesocycles inside the existing periodization.
    // The RPC handles ownership check, deletion of old mesocycles + microcycles,
    // insertion of new ones with skeleton microcycles + zone_targets, and marks
    // the proposal as accepted — all atomically.
    await callMacroMaterialize(supabase, {
      p_proposal_id: proposalId,
      p_coach_id: coachId,
    });

    // Seed per-discipline weekly sessions + hours (microcycle_plan_volume) from
    // the deterministic resolver so the foto shows the plan immediately. The
    // write goes through the seed_microcycle_plan_volume SECURITY DEFINER RPC
    // (privileged → no authenticated statement_timeout, no service_role key in
    // the app; re-checks ownership in SQL). Non-fatal: never blocks the accept.
    try {
      const seed = await seedPlanVolumeCore(supabase, periodizationId, coachId);
      if (!seed.ok) console.error("[acceptAiProposal] seedPlanVolume", seed.error);
    } catch (err) {
      console.error("[acceptAiProposal] seedPlanVolume threw", err);
    }

    revalidatePath(`/periodization/${periodizationId}`);
    revalidatePath(`/periodization`);
    return;
  }

  if (mode === "micro") {
    // Micro: execute deferred commit
    const assignments = Array.isArray(p.proposed_assignments) ? p.proposed_assignments : null;
    const microcycleId = String(p.input_snapshot.microcycle_id ?? "");
    if (!microcycleId) {
      throw new Error(`La propuesta ${proposalId} no tiene microcycle_id en input_snapshot`);
    }

    if (!assignments || assignments.length === 0) {
      throw new Error(`La propuesta ${proposalId} no tiene asignaciones`);
    }

    await callMicroCommit(supabase, {
      p_coach_id: coachId,
      p_microcycle_id: microcycleId,
      p_assignments: (assignments as Array<{
        scheduled_date: string;
        workout_id: number;
        planned_tss: number;
      }>).map((a) => ({
        scheduled_date: a.scheduled_date,
        workout_id: a.workout_id,
        planned_tss: a.planned_tss,
      })),
    });

    // Mark proposal as accepted
    await supabase
      .from("ai_plan_proposals")
      .update({
        coach_decision: "accepted",
        coach_decision_at: new Date().toISOString(),
      })
      .eq("id", proposalId);

    revalidatePath(`/periodization`);
    return;
  }

  if (mode === "meso") {
    // Meso: materialize microcycles by calling orchestrate_meso_commit.
    // The proposal's proposed_assignments contains week_slots with week_start,
    // type, and target_tss — exactly what callMesoCommit needs.
    const mesocycleId = String(p.input_snapshot.mesocycle_id ?? "");
    if (!mesocycleId) {
      throw new Error(`La propuesta ${proposalId} no tiene mesocycle_id en input_snapshot`);
    }

    const payload = p.proposed_assignments as Record<string, unknown> | null;
    const weekSlots = Array.isArray((payload as Record<string, unknown> | null)?.["week_slots"])
      ? ((payload as Record<string, unknown>)["week_slots"] as Array<{
          week_start: string;
          type: string;
          target_tss: number;
        }>)
      : [];

    if (weekSlots.length === 0) {
      throw new Error(`La propuesta ${proposalId} no tiene week_slots en proposed_assignments`);
    }

    await callMesoCommit(supabase, {
      p_coach_id: coachId,
      p_mesocycle_id: mesocycleId,
      p_microcycles: weekSlots.map((s) => ({
        week_start: s.week_start,
        microcycle_type: s.type,
        target_tss: s.target_tss ?? null,
        notes: null,
      })),
    });

    await supabase
      .from("ai_plan_proposals")
      .update({
        coach_decision: "accepted",
        coach_decision_at: new Date().toISOString(),
      })
      .eq("id", proposalId);

    const periodizationId = String(p.input_snapshot.periodization_id ?? "");
    if (periodizationId) {
      revalidatePath(`/periodization/${periodizationId}`);
    }
    revalidatePath(`/periodization`);
    return;
  }

  // Fallback: just mark accepted (unknown mode)
  await supabase
    .from("ai_plan_proposals")
    .update({
      coach_decision: "accepted",
      coach_decision_at: new Date().toISOString(),
    })
    .eq("id", proposalId);

  revalidatePath(`/periodization`);
}

// ---------------------------------------------------------------------------
// rejectAiProposal
// ---------------------------------------------------------------------------

/**
 * Marks the proposal as rejected without committing any assignments.
 */
export async function rejectAiProposal(
  proposalId: string,
  reason?: string,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { error } = await supabase
    .from("ai_plan_proposals")
    .update({
      coach_decision: "rejected",
      coach_decision_at: new Date().toISOString(),
      coach_feedback: reason ?? null,
    })
    .eq("id", proposalId);

  if (error) {
    throw new Error(`Failed to reject proposal ${proposalId}: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// editAndAcceptAiProposal
// ---------------------------------------------------------------------------

/**
 * Applies edits to proposed micro assignments, commits them, and marks the proposal
 * as 'accepted_with_edits'.
 *
 * edits is a partial list of assignment overrides (by scheduled_date).
 * Assignments not in edits are committed as-is.
 *
 * Only supported for micro proposals (mode=micro).
 */
export async function editAndAcceptAiProposal(
  proposalId: string,
  edits: Array<{
    scheduled_date: string;
    workout_id?: number;
    planned_tss?: number;
  }>,
): Promise<void> {
  const { id: coachId } = await requireUser();
  const supabase = await createClient();

  // Fetch proposal
  const { data: proposalFull, error: fetchError } = await supabase
    .from("ai_plan_proposals")
    .select("coach_decision, proposed_assignments, input_snapshot")
    .eq("id", proposalId)
    .single();

  if (fetchError || !proposalFull) {
    throw new Error(`Proposal ${proposalId} not found`);
  }

  const p = proposalFull as {
    coach_decision: string | null;
    proposed_assignments: Array<{
      scheduled_date: string;
      workout_id: number;
      planned_tss: number;
    }> | null;
    input_snapshot: Record<string, unknown>;
  };

  if (p.coach_decision !== "pending") {
    throw new Error(
      `Proposal ${proposalId} is already decided: ${p.coach_decision}`,
    );
  }

  const mode = String(p.input_snapshot?.mode ?? "micro");
  if (mode !== "micro") {
    throw new Error(`editAndAcceptAiProposal is only supported for micro proposals (got mode=${mode})`);
  }

  const microcycleId = String(p.input_snapshot.microcycle_id ?? "");
  if (!microcycleId) {
    throw new Error(`Proposal ${proposalId} is missing microcycle_id`);
  }

  const assignments = p.proposed_assignments ?? [];

  // Apply edits by scheduled_date
  const editsByDate = new Map(edits.map((e) => [e.scheduled_date, e]));
  const finalAssignments = assignments.map((a) => {
    const edit = editsByDate.get(a.scheduled_date);
    if (!edit) return a;
    return {
      scheduled_date: a.scheduled_date,
      workout_id: edit.workout_id ?? a.workout_id,
      planned_tss: edit.planned_tss ?? a.planned_tss,
    };
  });

  // Commit with edits applied
  await callMicroCommit(supabase, {
    p_coach_id: coachId,
    p_microcycle_id: microcycleId,
    p_assignments: finalAssignments,
  });

  // Mark as accepted_with_edits
  await supabase
    .from("ai_plan_proposals")
    .update({
      coach_decision: "accepted_with_edits",
      coach_decision_at: new Date().toISOString(),
    })
    .eq("id", proposalId);

  revalidatePath(`/periodization`);
}
