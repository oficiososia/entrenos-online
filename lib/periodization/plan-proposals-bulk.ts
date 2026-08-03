/**
 * plan-proposals-bulk.ts — lógica pura de "Aceptar/Rechazar todo el PLAN" en
 * la cola de propuestas de periodización (gap #6 de
 * docs/specs/autoria-directa-entrenador/diagnostico.md §3).
 *
 * El panel de propuestas (periodization-proposals-panel.tsx) agrupa las
 * propuestas pending por batch_id (una semana generada = un batch). Aceptar un
 * plan de N semanas exigía N clics de "Aceptar todo" con scroll. Aquí vive la
 * lógica agregadora del control a nivel de PLAN:
 *
 *  - `summarizePendingPlanProposals` — agrupa/cuenta/ordena los lotes
 *    pendientes (misma regla de orden que el panel: por la scheduled_date más
 *    temprana de cada lote).
 *  - `acceptBatchesSequentially` — bucle SECUENCIAL con continue-on-error
 *    sobre la aceptación por lote (mismo patrón que
 *    generateMesoWeeksSequentially en generate-meso-weeks-button.tsx). El
 *    aceptador es inyectable: en producción la server action pasa
 *    acceptProposalBatch (RPC accept_batch_atomic por lote — la atomicidad
 *    sigue siendo POR SEMANA, sin RPC nueva de plan entero) y los tests pasan
 *    dobles de éxito/fallo/excepción.
 *
 * Propone-no-pisa: nada de esto genera ni modifica asignaciones aceptadas o
 * editadas; solo decide propuestas con status='pending' (el filtro vive en la
 * RPC y en el UPDATE de rechazo, server-side).
 */

/* -------------------------------------------------------------------------- */
/* Resumen del plan — agrupación/conteo/orden de lotes                        */
/* -------------------------------------------------------------------------- */

/** Subconjunto de PeriodizationProposal que necesita el resumen (mismo patrón
 * de desacoplo que MesoWeekOption en generate-meso-weeks-button.tsx). */
export interface PendingProposalLite {
  id: string;
  batch_id: string | null;
  scheduled_date: string;
}

export interface PlanProposalsSummary {
  /** batch_ids únicos (no nulos), ordenados por la scheduled_date más
   * temprana de cada lote — el mismo orden en que el panel pinta los grupos. */
  batchIds: string[];
  /** Nº de lotes (semanas generadas) con batch_id. */
  batchCount: number;
  /** Nº de propuestas dentro de esos lotes — las que cubre "Aceptar todo el
   * plan" (la RPC de aceptación opera por batch_id). */
  proposalCountInBatches: number;
  /** Propuestas pending SIN batch_id: solo aceptables una a una, pero SÍ
   * entran en el rechazo masivo (que opera por proposal_id). */
  unbatchedCount: number;
  /** Total de propuestas pending (con y sin lote). */
  totalPending: number;
}

/**
 * Pure: agrupa las propuestas pendientes por batch_id y devuelve los conteos
 * que la cabecera del panel enseña en la confirmación ("Aceptar las N
 * propuestas de M semanas") más la lista ordenada de lotes a aceptar.
 */
export function summarizePendingPlanProposals(
  proposals: readonly PendingProposalLite[],
): PlanProposalsSummary {
  const byBatch = new Map<string, { earliest: string; count: number }>();
  let unbatchedCount = 0;

  for (const p of proposals) {
    if (p.batch_id == null) {
      unbatchedCount += 1;
      continue;
    }
    const entry = byBatch.get(p.batch_id);
    if (!entry) {
      byBatch.set(p.batch_id, { earliest: p.scheduled_date, count: 1 });
    } else {
      entry.count += 1;
      if (p.scheduled_date.localeCompare(entry.earliest) < 0) {
        entry.earliest = p.scheduled_date;
      }
    }
  }

  // Orden cronológico por la fecha más temprana del lote (fechas ISO →
  // localeCompare basta). Sort estable: empates conservan orden de aparición.
  const batchIds = [...byBatch.entries()]
    .sort(([, a], [, b]) => a.earliest.localeCompare(b.earliest))
    .map(([id]) => id);

  const proposalCountInBatches = [...byBatch.values()].reduce(
    (sum, e) => sum + e.count,
    0,
  );

  return {
    batchIds,
    batchCount: batchIds.length,
    proposalCountInBatches,
    unbatchedCount,
    totalPending: proposalCountInBatches + unbatchedCount,
  };
}

