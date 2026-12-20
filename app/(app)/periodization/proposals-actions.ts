"use server";

/**
 * Server actions del ciclo de vida de las propuestas de IA (`ai_workout_proposals`),
 * en cuatro grupos: aceptar o rechazar una (acceptProposal, rejectProposal); aceptar
 * o rechazar en lote (acceptProposalBatch, acceptAllProposalBatches,
 * rejectProposalsBulk); deshacer una aceptación (undoProposalAcceptance); y
 * propuestas de entreno nuevo o a medida (acceptNewWorkoutProposal, acceptAsCustom).
 *
 * Contiene lógica propia de derivación de avances de familia al aceptar un lote
 * (deriveProgressAdvances) que no está en lib/, aunque se apoya en
 * lib/planning/family-progress.
 * Las llaman components/chat/ (proposal-card, proposal-batch-card,
 * new-workout-suggestion-card) y components/periodization/periodization-proposals-panel.tsx.
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { logEvent } from "@/lib/logger";
import {
  batchIdSchema,
  batchIdListSchema,
  proposalIdSchema,
  proposalIdListSchema,
  UNDO_WINDOW_SECONDS,
} from "@/lib/schemas/proposals";
import {
  acceptBatchesSequentially,
  EMPTY_BATCH_ERROR,
} from "@/lib/periodization/plan-proposals-bulk";
import { createClient } from "@/lib/supabase/server";
import { apuntarCambioAMano } from "@/lib/temporada/ultimos-cambios-queries";
import {
  structureToCustomDescription,
  type ProposedWorkoutStructure,
  type ProposedMeta,
} from "@/lib/workouts/structure-to-description";
import { generateAllVariations } from "@/lib/library/variation-cache";
import { updateFamilyProgress } from "@/lib/planning/family-progress";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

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

/**
 * «Últimos cambios» (M5): aceptar una propuesta ESCRIBE en el calendario del
 * atleta, así que antes se apunta como cambio a mano (instantánea de la
 * temporada). Sin esto, deshacer un cambio anterior restauraba la temporada y
 * borraba sin avisar las sesiones aceptadas después. Varias aceptaciones
 * seguidas en la misma temporada cuentan como UNA (`apuntarCambioAMano`).
 * Nunca lanza; sin microciclo (propuesta que ya no existe) no apunta.
 */
