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

/**
 * El mismo peldaño pero SIN ninguna etiqueta de zona: es la forma que tiene
 * un peldaño cuyo texto se fue a las notas (`8x100/10" 3Z1-1EST`) o cuya zona
 * él escribió una sola vez en la cabecera de la celda. Solo se mide si la
 * medida hereda la zona de la CELDA — ver `canInheritZone` en hardness.ts.
 */
function repeatStructureMuda(reps: number, workS: number, restS: number): WorkoutStructure {
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps,
        children: [
          { type: "interval", duration_s: workS },
          { type: "rest", duration_s: restS },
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
  /** Zona de la CELDA (`workout_blocks.zones.code`). `null` = la celda no la tiene. */
  cellZone?: string | null;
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
      // La zona de la celda, que alimenta la medida de cada peldaño.
      base.select = () => {
        const chain = {
          eq() {
            return chain;
          },
          maybeSingle() {
            return Promise.resolve({
              data:
                opts.cellZone === undefined || opts.cellZone === null
                  ? { zones: null }
                  : { zones: { code: opts.cellZone } },
              error: null,
            });
          },
        };
        return chain;
      };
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

  it("los peldaños de texto mudo se miden heredando la ZONA DE LA CELDA", async () => {
    const peldanos = [
      { structure: repeatStructureMuda(8, 180, 120) },
      { structure: repeatStructureMuda(8, 180, 30) },
    ];
    const fake = buildFake({ peldanos, cellZone: "Z4" });
    await syncBlockLadderMechanic(fake.client as unknown as Db, 42);
    expect(fake.updates).toHaveLength(1);
    expect(fake.updates[0]!.progression_mechanic).toBe("densidad");
    expect(fake.updates[0]!.hardness_span).toBeGreaterThan(0);
  });

  it("sin zona en la celda no hay herencia: los mismos peldaños mudos no se miden", async () => {
    // No es un fallo: es la regla dura de `canInheritZone` — sin zona
    // declarada NO se hereda nada, porque heredar la zona "inferida" de un
    // texto mudo sería fabricar medida de la nada.
    const peldanos = [
      { structure: repeatStructureMuda(8, 180, 120) },
      { structure: repeatStructureMuda(8, 180, 30) },
    ];
    const fake = buildFake({ peldanos, cellZone: null });
    await syncBlockLadderMechanic(fake.client as unknown as Db, 42);
    expect(fake.updates[0]).toEqual({ progression_mechanic: null, hardness_span: null });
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
