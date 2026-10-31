/**
 * Tests del SHAPE de las tools de planificación tocadas por el Hallazgo #6
 * (Review 2.0): conciencia de estado del plan (activo / terminado / aún no
 * empezado) en get_active_periodization y summarize_microcycle.
 *
 * Unit puro, SIN LLM y SIN red: se ejecuta `chatTools.<tool>.execute` con un
 * cliente supabase FAKE (builder fluent thenable que despacha por tabla +
 * filtros acumulados — mismo patrón que lib/ai/library-conversation.test.ts).
 * El reloj se congela con vi.setSystemTime para que "hoy" sea determinista.
 *
 * Lo que cubren (el vacío ambiguo que provocaba el "¿me das el rango de
 * fechas?"):
 *  1. Plan TERMINADO → get_active_periodization ya NO devuelve
 *     { periodization: null }: cae al plan terminado más reciente con
 *     temporal_status='finished', days_since_end y first/last_microcycle.
 *  2. Plan AÚN NO EMPEZADO → temporal_status='not_started' + days_until_start.
 *  3. Plan ACTIVO → temporal_status='active', sin days_*.
 *  4. Atleta sin ningún plan → { periodization: null } (única situación en la
 *     que ese vacío es la verdad).
 *  5. summarize_microcycle incluye periodization.temporal_status del plan al
 *     que pertenece la semana (p.ej. 'finished' al resumir la última semana
 *     de un plan terminado).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const state = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: null as any,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}));

// requireUser no lo usan estas dos tools, pero otras del mismo módulo sí lo
// importan — se stubbea para no arrastrar cookies/headers de Next en jsdom.
vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

// Usados solo por propose_microcycle_plan (describe block al final del
// fichero) — mockeados a nivel de módulo para no arrastrar rate-limit en
// memoria compartido entre tests ni las queries reales de zone_targets.
const workoutSelectorMock = vi.hoisted(() => ({
  fn: vi.fn(async (_input?: unknown, _supabase?: unknown) => ({ slots: [], warnings: [] })),
}));

vi.mock("@/lib/planning/workout-selector", () => ({
  selectWorkoutsForMicrocycle: workoutSelectorMock.fn,
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ ok: true, remaining: 99 })),
}));

vi.mock("@/lib/methodologies/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/methodologies/queries")>();
  return {
    ...actual,
    fetchMicrocycleZoneTargets: vi.fn(async () => new Map()),
  };
});

import { chatTools } from "./tools";

/* -------------------------------------------------------------------------- */
/* Fake supabase: builder fluent thenable, despacho por tabla + filtros        */
/* -------------------------------------------------------------------------- */

interface RecordedFilter {
  op: "eq" | "lte" | "gte" | "gt" | "lt";
  col: string;
  val: unknown;
}

interface RecordedQuery {
  table: string;
  filters: RecordedFilter[];
}

type QueryHandler = (q: RecordedQuery) => { data: unknown; error: unknown };

