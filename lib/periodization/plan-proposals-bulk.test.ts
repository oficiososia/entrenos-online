/**
 * Tests de la lógica agregadora de "Aceptar/Rechazar todo el plan"
 * (plan-proposals-bulk.ts):
 *
 *  1. summarizePendingPlanProposals — agrupación por batch_id, conteos
 *     (en-lote / sin-lote / total) y ORDEN de lotes por la scheduled_date más
 *     temprana de cada uno (misma regla que los grupos del panel).
 *  2. acceptBatchesSequentially — bucle secuencial (nunca concurrente),
 *     continue-on-error ante ok:false y ante excepción, clasificación de
 *     lotes vacíos (EMPTY_BATCH_ERROR) como procesados-no-fallidos, y
 *     agregación de conteos. Mismo patrón de dobles inyectados que usa
 *     generate-meso-weeks-button.test.tsx con generateMesoWeeksSequentially.
 */

import { describe, it, expect, vi } from "vitest";

import {
  summarizePendingPlanProposals,
  acceptBatchesSequentially,
  EMPTY_BATCH_ERROR,
  type PendingProposalLite,
} from "./plan-proposals-bulk";

/** Atajo de fixture. */
function p(
  id: string,
  batchId: string | null,
  scheduledDate: string,
): PendingProposalLite {
  return { id, batch_id: batchId, scheduled_date: scheduledDate };
}

/* -------------------------------------------------------------------------- */
/* summarizePendingPlanProposals                                              */
/* -------------------------------------------------------------------------- */

describe("summarizePendingPlanProposals", () => {
  it("devuelve todo a cero para una lista vacía", () => {
    expect(summarizePendingPlanProposals([])).toEqual({
      batchIds: [],
      batchCount: 0,
      proposalCountInBatches: 0,
      unbatchedCount: 0,
      totalPending: 0,
    });
  });

  it("agrupa por batch_id y cuenta propuestas en-lote, sin-lote y total", () => {
    const summary = summarizePendingPlanProposals([
      p("p1", "batch-a", "2026-03-02"),
      p("p2", "batch-a", "2026-03-04"),
      p("p3", "batch-b", "2026-03-09"),
      p("p4", null, "2026-03-11"),
    ]);

    expect(summary.batchCount).toBe(2);
    expect(summary.proposalCountInBatches).toBe(3);
    expect(summary.unbatchedCount).toBe(1);
    expect(summary.totalPending).toBe(4);
  });

  it("ordena los lotes por su scheduled_date más temprana, no por orden de aparición", () => {
    // batch-b aparece después en la lista pero su lote empieza ANTES.
    const summary = summarizePendingPlanProposals([
      p("p1", "batch-a", "2026-03-09"),
      p("p2", "batch-b", "2026-03-02"),
      p("p3", "batch-a", "2026-03-10"),
    ]);

    expect(summary.batchIds).toEqual(["batch-b", "batch-a"]);
  });

  it("usa la fecha MÍNIMA del lote aunque la primera propuesta listada sea tardía", () => {
    // batch-a se lista primero con una fecha tardía; su mínima real (03-01)
    // sigue ganando a batch-b (03-05).
    const summary = summarizePendingPlanProposals([
      p("p1", "batch-a", "2026-03-20"),
      p("p2", "batch-b", "2026-03-05"),
      p("p3", "batch-a", "2026-03-01"),
    ]);

    expect(summary.batchIds).toEqual(["batch-a", "batch-b"]);
  });

  it("no repite batch_ids y no cuenta las sin-lote como lote", () => {
    const summary = summarizePendingPlanProposals([
      p("p1", "batch-a", "2026-03-02"),
      p("p2", "batch-a", "2026-03-03"),
      p("p3", null, "2026-03-01"),
      p("p4", null, "2026-03-02"),
    ]);

    expect(summary.batchIds).toEqual(["batch-a"]);
    expect(summary.batchCount).toBe(1);
    expect(summary.unbatchedCount).toBe(2);
  });
});