async function apuntarAntesDeAceptar(
  supabase: Awaited<ReturnType<typeof createClient>>,
  donde: { microcycleId: string | null } | { proposalId: string },
): Promise<void> {
  let microcycleId = "microcycleId" in donde ? donde.microcycleId : null;
  if ("proposalId" in donde) {
    const { data } = await supabase
      .from("ai_workout_proposals")
      .select("microcycle_id")
      .eq("id", donde.proposalId)
      .maybeSingle();
    microcycleId = (data as { microcycle_id?: string | null } | null)?.microcycle_id ?? null;
  }
  if (microcycleId) await apuntarCambioAMano(supabase, { microcycleId });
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

/** Como getPeriodizationIdsForBatch pero por lista de proposal_ids (para el
 * rechazo masivo, que opera por propuesta y no por lote). Una sola query. */
async function getPeriodizationIdsForProposals(
  proposalIds: string[],
): Promise<string[]> {
  if (proposalIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_workout_proposals")
    .select(
      "microcycle_id, microcycles!inner ( mesocycles!inner ( periodization_id ) )",
    )
    .in("id", proposalIds);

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

/**
 * Dado un array de proposal_ids aceptados, deriva los `advances` de familia
 * para llamar a updateFamilyProgress. Hace UNA sola query batch (no N+1).
 *
 * Solo aplica a propuestas con workout_id (catálogo). Las propuestas de tipo
 * new_workout_suggestion (workout_id null) no se procesan aquí porque el
 * workout aún no existe en catálogo con family_id asignado.
 *
 * Devuelve también el athleteId (del primer microciclo encontrado, ya que
 * todas las propuestas del mismo batch comparten periodización).
 */
async function deriveProgressAdvances(
  proposalIds: string[],
  microcycleId: string,
): Promise<{
  athleteId: string | null;
  advances: Array<{ familyId: string; newLevel: number; microcycleId: string }>;
}> {
  if (proposalIds.length === 0) return { athleteId: null, advances: [] };

  const supabase = await createClient();

  // 1. Resolver athleteId vía cadena microcycle → mesocycle → periodization
  const { data: microRow } = await supabase
    .from("microcycles")
    .select("mesocycles!inner ( periodizations!inner ( athlete_id ) )")
    .eq("id", microcycleId)
    .maybeSingle();

  const athleteId =
    (microRow?.mesocycles as unknown as
      | { periodizations: { athlete_id: string } | null }
      | null)?.periodizations?.athlete_id ?? null;

  if (!athleteId) return { athleteId: null, advances: [] };

  // 2. Leer workout_ids de las propuestas aceptadas (solo las que tienen workout_id)
  const { data: proposals } = await supabase
    .from("ai_workout_proposals")
    .select("workout_id")
    .in("id", proposalIds)
    .not("workout_id", "is", null);

  if (!proposals?.length) return { athleteId, advances: [] };

  const workoutIds = [...new Set(proposals.map((p) => p.workout_id as number))];

  // 3. Una sola query: workouts JOIN workout_blocks para obtener family_id y variation_index
  const { data: workouts } = await supabase
    .from("workouts")
    .select("id, variation_index, workout_blocks ( family_id )")
    .in("id", workoutIds);

  // Acumula el peldaño máximo aceptado por familia (si dos workouts de la misma
  // familia se aceptan en el batch, avanza al más alto; evita upserts no
  // deterministas en paralelo sobre la misma (athlete, family)).
  const maxLevelByFamily = new Map<string, number>();

  for (const w of workouts ?? []) {
    const blocks = Array.isArray(w.workout_blocks)
      ? w.workout_blocks
      : w.workout_blocks != null
        ? [w.workout_blocks]
        : [];

    // El bloque principal puede no ser el primero (puede haber warmup/cooldown
    // como bloques sin family_id): toma el primer bloque CON family_id.
    const familyId = (blocks as Array<{ family_id: string | null }>).find(
      (b) => b?.family_id != null,
    )?.family_id;
    const variationIndex = (w as { variation_index: number | null }).variation_index;

    if (familyId && variationIndex != null) {
      const prev = maxLevelByFamily.get(familyId);
      if (prev == null || variationIndex > prev) {
        maxLevelByFamily.set(familyId, variationIndex);
      }
    }
  }

  const advances = Array.from(maxLevelByFamily, ([familyId, newLevel]) => ({
    familyId,
    newLevel,
    microcycleId,
  }));

  return { athleteId, advances };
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
  const user = await requireCoach();

  const parsed = proposalIdSchema.safeParse(proposalId);
  if (!parsed.success) {
    return { ok: false, error: "ID de propuesta no válido." };
  }

  // Lookup del periodization_id y microcycle_id ANTES de aceptar.
  const supabase = await createClient();
  const { data: proposalMeta } = await supabase
    .from("ai_workout_proposals")
    .select(
      "microcycle_id, microcycles!inner ( mesocycles!inner ( periodization_id ) )",
    )
    .eq("id", parsed.data)
    .maybeSingle();

  const periodizationId =
    (proposalMeta?.microcycles as unknown as
      | { mesocycles: { periodization_id: string } | null }
      | null)?.mesocycles?.periodization_id ?? null;
  const microcycleId = proposalMeta?.microcycle_id ?? null;

  await apuntarAntesDeAceptar(supabase, { microcycleId });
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

  // Actualizar progreso de familia SOLO tras la aceptación real (no al generar propuestas).
  // Fire-and-forget: el progreso no es crítico para la respuesta al coach.
  if (microcycleId) {
    deriveProgressAdvances([parsed.data], microcycleId).then(
      ({ athleteId, advances }) => {
        if (athleteId && advances.length > 0) {
          return createClient().then((supa) =>
            updateFamilyProgress(athleteId, advances, supa),
          );
        }
      },
    ).catch((err) =>
      console.error("[acceptProposal] updateFamilyProgress failed (non-fatal):", err),
    );
  }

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
  const user = await requireCoach();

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

  // Revalida la página del plan (panel de propuestas).
  const periodizationIdForReject = await getPeriodizationIdForProposal(parsed.data);
  revalidatePeriodization(periodizationIdForReject);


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
  const user = await requireCoach();

  const parsed = batchIdSchema.safeParse(batchId);
  if (!parsed.success) {
    return { ok: false, error: "ID de batch no válido." };
  }

  const periodizationIds = await getPeriodizationIdsForBatch(parsed.data);

  const supabase = await createClient();

  // Leer microcycle_id del batch antes de aceptar (para updateFamilyProgress).
  // Todas las propuestas del batch comparten el mismo microciclo.
  const { data: batchMeta } = await supabase
    .from("ai_workout_proposals")
    .select("microcycle_id")
    .eq("batch_id", parsed.data)
    .limit(1)
    .maybeSingle();
  const batchMicrocycleId = batchMeta?.microcycle_id ?? null;

  await apuntarAntesDeAceptar(supabase, { microcycleId: batchMicrocycleId });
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
    // Literal compartido: acceptAllProposalBatches clasifica este caso como
    // "lote vacío" (procesado, no fallo) comparando contra la constante.
    return { ok: false, error: EMPTY_BATCH_ERROR };
  }

  for (const id of periodizationIds) {
    revalidatePeriodization(id);
  }
  if (periodizationIds.length === 0) {
    revalidatePath("/periodization", "page");
  }

  // Actualizar progreso de familia SOLO tras la aceptación real del batch.
  // Fire-and-forget: el progreso no es crítico para la respuesta al coach.
  if (batchMicrocycleId && rows.length > 0) {
    const acceptedProposalIds = rows.map((r) => r.proposal_id);
    deriveProgressAdvances(acceptedProposalIds, batchMicrocycleId).then(
      ({ athleteId, advances }) => {
        if (athleteId && advances.length > 0) {
          return createClient().then((supa) =>
            updateFamilyProgress(athleteId, advances, supa),
          );
        }
      },
    ).catch((err) =>
      console.error("[acceptProposalBatch] updateFamilyProgress failed (non-fatal):", err),
    );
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
/* acceptAllProposalBatches — "Aceptar todo el plan"                           */
/* -------------------------------------------------------------------------- */

export type AcceptAllBatchesData = {
  /** Propuestas aceptadas en total. */
  accepted_count: number;
  /** Lotes con al menos una propuesta aceptada. */
  accepted_batches: number;
  /** Lotes que ya no tenían pendientes (decididos en otra pestaña). */
  empty_batches: number;
  /** Lotes que fallaron de verdad — reintentables desde su semana. */
  failed_batches: number;
  /** Lotes sin pendientes tras el barrido (aceptados + vacíos) — el panel los
   * oculta al instante; los fallidos quedan visibles para reintentar. */
  processed_batch_ids: string[];
};

/**
 * Acepta TODAS las propuestas pendientes de un plan, lote a lote (gap #6 de
 * docs/specs/autoria-directa-entrenador/diagnostico.md §3): bucle SECUENCIAL
 * server-side sobre la MISMA maquinaria atómica por lote (acceptProposalBatch
 * → RPC accept_batch_atomic) con CONTINUE-ON-ERROR — un lote que falla no
 * aborta el resto — y resumen de resultado (mismo patrón que
 * generateMesoWeeksSequentially en generate-meso-weeks-button.tsx). NO hay
 * RPC nueva de plan entero: la atomicidad sigue siendo por semana, que es la
 * unidad que el coach revisa.
 *
 * Propone-no-pisa: solo decide propuestas con status='pending' (el filtro
 * vive dentro de la RPC); jamás genera ni toca asignaciones aceptadas o
 * editadas.
 */
export async function acceptAllProposalBatches(
  batchIds: string[],
): Promise<ProposalActionResult<AcceptAllBatchesData>> {
  const startedAt = Date.now();
  const user = await requireCoach();

  const parsed = batchIdListSchema.safeParse(batchIds);
  if (!parsed.success) {
    return { ok: false, error: "Lista de lotes no válida." };
  }
  // Dedupe defensivo: aceptar dos veces el mismo lote solo produciría un
  // segundo resultado "vacío", pero ensucia el resumen.
  const uniqueIds = [...new Set(parsed.data)];

  // Bucle secuencial continue-on-error. acceptProposalBatch ya hace, POR
  // LOTE: validación, RPC atómica, revalidate, avance de familia y logEvent.
  const summary = await acceptBatchesSequentially(uniqueIds, acceptProposalBatch);

  // Si ningún lote aceptó nada (todos vacíos o fallidos), ningún inner call
  // llegó a revalidar: refresca defensivamente para que la vista no siga
  // enseñando propuestas que ya no están pending (el patrón de bug conocido
  // "server action OK pero vista sin refrescar").
  if (summary.acceptedBatches === 0) {
    const periodizationIds = await getPeriodizationIdsForBatch(uniqueIds[0]);
    for (const id of periodizationIds) {
      revalidatePeriodization(id);
    }
    if (periodizationIds.length === 0) {
      revalidatePath("/periodization", "page");
    }
  }

  logEvent({
    event: "proposal.plan_accept",
    level: summary.failedBatches > 0 ? "warn" : "info",
    user_id: user.id,
    batch_count: uniqueIds.length,
    accepted_count: summary.acceptedProposals,
    accepted_batches: summary.acceptedBatches,
    empty_batches: summary.emptyBatches,
    failed_batches: summary.failedBatches,
    status: summary.failedBatches === 0 ? "ok" : "partial",
    duration_ms: Date.now() - startedAt,
  });

  return {
    ok: true,
    data: {
      accepted_count: summary.acceptedProposals,
      accepted_batches: summary.acceptedBatches,
      empty_batches: summary.emptyBatches,
      failed_batches: summary.failedBatches,
      processed_batch_ids: summary.processedBatchIds,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* rejectProposalsBulk — "Rechazar todo el plan"                               */
/* -------------------------------------------------------------------------- */

export type RejectProposalsBulkData = {
  /** Propuestas que de verdad pasaron de pending → rejected. */
  rejected_count: number;
};

/**
 * Rechaza en bloque las propuestas pendientes indicadas — gemelo de
 * acceptAllProposalBatches para el control de plan. Un solo UPDATE filtrado
 * por user_id Y status='pending' (las MISMAS guardas que rejectProposal, sin
 * N round-trips): las propuestas ya decididas en otra pestaña simplemente no
 * matchean el filtro y no cuentan — no es un error. Rechazar no toca
 * workout_assignments, así que no necesita RPC atómica.
 */
export async function rejectProposalsBulk(
  proposalIds: string[],
): Promise<ProposalActionResult<RejectProposalsBulkData>> {
  const startedAt = Date.now();
  const user = await requireCoach();

  const parsed = proposalIdListSchema.safeParse(proposalIds);
  if (!parsed.success) {
    return { ok: false, error: "Lista de propuestas no válida." };
  }
  const uniqueIds = [...new Set(parsed.data)];

  // Periodizaciones afectadas ANTES del update (mismo orden que
  // acceptProposalBatch; tras el update la join seguiría funcionando, pero
  // así el flujo es idéntico al de los hermanos).
  const periodizationIds = await getPeriodizationIdsForProposals(uniqueIds);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_workout_proposals")
    .update({ status: "rejected", decided_at: new Date().toISOString() })
    .in("id", uniqueIds)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .select("id");

  if (error) {
    console.error("[rejectProposalsBulk]", error);
    logEvent({
      event: "proposal.plan_reject",
      level: "error",
      user_id: user.id,
      proposal_count: uniqueIds.length,
      status: "error",
      duration_ms: Date.now() - startedAt,
      error: error.message,
    });
    return { ok: false, error: "No hemos podido rechazar las propuestas." };
  }

  const rejectedCount = data?.length ?? 0;

  for (const id of periodizationIds) {
    revalidatePeriodization(id);
  }
  if (periodizationIds.length === 0) {
    revalidatePath("/periodization", "page");
  }

  logEvent({
    event: "proposal.plan_reject",
    user_id: user.id,
    proposal_count: uniqueIds.length,
    rejected_count: rejectedCount,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return { ok: true, data: { rejected_count: rejectedCount } };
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
  const user = await requireCoach();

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

/* -------------------------------------------------------------------------- */
/* acceptNewWorkoutProposal — "Crear y asignar"                                */
/* -------------------------------------------------------------------------- */

export type AcceptNewWorkoutData = {
  workout_id: number;
  assignment_id: string;
  periodization_id: string | null;
};

/**
 * Acepta una propuesta de tipo `new_workout_suggestion`:
 *   1. Llama al RPC `create_workout_and_assign(proposal_id)` del Agente A.
 *      La RPC crea el workout en catálogo y lo asigna en una transacción.
 *   2. Revalida la página de periodización.
 *
 * TODO (coordinación Agente A): si el RPC se llama distinto, ajustar el nombre
 * en la llamada `supabase.rpc(...)` más abajo.
 */
export async function acceptNewWorkoutProposal(
  proposalId: string,
): Promise<ProposalActionResult<AcceptNewWorkoutData>> {
  const startedAt = Date.now();
  const user = await requireCoach();

  const parsed = proposalIdSchema.safeParse(proposalId);
  if (!parsed.success) {
    return { ok: false, error: "ID de propuesta no válido." };
  }

  const periodizationId = await getPeriodizationIdForProposal(parsed.data);

  const supabase = await createClient();

  // TODO (Agente A): el RPC se llamará `create_workout_and_assign`. Ajustar
  // si el nombre cambia. Recibe `p_proposal_id uuid` y devuelve
  // `{ workout_id: number, assignment_id: uuid }`.
  await apuntarAntesDeAceptar(supabase, { proposalId: parsed.data });
  const { data, error } = await supabase.rpc("create_workout_and_assign", {
    p_proposal_id: parsed.data,
  });

  if (error || !data) {
    console.error("[acceptNewWorkoutProposal]", error);
    logEvent({
      event: "proposal.accept_new_workout",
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
    if (error?.message?.includes("not_a_new_workout_proposal")) {
      return {
        ok: false,
        error: "Esta propuesta no es de tipo nuevo workout.",
      };
    }
    return {
      ok: false,
      error: "No hemos podido crear el workout. Inténtalo de nuevo.",
    };
  }

  revalidatePeriodization(periodizationId);

  const result = data as { workout_id: number; assignment_id: string };

  // Fire-and-forget: refresh D4.3 hardness metrics + generate all level×week
  // variations for the new block. The workout already exists — both are
  // derived/cache data, so errors here are non-fatal.
  //
  // D4.3 gap this closes: create_workout_and_assign (plpgsql RPC, see
  // supabase/migrations/20260606065418_rpc_create_workout_and_assign.sql)
  // writes workouts.structure directly in SQL — it cannot call the TS
  // measureHardness() pure function, so the hardness columns never get
  // computed inside the RPC itself. We compute them here, right after the RPC
  // returns, with the SAME computeWorkoutHardnessPatch used by every other
  // write site (lib/workouts/hardness-metrics.ts) — no second implementation.
  // No block-level ladder sync: create_workout_and_assign always creates a
  // BRAND NEW block with a single peldaño (variation_index=0), and
  // computeLadderMechanic() needs >=2 measurable peldaños to say anything.
  if (result.workout_id) {
    // The RPC returns a workout id; we need block_id (for the variation cache)
    // and structure (for the hardness patch). Read both async.
    (async () => {
      try {
        const supa = await createClient();
        // El embed workout_blocks→zones trae la zona de la CELDA: la medida
        // hereda con ella el trabajo sin etiqueta (P0-5, lib/workouts/hardness.ts).
        const { data: wRow } = await supa
          .from("workouts")
          .select("id, block_id, structure, workout_blocks(zones(code))")
          .eq("id", result.workout_id)
          .maybeSingle();
        if (wRow) {
          const cellZone =
            (wRow as { workout_blocks?: { zones?: { code?: string | null } | null } | null })
              .workout_blocks?.zones?.code ?? undefined;
          const { error: metricsErr } = await supa
            .from("workouts")
            .update(
              computeWorkoutHardnessPatch(wRow.structure as WorkoutStructure | null, {
                cellZone,
              }),
            )
            .eq("id", wRow.id);
          if (metricsErr) {
            console.error(
              "[acceptNewWorkoutProposal] hardness metrics update failed (non-fatal):",
              metricsErr.message,
            );
          }
        }
        if (wRow?.block_id) {
          await generateAllVariations(wRow.block_id);
        }
      } catch (err) {
        console.error(
          "[acceptNewWorkoutProposal] post-create enrichment failed (non-fatal):",
          err,
        );
      }
    })();
  }

  logEvent({
    event: "proposal.accept_new_workout",
    user_id: user.id,
    proposal_id: parsed.data,
    workout_id: result.workout_id,
    assignment_id: result.assignment_id,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return {
    ok: true,
    data: {
      workout_id: result.workout_id,
      assignment_id: result.assignment_id,
      periodization_id: periodizationId,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* acceptAsCustom — "Solo asignar como custom"                                 */
/* -------------------------------------------------------------------------- */

export type AcceptAsCustomData = {
  assignment_id: string;
  periodization_id: string | null;
};

/**
 * Acepta una propuesta de tipo `new_workout_suggestion` sin guardar en
 * catálogo. Inserta un `workout_assignment` con `custom_description` derivado
 * de la estructura propuesta y marca la propuesta como aceptada.
 *
 * Implementación:
 *  1. Lee la propuesta (RLS garantiza ownership).
 *  2. Genera `custom_description` desde `proposed_workout_structure` + meta.
 *  3. Inserta `workout_assignments` con los campos necesarios.
 *  4. Marca la propuesta con status='accepted' y assignment_id.
 */
export async function acceptAsCustom(
  proposalId: string,
): Promise<ProposalActionResult<AcceptAsCustomData>> {
  const startedAt = Date.now();
  const user = await requireCoach();

  const parsed = proposalIdSchema.safeParse(proposalId);
  if (!parsed.success) {
    return { ok: false, error: "ID de propuesta no válido." };
  }

  const supabase = await createClient();

  // 1. Leer la propuesta
  const { data: proposal, error: propError } = await supabase
    .from("ai_workout_proposals")
    .select(
      "id, microcycle_id, scheduled_date, scheduled_time, proposed_workout_structure, proposed_workout_meta, status, user_id",
    )
    .eq("id", parsed.data)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .maybeSingle();

  if (propError) {
    console.error("[acceptAsCustom] read error", propError);
    return { ok: false, error: "No hemos podido leer la propuesta." };
  }
  if (!proposal) {
    return { ok: false, error: "Propuesta no disponible." };
  }

  const structure = proposal.proposed_workout_structure as
    | ProposedWorkoutStructure
    | null
    | undefined;
  const meta = proposal.proposed_workout_meta as
    | ProposedMeta
    | null
    | undefined;

  if (!structure) {
    return {
      ok: false,
      error: "Esta propuesta no contiene estructura de workout.",
    };
  }

  // 2. Generar descripción custom
  const customDescription = structureToCustomDescription(structure, meta);

  // 3. Insertar workout_assignment (antes, apuntarlo en «Últimos cambios»)
  await apuntarAntesDeAceptar(supabase, { microcycleId: proposal.microcycle_id });
  const { data: assignment, error: assignError } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: proposal.microcycle_id,
      scheduled_date: proposal.scheduled_date,
      scheduled_time: proposal.scheduled_time ?? null,
      custom_description: customDescription,
      status: "planned",
      user_id: user.id,
      // El coach acaba de ACEPTAR esta propuesta de IA — es contenido
      // aprobado explícitamente, no algo que el motor pueda regenerar (ver
      // isEngineSeededAssignment, assign-catalog-workouts.ts).
      is_manual_override: true,
    })
    .select("id")
    .single();

  if (assignError || !assignment) {
    console.error("[acceptAsCustom] insert assignment error", assignError);
    logEvent({
      event: "proposal.accept_as_custom",
      level: "error",
      user_id: user.id,
      proposal_id: parsed.data,
      status: "error",
      duration_ms: Date.now() - startedAt,
      error: assignError?.message,
    });
    return { ok: false, error: "No hemos podido crear la asignación." };
  }

  // 4. Actualizar propuesta
  const { error: updateError } = await supabase
    .from("ai_workout_proposals")
    .update({
      status: "accepted",
      assignment_id: assignment.id,
      decided_at: new Date().toISOString(),
    })
    .eq("id", parsed.data)
    .eq("user_id", user.id);

  if (updateError) {
    console.error("[acceptAsCustom] update proposal error", updateError);
    // Assignment was created — log but don't rollback (not critical)
    logEvent({
      event: "proposal.accept_as_custom",
      level: "warn",
      user_id: user.id,
      proposal_id: parsed.data,
      assignment_id: assignment.id,
      status: "partial",
      duration_ms: Date.now() - startedAt,
      error: updateError.message,
    });
  }

  const periodizationId = await getPeriodizationIdForProposal(parsed.data);
  revalidatePeriodization(periodizationId);

  logEvent({
    event: "proposal.accept_as_custom",
    user_id: user.id,
    proposal_id: parsed.data,
    assignment_id: assignment.id,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return {
    ok: true,
    data: {
      assignment_id: assignment.id,
      periodization_id: periodizationId,
    },
  };
}
