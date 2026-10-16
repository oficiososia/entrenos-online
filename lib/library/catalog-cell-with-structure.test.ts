/**
 * Tests para upsertCellWithStructureCore en lib/library/catalog-cell-core.ts
 *
 * Cubre la ruta de "guardar una pieza generada por el copiloto":
 * - Calcula el SIGUIENTE variation_index libre (max+1) en vez de pisar el
 *   canónico (variation_index=1).
 * - INSERTA la structure DADA tal cual (no re-parsea), preservando metadatos.
 * - Si el block aún no tiene variaciones, arranca en variation_index=1.
 *
 * Fake Supabase chainable, al estilo de los de la propagación de familia (retirada el 16-oct) /
 * catalog-cell-core-locks.test.ts.
 */

import { describe, it, expect } from "vitest";
import { upsertCellWithStructureCore } from "@/lib/library/catalog-cell-core";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                     */
/* -------------------------------------------------------------------------- */

const COORD = {
  discipline_code: "natacion" as const,
  zone_code: "Z3",
  objective_code: "desarrollo_generico",
  level_n: 7,
};

// Estructura mínima válida con un metadato (equipment) que se debe preservar.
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

/* -------------------------------------------------------------------------- */
/* Fake Supabase builder                                                        */
/* -------------------------------------------------------------------------- */

interface FakeOpts {
  /** variation_index máximo ya existente para el block (null = ninguno). */
  existingMaxVariation: number | null;
}

function buildFake(opts: FakeOpts) {
  const inserted: Array<Record<string, unknown>> = [];

  function from(table: string) {
    // disciplines / zones / objectives / athlete_levels → resolveCellIds.
    if (
      table === "disciplines" ||
      table === "zones" ||
      table === "objectives" ||
      table === "athlete_levels"
    ) {
      const id =
        table === "disciplines"
          ? 1
          : table === "zones"
            ? 3
            : table === "objectives"
              ? 2
              : 7;
      const chain = {
        select() {
          return chain;
        },
        eq() {
          return chain;
        },
        single() {
          return Promise.resolve({ data: { id }, error: null });
        },
        maybeSingle() {
          return Promise.resolve({ data: { id }, error: null });
        },
      };
      return chain;
    }

    if (table === "workout_blocks") {
      // `select().eq()…maybeSingle()` = `findBlockIdByCoord`, el pre-chequeo de
      // "guardar no destruye" (lib/workouts/structure-loss.ts). Devuelve null:
      // la coordenada está libre, así que no hay nada que se pueda perder y el
      // guardarraíl no se mete.
      const selectChain = {
        // `delBloque`: el primer bloque del nivel (order + limit).
        order() {
          return selectChain;
        },
        limit() {
          return selectChain;
        },
        eq() {
          return selectChain;
        },
        maybeSingle() {
          return Promise.resolve({ data: null, error: null });
        },
      };
      return {
        select() {
          return selectChain;
        },
        // La coordenada está libre: la cabecera se CREA (con dueño).
        insert() {
          return {
            select() {
              return Promise.resolve({ data: [{ id: 555 }], error: null });
            },
          };
        },
      };
    }

    if (table === "workouts") {
      return {
        // Lectura del max variation_index.
        select() {
          const chain = {
            eq() {
              return chain;
            },
            // Pass-through: el max variation_index ignora las colgadas
            // (`.not("variation_index","is",null)`).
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
          // insertNextVariation encadena .select("id").single() para devolver el id.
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
      };
    }

    throw new Error(`tabla inesperada: ${table}`);
  }

  return { client: { from }, inserted };
}

type Db = Parameters<typeof upsertCellWithStructureCore>[0];

/* -------------------------------------------------------------------------- */
/* Tests                                                                        */
/* -------------------------------------------------------------------------- */

describe("upsertCellWithStructureCore", () => {
  it("inserta variation_index=1 cuando el block no tiene variaciones", async () => {
    const fake = buildFake({ existingMaxVariation: null });
    const res = await upsertCellWithStructureCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      "8x100Z3",
      STRUCTURE,
      "parsed",
      "coach_approved",
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.block_id).toBe(555);
      expect(res.data.variation_index).toBe(1);
    }
    expect(fake.inserted).toHaveLength(1);
    expect(fake.inserted[0].variation_index).toBe(1);
  });

  it("calcula el siguiente variation_index libre (max+1) sin pisar el canónico", async () => {
    const fake = buildFake({ existingMaxVariation: 3 });
    const res = await upsertCellWithStructureCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      "8x100Z3",
      STRUCTURE,
      "parsed",
      "coach_approved",
    );

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.variation_index).toBe(4);
    expect(fake.inserted[0].variation_index).toBe(4);
  });

  it("no duplica: si ese entreno ya es un peldaño del nivel, se niega y no inserta", async () => {
    const fake = buildFake({ existingMaxVariation: 3 });
    const res = await upsertCellWithStructureCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      "2x25 Z1",
      STRUCTURE,
      "parsed",
      "machine_generated",
    );
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toMatch(/#2/);
    expect(fake.inserted).toHaveLength(0);
  });

  it("preserva la estructura DADA en el insert (no re-parsea)", async () => {
    const fake = buildFake({ existingMaxVariation: 1 });
    await upsertCellWithStructureCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      "8x100Z3",
      STRUCTURE,
      "parsed",
      "coach_approved",
    );

    // La structure escrita es exactamente la pasada (mismo objeto), conservando
    // el metadato `equipment` que un re-parseo del texto habría perdido.
    expect(fake.inserted[0].structure).toBe(STRUCTURE);
    expect(fake.inserted[0].structure_status).toBe("parsed");
    expect(fake.inserted[0].description).toBe("8x100Z3");
    expect(fake.inserted[0].block_id).toBe(555);
  });
});
