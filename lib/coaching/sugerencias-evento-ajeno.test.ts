/**
 * FALLO 3 · Un plan SIN evento se anclaba en eventos AJENOS.
 *
 * Medido en producción (2026-09-21), plan creado sin evento objetivo: el panel
 * de Sugerencias del calendario repetía en las 8 semanas
 *
 *   «Quedan 0 semanas para la competición y solo 0% del tiempo es Z4+»
 *
 * anclado en un ironman del 2026-07-19 — DOS MESES ANTES de que empezara el
 * plan, y vinculado a OTRA periodización. Nueve avisos alarmistas diciéndole al
 * entrenador que meta trabajo de competición porque la carrera es "esta
 * semana", en un plan que no tiene carrera.
 *
 * La causa: `getMicrocycleSuggestions` resolvía el evento con
 * `find(periodization_id === id) ?? find(priority === "A")`. Ese segundo
 * término coge la primera carrera A del ATLETA, de cualquier plan.
 *
 * LA FUENTE ÚNICA: `selectPlanLinkedEvent`. La carrera de un plan es la
 * VINCULADA y ninguna otra; sin vinculado, `weeksToEvent` es null y
 * `ruleSpecificity` se calla sola. Que `periodization_id` sea nullable es lo
 * que hace expresable la distinción "evento del atleta" vs "evento del plan":
 * es doctrina, no un hueco que tapar con un fallback.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchPeriodizationById = vi.fn();
vi.mock("@/lib/periodization/queries", () => ({
  fetchPeriodizationById: (id: string) => fetchPeriodizationById(id),
}));

const fetchGoalEventsByAthlete = vi.fn();
vi.mock("@/lib/periodization/goal-events-queries", () => ({
  fetchGoalEventsByAthlete: (...args: unknown[]) => fetchGoalEventsByAthlete(...args),
}));

vi.mock("@/lib/periodization/ciclo-de-recuperacion", () => ({
  fetchCicloDeRecuperacion: vi.fn(async () => null),
}));

vi.mock("@/lib/periodization/mesocycle-progression", () => ({
  resolveWeekPlansByMicrocycle: vi.fn(() => new Map()),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ in: () => ({ data: [], error: null }) }) }),
    }),
  })),
}));

import { getMicrocycleSuggestions } from "./analysis-queries";

/* -------------------------------------------------------------------------- */
/* Fixture                                                                     */
/* -------------------------------------------------------------------------- */

const PLAN_ID = "plan-de-este-coach";
const OTRO_PLAN_ID = "otra-periodizacion";

/**
 * Semana con 60' en Z2 y NADA en Z4+ — el caso exacto del informe
 * ("solo 0% del tiempo es Z4+"), que es lo que dispara `specificity:near`
 * cuando el motor se cree que la carrera está encima.
 */
function semana(id: string, weekStart: string) {
  return {
    id,
    week_start: weekStart,
    microcycle_type: null,
    assignments: [
      {
        id: `a-${id}`,
        microcycle_id: id,
        scheduled_date: weekStart,
        scheduled_time: null,
        workout_id: 1,
        session_id: null,
        custom_description: null,
        status: "planned",
        athlete_feedback: null,
        athlete_rpe: null,
        athlete_feeling: null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
        override_warmup_session: null,
        override_cooldown_session: null,
        planned_tss: null,
        generated_status: null,
        session: null,
        workout: {
          id: 1,
          description: "60' continuo en Z2",
          structure: null,
          block: {
            id: 1,
            zone_code: "Z2",
            disc_code: "ciclismo",
            obj_name: null,
            target_duration_seconds: 3600,
            target_volume_meters: null,
          },
        },
        duration_seconds: 3600,
        volume_meters: null,
        notes: null,
      },
    ],
  };
}

function plan() {
  return {
    id: PLAN_ID,
    name: "Plan sin evento",
    start_date: "2026-09-21",
    end_date: "2026-11-15",
    athlete: { id: "AT1", name: "Atleta" },
    mesocycles: [
      {
        id: "M1",
        order_index: 0,
        phase: { code: "base", name: "Base" },
        microcycles: [
          semana("mc1", "2026-09-21"),
          semana("mc2", "2026-09-28"),
          semana("mc3", "2026-10-05"),
        ],
      },
    ],
  };
}

/** El ironman del informe: del ATLETA, de OTRO plan, y ya pasado. */
const IRONMAN_AJENO = {
  id: "ev-ajeno",
  name: "Ironman Vitoria",
  event_date: "2026-07-19",
  priority: "A",
  sport: "triathlon",
  distance: "ironman",
  periodization_id: OTRO_PLAN_ID,
};

async function specificityTitles(events: unknown[]): Promise<string[]> {
  fetchPeriodizationById.mockResolvedValue(plan());
  fetchGoalEventsByAthlete.mockResolvedValue(events);
  const out = await getMicrocycleSuggestions(PLAN_ID);
  return out
    .flatMap((m) => m.suggestions)
    .filter((s) => s.principle === "specificity")
    .map((s) => s.detail);
}

beforeEach(() => {
  fetchPeriodizationById.mockReset();
  fetchGoalEventsByAthlete.mockReset();
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("getMicrocycleSuggestions — un plan sin evento no toma prestada la carrera de otro", () => {
  it("EL FALLO: ironman de OTRA periodización → NI UN aviso de «Quedan N semanas para la competición»", async () => {
    const detalles = await specificityTitles([IRONMAN_AJENO]);

    expect(detalles).toEqual([]);
    expect(detalles.join(" ")).not.toMatch(/para la competición/u);
  });

  it("CONTROL (el test no es vacío): con el MISMO evento vinculado a ESTE plan, el aviso sí sale", async () => {
    const detalles = await specificityTitles([
      { ...IRONMAN_AJENO, periodization_id: PLAN_ID },
    ]);

    expect(detalles.length).toBeGreaterThan(0);
    expect(detalles.join(" ")).toMatch(/para la competición/u);
  });

  it("el atleta sin ningún evento se comporta igual que el atleta con eventos ajenos", async () => {
    expect(await specificityTitles([])).toEqual([]);
  });

  it("varios eventos ajenos (ninguno de este plan) siguen sin anclar nada", async () => {
    const detalles = await specificityTitles([
      IRONMAN_AJENO,
      { ...IRONMAN_AJENO, id: "ev-2", name: "Media Valencia", event_date: "2026-11-16", distance: "half_marathon" },
    ]);

    expect(detalles).toEqual([]);
  });
});
