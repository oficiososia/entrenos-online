/**
 * athletes.test.ts — el SCOPING por coach y el fail-soft, que son las dos
 * propiedades de las que depende la seguridad de este servidor.
 *
 * Contexto (ver `lib/mcp/config.ts`): el MCP consulta Supabase con una clave
 * server-side que SALTA la RLS, así que la propiedad la impone el código. Si
 * alguien quita un `.eq("coach_id", …)` en un refactor, la RLS no lo va a
 * atrapar — este test sí.
 *
 * Se verifica:
 * (a) `list_athletes` filtra por `coach_id` SIEMPRE, y por defecto oculta
 *     inactivos y atletas de prueba.
 * (b) El límite se recorta al techo (MAX_LIMIT) aunque se pida más.
 * (c) `get_athlete_context` busca por (id, coach_id): el atleta de otro coach
 *     devuelve `no_encontrado`, no sus datos.
 * (d) FAIL-SOFT: si `athlete_injuries` no existe en esta BD, la ficha se
 *     devuelve igual con `lesiones_activas: null` + aviso — "no lo sé", que
 *     no es lo mismo que un array vacío diciendo "no tiene lesiones".
 * (e) El PMC que se devuelve es el de HOY, calculado al vuelo con la misma
 *     función que el resto de la app (no la tabla congelada de snapshots).
 */

import { describe, it, expect, vi } from "vitest";

const { pmcMock } = vi.hoisted(() => ({ pmcMock: vi.fn() }));
vi.mock("@/lib/actividades/metrics-sql", () => ({
  getAthletePmcCompleto: pmcMock,
}));

import { getAthleteContext, listAthletes } from "./athletes";
import type { McpSupabase } from "./client";

/* -------------------------------------------------------------------------- */
/* Mock encadenable (patrón de lib/search/global-search.test.ts)               */
/* -------------------------------------------------------------------------- */

interface RecordedCall {
  method: string;
  args: unknown[];
}

interface Builder {
  calls: RecordedCall[];
  [key: string]: unknown;
}

const CHAIN_METHODS = [
  "select",
  "eq",
  "in",
  "is",
  "gte",
  "lte",
  "or",
  "not",
  "order",
  "limit",
  "range",
  "insert",
] as const;

function chainable(response: unknown): Builder {
  const calls: RecordedCall[] = [];
  const obj: Builder = { calls };
  for (const m of CHAIN_METHODS) {
    obj[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return obj;
    };
  }
  for (const m of ["maybeSingle", "single"]) {
    obj[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return Promise.resolve(response);
    };
  }
  obj["then"] = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(response).then(resolve);
  return obj;
}

