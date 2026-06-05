"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/logger";
import {
  batchIdSchema,
  proposalIdSchema,
  UNDO_WINDOW_SECONDS,
} from "@/lib/schemas/proposals";
import { createClient } from "@/lib/supabase/server";

/* -------------------------------------------------------------------------- */
/* Tipos de retorno                                                           */
/* -------------------------------------------------------------------------- */

export type ProposalActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type AcceptProposalData = {
  assignment_id: string;
  periodization_id: string | null;
};

export type AcceptBatchData = {
  accepted_count: number;
  pairs: Array<{ proposal_id: string; assignment_id: string }>;
  periodization_ids: string[];
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Busca el `periodization_id` asociado al microciclo de una propuesta. Lo
 * usamos para revalidar la página de detalle de periodización.
 */
async function getPeriodizationIdForProposal(
  proposalId: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_workout_proposals")
    .select(
      "microcycle_id, microcycles!inner ( mesocycles!inner ( periodization_id ) )",
    )
    .eq("id", proposalId)
    .maybeSingle();

  if (error || !data) return null;

  const micro = data.microcycles as unknown as
    | { mesocycles: { periodization_id: string } | null }
    | null;
  return micro?.mesocycles?.periodization_id ?? null;
}

async function getPeriodizationIdsForBatch(
  batchId: string,
): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_workout_proposals")
    .select(
      "microcycle_id, microcycles!inner ( mesocycles!inner ( periodization_id ) )",
    )
    .eq("batch_id", batchId);

  if (error || !data) return [];

  const ids = new Set<string>();
  for (const row of data) {
    const micro = row.microcycles as unknown as
      | { mesocycles: { periodization_id: string } | null }
      | null;
    const periodizationId = micro?.mesocycles?.periodization_id;
    if (periodizationId) ids.add(periodizationId);
  }
  return Array.from(ids);
}

