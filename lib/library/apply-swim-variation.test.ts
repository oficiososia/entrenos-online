/**
 * Tests para applySwimVariationCore en lib/library/catalog-cell-core.ts
 *
 * Cubre la ruta REFERENCIA→MODIFICACIÓN ("aplicar una variación de un entreno
 * referenciado"):
 * - mode="variation": resuelve el block del entreno de origen e INSERTA una
 *   variación NUEVA (max+1) ligada al original (parent_workout_id + source).
 *   No pisa el original.
 * - mode="replace": UPDATE del propio entreno de origen (structure +
 *   description + structure_status='manual'); no toca variation_index ni block.
 *
 * Fake Supabase chainable, al estilo de catalog-cell-with-structure.test.ts.
 */

import { describe, it, expect } from "vitest";
import { applySwimVariationCore } from "@/lib/library/catalog-cell-core";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const STRUCTURE: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "interval",
      reps: 8,
      distance_m: 100,
      target: { zone: "Z3" },
      equipment: ["palas"],
    },
  ],
} as unknown as WorkoutStructure;

interface FakeOpts {
  /** Entreno de origen encontrado (null = no existe). */
  target: { id: number; block_id: number } | null;
  /** variation_index máximo ya existente en el block del origen. */
  existingMaxVariation: number | null;
}

function buildFake(opts: FakeOpts) {
  const inserted: Array<Record<string, unknown>> = [];
  const updated: Array<{ payload: Record<string, unknown>; id: unknown }> = [];

  function from(table: string) {
    // Zona de la CELDA del block de origen (herencia P0-5, ver
    // fetchCellZoneOfBlock en catalog-cell-core.ts): la medida se calcula con
    // ella. Con la estructura ya etiquetada Z3, heredar Z3 no cambia nada.
    if (table === "workout_blocks") {
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle() {
                  return Promise.resolve({ data: { zones: { code: "Z3" } }, error: null });
                },
              };
            },
          };
        },
      };
    }
    if (table !== "workouts") throw new Error(`tabla inesperada: ${table}`);

    return {
      // Lectura del entreno de origen (id, block_id) y del max variation_index.
      select(cols: string) {
        const isTargetLookup = cols.includes("block_id");
        const chain = {
          eq() {
            return chain;
          },
          // Pass-through: el max variation_index se calcula sobre la ESPINA
          // (`.not("variation_index","is",null)` — las colgadas no cuentan).
          not() {
            return chain;
          },
          order() {
            return chain;
          },
          limit() {
            return chain;
          },
          maybeSingle() {
            if (isTargetLookup) {
              return Promise.resolve({ data: opts.target, error: null });
            }
            return Promise.resolve({
              data:
                opts.existingMaxVariation == null
                  ? null
                  : { variation_index: opts.existingMaxVariation },
              error: null,
            });
          },
          // La espina entera (`espinaDelBloque`): de ella salen el max y el duplicado.
          then(ok: (v: unknown) => unknown) {
            const filas = Array.from({ length: opts.existingMaxVariation ?? 0 }, (_, i) => ({
              id: 100 + i,
              variation_index: i + 1,
              description: `${i + 1}x25Z1`,
            }));
            return Promise.resolve({ data: filas, error: null }).then(ok);
          },
        };
        return chain;
      },
      insert(data: Record<string, unknown>) {
        inserted.push(data);
        return {
          select() {
            return {
              single() {
                return Promise.resolve({ data: { id: 9001 }, error: null });
              },
            };
          },
        };
      },
      update(payload: Record<string, unknown>) {
        return {
          eq(_col: string, id: unknown) {
            updated.push({ payload, id });
            return Promise.resolve({ error: null });
          },
        };
      },
    };
  }

  return { client: { from }, inserted, updated };
}

type Db = Parameters<typeof applySwimVariationCore>[0];

describe("applySwimVariationCore", () => {
  it("mode=variation: inserta una variación nueva ligada al original", async () => {
    const fake = buildFake({
      target: { id: 42, block_id: 555 },
      existingMaxVariation: 3,
    });
    const res = await applySwimVariationCore(
      fake.client as unknown as Db,
      42,
      "variation",
      "8x100Z3",
      STRUCTURE,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.workout_id).toBe(9001);
      expect(res.data.block_id).toBe(555);
      expect(res.data.mode).toBe("variation");
    }
    expect(fake.updated).toHaveLength(0);
    expect(fake.inserted).toHaveLength(1);
    const ins = fake.inserted[0];
    expect(ins.block_id).toBe(555);
    expect(ins.variation_index).toBe(4); // max+1, no pisa el canónico
    expect(ins.parent_workout_id).toBe(42); // ligado al original
    // Contenido del copiloto: de máquina aunque él pulse aplicar (su regla del
    // 15-oct; `coach_approved` contaría como suyo).
    expect(ins.source).toBe("machine_generated");
    expect(ins.structure_status).toBe("manual");
    expect(ins.structure).toBe(STRUCTURE); // sin re-parsear
    expect(ins.description).toBe("8x100Z3");
  });

  it("mode=variation: arranca en variation_index=1 si el block no tiene variaciones", async () => {
    const fake = buildFake({
      target: { id: 42, block_id: 555 },
      existingMaxVariation: null,
    });
    const res = await applySwimVariationCore(
      fake.client as unknown as Db,
      42,
      "variation",
      "8x100Z3",
      STRUCTURE,
    );
    expect(res.ok).toBe(true);
    expect(fake.inserted[0].variation_index).toBe(1);
  });

  it("mode=replace: pisa el entreno de origen sin insertar ni tocar block", async () => {
    const fake = buildFake({
      target: { id: 42, block_id: 555 },
      existingMaxVariation: 3,
    });
    const res = await applySwimVariationCore(
      fake.client as unknown as Db,
      42,
      "replace",
      "8x100Z3",
      STRUCTURE,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.workout_id).toBe(42); // el mismo target
      expect(res.data.block_id).toBe(555);
      expect(res.data.mode).toBe("replace");
    }
    expect(fake.inserted).toHaveLength(0);
    expect(fake.updated).toHaveLength(1);
    const upd = fake.updated[0];
    expect(upd.id).toBe(42);
    expect(upd.payload.structure).toBe(STRUCTURE);
    expect(upd.payload.structure_status).toBe("manual");
    // Pisar con la variación del copiloto la deja de máquina (no hereda «suyo»).
    expect(upd.payload.source).toBe("machine_generated");
    expect(upd.payload.description).toBe("8x100Z3");
    // No toca variation_index ni block_id.
    expect(upd.payload).not.toHaveProperty("variation_index");
    expect(upd.payload).not.toHaveProperty("block_id");
  });

  it("falla si el entreno de origen no existe", async () => {
    const fake = buildFake({ target: null, existingMaxVariation: null });
    const res = await applySwimVariationCore(
      fake.client as unknown as Db,
      999,
      "variation",
      "8x100Z3",
      STRUCTURE,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/no existe/i);
  });
});
