/**
 * Tests para `createBlockFromSegment` (server action — Phase 3).
 *
 * Mockeamos:
 *  - `requireUser` → siempre devuelve user-123
 *  - `createClient` (supabase server) → fake fluent client parametrizable
 *  - `next/cache` → no-op
 *
 * Casos cubiertos:
 *  - workout kind → clona descripción del workout + inserta workout_blocks + workouts
 *  - free_text kind (parseable) → structure_status='parsed'
 *  - free_text kind (no parseable) → structure_status='unparsed', no structure
 *  - workout_blocks.owner_user_id = auth.uid()
 *  - metadatos explícitos (discipline_id, zone_id, objective_id, level_id)
 *  - workout no encontrado → error legible
 *  - input zod inválido (nombre vacío, ids faltantes) → error legible
 *  - rollback: si insert workouts falla → borra el bloque creado
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

// Fixture global, mutado por cada test.
let supabaseFixture: SupabaseFixture = emptyFixture();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(supabaseFixture)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (after vi.mock calls)                                      */
/* -------------------------------------------------------------------------- */

import {
  createBlockFromSegment,
  type SaveBlockFromSegmentInput,
} from "./save-block-actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

interface InsertCall {
  table: string;
  values: unknown;
}

interface SupabaseFixture {
  workouts: Array<{
    id: number;
    description: string;
    structure: unknown;
    structure_status: string | null;
    block_id: number;
    workout_blocks: {
      target_duration_seconds: number | null;
      target_volume_meters: number | null;
    };
  }>;
  nextBlockId: number;
  inserts: InsertCall[];
  deletes: Array<{ table: string; col: string; val: unknown }>;
  /** If true, the workouts INSERT will fail (to test rollback). */
  failWorkoutsInsert: boolean;
}

function emptyFixture(): SupabaseFixture {
  return {
    workouts: [
      {
        id: 42,
        description: "4x2500Z4",
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 4,
              children: [
                { type: "interval", distance_m: 2500, target: { zone: "Z4" } },
              ],
            },
          ],
        },
        structure_status: "parsed",
        block_id: 10,
        workout_blocks: {
          target_duration_seconds: 3600,
          target_volume_meters: 10000,
        },
      },
      {
        id: 99,
        description: "Texto libre sin estructura",
        structure: null,
        structure_status: "unparsed",
        block_id: 11,
        workout_blocks: {
          target_duration_seconds: null,
          target_volume_meters: null,
        },
      },
    ],
    nextBlockId: 5000,
    inserts: [],
    deletes: [],
    failWorkoutsInsert: false,
  };
}

interface QueryFilter {
  col: string;
  val: unknown;
}

