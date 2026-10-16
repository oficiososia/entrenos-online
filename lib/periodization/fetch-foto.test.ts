/**
 * Tests for `fetchPeriodizationFotoWithClient`: the testable core of the
 * "foto" pivot-view server fetcher.
 *
 * We build a tiny in-memory fake supabase client that supports just the
 * fluent chain used by the function: `.from(t).select(c).eq(c,v).in(c,vs)`
 * `.order(...)` `.maybeSingle()` + thenable for await on chains without
 * single().
 */

import { describe, it, expect, vi } from "vitest";

/**
 * La forma (TSB, CTL, rampa) y el CTL de hoy ya no se calculan en la Foto: son
 * los del mapa de temporada del plan (`leerFormaDelPlan`). Aquí se fija por
 * fixture lo que esa lectura devuelve — `buildPeriodization({ currentCtl })`
 * deja un ancla sin plan, y cada test de forma pone su mapa (`formaConMapa`).
 */
const SIN_ANCLA: FormaDeHoy = { estado: "desconocido", razon: "sin_dato" };
let formaDelFixture: FormaDelPlanLeida = { estado: "sin_plan", ancla: null, formaDeHoy: SIN_ANCLA, avisos: [] };
vi.mock("./forma-del-plan-queries", () => ({
  leerFormaDelPlan: vi.fn(async () => formaDelFixture),
}));

import {
  fetchPeriodizationFotoWithClient,
  mapPhaseCodeToLabel,
} from "./fetch-foto-core";
import { leerFormaDelPlan } from "./forma-del-plan-queries";
import type { FormaDelPlanLeida } from "./forma-del-plan";
import type { FormaDeHoy } from "./ctl-de-hoy";
import type { SemanaMapa } from "./mapa-temporada/tipos";

