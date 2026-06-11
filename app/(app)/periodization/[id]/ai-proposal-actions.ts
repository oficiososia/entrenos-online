"use server";

/**
 * ai-proposal-actions.ts — Server actions for accepting, rejecting, or editing
 * AI plan proposals from the orchestrator (D4.3).
 *
 * These actions operate on ai_plan_proposals rows and, on acceptance, mark the
 * proposal so that the next phase can proceed. For micro proposals, the commit
 * executes orchestrate_micro_commit to write assignments. For macro/meso
 * proposals the structure is already committed on generation; acceptance just
 * updates coach_decision to unblock the next phase.
 */

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { callMicroCommit } from "@/lib/orchestrator/db-helpers";

// ---------------------------------------------------------------------------
// acceptAiProposal
// ---------------------------------------------------------------------------

/**
 * Marks a proposal as accepted. For micro proposals, also commits the
 * assignments to the calendar. For macro/meso proposals, just unblocks
 * the next phase (structure is already committed on generation).
 */
export async function acceptAiProposal(proposalId: string): Promise<void> {
  const { id: coachId } = await requireUser();
  const supabase = await createClient();

  // Fetch the proposal
  const { data: proposalFull, error: fetchError } = await supabase
    .from("ai_plan_proposals")
    .select(
      "id, coach_decision, input_snapshot, proposed_assignments",
    )
    .eq("id", proposalId)
    .single();

  if (fetchError || !proposalFull) {
    throw new Error(`Proposal ${proposalId} not found`);
  }

  const p = proposalFull as {
    id: string;
    coach_decision: string | null;
    input_snapshot: Record<string, unknown>;
    proposed_assignments: Array<{
      scheduled_date: string;
      workout_id: number;
      planned_tss: number;
    }> | null;
  };

  if (p.coach_decision !== "pending") {
    throw new Error(
      `Proposal ${proposalId} is already decided: ${p.coach_decision}`,
    );
  }

  const mode = String(p.input_snapshot?.mode ?? "micro");

  if (mode === "micro") {
    // Micro: execute deferred commit
    const microcycleId = String(p.input_snapshot.microcycle_id ?? "");
    if (!microcycleId) {
      throw new Error(`Proposal ${proposalId} is missing microcycle_id in input_snapshot`);
    }

    if (!p.proposed_assignments || p.proposed_assignments.length === 0) {
      throw new Error(`Proposal ${proposalId} has no assignments`);
    }

    await callMicroCommit(supabase, {
      p_coach_id: coachId,
      p_microcycle_id: microcycleId,
      p_assignments: p.proposed_assignments.map((a) => ({
        scheduled_date: a.scheduled_date,
        workout_id: a.workout_id,
        planned_tss: a.planned_tss,
      })),
    });
  }
  // For macro and meso, structure is already in DB — just update the decision.

  // Mark proposal as accepted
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
