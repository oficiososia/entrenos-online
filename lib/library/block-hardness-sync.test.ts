/**
 * Tests para syncBlockLadderMechanic en lib/library/block-hardness-sync.ts
 *
 * Fake Supabase chainable, al estilo de catalog-cell-with-structure.test.ts /
 * apply-swim-variation.test.ts.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/** `Nx(trabajo en zona + descanso)` con Z1 de recuperación (corta la racha). */
function repeatStructure(reps: number, workS: number, restS: number): WorkoutStructure {
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps,
        children: [
          { type: "interval", duration_s: workS, target: { zone: "Z4" } },
          { type: "interval", duration_s: restS, target: { zone: "Z1" } },
        ],
      },
    ],
  } as WorkoutStructure;
}

interface FakeOpts {
  peldanos: Array<{ structure: unknown }> | null;
  selectError?: string | null;
  updateError?: string | null;
  /** Si true, .update no existe en absoluto (simula un fake incompleto/tabla no soportada). */
  updateMissing?: boolean;
}

function buildFake(opts: FakeOpts) {
  const updates: Array<Record<string, unknown>> = [];

  function from(table: string) {
    if (table === "workouts") {
      return {
        select() {
          const chain = {
            eq() {
              return chain;
            },
            // Pass-through: la mecánica del block se mide sobre la ESPINA
            // (variation_index IS NOT NULL) — las colgadas no la tiñen.
            not() {
              return chain;
            },
            order() {
              return Promise.resolve({
                data: opts.selectError ? null : opts.peldanos,
                error: opts.selectError ? { message: opts.selectError } : null,
              });
            },
          };
          return chain;
        },
      };
    }
    if (table === "workout_blocks") {
      const base: Record<string, unknown> = {};
      if (!opts.updateMissing) {
        base.update = (payload: Record<string, unknown>) => {
          updates.push(payload);
          return {
            eq() {
              return Promise.resolve({
                error: opts.updateError ? { message: opts.updateError } : null,
              });
            },
          };
        };
      }
      return base;
    }
    throw new Error(`tabla inesperada: ${table}`);
  }

  return { client: { from }, updates };
}

type Db = Parameters<typeof syncBlockLadderMechanic>[0];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("syncBlockLadderMechanic", () => {
  it("sin peldaños → progression_mechanic y hardness_span quedan NULL", async () => {
    const fake = buildFake({ peldanos: [] });
    await syncBlockLadderMechanic(fake.client as unknown as Db, 42);
    expect(fake.updates).toHaveLength(1);
    expect(fake.updates[0]).toEqual({ progression_mechanic: null, hardness_span: null });
  });

  it("un solo peldaño medible → sigue en NULL (no hay recorrido con 1 punto)", async () => {
    const fake = buildFake({ peldanos: [{ structure: repeatStructure(8, 180, 60) }] });
    await syncBlockLadderMechanic(fake.client as unknown as Db, 42);
    expect(fake.updates[0]).toEqual({ progression_mechanic: null, hardness_span: null });
  });

  it("escalera de densidad real (2+ medibles) → escribe la mecánica y el span calculados", async () => {
    const fake = buildFake({
      peldanos: [
        { structure: repeatStructure(8, 180, 120) },
        { structure: repeatStructure(8, 180, 30) },
      ],
    });
    await syncBlockLadderMechanic(fake.client as unknown as Db, 42);
    expect(fake.updates).toHaveLength(1);
    expect(fake.updates[0]!.progression_mechanic).toBe("densidad");
    expect(fake.updates[0]!.hardness_span).toBeGreaterThan(0);
  });

  it("peldaños no medibles intercalados no rompen el cálculo (se filtran antes de medir)", async () => {
    const fake = buildFake({
      peldanos: [
        { structure: repeatStructure(8, 180, 120) },
        { structure: null },
        { structure: repeatStructure(8, 180, 30) },
      ],
    });
    await syncBlockLadderMechanic(fake.client as unknown as Db, 42);
    expect(fake.updates[0]!.progression_mechanic).toBe("densidad");
  });

  it("error leyendo los peldaños → NO intenta escribir, y no lanza", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = buildFake({ peldanos: null, selectError: "boom" });
    await expect(syncBlockLadderMechanic(fake.client as unknown as Db, 42)).resolves.toBeUndefined();
    expect(fake.updates).toHaveLength(0);
  });

  it("error al escribir el update → se registra pero no lanza", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = buildFake({ peldanos: [], updateError: "rls violation" });
    await expect(syncBlockLadderMechanic(fake.client as unknown as Db, 42)).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalled();
  });

  it("fallo inesperado (p.ej. .update no existe en un fake de test) → best-effort, no lanza", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = buildFake({ peldanos: [], updateMissing: true });
    await expect(syncBlockLadderMechanic(fake.client as unknown as Db, 42)).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalled();
  });
});
