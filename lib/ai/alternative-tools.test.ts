/**
 * Los dos verbos sobre entrenos concretos (lib/ai/alternative-tools.ts),
 * SIN LLM y SIN red: `findOrGenerateRung` se mockea (su pipeline
 * generar→medir→verificar ya tiene sus propios tests en rung-generator) y el
 * supabase es un fake que registra los INSERTs.
 *
 * Lo que se clava:
 *  1. La colgada se guarda con el modelo EXACTO de la migración
 *     20260804193000: variation_index NULL + parent_workout_id = semilla +
 *     source='llm_variation' + métricas medidas.
 *  2. DEGRADACIÓN SIN MIGRACIÓN: el candado NOT NULL (23502) no rompe el
 *     verbo — la propuesta viaja con persisted:false y un aviso legible.
 *  3. BUSCAR primero: si la celda ya tiene material que cumple, NO se
 *     inserta nada (y la semilla queda excluida de esa búsqueda).
 *  4. raise_workout_volume avisa "esto es Nx" cuando el volumen cuadra (±5%)
 *     con la celda hermana de otro nivel de la familia.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: null as any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  proposal: null as any,
  generateArgs: [] as unknown[],
  generateOpts: [] as unknown[],
}));

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}));

vi.mock("@/lib/logger", () => ({
  logEvent: vi.fn(),
}));

vi.mock("@/lib/ai/rung-generator", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/rung-generator")>();
  return {
    ...actual,
    findOrGenerateRung: vi.fn(async (_supabase: unknown, params: unknown, opts: unknown) => {
      state.generateArgs.push(params);
      state.generateOpts.push(opts);
      return state.proposal;
    }),
  };
});

import { alternativeTools } from "./alternative-tools";

/* -------------------------------------------------------------------------- */
/* Fake supabase: despacho por tabla + operación, registra inserts             */
/* -------------------------------------------------------------------------- */

interface InsertRecord {
  table: string;
  values: Record<string, unknown>;
}

function makeSupabase(opts: {
  seedRow: Record<string, unknown> | null;
  insertResult?: { data: { id: number } | null; error: { code?: string; message?: string } | null };
  familyBlocks?: Array<Record<string, unknown>>;
  /** Espina de la celda de la semilla (query awaited sobre workouts). */
  spineRows?: Array<{ id: number }>;
}) {
  const inserts: InsertRecord[] = [];
  const supabase = {
    from(table: string) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const builder: any = {
        select: () => builder,
        eq: () => builder,
        neq: () => builder,
        not: () => builder,
        maybeSingle: () =>
          Promise.resolve(
            table === "workouts"
              ? { data: opts.seedRow, error: null }
              : { data: null, error: null },
          ),
        single: () =>
          Promise.resolve(
            opts.insertResult ?? { data: { id: 900 }, error: null },
          ),
        insert: (values: Record<string, unknown>) => {
          inserts.push({ table, values });
          return builder;
        },
        then: (
          onFulfilled: (v: { data: unknown; error: unknown }) => unknown,
          onRejected?: (e: unknown) => unknown,
        ) =>
          Promise.resolve(
            table === "workout_blocks"
              ? { data: opts.familyBlocks ?? [], error: null }
              : { data: opts.spineRows ?? [], error: null },
          ).then(onFulfilled, onRejected),
      };
      return builder;
    },
    __inserts: inserts,
  };
  return supabase;
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const SEED_ROW = {
  id: 51,
  block_id: 80,
  description: "24x800Z3 r=25\"Z1",
  variation_index: 1,
  hardness: 0.05,
  structure: { version: 1, steps: [] },
  measure_unit: "m",
  workout_blocks: {
    id: 80,
    family_id: "fam-1",
    owner_user_id: null,
    disciplines: { code: "carrera" },
    zones: { code: "Z3" },
    objectives: { code: "desarrollo_activar" },
    athlete_levels: { n: 8 },
  },
};