/** Lo que `leerFormaDelPlan` devolvería: un mapa con estas semanas y el ancla de `ctl`. */
function formaConMapa(
  ctl: number | null,
  semanas: Array<Partial<SemanaMapa> & { inicio: string }>,
  extra: { formaDeHoy?: FormaDeHoy; avisos?: string[] } = {},
): FormaDelPlanLeida {
  const ancla = ctl == null ? null : { fecha: "2025-01-05", ctl, atl: ctl };
  return {
    estado: "ok",
    planId: "p-1",
    ancla,
    formaDeHoy: extra.formaDeHoy ?? (ancla ? { estado: "ok", ancla } : SIN_ANCLA),
    avisos: extra.avisos ?? [],
    puestoPorDia: {},
    mapa: {
      inicio: null,
      fin: null,
      bloques: [],
      dias: [],
      carga_forma: {},
      carreras: [],
      avisos: [],
      procedencia: {
        horas_referencia: "entrada",
        horas_referencia_usadas: 10,
        ctl_inicial: ctl == null ? "desconocido" : "conocido",
        fases_sin_mezcla: [],
      },
      semanas: semanas.map((w) => ({
        bloque: 0,
        horas: { natacion: 0, ciclismo: 0, carrera: 0 },
        horas_total: 0,
        tss: 0,
        tipos_de_semana: {},
        tipo_gimnasio: null,
        fuente_carga: "estimación",
        tss_forma: 0,
        ctl: null,
        atl: null,
        tsb: null,
        origen_forma: null,
        delta_ctl: null,
        tope_rampa: null,
        ...w,
      })),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Fake supabase                                                              */
/* -------------------------------------------------------------------------- */

interface Fixture {
  periodizations: Array<Record<string, unknown>>;
  // Used to satisfy the `athletes!inner (...)` shape on the periodization row.
  // We pre-embed it in the periodization row.
  training_phases: Array<{ id: number; code: string; name: string; order_index: number }>;
  disciplines: Array<{ id: number; code: string; name: string; order_index: number }>;
  zones: Array<{ id: number; code: string; discipline_id: number; order_index: number }>;
  training_methodologies: Array<{ id: string; name: string }>;
  athlete_goal_events: Array<{
    athlete_id: string;
    name: string;
    event_date: string;
    priority: string;
    sport: string | null;
  }>;
  microcycle_plan_volume: Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_distance_m: number | null;
    planned_duration_s: number | null;
    planned_sessions_count: number | null;
    notes: string | null;
  }>;
  microcycle_zone_distribution: Array<{
    microcycle_id: string;
    zone_id: number;
    discipline_id: number;
    planned_sessions_count: number;
  }>;
  microcycle_tests: Array<{ microcycle_id: string; description: string }>;
  microcycle_zone_targets: Array<{ microcycle_id: string; zone_code: string; target_pct: number; is_manual_override: boolean }>;
  /** Entrenos puestos en el calendario (la forma que devuelve la consulta de la Foto). Opcional. */
  workout_assignments?: Array<Record<string, unknown>>;
  /**
   * Inyección de error por tabla (simula un 57014 u otro fallo de
   * Postgres/PostgREST) — bugfix "Foto vacía por timeout silencioso". Cuando
   * está presente para una tabla, `exec()` devuelve `{ data: null, error }`
   * ANTES de tocar los datos de fixture de esa tabla, imitando exactamente lo
   * que hace supabase-js ante un error real.
   */
  errors?: Partial<Record<string, { code: string; message: string }>>;
}

function defaultFixture(): Fixture {
  return {
    periodizations: [],
    training_phases: [
      { id: 1, code: "base", name: "Base", order_index: 1 },
      { id: 2, code: "build", name: "Build", order_index: 2 },
      { id: 3, code: "peak", name: "Peak", order_index: 3 },
      { id: 4, code: "race", name: "Race", order_index: 4 },
    ],
    disciplines: [
      { id: 1, code: "natacion", name: "Natación", order_index: 1 },
      { id: 2, code: "ciclismo", name: "Ciclismo", order_index: 2 },
      { id: 3, code: "carrera", name: "Carrera", order_index: 3 },
      { id: 4, code: "gimnasio", name: "Gimnasio", order_index: 4 },
    ],
    zones: [
      // Natacion zones: one row per zone code is enough for the foto since
      // we collapse by code.
      { id: 1, code: "Z1", discipline_id: 1, order_index: 1 },
      { id: 2, code: "Z2", discipline_id: 1, order_index: 2 },
      { id: 3, code: "Z3", discipline_id: 1, order_index: 3 },
      { id: 4, code: "Z4", discipline_id: 1, order_index: 4 },
      { id: 5, code: "Z5", discipline_id: 1, order_index: 5 },
      { id: 6, code: "Z6", discipline_id: 1, order_index: 6 },
      { id: 7, code: "Z7", discipline_id: 1, order_index: 7 },
      { id: 8, code: "Z8", discipline_id: 1, order_index: 8 },
    ],
    training_methodologies: [],
    athlete_goal_events: [],
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    microcycle_tests: [],
    microcycle_zone_targets: [],
  };
}

function fakeClient(fx: Fixture) {
  function builder(table: string) {
    const eqFilters: Array<{ col: string; val: unknown }> = [];
    const inFilters: Array<{ col: string; vals: unknown[] }> = [];
    let isSingle = false;
    let isMaybeSingle = false;

    function rowsFor(t: string): Array<Record<string, unknown>> {
      // `mesocycles`/`microcycles` ya NO son fixtures propias: se DERIVAN
      // (flatten) de `fx.periodizations[*].mesocycles[*].microcycles[*]` —
      // fetch-foto-core.ts las consulta como 2 tablas PLANAS aparte (Q1b/Q1c,
      // filtrando por `periodization_id`/`mesocycle_id`) en vez del embed
      // anidado de antes (bugfix: mismo tratamiento anti-57014 que
      // `fetchPeriodizationById`). Esto deja `buildPeriodization()` y los ~40
      // tests existentes SIN TOCAR — siguen escribiendo la forma anidada de
      // siempre, y aquí se aplana solo para servir las 2 queries nuevas.
      if (t === "mesocycles") {
        return fx.periodizations.flatMap((p) => {
          const meso = (p as { mesocycles?: Array<Record<string, unknown>> }).mesocycles ?? [];
          return meso.map((m) => ({
            id: m.id,
            phase_id: m.phase_id,
            start_date: m.start_date,
            end_date: m.end_date,
            order_index: m.order_index,
            periodization_id: p.id,
          }));
        });
      }
      if (t === "microcycles") {
        return fx.periodizations.flatMap((p) => {
          const meso = (p as { mesocycles?: Array<Record<string, unknown>> }).mesocycles ?? [];
          return meso.flatMap((m) => {
            const micro = (m as { microcycles?: Array<Record<string, unknown>> }).microcycles ?? [];
            return micro.map((mc) => ({
              id: mc.id,
              mesocycle_id: m.id,
              week_start: mc.week_start,
              target_tss: mc.target_tss,
              notes: mc.notes,
              microcycle_type: mc.microcycle_type,
            }));
          });
        });
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const map: Record<string, any[]> = {
        periodizations: fx.periodizations,
        training_phases: fx.training_phases,
        disciplines: fx.disciplines,
        zones: fx.zones,
        training_methodologies: fx.training_methodologies,
        athlete_goal_events: fx.athlete_goal_events,
        microcycle_plan_volume: fx.microcycle_plan_volume,
        microcycle_zone_distribution: fx.microcycle_zone_distribution,
        microcycle_tests: fx.microcycle_tests,
        microcycle_zone_targets: fx.microcycle_zone_targets,
        workout_assignments: fx.workout_assignments ?? [],
      };
      return (map[t] ?? []) as Array<Record<string, unknown>>;
    }

    function apply(): Array<Record<string, unknown>> {
      let out = rowsFor(table);
      for (const f of eqFilters) {
        out = out.filter((r) => r[f.col] === f.val);
      }
      for (const f of inFilters) {
        const s = new Set(f.vals);
        out = out.filter((r) => s.has(r[f.col]));
      }
      return out;
    }

    function exec() {
      const injectedError = fx.errors?.[table];
      if (injectedError) {
        return { data: null, error: injectedError };
      }
      const data = apply();
      if (isSingle || isMaybeSingle) {
        return { data: data[0] ?? null, error: null };
      }
      return { data, error: null };
    }

    const api = {
      select(_cols: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        eqFilters.push({ col, val });
        return api;
      },
      in(col: string, vals: unknown[]) {
        inFilters.push({ col, vals });
        return api;
      },
      order(_col: string, _opts?: unknown) {
        void _col;
        void _opts;
        return api;
      },
      async single() {
        isSingle = true;
        return exec();
      },
      async maybeSingle() {
        isMaybeSingle = true;
        return exec();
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
  return { from: (t: string) => builder(t) };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function buildPeriodization(opts: {
  id?: string;
  methodologyId?: string | null;
  currentCtl?: number | null;
  mesocycles: Array<{
    id: string;
    phase_id: number;
    order_index: number;
    start_date: string;
    end_date: string;
    microcycles: Array<{
      id: string;
      week_start: string;
      target_tss?: number | null;
      notes?: string | null;
      microcycle_type?: string | null;
    }>;
  }>;
}) {
  const id = opts.id ?? "p-1";
  const ancla = opts.currentCtl != null && opts.currentCtl > 0 ? { fecha: "2025-01-05", ctl: opts.currentCtl, atl: opts.currentCtl } : null;
  formaDelFixture = { estado: "sin_plan", ancla, formaDeHoy: ancla ? { estado: "ok", ancla } : SIN_ANCLA, avisos: [] };
  return {
    id,
    name: "Test Plan",
    start_date: "2025-01-06",
    end_date: "2025-03-30",
    target_event: null,
    event_date: null,
    event_type: null,
    recovery_cycle_weeks_override: null,
    methodology_id: opts.methodologyId ?? null,
    athletes: {
      id: "athlete-1",
      first_name: "Juan",
      last_name: "Pérez",
      weekly_hours_target: 10,
      min_weekly_hours: 6,
      max_weekly_hours: 14,
      recovery_cycle_weeks: 3,
    },
    mesocycles: opts.mesocycles.map((m) => ({
      id: m.id,
      phase_id: m.phase_id,
      start_date: m.start_date,
      end_date: m.end_date,
      order_index: m.order_index,
      microcycles: m.microcycles.map((mc) => ({
        id: mc.id,
        week_start: mc.week_start,
        target_tss: mc.target_tss ?? null,
        notes: mc.notes ?? null,
        microcycle_type: mc.microcycle_type ?? null,
      })),
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("mapPhaseCodeToLabel", () => {
  it("maps base and build to PREPARATORIO", () => {
    expect(mapPhaseCodeToLabel("base")).toBe("PREPARATORIO");
    expect(mapPhaseCodeToLabel("build")).toBe("PREPARATORIO");
  });

  it("maps peak to ESPECÍFICO and race to COMP", () => {
    expect(mapPhaseCodeToLabel("peak")).toBe("ESPECÍFICO");
    expect(mapPhaseCodeToLabel("race")).toBe("COMP");
    // Los códigos de `training_phases` van sin tilde; la etiqueta, con ella.
    expect(mapPhaseCodeToLabel("especifico")).toBe("ESPECÍFICO");
    expect(mapPhaseCodeToLabel("transicion")).toBe("TRANSICIÓN");
  });

  it("returns null for nullish input", () => {
    expect(mapPhaseCodeToLabel(null)).toBeNull();
    expect(mapPhaseCodeToLabel(undefined)).toBeNull();
  });

  it("falls back to uppercased code for unknown phases", () => {
    expect(mapPhaseCodeToLabel("custom")).toBe("CUSTOM");
  });
});

describe("fetchPeriodizationFotoWithClient - empty plan", () => {
  it("returns null when periodization not found", async () => {
    const fx = defaultFixture();
    const result = await fetchPeriodizationFotoWithClient(
      fakeClient(fx),
      "missing-id",
    );
    expect(result).toBeNull();
  });

  it("returns periodization with zero weeks when there are no mesocycles", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(buildPeriodization({ mesocycles: [] }));
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result).not.toBeNull();
    expect(result!.weeks).toEqual([]);
    expect(result!.periodization.athlete.first_name).toBe("Juan");
    expect(result!.disciplines.map((d) => d.code)).toEqual([
      "natacion",
      "ciclismo",
      "carrera",
      "gimnasio",
    ]);
    expect(result!.zones.map((z) => z.code)).toEqual([
      "Z1",
      "Z2",
      "Z3",
      "Z4",
      "Z5",
      "Z6",
      "Z7",
      "Z8",
    ]);
  });

  it("creates one week entry per microcycle with empty plan_volume/zone_distribution maps", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-19",
            microcycles: [
              { id: "mc1", week_start: "2025-01-06" },
              { id: "mc2", week_start: "2025-01-13" },
            ],
          },
        ],
      }),
    );
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks).toHaveLength(2);
    expect(result!.weeks[0].week_number).toBe(1);
    expect(result!.weeks[1].week_number).toBe(2);
    expect(result!.weeks[0].plan_volume_by_discipline).toEqual({});
    expect(result!.weeks[0].zone_distribution).toHaveLength(8);
    for (const zd of result!.weeks[0].zone_distribution) {
      expect(zd.sessions_by_discipline).toEqual({});
    }
  });
});

describe("fetchPeriodizationFotoWithClient - full plan", () => {
  it("hydrates plan_volume_by_discipline keyed by discipline code", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
        ],
      }),
    );
    fx.microcycle_plan_volume.push(
      {
        microcycle_id: "mc1",
        discipline_id: 1,
        planned_distance_m: 8000,
        planned_duration_s: 7200,
        planned_sessions_count: 3,
        notes: null,
      },
      {
        microcycle_id: "mc1",
        discipline_id: 2,
        planned_distance_m: 120000,
        planned_duration_s: 18000,
        planned_sessions_count: 3,
        notes: "fondo + intervalos",
      },
    );

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    const w = result!.weeks[0];
    expect(w.plan_volume_by_discipline["natacion"]).toEqual({
      planned_distance_m: 8000,
      planned_duration_s: 7200,
      planned_sessions_count: 3,
      notes: null,
      is_manual_override: false,
    });
    expect(w.plan_volume_by_discipline["ciclismo"]?.notes).toBe("fondo + intervalos");
    expect(w.plan_volume_by_discipline["carrera"]).toBeUndefined();
  });

  it("hydrates zone_distribution sessions_by_discipline by zone+discipline code", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 2,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
        ],
      }),
    );
    // Z1 natación = 2 ses, Z4 ciclismo = 1 ses, Z5 carrera = 1 ses
    fx.microcycle_zone_distribution.push(
      { microcycle_id: "mc1", zone_id: 1, discipline_id: 1, planned_sessions_count: 2 },
      { microcycle_id: "mc1", zone_id: 4, discipline_id: 2, planned_sessions_count: 1 },
      { microcycle_id: "mc1", zone_id: 5, discipline_id: 3, planned_sessions_count: 1 },
    );
    // Add ciclismo + carrera zones for resolution
    fx.zones.push(
      { id: 4, code: "Z4", discipline_id: 2, order_index: 4 },
      { id: 5, code: "Z5", discipline_id: 3, order_index: 5 },
    );

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    const w = result!.weeks[0];
    const z1 = w.zone_distribution.find((z) => z.zone_code === "Z1")!;
    expect(z1.sessions_by_discipline["natacion"]).toBe(2);
    const z4 = w.zone_distribution.find((z) => z.zone_code === "Z4")!;
    expect(z4.sessions_by_discipline["ciclismo"]).toBe(1);
    const z5 = w.zone_distribution.find((z) => z.zone_code === "Z5")!;
    expect(z5.sessions_by_discipline["carrera"]).toBe(1);
    const z2 = w.zone_distribution.find((z) => z.zone_code === "Z2")!;
    expect(z2.sessions_by_discipline).toEqual({});
  });

  it("maps phase codes via mapPhaseCodeToLabel", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1, // base
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
          {
            id: "m2",
            phase_id: 3, // peak
            order_index: 2,
            start_date: "2025-01-13",
            end_date: "2025-01-19",
            microcycles: [{ id: "mc2", week_start: "2025-01-13" }],
          },
          {
            id: "m3",
            phase_id: 4, // race
            order_index: 3,
            start_date: "2025-01-20",
            end_date: "2025-01-26",
            microcycles: [{ id: "mc3", week_start: "2025-01-20" }],
          },
        ],
      }),
    );
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks.map((w) => w.phase_label)).toEqual([
      "PREPARATORIO",
      "ESPECÍFICO",
      "COMP",
    ]);
    expect(result!.weeks.map((w) => w.mesocycle_label)).toEqual(["1", "2", "3"]);
  });

  it("hydrates methodology_name when methodology_id is set", async () => {
    const fx = defaultFixture();
    fx.training_methodologies.push({ id: "meth-1", name: "Friel 8-zone" });
    fx.periodizations.push(
      buildPeriodization({
        methodologyId: "meth-1",
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
        ],
      }),
    );
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.periodization.methodology_name).toBe("Friel 8-zone");
  });

  it("preserves microcycle_type, target_tss, and notes on each week", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [
              {
                id: "mc1",
                week_start: "2025-01-06",
                microcycle_type: "CARGA",
                target_tss: 450,
                notes: "Semana exigente",
              },
            ],
          },
        ],
      }),
    );
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    const w = result!.weeks[0];
    expect(w.microcycle_type).toBe("CARGA");
    expect(w.target_tss).toBe(450);
    expect(w.notes).toBe("Semana exigente");
  });
});

