/**
 * plan.test.ts — `get_plan_state`.
 *
 * (a) SCOPING: la periodización se busca con el filtro de propiedad sobre la
 *     tabla embebida (`athletes.coach_id`), de modo que un plan de otro coach
 *     devuelve `no_encontrado` en vez de sus datos.
 * (b) FAIL-SOFT: `plan_warnings` falta en `lib/database.types.ts` y puede
 *     faltar en la BD; si la query falla, el estado del plan se devuelve igual
 *     con `avisos_plan: null` y una nota — no se tumba la tool entera.
 * (c) La semana ACTUAL se elige por contención de la fecha, y su ECO sale de
 *     `plannedEcoFromZonePct` (la misma función que la foto de la app).
 */

import { describe, it, expect, vi } from "vitest";

import type { McpSupabase } from "./client";
import { getPlanState } from "./plan";
import { filaASesion, type FilaDeSesionTipo } from "@/lib/periodization/mini-semana-queries";
import { textoDeLaSesion } from "@/lib/periodization/mini-semana";

interface RecordedCall {
  method: string;
  args: unknown[];
}

interface Builder {
  calls: RecordedCall[];
  [key: string]: unknown;
}

/** Una respuesta fija, o una función del texto del `select` (para distinguir columnas). */
type Respuesta = unknown | ((select: string) => unknown);

function chainable(response: Respuesta): Builder {
  const calls: RecordedCall[] = [];
  const obj: Builder = { calls };
  let select = "";
  for (const m of ["select", "eq", "in", "is", "gte", "lte", "order", "limit"]) {
    obj[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      if (m === "select") select = String(args[0] ?? "");
      return obj;
    };
  }
  const resuelve = () => (typeof response === "function" ? (response as (s: string) => unknown)(select) : response);
  for (const m of ["maybeSingle", "single"]) {
    obj[m] = () => Promise.resolve(resuelve());
  }
  obj["then"] = (resolve: (v: unknown) => unknown) => Promise.resolve(resuelve()).then(resolve);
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
    callsOf: (table: string) => (builders.get(table) ?? []).flatMap((b) => b.calls),
  };
}

const COACH = "coach-1";
const HOY = "2026-08-05";

const PLAN_ROW = {
  id: "per-1",
  name: "Ironman Vitoria 2027",
  start_date: "2026-01-05",
  end_date: "2027-07-11",
  notes: null,
  methodology_id: "meth-cejuela",
  athlete_id: "ath-1",
  athletes: { id: "ath-1", first_name: "Ana", last_name: "García" },
};

function baseResponses(extra: Record<string, unknown> = {}) {
  return {
    periodizations: { data: PLAN_ROW, error: null },
    training_phases: {
      data: [
        { id: 1, code: "base" },
        { id: 3, code: "pico" },
      ],
      error: null,
    },
    mesocycles: {
      data: [
        {
          id: "meso-1",
          phase_id: 1,
          start_date: "2026-07-06",
          end_date: "2026-08-02",
          order_index: 1,
          loading_pattern: "3+1",
          weekly_hours_target: 10,
          coach_block_mode: "base",
          coach_block_objective: "Construir base aeróbica",
          coach_limiter_discipline: "natacion",
        },
        {
          id: "meso-2",
          phase_id: 3,
          start_date: "2026-08-03",
          end_date: "2026-08-30",
          order_index: 2,
          loading_pattern: "3+1",
          weekly_hours_target: 12,
          coach_block_mode: "calidad",
          coach_block_objective: null,
          coach_limiter_discipline: null,
        },
      ],
      error: null,
    },
    microcycles: {
      data: [
        { id: "micro-1", mesocycle_id: "meso-2", week_start: "2026-08-03", microcycle_type: "CARGA", target_tss: 430 },
        { id: "micro-2", mesocycle_id: "meso-2", week_start: "2026-08-10", microcycle_type: "IMPACTO", target_tss: 470 },
      ],
      error: null,
    },
    disciplines: {
      data: [{ id: 1, code: "natacion" }, { id: 2, code: "ciclismo" }, { id: 3, code: "carrera" }],
      error: null,
    },
    microcycle_plan_volume: {
      data: [
        { discipline_id: 1, planned_duration_s: 7200, planned_sessions_count: 3 },
        { discipline_id: 2, planned_duration_s: 14400, planned_sessions_count: 3 },
      ],
      error: null,
    },
    microcycle_zone_targets: {
      data: [
        { zone_code: "Z2", target_pct: 80 },
        { zone_code: "Z4", target_pct: 20 },
      ],
      error: null,
    },
    workout_assignments: { data: [{ id: "as-1" }, { id: "as-2" }], error: null },
    plan_warnings: { data: [{ code: "horas_asumidas", message: "Horas asumidas" }], error: null },
    ai_workout_proposals: { data: [{ id: "p1" }], error: null },
    ...extra,
  };
}