function generatedProposal(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    origen: "generado",
    texto: "26x750Z3 r=25\"Z1",
    structure: { version: 1, steps: [] },
    metrics: { hardness: 0.06, zoneSeconds: 19500, unit: "m", measurable: true },
    desviacion: 0.01,
    avisos: [],
    ...overrides,
  };
}

beforeEach(() => {
  state.generateArgs = [];
  state.generateOpts = [];
  state.proposal = generatedProposal();
});

/* -------------------------------------------------------------------------- */
/* generate_workout_alternative                                                */
/* -------------------------------------------------------------------------- */

describe("generate_workout_alternative", () => {
  it("guarda la COLGADA con el modelo de la migración: índice NULL + semilla + source + métricas", async () => {
    const supabase = makeSupabase({
      seedRow: SEED_ROW,
      insertResult: { data: { id: 901 }, error: null },
    });
    state.supabase = supabase;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.generate_workout_alternative.execute!(
      { workout_id: 51 } as never,
      {} as never,
    );

    expect(res.error).toBeUndefined();
    expect(res.persisted).toBe(true);
    expect(res.hanging_workout_id).toBe(901);

    expect(supabase.__inserts).toHaveLength(1);
    const insert = supabase.__inserts[0]!;
    expect(insert.table).toBe("workouts");
    expect(insert.values.variation_index).toBeNull();
    expect(insert.values.parent_workout_id).toBe(51);
    expect(insert.values.source).toBe("machine_generated");
    expect(insert.values.block_id).toBe(80);
    // "Siempre medido antes de guardarse": el patch de métricas viaja en el INSERT.
    expect(insert.values).toHaveProperty("metrics_computed_at");
    expect(insert.values).toHaveProperty("hardness");
  });

  it("pide al generador dureza de la semilla ±0,05, volumen igual ±3% y EXCLUYE la espina ENTERA de la búsqueda", async () => {
    // La celda tiene 3 peldaños: "dame una alternativa" no puede responderse
    // con el peldaño vecino que el coach ya tiene delante (cazado en probe en
    // vivo 2026-08-05) — se excluye la espina completa; las colgadas previas
    // sí participan en la reutilización.
    state.supabase = makeSupabase({
      seedRow: SEED_ROW,
      spineRows: [{ id: 51 }, { id: 52 }, { id: 53 }],
    });

    await alternativeTools.generate_workout_alternative.execute!(
      { workout_id: 51 } as never,
      {} as never,
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const params: any = state.generateArgs[0];
    expect(params.durezaObjetivo).toBe(0.05);
    expect(params.tolerancia).toBe(0.05);
    expect(params.volumen).toEqual({ modo: "igual" });
    expect(params.volumeToleranceRatio).toBe(0.03);
    expect(params.excludeWorkoutIds).toEqual([51, 52, 53]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const opts: any = state.generateOpts[0];
    expect(opts.usageTool).toBe("generate_workout_alternative");
  });

  it("DEGRADA sin migración: 23502 sobre variation_index → propuesta sin guardar + aviso", async () => {
    const supabase = makeSupabase({
      seedRow: SEED_ROW,
      insertResult: {
        data: null,
        error: {
          code: "23502",
          message: 'null value in column "variation_index" of relation "workouts" violates not-null constraint',
        },
      },
    });
    state.supabase = supabase;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.generate_workout_alternative.execute!(
      { workout_id: 51 } as never,
      {} as never,
    );

    expect(res.error).toBeUndefined();
    expect(res.persisted).toBe(false);
    expect(res.hanging_workout_id).toBeNull();
    expect(res.persist_warning).toMatch(/migración/i);
    // La propuesta VIAJA aunque no se guarde — el coach la ve igualmente.
    expect(res.texto).toBe("26x750Z3 r=25\"Z1");
  });

  it("BUSCAR primero: si la celda ya tiene material que cumple, no inserta nada", async () => {
    const supabase = makeSupabase({ seedRow: SEED_ROW });
    state.supabase = supabase;
    state.proposal = generatedProposal({
      origen: "catalogo",
      workoutId: 62,
      texto: "26x750Z3 r=25\"Z1",
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.generate_workout_alternative.execute!(
      { workout_id: 51 } as never,
      {} as never,
    );

    expect(res.persisted).toBe(false);
    expect(res.existing_workout_id).toBe(62);
    expect(supabase.__inserts).toHaveLength(0);
  });

  it("semilla sin dureza medible → error honesto, sin gastar LLM", async () => {
    state.supabase = makeSupabase({
      seedRow: { ...SEED_ROW, hardness: null, structure: null },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.generate_workout_alternative.execute!(
      { workout_id: 51 } as never,
      {} as never,
    );

    expect(res.error).toMatch(/dureza medible/i);
    expect(state.generateArgs).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* raise_workout_volume                                                        */
/* -------------------------------------------------------------------------- */

describe("raise_workout_volume", () => {
  const FAMILY_BLOCKS = [
    { id: 90, zone_volume_seconds: null, zone_volume_meters: 21500, athlete_levels: { n: 9 } },
    { id: 100, zone_volume_seconds: null, zone_volume_meters: 24000, athlete_levels: { n: 10 } },
  ];

  it("avisa 'esto es Nx' cuando el volumen medido cuadra (±5%) con la celda hermana", async () => {
    state.supabase = makeSupabase({
      seedRow: SEED_ROW,
      insertResult: { data: { id: 902 }, error: null },
      familyBlocks: FAMILY_BLOCKS,
    });
    state.proposal = generatedProposal({
      texto: "24x900Z3 r=25\"Z1",
      metrics: { hardness: 0.06, zoneSeconds: 21600, unit: "m", measurable: true },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.raise_workout_volume.execute!(
      { workout_id: 51, target_volume: 21600 } as never,
      {} as never,
    );

    expect(res.error).toBeUndefined();
    expect(res.persisted).toBe(true);
    expect(res.fits_level).not.toBeNull();
    expect(res.fits_level.level_n).toBe(9);
    expect(res.fits_level.block_id).toBe(90);
    expect(res.message).toMatch(/esto es N9/);
  });

  it("sin cuadre con ninguna hermana → fits_level null y sin aviso", async () => {
    state.supabase = makeSupabase({
      seedRow: SEED_ROW,
      insertResult: { data: { id: 903 }, error: null },
      familyBlocks: FAMILY_BLOCKS,
    });
    state.proposal = generatedProposal({
      metrics: { hardness: 0.06, zoneSeconds: 20300, unit: "m", measurable: true },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.raise_workout_volume.execute!(
      { workout_id: 51, target_volume: 20300 } as never,
      {} as never,
    );

    expect(res.fits_level).toBeNull();
    expect(res.message).not.toMatch(/esto es N/);
  });

  it("unidad del coach ≠ unidad de la celda → error honesto ANTES de gastar LLM", async () => {
    state.supabase = makeSupabase({ seedRow: SEED_ROW });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.raise_workout_volume.execute!(
      { workout_id: 51, target_volume: 1200, unit: "s" } as never,
      {} as never,
    );

    expect(res.error).toMatch(/metros/i);
    expect(state.generateArgs).toHaveLength(0);
  });

  it("también degrada sin migración (23502) conservando el aviso de nivel", async () => {
    state.supabase = makeSupabase({
      seedRow: SEED_ROW,
      insertResult: {
        data: null,
        error: {
          code: "23502",
          message: 'null value in column "variation_index" violates not-null constraint',
        },
      },
      familyBlocks: FAMILY_BLOCKS,
    });
    state.proposal = generatedProposal({
      metrics: { hardness: 0.06, zoneSeconds: 21600, unit: "m", measurable: true },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await alternativeTools.raise_workout_volume.execute!(
      { workout_id: 51, target_volume: 21600 } as never,
      {} as never,
    );

    expect(res.persisted).toBe(false);
    expect(res.persist_warning).toMatch(/migración/i);
    expect(res.fits_level?.level_n).toBe(9);
  });
});