function makeSupabase(handler: QueryHandler) {
  return {
    from(table: string) {
      const filters: RecordedFilter[] = [];
      const record = (op: RecordedFilter["op"]) => (col: string, val: unknown) => {
        filters.push({ op, col, val });
        return builder;
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const builder: any = {
        select: () => builder,
        order: () => builder,
        limit: () => builder,
        eq: record("eq"),
        lte: record("lte"),
        gte: record("gte"),
        gt: record("gt"),
        lt: record("lt"),
        maybeSingle: () => Promise.resolve(handler({ table, filters })),
        then: (
          onFulfilled: (v: { data: unknown; error: unknown }) => unknown,
          onRejected?: (e: unknown) => unknown,
        ) => Promise.resolve(handler({ table, filters })).then(onFulfilled, onRejected),
      };
      return builder;
    },
  };
}

function has(q: RecordedQuery, op: RecordedFilter["op"], col: string): boolean {
  return q.filters.some((f) => f.op === op && f.col === col);
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

// Hoy congelado: 19 jul 2026 (el escenario real del Hallazgo #6).
const FROZEN_NOW = new Date("2026-07-19T10:00:00Z");

// Plan terminado del caso real: 2 feb – 12 abr 2026.
const FINISHED_PLAN = {
  id: "perio-fin",
  name: "Bloque invierno",
  start_date: "2026-02-02",
  end_date: "2026-04-12",
  notes: null,
  mesocycles: [
    {
      id: "meso-1",
      order_index: 1,
      start_date: "2026-02-02",
      end_date: "2026-03-01",
      weekly_hours_target: 10,
      training_phases: { code: "base", name: "Base" },
      microcycles: [
        { id: "mc-1", week_start: "2026-02-02" },
        { id: "mc-2", week_start: "2026-02-09" },
      ],
    },
    {
      id: "meso-2",
      order_index: 2,
      start_date: "2026-03-02",
      end_date: "2026-04-12",
      weekly_hours_target: 8,
      training_phases: { code: "pico", name: "Pico" },
      microcycles: [
        { id: "mc-3", week_start: "2026-03-02" },
        { id: "mc-4", week_start: "2026-04-06" },
      ],
    },
  ],
};

const NO_GOAL_EVENTS = { data: [], error: null };

describe("get_active_periodization — temporal_status explícito (Hallazgo #6)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FROZEN_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const execute = (chatTools.get_active_periodization as any).execute as (
    args: { athlete_id: string },
    options?: unknown,
  ) => Promise<Record<string, unknown>>;

  it("plan TERMINADO: cae al más recientemente terminado con status/fechas/última semana (antes: vacío ambiguo)", async () => {
    state.supabase = makeSupabase((q) => {
      if (q.table === "periodizations") {
        // activa (lte start + gte end) → nada; próxima (gt start) → nada;
        // terminada (lt end) → el plan del caso real.
        if (has(q, "lte", "start_date") && has(q, "gte", "end_date")) {
          return { data: [], error: null };
        }
        if (has(q, "gt", "start_date")) return { data: [], error: null };
        if (has(q, "lt", "end_date")) return { data: [FINISHED_PLAN], error: null };
      }
      if (q.table === "athlete_goal_events") return NO_GOAL_EVENTS;
      throw new Error(`query inesperada: ${q.table}`);
    });

    const res = await execute({ athlete_id: "3b9f8a3e-0000-4000-8000-000000000001" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = res.periodization as any;
    expect(p).not.toBeNull();
    expect(p.temporal_status).toBe("finished");
    expect(p.start_date).toBe("2026-02-02");
    expect(p.end_date).toBe("2026-04-12");
    // 12 abr → 19 jul 2026 = 98 días.
    expect(p.days_since_end).toBe(98);
    expect(p.days_until_start).toBeUndefined();
    // Semanas navegables sin pedirle fechas al coach.
    expect(p.first_microcycle).toEqual({ id: "mc-1", week_start: "2026-02-02" });
    expect(p.last_microcycle).toEqual({ id: "mc-4", week_start: "2026-04-06" });
    // Ningún mesociclo contiene hoy.
    expect(p.current_mesocycle).toBeNull();
    expect(p.mesocycles).toHaveLength(2);
  });

  it("plan AÚN NO EMPEZADO: temporal_status='not_started' + days_until_start", async () => {
    const upcoming = {
      ...FINISHED_PLAN,
      id: "perio-fut",
      start_date: "2026-08-03",
      end_date: "2026-10-11",
    };
    state.supabase = makeSupabase((q) => {
      if (q.table === "periodizations") {
        if (has(q, "lte", "start_date") && has(q, "gte", "end_date")) {
          return { data: [], error: null };
        }
        if (has(q, "gt", "start_date")) return { data: [upcoming], error: null };
        if (has(q, "lt", "end_date")) {
          throw new Error("no debe llegar al fallback de terminadas si hay una futura");
        }
      }
      if (q.table === "athlete_goal_events") return NO_GOAL_EVENTS;
      throw new Error(`query inesperada: ${q.table}`);
    });

    const res = await execute({ athlete_id: "3b9f8a3e-0000-4000-8000-000000000001" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = res.periodization as any;
    expect(p.temporal_status).toBe("not_started");
    // 19 jul → 3 ago 2026 = 15 días.
    expect(p.days_until_start).toBe(15);
    expect(p.days_since_end).toBeUndefined();
    expect(p.first_microcycle).toEqual({ id: "mc-1", week_start: "2026-02-02" });
  });

  it("plan ACTIVO: temporal_status='active', sin days_*", async () => {
    const active = {
      ...FINISHED_PLAN,
      id: "perio-act",
      start_date: "2026-07-01",
      end_date: "2026-09-30",
      mesocycles: [
        {
          id: "meso-a",
          order_index: 1,
          start_date: "2026-07-01",
          end_date: "2026-09-30",
          weekly_hours_target: 9,
          training_phases: { code: "base", name: "Base" },
          microcycles: [{ id: "mc-a", week_start: "2026-07-13" }],
        },
      ],
    };
    state.supabase = makeSupabase((q) => {
      if (q.table === "periodizations") {
        if (has(q, "lte", "start_date") && has(q, "gte", "end_date")) {
          return { data: [active], error: null };
        }
      }
      if (q.table === "athlete_goal_events") return NO_GOAL_EVENTS;
      throw new Error(`query inesperada: ${q.table} ${JSON.stringify(q.filters)}`);
    });

    const res = await execute({ athlete_id: "3b9f8a3e-0000-4000-8000-000000000001" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = res.periodization as any;
    expect(p.temporal_status).toBe("active");
    expect(p.days_since_end).toBeUndefined();
    expect(p.days_until_start).toBeUndefined();
    // El meso que contiene hoy queda marcado.
    expect(p.current_mesocycle?.id).toBe("meso-a");
  });

  it("atleta sin NINGÚN plan → { periodization: null } (único vacío honesto)", async () => {
    state.supabase = makeSupabase((q) => {
      if (q.table === "periodizations") return { data: [], error: null };
      throw new Error(`query inesperada: ${q.table}`);
    });
    const res = await execute({ athlete_id: "3b9f8a3e-0000-4000-8000-000000000001" });
    expect(res.periodization).toBeNull();
  });
});

describe("summarize_microcycle — periodization.temporal_status (Hallazgo #6)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FROZEN_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const execute = (chatTools.summarize_microcycle as any).execute as (
    args: { microcycle_id: string },
    options?: unknown,
  ) => Promise<Record<string, unknown>>;

  const MICRO_FINISHED_PLAN = {
    id: "mc-4",
    week_start: "2026-04-06",
    notes: null,
    mesocycles: {
      id: "meso-2",
      start_date: "2026-03-02",
      end_date: "2026-04-12",
      training_phases: { code: "pico", name: "Pico" },
      periodizations: { id: "perio-fin", start_date: "2026-02-02", end_date: "2026-04-12" },
    },
    workout_assignments: [
      {
        id: "as-1",
        scheduled_date: "2026-04-07",
        scheduled_time: null,
        status: "completed",
        custom_description: null,
        workouts: {
          id: 42,
          description: "3x1000 Z4",
          variation_index: 0,
          workout_blocks: {
            target_duration_seconds: 3600,
            target_volume_meters: null,
            disciplines: { code: "carrera" },
            zones: { code: "Z4" },
            objectives: { code: "desarrollo_progresion" },
            athlete_levels: { n: 6 },
          },
        },
      },
    ],
  };

  it("última semana de un plan TERMINADO → periodization.temporal_status='finished' (+ resumen normal)", async () => {
    state.supabase = makeSupabase((q) => {
      if (q.table === "microcycles") return { data: MICRO_FINISHED_PLAN, error: null };
      throw new Error(`query inesperada: ${q.table}`);
    });
    const res = await execute({ microcycle_id: "9c1e6b30-0000-4000-8000-000000000004" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const m = res.microcycle as any;
    expect(m.periodization).toEqual({
      id: "perio-fin",
      start_date: "2026-02-02",
      end_date: "2026-04-12",
      temporal_status: "finished",
    });
    // El resumen sigue funcionando igual que antes.
    expect(m.total_assignments).toBe(1);
    expect(m.totals_by_discipline.carrera).toEqual({ count: 1, seconds: 3600 });
    expect(m.mesocycle.phase).toBe("pico");
  });

  it("semana de un plan ACTIVO → temporal_status='active'", async () => {
    const micro = {
      ...MICRO_FINISHED_PLAN,
      mesocycles: {
        ...MICRO_FINISHED_PLAN.mesocycles,
        periodizations: { id: "perio-act", start_date: "2026-07-01", end_date: "2026-09-30" },
      },
    };
    state.supabase = makeSupabase((q) => {
      if (q.table === "microcycles") return { data: micro, error: null };
      throw new Error(`query inesperada: ${q.table}`);
    });
    const res = await execute({ microcycle_id: "9c1e6b30-0000-4000-8000-000000000004" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((res.microcycle as any).periodization.temporal_status).toBe("active");
  });

  it("microciclo inexistente → error explícito, sin periodization", async () => {
    state.supabase = makeSupabase((q) => {
      if (q.table === "microcycles") return { data: null, error: null };
      throw new Error(`query inesperada: ${q.table}`);
    });
    const res = await execute({ microcycle_id: "9c1e6b30-0000-4000-8000-000000000009" });
    expect(res).toEqual({ error: "Microciclo no encontrado." });
  });
});

/* -------------------------------------------------------------------------- */
/* propose_microcycle_plan — isDeloadWeek según microcycle_type (regresión)    */
/* -------------------------------------------------------------------------- */

/**
 * REGRESIÓN: el SELECT de microciclo de esta tool ni siquiera traía
 * `microcycle_type`, y la llamada a selectWorkoutsForMicrocycle no pasaba
 * isDeloadWeek (default false). Resultado: toda semana de descarga generada
 * por el chat intentaba SUBIR peldaño en vez de bajarlo.
 *
 * Mismo criterio que isDeloadWeekType (lib/periodization/assign-catalog-workouts.ts):
 * REC/RECU son descarga real y AJUSTE es la semana recortada del taper.
 *
 * selectWorkoutsForMicrocycle está mockeado (spy) devolviendo 0 slots, así que
 * la tool corta enseguida con `{ error: "El motor no encontró workouts..." }`
 * — no importa el cuerpo de esa respuesta, solo CON QUÉ input se llamó al
 * motor. methodology_id=null evita tener que mockear fetchMethodologyAiContextByPeriodizationId.
 */
describe("propose_microcycle_plan — isDeloadWeek llega al motor según microcycle_type", () => {
  const PLAN_MICROCYCLE_ID = "22222222-2222-4222-8222-222222222222";

  function planMicrocycleRow(microcycleType: string | null) {
    return {
      id: PLAN_MICROCYCLE_ID,
      week_start: "2027-03-01",
      notes: null,
      microcycle_type: microcycleType,
      mesocycles: {
        id: "meso-plan-1",
        weekly_hours_target: 8,
        start_date: "2027-03-01",
        end_date: "2027-03-07",
        training_phases: { code: "base", name: "Base" },
        periodizations: {
          id: "perio-plan-1",
          methodology_id: null, // salta fetchMethodologyAiContextByPeriodizationId
          athletes: {
            id: "ath-plan-1",
            first_name: "A",
            last_name: "B",
            available_days: [1, 2, 3, 4, 5, 6],
            weekly_hours_target: 8,
            min_weekly_hours: null,
            max_weekly_hours: null,
            modality: null,
            includes_gym: false,
            athlete_discipline_levels: [
              { disciplines: { code: "carrera" }, athlete_levels: { n: 5 } },
            ],
          },
        },
      },
    };
  }

  function makePlanSupabase(microcycleType: string | null) {
    return makeSupabase((q) => {
      if (q.table === "microcycles") {
        return { data: planMicrocycleRow(microcycleType), error: null };
      }
      // workout_assignments (recientes): sin exclusiones, no afecta al test.
      return { data: [], error: null };
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const execute = (chatTools.propose_microcycle_plan as any).execute as (
    args: Record<string, unknown>,
    options?: unknown,
  ) => Promise<Record<string, unknown>>;

  async function isDeloadWeekPassedToPlan(microcycleType: string | null): Promise<unknown> {
    state.supabase = makePlanSupabase(microcycleType);
    workoutSelectorMock.fn.mockClear();
    await execute({ microcycle_id: PLAN_MICROCYCLE_ID });
    expect(workoutSelectorMock.fn).toHaveBeenCalledTimes(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (workoutSelectorMock.fn.mock.calls[0]![0] as any).isDeloadWeek;
  }

  it("'REC' → true (descarga)", async () => {
    expect(await isDeloadWeekPassedToPlan("REC")).toBe(true);
  });

  it("'RECU' → true (descarga)", async () => {
    expect(await isDeloadWeekPassedToPlan("RECU")).toBe(true);
  });

  it("'AJUSTE' → true (taper recortado)", async () => {
    expect(await isDeloadWeekPassedToPlan("AJUSTE")).toBe(true);
  });

  it("'CARGA' → false", async () => {
    expect(await isDeloadWeekPassedToPlan("CARGA")).toBe(false);
  });

  it("'IMPACTO' → false", async () => {
    expect(await isDeloadWeekPassedToPlan("IMPACTO")).toBe(false);
  });

  it("sin microcycle_type (null) → false", async () => {
    expect(await isDeloadWeekPassedToPlan(null)).toBe(false);
  });
});