describe("fetchPeriodizationFotoWithClient - weeks with competitions", () => {
  it("attaches a competition when goal event date falls inside the week range", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 4,
            order_index: 1,
            start_date: "2025-03-03",
            end_date: "2025-03-09",
            microcycles: [{ id: "mc1", week_start: "2025-03-03" }],
          },
        ],
      }),
    );
    fx.athlete_goal_events.push({
      athlete_id: "athlete-1",
      name: "Maratón de Sevilla",
      event_date: "2025-03-08",
      priority: "A",
      sport: "run",
    });
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    const w = result!.weeks[0];
    expect(w.competition).toEqual({
      name: "Maratón de Sevilla",
      priority: "A",
      sport: "run",
    });
  });

  it("leaves competition null when event_date is outside the week", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
        ],
      }),
    );
    fx.athlete_goal_events.push({
      athlete_id: "athlete-1",
      name: "Future race",
      event_date: "2025-06-01",
      priority: "A",
      sport: "run",
    });
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks[0].competition).toBeNull();
  });

  it("matches when event is on the last day of the week (week_start + 6)", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
        ],
      }),
    );
    fx.athlete_goal_events.push({
      athlete_id: "athlete-1",
      name: "Last-day race",
      event_date: "2025-01-12",
      priority: "B",
      sport: null,
    });
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks[0].competition?.name).toBe("Last-day race");
  });
});