function makeSupabase(fx: SupabaseFixture) {
  function builder(table: string) {
    const filters: QueryFilter[] = [];
    let pendingInsert: unknown = null;
    let isDelete = false;
    let selectCols = "";

    const exec = async () => {
      // INSERT path
      if (pendingInsert !== null) {
        if (table === "workout_blocks") {
          fx.inserts.push({ table, values: pendingInsert });
          const id = fx.nextBlockId++;
          return { data: { id }, error: null };
        }
        if (table === "workouts") {
          if (fx.failWorkoutsInsert) {
            return { data: null, error: { message: "DB error on workouts" } };
          }
          fx.inserts.push({ table, values: pendingInsert });
          return { data: null, error: null };
        }
        fx.inserts.push({ table, values: pendingInsert });
        return { data: null, error: null };
      }

      // DELETE path
      if (isDelete) {
        for (const f of filters) {
          fx.deletes.push({ table, col: f.col, val: f.val });
        }
        return { data: null, error: null };
      }

      // SELECT path — workouts table join
      if (table === "workouts") {
        let rows = [...fx.workouts] as unknown as Record<string, unknown>[];
        for (const f of filters) {
          rows = rows.filter((r) => r[f.col] === f.val);
        }
        return { data: rows, error: null };
      }

      // SELECT path — zona de la CELDA para la medida (herencia P0-5): la
      // action busca zones.code antes de computar el patch de dureza.
      if (table === "zones") {
        return { data: [{ code: "Z4" }], error: null };
      }

      void selectCols;
      return { data: [], error: null };
    };

    const api = {
      select(cols: string) {
        selectCols = cols;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      insert(values: unknown) {
        pendingInsert = values;
        return api;
      },
      delete() {
        isDelete = true;
        return api;
      },
      async single() {
        const r = await exec();
        if (Array.isArray(r.data)) {
          const row = r.data[0] ?? null;
          return {
            data: row,
            error: row ? null : { message: "no rows" },
          };
        }
        return r;
      },
      async maybeSingle() {
        const r = await exec();
        if (Array.isArray(r.data)) {
          return { data: r.data[0] ?? null, error: null };
        }
        return r;
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return Promise.resolve(exec()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from: (table: string) => builder(table) };
}

/* -------------------------------------------------------------------------- */
/* Fixtures de input                                                            */
/* -------------------------------------------------------------------------- */

function workoutSegmentInput(): SaveBlockFromSegmentInput {
  return {
    name: "Mi bloque Z4 natación",
    discipline_id: 1,
    zone_id: 10,
    objective_id: 5,
    level_id: 7,
    content: {
      kind: "workout",
      workout_id: 42,
    },
  };
}

function freeTextSegmentInput(description = "4x2500Z4"): SaveBlockFromSegmentInput {
  return {
    name: "Bloque texto libre",
    discipline_id: 1,
    zone_id: 10,
    objective_id: 5,
    level_id: 7,
    content: {
      kind: "free_text",
      description,
      discipline_code: "natacion",
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  supabaseFixture = emptyFixture();
});

describe("createBlockFromSegment — workout kind", () => {
  it("inserta en workout_blocks con los metadatos explícitos", async () => {
    const result = await createBlockFromSegment(workoutSegmentInput());
    expect(result.ok).toBe(true);

    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    expect(blockInsert).toBeDefined();
    const v = blockInsert!.values as Record<string, unknown>;
    expect(v.discipline_id).toBe(1);
    expect(v.zone_id).toBe(10);
    expect(v.objective_id).toBe(5);
    expect(v.level_id).toBe(7);
    expect(v.owner_user_id).toBe("user-123");
  });

  it("inserta un workout (variación base, variation_index=1) con la descripción del original", async () => {
    await createBlockFromSegment(workoutSegmentInput());
    const workoutInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workouts",
    );
    expect(workoutInsert).toBeDefined();
    const v = workoutInsert!.values as Record<string, unknown>;
    expect(v.variation_index).toBe(1);
    expect(v.description).toBe("4x2500Z4");
    expect(v.block_id).toBe(5000); // nextBlockId antes del incremento
  });

  it("devuelve block_id del bloque creado", async () => {
    const result = await createBlockFromSegment(workoutSegmentInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data?.block_id).toBe(5000);
  });

  it("copia target_duration_seconds/target_volume_meters del workout original si la estructura da 0", async () => {
    // Usamos workout sin estructura
    const input = {
      ...workoutSegmentInput(),
      content: { kind: "workout" as const, workout_id: 99 },
    };
    await createBlockFromSegment(input);
    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    const v = blockInsert!.values as Record<string, unknown>;
    // workout 99 no tiene estructura → usa targets del bloque original
    expect(v.target_duration_seconds).toBeNull();
    expect(v.target_volume_meters).toBeNull();
  });

  it("error si el workout no existe", async () => {
    const input = {
      ...workoutSegmentInput(),
      content: { kind: "workout" as const, workout_id: 9999 },
    };
    const result = await createBlockFromSegment(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeTruthy();
  });
});

describe("createBlockFromSegment — free_text kind", () => {
  it("parsea texto estructurado → structure_status='parsed' en workouts, structure en workout_blocks", async () => {
    // "4x2500Z4" debería parsear limpio en natación
    const result = await createBlockFromSegment(freeTextSegmentInput("4x2500Z4"));
    expect(result.ok).toBe(true);

    // structure_status va en workouts (para tracking de parseo)
    const workoutInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workouts",
    );
    expect(workoutInsert).toBeDefined();
    const wv = workoutInsert!.values as Record<string, unknown>;
    expect(wv.structure_status).toBe("parsed");
    // structure NO va en workouts — fuente de verdad es workout_blocks
    expect(wv.structure).toBeUndefined();

    // structure va en workout_blocks (fuente de verdad canónica)
    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    expect(blockInsert).toBeDefined();
    const bv = blockInsert!.values as Record<string, unknown>;
    expect(bv.structure).not.toBeNull();
  });

  it("texto libre no parseable → structure_status='unparsed' en workouts, structure=null en workout_blocks", async () => {
    const result = await createBlockFromSegment(
      freeTextSegmentInput("Calentamiento progresivo suave 20 minutos"),
    );
    expect(result.ok).toBe(true);

    // structure_status va en workouts
    const workoutInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workouts",
    );
    expect(workoutInsert).toBeDefined();
    const wv = workoutInsert!.values as Record<string, unknown>;
    expect(wv.structure_status).toBe("unparsed");
    // structure NO va en workouts
    expect(wv.structure).toBeUndefined();

    // workout_blocks también tiene structure=null cuando no parsea
    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    expect(blockInsert).toBeDefined();
    const bv = blockInsert!.values as Record<string, unknown>;
    expect(bv.structure).toBeNull();
  });

  it("inserta workout_blocks con los metadatos correctos", async () => {
    await createBlockFromSegment(freeTextSegmentInput());
    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    expect(blockInsert).toBeDefined();
    const v = blockInsert!.values as Record<string, unknown>;
    expect(v.discipline_id).toBe(1);
    expect(v.zone_id).toBe(10);
    expect(v.objective_id).toBe(5);
    expect(v.level_id).toBe(7);
    expect(v.owner_user_id).toBe("user-123");
  });
});

describe("createBlockFromSegment — rollback", () => {
  it("si el insert de workouts falla → borra el workout_blocks creado (best-effort rollback)", async () => {
    supabaseFixture.failWorkoutsInsert = true;
    const result = await createBlockFromSegment(workoutSegmentInput());
    expect(result.ok).toBe(false);

    // Debe haber un delete sobre workout_blocks con el id creado
    const deleteCall = supabaseFixture.deletes.find(
      (d) => d.table === "workout_blocks",
    );
    expect(deleteCall).toBeDefined();
    expect(deleteCall?.col).toBe("id");
    expect(deleteCall?.val).toBe(5000);
  });
});

describe("createBlockFromSegment — deriveTargets correctness (distance-based)", () => {
  /**
   * Prueba la regla central: en workouts por distancia (natación, carrera por
   * metros), total_duration_s solo captura los descansos y no debe usarse como
   * target_duration_seconds. Solo target_volume_meters debe llenarse.
   *
   * Usamos una estructura por distancia explícita (8 series de 50 m + 30 s
   * descanso) como fixture del workout de origen. summarizeWorkload devuelve:
   *   total_distance_m = 400  (8 × 50 m)
   *   total_duration_s = 240  (8 × 30 s — solo los descansos)
   *
   * Con la regla correcta:
   *   target_volume_meters    = 400  (redondeado)
   *   target_duration_seconds = null (hay distancia → no usamos la duración)
   */
  const DISTANCE_STRUCTURE = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 8,
        children: [
          { type: "interval", distance_m: 50, target: { zone: "Z6" } },
          { type: "rest", duration_s: 30 },
        ],
      },
    ],
  };

  it("workout-ref con estructura por distancia → volume_meters set, duration_seconds null", async () => {
    supabaseFixture.workouts.push({
      id: 200,
      description: "8x50/30\" Z6",
      structure: DISTANCE_STRUCTURE,
      structure_status: "parsed",
      block_id: 20,
      workout_blocks: {
        target_duration_seconds: 999, // valor incorrecto — NO debe copiarse
        target_volume_meters: null,
      },
    });

    const input: SaveBlockFromSegmentInput = {
      name: "Series cortas sprint natación",
      discipline_id: 1,
      zone_id: 10,
      objective_id: 5,
      level_id: 7,
      content: { kind: "workout", workout_id: 200 },
    };

    const result = await createBlockFromSegment(input);
    expect(result.ok).toBe(true);

    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    expect(blockInsert).toBeDefined();
    const v = blockInsert!.values as Record<string, unknown>;

    // volume_meters debe reflejar los 400 m reales (8 × 50)
    expect(v.target_volume_meters).toBe(400);
    // duration_seconds debe ser null — el total_duration_s (240 s) son solo descansos
    expect(v.target_duration_seconds).toBeNull();
  });

  it("free_text swim con estructura por distancia → volume_meters set, duration_seconds null", async () => {
    // "8x50/30\" Z6" parsea a estructura con distance_m:50, rest 30s en natación
    const input = freeTextSegmentInput('8x50/30" Z6');
    const result = await createBlockFromSegment(input);
    expect(result.ok).toBe(true);

    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    expect(blockInsert).toBeDefined();
    const v = blockInsert!.values as Record<string, unknown>;

    // La estructura tiene distancia → volume set, duration null
    expect(typeof v.target_volume_meters).toBe("number");
    expect((v.target_volume_meters as number)).toBeGreaterThan(0);
    expect(v.target_duration_seconds).toBeNull();
  });

  it("workout-ref con estructura puramente por tiempo → duration set, volume null", async () => {
    supabaseFixture.workouts.push({
      id: 300,
      description: "2x20' Z4",
      structure: {
        version: 1,
        steps: [
          {
            type: "repeat",
            reps: 2,
            children: [
              { type: "interval", duration_s: 1200, target: { zone: "Z4" } },
              { type: "rest", duration_s: 300 },
            ],
          },
        ],
      },
      structure_status: "parsed",
      block_id: 30,
      workout_blocks: {
        target_duration_seconds: null,
        target_volume_meters: null,
      },
    });

    const input: SaveBlockFromSegmentInput = {
      name: "Threshold ciclismo",
      discipline_id: 2,
      zone_id: 4,
      objective_id: 5,
      level_id: 7,
      content: { kind: "workout", workout_id: 300 },
    };

    const result = await createBlockFromSegment(input);
    expect(result.ok).toBe(true);

    const blockInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    );
    expect(blockInsert).toBeDefined();
    const v = blockInsert!.values as Record<string, unknown>;

    // Sin distancia → duration debe llenarse (2×20' + 2×5' = 3000 s)
    expect(v.target_duration_seconds).toBe(3000);
    expect(v.target_volume_meters).toBeNull();
  });
});