function revalidatePeriodization(periodizationId: string | null): void {
  revalidatePath("/periodization", "page");
  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`, "page");
  }
}

/* -------------------------------------------------------------------------- */
/* acceptProposal                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Acepta una propuesta de IA. Llama a la RPC atómica
 * `accept_proposal_atomic`, que dentro de la misma transacción:
 *   1. SELECT FOR UPDATE de la propuesta (RLS owner).
 *   2. INSERT en workout_assignments con status='planned'.
 *   3. UPDATE proposal -> status='accepted', assignment_id, decided_at=now().
 */
export async function acceptProposal(
  proposalId: string,
): Promise<ProposalActionResult<AcceptProposalData>> {
  const startedAt = Date.now();
  const user = await requireUser();

  const parsed = proposalIdSchema.safeParse(proposalId);
  if (!parsed.success) {
    return { ok: false, error: "ID de propuesta no válido." };
  }

  // Lookup del periodization_id ANTES de aceptar, porque tras aceptar la
  // propuesta sigue existiendo y podemos hacer lookup, pero esto deja la
  // revalidación bien acotada incluso si la RPC falla.
  const periodizationId = await getPeriodizationIdForProposal(parsed.data);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_proposal_atomic", {
    p_proposal_id: parsed.data,
  });

  if (error || !data) {
    console.error("[acceptProposal]", error);
    logEvent({
      event: "proposal.accept",
      level: "error",
      user_id: user.id,
      proposal_id: parsed.data,
      status: "error",
      duration_ms: Date.now() - startedAt,
      error: error?.message,
    });
    if (error?.message?.includes("proposal_not_found_or_not_pending")) {
      return { ok: false, error: "Propuesta no disponible." };
    }
    return { ok: false, error: "No hemos podido aceptar la propuesta." };
  }

  revalidatePeriodization(periodizationId);

  logEvent({
    event: "proposal.accept",
    user_id: user.id,
    proposal_id: parsed.data,
    assignment_id: data,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return {
    ok: true,
    data: { assignment_id: data, periodization_id: periodizationId },
  };
}

/* -------------------------------------------------------------------------- */
/* rejectProposal                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Rechaza una propuesta de IA (UPDATE simple, sin tocar workout_assignments).
 * Solo aplica a propuestas con status='pending' del usuario actual.
 */
export async function rejectProposal(
  proposalId: string,
): Promise<ProposalActionResult<{ proposal_id: string }>> {
  const startedAt = Date.now();
  const user = await requireUser();

  const parsed = proposalIdSchema.safeParse(proposalId);
  if (!parsed.success) {
    return { ok: false, error: "ID de propuesta no válido." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_workout_proposals")
    .update({ status: "rejected", decided_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[rejectProposal]", error);
    logEvent({
      event: "proposal.reject",
      level: "error",
      user_id: user.id,
      proposal_id: parsed.data,
      status: "error",
      duration_ms: Date.now() - startedAt,
      error: error.message,
    });
    return { ok: false, error: "No hemos podido rechazar la propuesta." };
  }

  if (!data) {
    return { ok: false, error: "Propuesta no disponible." };
  }

  // No tocamos assignments, no revalidamos detalle de periodización.
  revalidatePath("/chat", "page");
  logEvent({
    event: "proposal.reject",
    user_id: user.id,
    proposal_id: parsed.data,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });
  return { ok: true, data: { proposal_id: data.id } };
}

/* -------------------------------------------------------------------------- */
/* acceptProposalBatch                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Acepta TODAS las propuestas pending de un mismo `batch_id` en una sola
 * transacción (RPC `accept_batch_atomic`). Devuelve los pares
 * (proposal_id, assignment_id) en orden por scheduled_date.
 */
export async function acceptProposalBatch(
  batchId: string,
): Promise<ProposalActionResult<AcceptBatchData>> {
  const startedAt = Date.now();
  const user = await requireUser();

  const parsed = batchIdSchema.safeParse(batchId);
  if (!parsed.success) {
    return { ok: false, error: "ID de batch no válido." };
  }

  const periodizationIds = await getPeriodizationIdsForBatch(parsed.data);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_batch_atomic", {
    p_batch_id: parsed.data,
  });

  if (error) {
    console.error("[acceptProposalBatch]", error);
    logEvent({
      event: "proposal.batch_accept",
      level: "error",
      user_id: user.id,
      batch_id: parsed.data,
      status: "error",
      duration_ms: Date.now() - startedAt,
      error: error.message,
    });
    return { ok: false, error: "No hemos podido aceptar el batch." };
  }

  const rows = (data ?? []) as Array<{
    proposal_id: string;
    assignment_id: string;
  }>;

  if (rows.length === 0) {
    logEvent({
      event: "proposal.batch_accept",
      level: "warn",
      user_id: user.id,
      batch_id: parsed.data,
      status: "empty",
      duration_ms: Date.now() - startedAt,
    });
    return { ok: false, error: "Batch sin propuestas pendientes." };
  }

  for (const id of periodizationIds) {
    revalidatePeriodization(id);
  }
  if (periodizationIds.length === 0) {
    revalidatePath("/periodization", "page");
  }

  logEvent({
    event: "proposal.batch_accept",
    user_id: user.id,
    batch_id: parsed.data,
    accepted_count: rows.length,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return {
    ok: true,
    data: {
      accepted_count: rows.length,
      pairs: rows.map((r) => ({
        proposal_id: r.proposal_id,
        assignment_id: r.assignment_id,
      })),
      periodization_ids: periodizationIds,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* undoProposalAcceptance                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Deshace la aceptación de una propuesta dentro de la ventana de
 * {@link UNDO_WINDOW_SECONDS} segundos desde `decided_at`. La RPC
 * `undo_accept_proposal`:
 *   - Borra el workout_assignment creado.
 *   - Devuelve la propuesta a status='pending', assignment_id=NULL, decided_at=NULL.
 *
 * La ventana de 60s se comprueba dentro de la RPC para evitar carreras.
 */
export async function undoProposalAcceptance(
  proposalId: string,
): Promise<ProposalActionResult<{ proposal_id: string }>> {
  const startedAt = Date.now();
  const user = await requireUser();

  const parsed = proposalIdSchema.safeParse(proposalId);
  if (!parsed.success) {
    return { ok: false, error: "ID de propuesta no válido." };
  }

  const periodizationId = await getPeriodizationIdForProposal(parsed.data);

  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_accept_proposal", {
    p_proposal_id: parsed.data,
  });

  if (error) {
    console.error("[undoProposalAcceptance]", error);
    logEvent({
      event: "proposal.undo",
      level: "warn",
      user_id: user.id,
      proposal_id: parsed.data,
      status: "error",
      duration_ms: Date.now() - startedAt,
      error: error.message,
    });
    if (error.message?.includes("undo_window_expired")) {
      return {
        ok: false,
        error: `Ventana de deshacer expirada (${UNDO_WINDOW_SECONDS}s).`,
      };
    }
    if (error.message?.includes("proposal_not_accepted_or_not_found")) {
      return {
        ok: false,
        error: "La propuesta no está en estado aceptada.",
      };
    }
    return { ok: false, error: "No hemos podido deshacer la aceptación." };
  }

  revalidatePeriodization(periodizationId);

  logEvent({
    event: "proposal.undo",
    user_id: user.id,
    proposal_id: parsed.data,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return { ok: true, data: { proposal_id: parsed.data } };
}