describe("fetchPeriodizationFotoWithClient - coach_metrics (Fase 7)", () => {
  /** Las cuatro semanas de enero-2025 de los fixtures, con su forma en el mapa. */
  const CUATRO = [
    { id: "mc1", week_start: "2025-01-06", target_tss: 500 },
    { id: "mc2", week_start: "2025-01-13", target_tss: 520 },
    { id: "mc3", week_start: "2025-01-20", target_tss: 540 },
    { id: "mc4", week_start: "2025-01-27", target_tss: 200 },
  ];
  const plan = (currentCtl: number | null) =>
    buildPeriodization({
      currentCtl,
      mesocycles: [
        { id: "m1", phase_id: 2, order_index: 1, start_date: "2025-01-06", end_date: "2025-02-02", microcycles: CUATRO },
      ],
    });

  it("TSB, CTL y rampa son los del MAPA de temporada del plan, semana a semana (por su lunes)", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(plan(60));
    formaDelFixture = formaConMapa(60, [
      { inicio: "2025-01-06", ctl: 61.2, atl: 70.4, tsb: -9.2, origen_forma: "prevista", fuente_carga: "sesiones", tss_forma: 500 },
      { inicio: "2025-01-13", ctl: 62.5, atl: 72.1, tsb: -9.6, origen_forma: "prevista", fuente_carga: "estimación", tss_forma: 520, delta_ctl: 1.3, tope_rampa: 8 },
      { inicio: "2025-01-20", ctl: 64, atl: 74, tsb: -10, origen_forma: "prevista", fuente_carga: "estimación", tss_forma: 540, delta_ctl: 9.5, tope_rampa: 8 },
      // La semana 4 no está en el mapa: sin forma, no se inventa.
    ]);
    fx.microcycle_plan_volume.push(
      { microcycle_id: "mc1", discipline_id: 2, planned_distance_m: null, planned_duration_s: 18000, planned_sessions_count: 3, notes: null },
      { microcycle_id: "mc1", discipline_id: 3, planned_distance_m: null, planned_duration_s: 14400, planned_sessions_count: 4, notes: null },
    );

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    const weeks = result!.weeks;
    expect(leerFormaDelPlan).toHaveBeenLastCalledWith(expect.anything(), "athlete-1", { planId: "p-1" });

    expect(weeks.map((w) => w.coach_metrics.tsb_projected)).toEqual([-9.2, -9.6, -10, null]);
    expect(weeks.map((w) => w.coach_metrics.ctl_projected)).toEqual([61.2, 62.5, 64, null]);
    expect(weeks.map((w) => w.coach_metrics.tsb_status)).toEqual(["carga", "carga", "carga", null]);
    expect(weeks.map((w) => w.coach_metrics.ramp_delta_ctl)).toEqual([null, 1.3, 9.5, null]);
    expect(weeks.map((w) => w.coach_metrics.ramp_exceeds_cap)).toEqual([false, false, true, false]);
    // La marca «≈» de la pantalla: de dónde sale la carga de la semana.
    expect(weeks.map((w) => w.coach_metrics.fuente_carga)).toEqual(["sesiones", "estimación", "estimación", null]);
    expect(result!.data_issues ?? []).toEqual([]);
    expect(result!.periodization.athlete.current_ctl).toBe(60);

    // Long ride / long run: heurística 30% de las horas totales de esa disciplina.
    expect(weeks[0]!.coach_metrics.long_ride_hours).toBeCloseTo(5 * 0.3, 5);
    expect(weeks[0]!.coach_metrics.long_run_hours).toBeCloseTo(4 * 0.3, 5);
    // Sesiones totales: 3 (ciclismo) + 4 (carrera) = 7.
    expect(weeks[0]!.coach_metrics.sessions_total).toBe(7);
  });

  it("el ACWR sale de la MISMA carga en TSS con la que se proyecta; el ECO no entra", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(plan(60));
    // ECO planeado en las cuatro semanas (horas × % de zona): otra moneda.
    for (const mc of CUATRO) {
      fx.microcycle_plan_volume.push({
        microcycle_id: mc.id,
        discipline_id: 2,
        planned_distance_m: null,
        planned_duration_s: mc.id === "mc4" ? 36000 : 3600,
        planned_sessions_count: 3,
        notes: null,
      });
      fx.microcycle_zone_targets.push({ microcycle_id: mc.id, zone_code: "Z2", target_pct: 100, is_manual_override: false });
    }
    formaDelFixture = formaConMapa(60, [
      { inicio: "2025-01-06", tss_forma: 500 },
      { inicio: "2025-01-13", tss_forma: 500 },
      { inicio: "2025-01-20", tss_forma: 500 },
      { inicio: "2025-01-27", tss_forma: 900 },
    ]);
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    const w4 = result!.weeks[3]!;
    expect(w4.eco_planned).not.toBeNull();
    // 900 / media(500, 500, 500) = 1,8 → ámbar. Con el ECO (×10 horas esa
    // semana) saldría otro número.
    expect(w4.coach_metrics.acwr).toBe(1.8);
    expect(w4.coach_metrics.acwr_status).toBe("ambar");
  });

  // Honestidad del ancla: sin CTL de partida NO se proyecta carga. Antes se
  // proyectaba desde 0 y salían TSB de −111/−167 y rampas de +26/+38 que
  // parecían medidos (plan real de un atleta con current_ctl=0 y 15,5 h/semana).
  it("sin ancla el mapa no trae forma: ni TSB ni rampa, y el ACWR sigue (no depende del ancla)", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(plan(null));
    formaDelFixture = formaConMapa(null, CUATRO.map((mc) => ({ inicio: mc.week_start, tss_forma: mc.target_tss! })));
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    for (const w of result!.weeks) {
      expect(w.coach_metrics.tsb_projected).toBeNull();
      expect(w.coach_metrics.tsb_status).toBeNull();
      expect(w.coach_metrics.ctl_projected).toBeNull();
      expect(w.coach_metrics.ramp_delta_ctl).toBeNull();
      expect(w.coach_metrics.ramp_exceeds_cap).toBe(false);
      expect(w.coach_metrics.fuente_carga).toBeNull();
    }
    expect(result!.weeks[2]!.coach_metrics.acwr).not.toBeNull();
    expect(result!.periodization.athlete.current_ctl).toBeNull();
  });

  it("si la forma no se pudo leer lo dice (`data_issues`: forma) y no pinta ni TSB ni ACWR", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(plan(60));
    formaDelFixture = { estado: "error", mensaje: "57014 statement timeout" };
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.data_issues).toContainEqual({ query: "forma", message: "57014 statement timeout" });
    for (const w of result!.weeks) {
      expect(w.coach_metrics.tsb_projected).toBeNull();
      expect(w.coach_metrics.acwr).toBeNull();
    }
    expect(result!.periodization.athlete.current_ctl).toBeNull();
  });

  it("si la CARGA REAL del ancla no se pudo leer, es «forma» no disponible, no un CTL desconocido", async () => {
    // Antes `formaDeHoy` devolvía null en un fallo de lectura y la Foto lo
    // pintaba igual que un atleta sin datos: celdas en «·» y ningún aviso.
    const fx = defaultFixture();
    fx.periodizations.push(plan(60));
    formaDelFixture = formaConMapa(null, CUATRO.map((mc) => ({ inicio: mc.week_start, tss_forma: 400 })), {
      formaDeHoy: { estado: "error", mensaje: "No se pudo leer la carga del atleta." },
    });
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.data_issues).toContainEqual({ query: "forma", message: "No se pudo leer la carga del atleta." });
  });

  it("lo que la forma no pudo leer entero (lo puesto, las carreras…) va como aviso aparte: «forma_parcial»", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(plan(60));
    formaDelFixture = formaConMapa(60, [{ inicio: "2025-01-06", ctl: 61, atl: 70, tsb: -9, origen_forma: "prevista" }], {
      avisos: ["No se pudieron leer los entrenos puestos: la forma se estima solo con los bloques (57014)."],
    });
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.data_issues).toContainEqual({
      query: "forma_parcial",
      message: "No se pudieron leer los entrenos puestos: la forma se estima solo con los bloques (57014).",
    });
    expect(result!.data_issues!.some((i) => i.query === "forma")).toBe(false);
    expect(result!.weeks[0]!.coach_metrics.tsb_projected).toBe(-9);
  });

  it("con el mapa del atleta YA leído (la página de su temporada) no vuelve a leer la forma", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(plan(60));
    vi.mocked(leerFormaDelPlan).mockClear();
    const mapa = {
      estado: "ok" as const,
      hoy: "2025-01-05",
      atleta: {
        id: "athlete-1",
        nombre: "A",
        horas: 8,
        origenHoras: "atleta",
        horasMaximas: null,
        ciclo: null,
        ctl: 60,
        forma: { fecha: "2025-01-05", ctl: 60, atl: 60 },
        modalidad: "triathlon" as const,
        edad: null,
        incluyeGimnasio: true,
        carreras: [],
        niveles: {},
      },
      plan: {
        id: "p-1",
        nombre: "Test Plan",
        inicio: "2025-01-06",
        fin: "2025-02-02",
        metodologiaId: null,
        guardado: {
          inicio: "2025-01-06",
          fin: "2025-02-02",
          bloques: [{ id: "m1", inicio: "2025-01-06", fin: "2025-02-02", phase_code: "base", objetivo: null, horas: null, tipos: {} }],
          semanas: CUATRO.map((mc) => ({ id: mc.id, lunes: mc.week_start, mesocycle_id: "m1", microcycle_type: null, huecos: 0 })),
        },
        trabajoPorSemana: {},
        bloquesAMano: {},
        entrenos: 0,
        hechos: 0,
        aMano: 0,
        casillasCompletas: true,
        vinculo: null,
      },
      otrosPlanes: [],
      carreras: [],
      mezclasPorBanda: { short: {}, long: {}, all: {} },
      metodologia: null,
      grupo: null,
      avisosDeLectura: [],
      forma: { estado: "ok" as const, ancla: { fecha: "2025-01-05", ctl: 60, atl: 60 } },
      avisosDeForma: [],
    };
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1", { mapa });
    expect(leerFormaDelPlan).not.toHaveBeenCalled();
    // La forma sale del mapa: el primer domingo ya está proyectado desde el ancla.
    expect(result!.weeks[0]!.coach_metrics.ctl_projected).not.toBeNull();
    expect(result!.periodization.athlete.current_ctl).toBe(60);
    // El mapa de OTRO plan no vale: se lee el de este.
    await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1", { mapa: { ...mapa, plan: { ...mapa.plan, id: "otro" } } });
    expect(leerFormaDelPlan).toHaveBeenCalledTimes(1);
  });

  it("una semana ya pasada (forma real) no lleva la marca de estimación", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(plan(60));
    formaDelFixture = formaConMapa(60, [
      { inicio: "2025-01-06", ctl: 58, atl: 50, tsb: 8, origen_forma: "real", fuente_carga: "estimación", tss_forma: 400 },
    ]);
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks[0]!.coach_metrics.tsb_projected).toBe(8);
    expect(result!.weeks[0]!.coach_metrics.fuente_carga).toBeNull();
  });

  it("returns null metrics gracefully when a week has no planned load at all", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        currentCtl: 50,
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
        ],
      }),
    );
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    const w = result!.weeks[0]!;
    expect(w.coach_metrics.acwr).toBeNull();
    expect(w.coach_metrics.acwr_status).toBe("gris");
    expect(w.coach_metrics.long_run_hours).toBeNull();
    expect(w.coach_metrics.long_ride_hours).toBeNull();
    expect(w.coach_metrics.sessions_total).toBeNull();
  });
});