function makeSupabase(responses: Record<string, unknown>) {
  const builders = new Map<string, Builder[]>();
  const fromSpy = vi.fn((table: string) => {
    const builder = chainable(responses[table] ?? { data: [], error: null });
    const list = builders.get(table) ?? [];
    list.push(builder);
    builders.set(table, list);
    return builder;
  });
  return {
    supabase: { from: fromSpy } as unknown as McpSupabase,
    fromSpy,
    callsOf: (table: string) =>
      (builders.get(table) ?? []).flatMap((b) => b.calls),
  };
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const COACH = "coach-1";
const HOY = "2026-08-03";

const CATALOGOS = {
  disciplines: { data: [{ id: 1, code: "natacion" }, { id: 2, code: "ciclismo" }, { id: 3, code: "carrera" }], error: null },
  athlete_levels: { data: [{ id: 7, n: 7 }, { id: 5, n: 5 }], error: null },
};

const ATHLETE_ROWS = [
  {
    id: "ath-1",
    first_name: "Ana",
    last_name: "García",
    modality: "triatlon",
    weekly_hours_target: 10,
    is_active: true,
    is_test: false,
  },
];

describe("listAthletes", () => {
  it("filtra SIEMPRE por coach_id y oculta inactivos y atletas de prueba", async () => {
    const { supabase, callsOf } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: ATHLETE_ROWS, error: null },
    });

    await listAthletes(supabase, COACH, {}, HOY);

    const eqs = callsOf("athletes").filter((c) => c.method === "eq");
    expect(eqs).toContainEqual({ method: "eq", args: ["coach_id", COACH] });
    expect(eqs).toContainEqual({ method: "eq", args: ["is_active", true] });
    expect(eqs).toContainEqual({ method: "eq", args: ["is_test", false] });
  });

  it("con incluir_inactivos/incluir_test deja de filtrar por esas columnas, pero NO por coach_id", async () => {
    const { supabase, callsOf } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: ATHLETE_ROWS, error: null },
    });

    await listAthletes(
      supabase,
      COACH,
      { incluir_inactivos: true, incluir_test: true },
      HOY,
    );

    const eqs = callsOf("athletes").filter((c) => c.method === "eq");
    expect(eqs).toEqual([{ method: "eq", args: ["coach_id", COACH] }]);
  });

  it("recorta el límite al techo de 50 aunque se pida más", async () => {
    const { supabase, callsOf } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: ATHLETE_ROWS, error: null },
    });

    await listAthletes(supabase, COACH, { limite: 5000 }, HOY);

    expect(callsOf("athletes")).toContainEqual({ method: "limit", args: [50] });
  });

  it("compone niveles, evento A y el PMC más reciente", async () => {
    const { supabase, callsOf } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: ATHLETE_ROWS, error: null },
      athlete_discipline_levels: {
        data: [
          { athlete_id: "ath-1", discipline_id: 1, level_id: 7 },
          { athlete_id: "ath-1", discipline_id: 3, level_id: 5 },
        ],
        error: null,
      },
      athlete_goal_events: {
        data: [
          {
            id: "ev-1",
            athlete_id: "ath-1",
            name: "IM Vitoria",
            event_date: "2026-08-13",
            priority: "A",
            distance: "ironman",
            sport: "triatlon",
            target_ctl: 90,
          },
        ],
        error: null,
      },
    });

    pmcMock.mockImplementation(async (_sb: unknown, id: string) =>
      id === "ath-1"
        ? {
            global: [
              { date: "2026-08-02", tss: 40, ctl: 55, atl: 63, tsb: -8 },
            ],
            porDisciplina: { 1: [], 2: [], 3: [] },
          }
        : null,
    );
    const res = await listAthletes(supabase, COACH, {}, HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;

    const a = res.atletas[0]!;
    expect(a.nombre).toBe("Ana García");
    expect(a.niveles).toEqual({ natacion: 7, carrera: 5 });
    // El CTL es el del PMC calculado al vuelo: ya no hay `current_ctl`
    // guardado (se quedó en 15,8 el 29-ago).
    expect(a.ctl).toBe(55);
    expect(a.tsb).toBe(-8);
    expect(a.pmc_fecha).toBe("2026-08-02");
    expect(a.evento_a?.dias_restantes).toBe(10);
    expect(pmcMock).toHaveBeenCalledWith(expect.anything(), "ath-1");
    expect(callsOf("athlete_performance_history")).toEqual([]);
  });

  it("sin atletas devuelve lista vacía sin reventar", async () => {
    const { supabase } = makeSupabase({ ...CATALOGOS, athletes: { data: [], error: null } });
    const res = await listAthletes(supabase, COACH, {}, HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.atletas).toEqual([]);
    expect(res.pagina.truncado).toBe(false);
  });

  it("un error de BD sale como error tipado, no como excepción", async () => {
    const { supabase } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: null, error: { code: "57014", message: "statement timeout" } },
    });
    const res = await listAthletes(supabase, COACH, {}, HOY);
    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("error_bd");
  });
});