/* -------------------------------------------------------------------------- */
/* acceptBatchesSequentially                                                  */
/* -------------------------------------------------------------------------- */

describe("acceptBatchesSequentially", () => {
  it("no hace nada con una lista vacía", async () => {
    const acceptOne = vi.fn();
    const summary = await acceptBatchesSequentially([], acceptOne);

    expect(acceptOne).not.toHaveBeenCalled();
    expect(summary).toEqual({
      acceptedProposals: 0,
      acceptedBatches: 0,
      emptyBatches: 0,
      failedBatches: 0,
      processedBatchIds: [],
      outcomes: [],
    });
  });

  it("acepta lote a lote SECUENCIALMENTE — nunca más de uno en vuelo — y en orden", async () => {
    let concurrent = 0;
    let maxConcurrent = 0;
    const calls: string[] = [];
    const acceptOne = vi.fn(async (id: string) => {
      calls.push(id);
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await new Promise((r) => setTimeout(r, 5));
      concurrent -= 1;
      return { ok: true as const, data: { accepted_count: 2 } };
    });

    const summary = await acceptBatchesSequentially(["a", "b", "c"], acceptOne);

    expect(calls).toEqual(["a", "b", "c"]);
    expect(maxConcurrent).toBe(1);
    expect(summary.acceptedBatches).toBe(3);
    expect(summary.acceptedProposals).toBe(6);
    expect(summary.failedBatches).toBe(0);
    expect(summary.processedBatchIds).toEqual(["a", "b", "c"]);
  });

  it("continue-on-error: un lote con ok:false no aborta los siguientes y queda fuera de processedBatchIds", async () => {
    const acceptOne = vi.fn(async (id: string) =>
      id === "b"
        ? { ok: false as const, error: "boom" }
        : { ok: true as const, data: { accepted_count: 3 } },
    );

    const summary = await acceptBatchesSequentially(["a", "b", "c"], acceptOne);

    expect(acceptOne).toHaveBeenCalledTimes(3);
    expect(summary.acceptedProposals).toBe(6);
    expect(summary.acceptedBatches).toBe(2);
    expect(summary.failedBatches).toBe(1);
    // El fallido se queda visible para reintentar: no se marca como procesado.
    expect(summary.processedBatchIds).toEqual(["a", "c"]);
    const bOutcome = summary.outcomes.find((o) => o.batchId === "b");
    expect(bOutcome?.status).toBe("error");
    expect(bOutcome?.error).toBe("boom");
  });

  it("clasifica EMPTY_BATCH_ERROR como lote vacío (procesado), no como fallo", async () => {
    const acceptOne = vi.fn(async (id: string) =>
      id === "b"
        ? { ok: false as const, error: EMPTY_BATCH_ERROR }
        : { ok: true as const, data: { accepted_count: 1 } },
    );

    const summary = await acceptBatchesSequentially(["a", "b"], acceptOne);

    expect(summary.acceptedBatches).toBe(1);
    expect(summary.emptyBatches).toBe(1);
    expect(summary.failedBatches).toBe(0);
    // El vacío quedó igualmente resuelto (decidido en otra pestaña): se oculta.
    expect(summary.processedBatchIds).toEqual(["a", "b"]);
    expect(summary.outcomes.find((o) => o.batchId === "b")?.status).toBe(
      "empty",
    );
  });

  it("continue-on-error ante excepción: el lote que lanza cuenta como fallo y el bucle sigue", async () => {
    const acceptOne = vi.fn(async (id: string) => {
      if (id === "b") throw new Error("network dead");
      return { ok: true as const, data: { accepted_count: 4 } };
    });

    const summary = await acceptBatchesSequentially(["a", "b", "c"], acceptOne);

    expect(acceptOne).toHaveBeenCalledTimes(3);
    expect(summary.acceptedProposals).toBe(8);
    expect(summary.failedBatches).toBe(1);
    expect(summary.outcomes.find((o) => o.batchId === "b")?.error).toBe(
      "network dead",
    );
    expect(summary.processedBatchIds).toEqual(["a", "c"]);
  });
});