describe("fetchPeriodizationFotoWithClient - weeks with tests", () => {
  it("attaches the test description to the matching microcycle", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 1,
            start_date: "2025-01-06",
            end_date: "2025-01-19",
            microcycles: [
              { id: "mc1", week_start: "2025-01-06" },
              { id: "mc2", week_start: "2025-01-13" },
            ],
          },
        ],
      }),
    );
    fx.microcycle_tests.push({
      microcycle_id: "mc2",
      description: "FTP de 20 min",
    });
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks[0].test).toBeNull();
    expect(result!.weeks[1].test).toBe("FTP de 20 min");
  });
});

/* -------------------------------------------------------------------------- */
/* Fila TIPO de la foto: nunca "—" en una semana que el motor sí periodizó     */
/* -------------------------------------------------------------------------- */

describe("fetchPeriodizationFotoWithClient - tipo de microciclo", () => {
  /** Meso de 5 semanas: el motor lo tipa CARGA×3 → IMPACTO → REC (pico único). */
  function fiveWeekMeso(types: Array<string | null>) {
    return buildPeriodization({
      mesocycles: [
        {
          id: "m1",
          phase_id: 1, // base
          order_index: 0,
          start_date: "2025-01-06",
          end_date: "2025-02-09",
          microcycles: [
            { id: "mc1", week_start: "2025-01-06", microcycle_type: types[0] },
            { id: "mc2", week_start: "2025-01-13", microcycle_type: types[1] },
            { id: "mc3", week_start: "2025-01-20", microcycle_type: types[2] },
            { id: "mc4", week_start: "2025-01-27", microcycle_type: types[3] },
            { id: "mc5", week_start: "2025-02-03", microcycle_type: types[4] },
          ],
        },
      ],
    });
  }

  it("deriva el tipo de las semanas con microcycle_type NULL en BD", async () => {
    // El caso real observado: el tipado quedó a medias en BD (solo la semana
    // IMPACTO persistida) mientras las HORAS sí salieron moduladas por el mismo
    // motor. La foto pintaba "—" justo en la descarga.
    const fx = defaultFixture();
    fx.periodizations.push(fiveWeekMeso([null, null, null, "IMPACTO", null]));

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks.map((w) => w.microcycle_type)).toEqual([
      "CARGA",
      "CARGA",
      "CARGA",
      "IMPACTO",
      "REC",
    ]);
    // Ninguna semana se queda sin etiqueta.
    expect(result!.weeks.every((w) => w.microcycle_type != null)).toBe(true);
  });

  it("marca como derivadas SOLO las semanas que no estaban en BD", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(fiveWeekMeso([null, null, null, "IMPACTO", null]));

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks.map((w) => w.microcycle_type_is_derived)).toEqual([
      true,
      true,
      true,
      false,
      true,
    ]);
  });

  it("el valor persistido manda sobre el derivado (respeta la edición del coach)", async () => {
    const fx = defaultFixture();
    // El coach marcó a mano la semana 2 como REC: el motor derivaría CARGA.
    fx.periodizations.push(fiveWeekMeso([null, "REC", null, null, null]));

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks[1].microcycle_type).toBe("REC");
    expect(result!.weeks[1].microcycle_type_is_derived).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Fila MESOCICLO: order_index es 0-based en BD → se numera por posición       */
/* -------------------------------------------------------------------------- */

describe("fetchPeriodizationFotoWithClient - mesocycle_label", () => {
  it("numera los bloques desde 1 aunque order_index sea 0-based", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(
      buildPeriodization({
        mesocycles: [
          {
            id: "m1",
            phase_id: 1,
            order_index: 0, // BD real: 0-based → antes la fila mostraba "0"
            start_date: "2025-01-06",
            end_date: "2025-01-12",
            microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
          },
          {
            id: "m2",
            phase_id: 2,
            order_index: 1,
            start_date: "2025-01-13",
            end_date: "2025-01-19",
            microcycles: [{ id: "mc2", week_start: "2025-01-13" }],
          },
        ],
      }),
    );
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks.map((w) => w.mesocycle_label)).toEqual(["1", "2"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Bugfix: Foto vacía por timeout silencioso (plan 00d6cfc5, 214 asignaciones */
/* en BD, pantalla vacía). Fija la conducta nueva: consulta fallida != vacío. */
/* -------------------------------------------------------------------------- */

function onePeriodizationWithOneWeek() {
  return buildPeriodization({
    mesocycles: [
      {
        id: "m1",
        phase_id: 1,
        order_index: 0,
        start_date: "2025-01-06",
        end_date: "2025-01-12",
        microcycles: [{ id: "mc1", week_start: "2025-01-06" }],
      },
    ],
  });
}

describe("fetchPeriodizationFotoWithClient - fallos de consulta fundacional (Q1)", () => {
  it("propaga (throw) cuando Q1a (periodizations) falla — no lo confunde con 'no existe'", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    fx.errors = {
      periodizations: { code: "57014", message: "canceling statement due to statement timeout" },
    };
    await expect(
      fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1"),
    ).rejects.toThrow(/Q1a/);
  });

  it("propaga (throw) cuando Q1b (mesocycles) falla", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    fx.errors = {
      mesocycles: { code: "57014", message: "canceling statement due to statement timeout" },
    };
    await expect(
      fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1"),
    ).rejects.toThrow(/Q1b/);
  });

  it("propaga (throw) cuando Q1c (microcycles) falla", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    fx.errors = {
      microcycles: { code: "57014", message: "canceling statement due to statement timeout" },
    };
    await expect(
      fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1"),
    ).rejects.toThrow(/Q1c/);
  });

  it("el mensaje del throw incluye el código Postgres para poder diagnosticarlo en logs", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    fx.errors = {
      periodizations: { code: "57014", message: "canceling statement due to statement timeout" },
    };
    await expect(
      fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1"),
    ).rejects.toThrow(/57014/);
  });

  it("cero filas SIN error sigue siendo 'no existe' (null) — no se convierte en throw", async () => {
    const fx = defaultFixture();
    // Ninguna periodización con ese id, ningún error inyectado.
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "missing-id");
    expect(result).toBeNull();
  });
});

describe("fetchPeriodizationFotoWithClient - fallos de consultas secundarias (data_issues)", () => {
  it("sin ningún fallo, data_issues queda vacío (no falsos positivos)", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.data_issues).toEqual([]);
  });

  it("una consulta secundaria caída (distribución de zona) NO tira la foto entera: weeks sigue poblado y el fallo queda registrado en data_issues", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    fx.errors = {
      microcycle_zone_distribution: {
        code: "57014",
        message: "canceling statement due to statement timeout",
      },
    };

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result).not.toBeNull();
    // El esqueleto de semanas viene de Q1 (sana): sigue presente. La foto NO
    // se pinta como "sin microciclos" solo porque una dimensión secundaria falló.
    expect(result!.weeks).toHaveLength(1);
    expect(result!.data_issues).toHaveLength(1);
    expect(result!.data_issues![0]!.query).toBe("zone_dist");
    expect(result!.data_issues![0]!.message).toContain("57014");
    // La zona vuelve vacía (mismo comportamiento defensivo de antes: `.data ??
    // []`) — lo que cambia es que ahora el fallo QUEDA REGISTRADO en vez de
    // desaparecer en un console.error que el coach nunca ve.
    expect(result!.weeks[0]!.zone_distribution.every((z) => Object.keys(z.sessions_by_discipline).length === 0)).toBe(true);
  });

  it("caso mixto: varias consultas secundarias fallan a la vez, TODAS quedan listadas (no solo la primera)", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    fx.errors = {
      microcycle_zone_distribution: {
        code: "57014",
        message: "canceling statement due to statement timeout",
      },
      workout_assignments: {
        code: "57014",
        message: "canceling statement due to statement timeout",
      },
    };

    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result).not.toBeNull();
    const queries = result!.data_issues!.map((i) => i.query).sort();
    expect(queries).toEqual(["assignments", "zone_dist"]);
  });

  it("un fallo de 'assignments' dista tss_real/eco_real de null, igual que 'sin datos' — la distinción vive en data_issues, no en el valor", async () => {
    const fx = defaultFixture();
    fx.periodizations.push(onePeriodizationWithOneWeek());
    fx.errors = {
      workout_assignments: {
        code: "57014",
        message: "canceling statement due to statement timeout",
      },
    };
    const result = await fetchPeriodizationFotoWithClient(fakeClient(fx), "p-1");
    expect(result!.weeks[0]!.tss_real).toBeNull();
    expect(result!.weeks[0]!.eco_real).toBeNull();
    expect(result!.data_issues!.some((i) => i.query === "assignments")).toBe(true);
  });
});