describe("createBlockFromSegment — input validation", () => {
  it("rechaza nombre vacío", async () => {
    const result = await createBlockFromSegment({
      ...workoutSegmentInput(),
      name: "   ",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeTruthy();
  });

  it("rechaza discipline_id inválido (0)", async () => {
    const result = await createBlockFromSegment({
      ...workoutSegmentInput(),
      discipline_id: 0,
    });
    expect(result.ok).toBe(false);
  });

  it("rechaza zone_id inválido (negativo)", async () => {
    const result = await createBlockFromSegment({
      ...workoutSegmentInput(),
      zone_id: -1,
    });
    expect(result.ok).toBe(false);
  });

  it("rechaza objective_id inválido (0)", async () => {
    const result = await createBlockFromSegment({
      ...workoutSegmentInput(),
      objective_id: 0,
    });
    expect(result.ok).toBe(false);
  });

  it("rechaza level_id inválido (0)", async () => {
    const result = await createBlockFromSegment({
      ...workoutSegmentInput(),
      level_id: 0,
    });
    expect(result.ok).toBe(false);
  });

  it("rechaza free_text con descripción vacía", async () => {
    const result = await createBlockFromSegment({
      ...freeTextSegmentInput(),
      content: {
        kind: "free_text",
        description: "   ",
        discipline_code: "natacion",
      },
    });
    expect(result.ok).toBe(false);
  });
});