describe("getPlanState", () => {
  it("acota la periodización al coach por el embed de athletes", async () => {
    const { supabase, callsOf } = makeSupabase(baseResponses());

    await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);

    const eqs = callsOf("periodizations").filter((c) => c.method === "eq");
    expect(eqs).toContainEqual({ method: "eq", args: ["athletes.coach_id", COACH] });
    expect(eqs).toContainEqual({ method: "eq", args: ["id", "per-1"] });
  });

  it("un plan de otro coach devuelve no_encontrado", async () => {
    const { supabase } = makeSupabase(
      baseResponses({ periodizations: { data: null, error: null } }),
    );
    const res = await getPlanState(supabase, COACH, { periodization_id: "per-ajeno" }, HOY);
    expect("error" in res && res.error.codigo).toBe("no_encontrado");
  });

  it("sin periodization_id ni athlete_id es entrada_invalida", async () => {
    const { supabase } = makeSupabase(baseResponses());
    const res = await getPlanState(supabase, COACH, {}, HOY);
    expect("error" in res && res.error.codigo).toBe("entrada_invalida");
  });

  it("compone mesociclos con fase, marca el actual y calcula sus semanas", async () => {
    const { supabase } = makeSupabase(baseResponses());
    const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;

    expect(res.mesociclos).toHaveLength(2);
    expect(res.mesociclos[0]).toMatchObject({ fase: "base", semanas: 4, actual: false });
    expect(res.mesociclos[1]).toMatchObject({
      fase: "pico",
      modo_coach: "calidad",
      semanas: 4,
      actual: true,
    });
  });

  it("elige la semana que contiene HOY y calcula horas y ECO planificados", async () => {
    const { supabase } = makeSupabase(baseResponses());
    const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;

    expect(res.semana_actual?.microcycle_id).toBe("micro-1");
    expect(res.semana_actual?.semana_inicio).toBe("2026-08-03");
    // 7200 + 14400 s = 6 h
    expect(res.semana_actual?.horas_planificadas).toBe(6);
    expect(res.semana_actual?.segundos_por_disciplina).toEqual({
      natacion: 7200,
      ciclismo: 14400,
    });
    // ECO = Σ (min_en_zona × valor_zona × factor_disciplina) con Z2=2 y Z4=4
    // (Tabla 2 de Cejuela 2011; hasta el 21-oct-2026 Z4 valía 8 y salía 672):
    //   natación 120' × (0.8×2 + 0.2×4) × 0.75 = 216
    //   ciclismo 240' × (0.8×2 + 0.2×4) × 0.50 = 288
    expect(res.semana_actual?.eco_planificado).toBe(504);
    expect(res.semana_actual?.asignaciones).toBe(2);
  });

  it("sin reparto de zonas, el ECO es null en vez de una cifra a medias", async () => {
    const { supabase } = makeSupabase(
      baseResponses({ microcycle_zone_targets: { data: [], error: null } }),
    );
    const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.semana_actual?.eco_planificado).toBeNull();
    expect(res.semana_actual?.horas_planificadas).toBe(6);
  });

  it("FAIL-SOFT: sin tabla plan_warnings devuelve avisos_plan null + nota", async () => {
    const { supabase } = makeSupabase(
      baseResponses({
        plan_warnings: {
          data: null,
          error: { code: "42P01", message: 'relation "plan_warnings" does not exist' },
        },
      }),
    );

    const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;

    expect(res.avisos_plan).toBeNull();
    expect(res.notas.join(" ")).toMatch(/plan_warnings ausente/u);
    // El resto del estado sigue completo.
    expect(res.mesociclos).toHaveLength(2);
    expect(res.semana_actual).not.toBeNull();
  });

  it("cuenta lo pendiente por validar acotado al coach", async () => {
    const { supabase, callsOf } = makeSupabase(baseResponses());
    const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
    expect("error" in res).toBe(false);
    if ("error" in res) return;

    expect(res.pendientes.propuestas_entreno).toBe(1);
    const eqs = callsOf("ai_workout_proposals").filter((c) => c.method === "eq");
    expect(eqs).toContainEqual({ method: "eq", args: ["user_id", COACH] });
    expect(eqs).toContainEqual({ method: "eq", args: ["status", "pending"] });

    // Retirada del wizard D4.3: `ai_plan_proposals` ya no se lee aquí.
    expect(callsOf("ai_plan_proposals")).toHaveLength(0);
  });

  describe("mini semana de cada bloque (fail-soft)", () => {
    const mesosBase = (baseResponses().mesocycles as { data: Array<Record<string, unknown>> }).data;
    const fila: FilaDeSesionTipo = {
      id: "s1",
      mesocycle_id: "meso-2",
      day_of_week: 6,
      orden: 1,
      discipline: "natacion",
      tipo: "larga",
      zonas: null,
      caracter: "base",
      duracion_s: 5400,
      nota: null,
    };

    it("un bloque con mini semana propia la lista como texto; el otro hereda la de la temporada", async () => {
      const { supabase } = makeSupabase(
        baseResponses({
          mesocycles: (sel: string) => ({
            data: mesosBase.map((m) => (sel.includes("semana_tipo_propia") ? { ...m, semana_tipo_propia: m.id === "meso-2" } : m)),
            error: null,
          }),
          mesocycle_week_sessions: { data: [fila], error: null },
        }),
      );
      const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
      expect("error" in res).toBe(false);
      if ("error" in res) return;
      const esperada = filaASesion(fila);
      expect(esperada).not.toBeNull();
      expect(res.mesociclos[1].mini_semana).toEqual({
        origen: "propia",
        sesiones: [textoDeLaSesion(esperada!)],
      });
      expect(res.mesociclos[0].mini_semana).toEqual({ origen: "temporada", sesiones: [] });
      expect(res.notas).toEqual([]);
    });

    it("la semana tipo de la temporada se muestra como sesiones de larga y calidad", async () => {
      const { supabase } = makeSupabase(
        baseResponses({
          periodization_day_preferences: {
            data: [{ slot_kind: "larga", day_of_week: 6, disciplines: { code: "ciclismo" } }],
            error: null,
          },
        }),
      );
      const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
      expect("error" in res).toBe(false);
      if ("error" in res) return;
      expect(res.mesociclos[0].mini_semana?.origen).toBe("temporada");
      expect(res.mesociclos[0].mini_semana?.sesiones).toHaveLength(1);
    });

    it("sin la columna semana_tipo_propia (migración pendiente): todos heredan la temporada y se avisa", async () => {
      const { supabase } = makeSupabase(
        baseResponses({
          mesocycles: (sel: string) =>
            sel.includes("semana_tipo_propia")
              ? { data: null, error: { code: "42703", message: 'column "semana_tipo_propia" does not exist' } }
              : { data: mesosBase, error: null },
        }),
      );
      const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
      expect("error" in res).toBe(false);
      if ("error" in res) return;
      expect(res.mesociclos).toHaveLength(2);
      expect(res.mesociclos.every((m) => m.mini_semana?.origen === "temporada")).toBe(true);
      expect(res.notas.join(" ")).toMatch(/Mini semana por bloque no disponible/u);
    });

    it("sin la tabla mesocycle_week_sessions no falla: la propia cae a la de la temporada", async () => {
      const { supabase } = makeSupabase(
        baseResponses({
          mesocycles: (sel: string) => ({
            data: mesosBase.map((m) => (sel.includes("semana_tipo_propia") ? { ...m, semana_tipo_propia: true } : m)),
            error: null,
          }),
          mesocycle_week_sessions: { data: null, error: { code: "42P01", message: 'relation "mesocycle_week_sessions" does not exist' } },
        }),
      );
      const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
      expect("error" in res).toBe(false);
      if ("error" in res) return;
      expect(res.mesociclos.every((m) => m.mini_semana?.origen === "temporada")).toBe(true);
      expect(res.semana_actual).not.toBeNull();
    });

    it("un fallo de lectura de las sesiones deja mini_semana null y una nota, sin tumbar el plan", async () => {
      const { supabase } = makeSupabase(
        baseResponses({
          mesocycles: (sel: string) => ({
            data: mesosBase.map((m) => (sel.includes("semana_tipo_propia") ? { ...m, semana_tipo_propia: true } : m)),
            error: null,
          }),
          mesocycle_week_sessions: { data: null, error: { code: "XX000", message: "boom" } },
        }),
      );
      const res = await getPlanState(supabase, COACH, { periodization_id: "per-1" }, HOY);
      expect("error" in res).toBe(false);
      if ("error" in res) return;
      expect(res.mesociclos.every((m) => m.mini_semana === null)).toBe(true);
      expect(res.notas.join(" ")).toMatch(/No se pudo leer la mini semana/u);
      expect(res.mesociclos).toHaveLength(2);
    });
  });
});