describe("getAthleteContext", () => {
  const FICHA = {
    id: "ath-1",
    first_name: "Ana",
    last_name: "García",
    modality: "triatlon",
    is_active: true,
    available_days: [1, 3, 5, 6],
    weekly_hours_target: 10,
    min_weekly_hours: 8,
    max_weekly_hours: 12,
    includes_gym: true,
    body_weight_kg: 58,
    gender: "F",
    menstrual_cycle_tracking: false,
    performance_limiter_swim: "economy",
    performance_limiter_bike: null,
    performance_limiter_run: null,
    recovery_cycle_weeks: 4,
    athlete_coach_notes: { notes: "Prefiere madrugar." },
  };

  it("busca por (id, coach_id): el atleta de otro coach es no_encontrado", async () => {
    const { supabase, callsOf } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: null, error: null },
    });

    const res = await getAthleteContext(supabase, COACH, "ath-de-otro", HOY);

    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("no_encontrado");

    const eqs = callsOf("athletes").filter((c) => c.method === "eq");
    expect(eqs).toContainEqual({ method: "eq", args: ["coach_id", COACH] });
    expect(eqs).toContainEqual({ method: "eq", args: ["id", "ath-de-otro"] });
  });

  it("FAIL-SOFT: sin tabla athlete_injuries devuelve la ficha con lesiones null + aviso", async () => {
    const { supabase } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: FICHA, error: null },
      athlete_injuries: {
        data: null,
        error: { code: "42P01", message: 'relation "athlete_injuries" does not exist' },
      },
    });

    const res = await getAthleteContext(supabase, COACH, "ath-1", HOY);

    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.lesiones_activas).toBeNull();
    expect(res.avisos.join(" ")).toMatch(/Lesiones no disponibles/u);
    // La ficha sigue completa: el fail-soft no puede vaciar el resto.
    expect(res.dias_disponibles).toEqual([1, 3, 5, 6]);
    expect(res.limitadores.natacion).toBe("economy");
    expect(res.notas_coach).toBe("Prefiere madrugar.");
  });

  it("con la tabla presente, mapea las lesiones vigentes", async () => {
    const { supabase, callsOf } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: FICHA, error: null },
      athlete_injuries: {
        data: [
          {
            id: "inj-1",
            body_zone: "gemelo_soleo",
            side: "der",
            status: "activa",
            severity: "moderada",
            title: "Sobrecarga",
            started_on: "2026-07-28",
          },
        ],
        error: null,
      },
      // Las restricciones viven en sus etapas.
      injury_stages: {
        data: [
          {
            id: "e1",
            injury_id: "inj-1",
            orden: 1,
            etapa: "aguda",
            inicio_previsto: "2026-07-28",
            inicio_real: "2026-07-28",
            fin_previsto: null,
            fin_real: null,
            restrictions: ["tope_zona:carrera:Z2"],
            solo_aviso: [],
          },
        ],
        error: null,
      },
    });

    const res = await getAthleteContext(supabase, COACH, "ath-1", HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.lesiones_activas).toHaveLength(1);
    expect(res.lesiones_activas![0]!.zona).toBe("gemelo_soleo");
    expect(res.lesiones_activas![0]).toMatchObject({ etapa: "aguda", restricciones: ["tope_zona:carrera:Z2"] });
    expect(res.avisos).toEqual([]);

    // Solo lesiones en vigor, no el histórico entero.
    expect(callsOf("athlete_injuries")).toContainEqual({
      method: "in",
      args: ["status", ["activa", "recuperandose"]],
    });
  });

  it("traduce umbrales y overrides al código de disciplina", async () => {
    const { supabase } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: FICHA, error: null },
      athlete_thresholds: {
        data: [
          {
            discipline_id: 1,
            threshold_pace_seconds: 95,
            threshold_cycling_decimal: null,
            updated_at: "2026-07-01T00:00:00Z",
          },
        ],
        error: null,
      },
      athlete_zone_overrides: {
        data: [
          { discipline_id: 2, zone_code: "Z4", low_value: 3.1, high_value: 3.6 },
        ],
        error: null,
      },
    });

    const res = await getAthleteContext(supabase, COACH, "ath-1", HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.umbrales[0]).toMatchObject({ disciplina: "natacion", ritmo_umbral_s: 95 });
    expect(res.overrides_zona[0]).toMatchObject({ disciplina: "ciclismo", zona: "Z4" });
  });

  it("los años van POR DISCIPLINA y solo los declarados (sin global, sin ceros inventados)", async () => {
    const { supabase } = makeSupabase({
      ...CATALOGOS,
      athletes: { data: FICHA, error: null },
      athlete_discipline_levels: {
        data: [
          { athlete_id: "ath-1", discipline_id: 1, level_id: 7, years_experience: 12 },
          { athlete_id: "ath-1", discipline_id: 3, level_id: 5, years_experience: null },
        ],
        error: null,
      },
    });

    const res = await getAthleteContext(supabase, COACH, "ath-1", HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.anios_por_disciplina).toEqual({ natacion: 12 });
    expect(res).not.toHaveProperty("anios_entrenando");
  });
});
