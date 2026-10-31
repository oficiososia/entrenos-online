/**
 * DE QUIÉN ES LO QUE SE GUARDA — los escritores que guardaban `coach_approved`
 * (que desde el 15-oct cuenta como SUYO) y no son una derivada de la rejilla.
 * Su regla: «los creados por el entrenador son los 10; el resto son
 * variaciones hechas con IA». Lo de la IA que él acepta es `machine_generated`;
 * su texto de TrainingPeaks, `coach_imported`.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));

const setLadderCore = vi.fn();
const upsertCellWithStructureCore = vi.fn();
vi.mock("@/lib/library/catalog-cell-core", async (original) => ({
  ...(await original<typeof import("@/lib/library/catalog-cell-core")>()),
  setLadderCore: (...a: unknown[]) => setLadderCore(...a),
  upsertCellWithStructureCore: (...a: unknown[]) => upsertCellWithStructureCore(...a),
}));

import { saveApprovedCells } from "./import-tp-actions";
import { saveSwimBlockToCatalog } from "./swim-catalog-actions";

beforeEach(() => {
  vi.clearAllMocks();
  setLadderCore.mockResolvedValue({ ok: true, data: { block_id: 1, count: 2, duplicados: [] } });
  upsertCellWithStructureCore.mockResolvedValue({ ok: true, data: { block_id: 1, workout_id: 2, variation_index: 3 } });
});

describe("la importación de TrainingPeaks que autocompleta (saveApprovedCells)", () => {
  it("lo que rellenó la máquina es de máquina; su texto de TP, suyo (coach_imported) — nunca coach_approved", async () => {
    const r = await saveApprovedCells({
      discipline_code: "natacion",
      zone_code: "Z4",
      objective_code: "desarrollo_habilidad",
      cells: [
        { level: 5, variation: 1, text: "8x100Z4", ancla: true },
        { level: 5, variation: 2, text: "9x100Z4" },
      ],
    });
    expect(r.ok).toBe(true);
    const peldanos = setLadderCore.mock.calls[0]![3] as Array<{ peldano: number; source: string }>;
    expect(peldanos.find((p) => p.peldano === 1)!.source).toBe("coach_imported");
    expect(peldanos.find((p) => p.peldano === 2)!.source).toBe("machine_generated");
    expect(setLadderCore.mock.calls[0]![4]).not.toBe("coach_approved");
  });

  it("los duplicados se saltan y se cuentan; la importación no falla entera", async () => {
    setLadderCore.mockResolvedValue({ ok: true, data: { block_id: 1, count: 0, duplicados: [2] } });
    const r = await saveApprovedCells({
      discipline_code: "natacion",
      zone_code: "Z4",
      objective_code: "desarrollo_habilidad",
      cells: [{ level: 5, variation: 2, text: "9x100Z4" }],
    });
    expect(r).toMatchObject({ ok: true, data: { written: 0, duplicados: 1 } });
  });
});

describe("la pieza del copiloto de natación (saveSwimBlockToCatalog)", () => {
  it("se guarda como machine_generated, no coach_approved", async () => {
    const r = await saveSwimBlockToCatalog({
      zone_code: "Z4",
      objective_code: "desarrollo_habilidad",
      level_n: 5,
      description: "8x100Z4",
      structure: { version: 1, steps: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }] },
    });
    expect(r.ok).toBe(true);
    expect(upsertCellWithStructureCore.mock.calls[0]![6]).toBe("machine_generated");
  });
});