/* -------------------------------------------------------------------------- */
/* Bucle de aceptación — secuencial, continue-on-error                        */
/* -------------------------------------------------------------------------- */

/**
 * Mensaje EXACTO con el que acceptProposalBatch señala un lote que ya no
 * tiene propuestas pendientes (p.ej. aceptado en otra pestaña durante el
 * barrido). Vive aquí — y no en proposals-actions.ts — porque un fichero
 * "use server" solo puede exportar funciones async; la action lo importa para
 * que el literal no pueda divergir del clasificador de abajo.
 */
export const EMPTY_BATCH_ERROR = "Batch sin propuestas pendientes.";

/** Forma mínima del resultado por lote que necesita el bucle — compatible
 * estructuralmente con ProposalActionResult<AcceptBatchData> de
 * proposals-actions.ts sin importar de un módulo "use server". */
export type PlanBatchAcceptResult =
  | { ok: true; data: { accepted_count: number } }
  | { ok: false; error: string };

export type BatchAcceptStatus = "accepted" | "empty" | "error";

export interface BatchAcceptOutcome {
  batchId: string;
  status: BatchAcceptStatus;
  /** Propuestas aceptadas en este lote (0 salvo en status="accepted"). */
  acceptedCount: number;
  error?: string;
}

export interface AcceptBatchesSummary {
  /** Total de propuestas aceptadas en todo el barrido. */
  acceptedProposals: number;
  /** Lotes con al menos una propuesta aceptada. */
  acceptedBatches: number;
  /** Lotes que ya no tenían pendientes (decididos en otra pestaña) — NO son
   * fallos: el lote quedó igualmente resuelto. */
  emptyBatches: number;
  /** Lotes que fallaron de verdad (error de RPC/red) — reintenta por semana. */
  failedBatches: number;
  /** Lotes que ya no tienen pendientes (aceptados + vacíos) — el panel los
   * oculta; los fallidos se quedan visibles para reintentar. */
  processedBatchIds: string[];
  outcomes: BatchAcceptOutcome[];
}

/**
 * Orquesta el bucle SECUENCIAL (nunca Promise.all: cada lote es una RPC
 * transaccional y se procesa de uno en uno) sobre `batchIds`, con
 * CONTINUE-ON-ERROR: si un lote falla (`ok:false` o excepción), se registra
 * el fallo y el bucle sigue con el siguiente en vez de abortar el barrido.
 *
 * `acceptOne` es inyectable (la server action pasa acceptProposalBatch) para
 * poder testear la agregación pura con dobles de éxito/fallo/excepción, igual
 * que generateMesoWeeksSequentially testea con dobles de requestGenerateWeek.
 */
export async function acceptBatchesSequentially(
  batchIds: string[],
  acceptOne: (batchId: string) => Promise<PlanBatchAcceptResult>,
): Promise<AcceptBatchesSummary> {
  const outcomes: BatchAcceptOutcome[] = [];

  for (const batchId of batchIds) {
    let outcome: BatchAcceptOutcome;
    try {
      const result = await acceptOne(batchId);
      if (result.ok) {
        outcome = {
          batchId,
          status: "accepted",
          acceptedCount: result.data.accepted_count,
        };
      } else if (result.error === EMPTY_BATCH_ERROR) {
        // Lote sin pendientes (carrera con otra pestaña): procesado, no fallo.
        outcome = { batchId, status: "empty", acceptedCount: 0 };
      } else {
        outcome = {
          batchId,
          status: "error",
          acceptedCount: 0,
          error: result.error,
        };
      }
    } catch (err) {
      // Cinturón y tirantes: una excepción en un lote jamás aborta el resto.
      outcome = {
        batchId,
        status: "error",
        acceptedCount: 0,
        error: err instanceof Error ? err.message : "Error desconocido.",
      };
    }
    outcomes.push(outcome);
  }

  return {
    acceptedProposals: outcomes.reduce((sum, o) => sum + o.acceptedCount, 0),
    acceptedBatches: outcomes.filter((o) => o.status === "accepted").length,
    emptyBatches: outcomes.filter((o) => o.status === "empty").length,
    failedBatches: outcomes.filter((o) => o.status === "error").length,
    processedBatchIds: outcomes
      .filter((o) => o.status !== "error")
      .map((o) => o.batchId),
    outcomes,
  };
}
