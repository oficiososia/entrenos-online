/**
 * foto-fill-horas-calendario.test.ts — LA FOTO Y EL CALENDARIO DICEN LAS MISMAS
 * HORAS PARA LA MISMA SEMANA.
 *
 * El bug (barrido funcional 13-oct): plan recién creado + «Rellenar foto», y en
 * la semana 1 la Foto daba 5 h 02 mientras el calendario sumaba 9 h 19 solo en
 * sus 7 sesiones medidas en tiempo. Ninguna de las dos vistas sumaba mal: la
 * Foto pinta el PRESUPUESTO (`microcycle_plan_volume.planned_duration_s`, ver
 * `hoursByDisc` en fetch-foto-core.ts) y el calendario la duración que MANDA
 * en cada asignación (`segundosDelEntrenoDirecto`, assignment-duration.ts). El
 * que mentía era el MOTOR: solo dimensionaba el largo contra las horas; el
 * resto heredaba la dosis del catálogo, indexada al nivel (rodaje Z2 de
 * carrera N6 = 85'), y el largo de carrera se capaba reservando 40' a cada una
 * de las otras sesiones — con 75' de carrera en 3 sesiones salía a 0'.
 *
 * Aquí, de punta a punta sobre la BD en memoria y las funciones reales
 * (`fillFotoGridCore` → `seedPlanVolumeCore` → `assignCatalogWorkouts`), con un
 * catálogo de dosis REALES de la base a nivel 6 y un triatleta de 6 h/semana:
 *   1. Cada semana, por disciplina medida en tiempo, el calendario suma lo que
 *      dice la Foto (±10 %, la tolerancia del modelo de horas) — salvo cuando
 *      la calidad sola ya no cabe, que es lo único que puede pasarse.
 *   2. La calidad (Z3+) conserva su dosis: no se recorta para cuadrar.
 *   3. El nado (metros) no recibe una duración inventada.
 *   4. El largo nunca es más corto que un rodaje de su semana.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { makeFakeSupabase, type FakeRow, type FakeTables } from "./test-helpers/fake-supabase";
import { segundosDelEntrenoDirecto } from "@/lib/workouts/assignment-duration";
import { SUELO_SESION_SUAVE_MIN, TOLERANCIA_PRESUPUESTO } from "./duracion-al-presupuesto";

/** Sábado antes del plan: ninguna semana vivida. */
const HOY = new Date(2026, 0, 3, 12, 0, 0);

const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];
const ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"] as const;
const zoneId = (d: number, zi: number) => d * 100 + zi + 1;
/**
 * Dosis de catálogo a NIVEL 6 (minutos), medias reales de `workout_blocks`
 * (consulta del 13-oct): bici Z2 170', carrera Z2 85'… El nado va en metros.
 */
const CATALOGO_N6_MIN: Record<number, readonly number[]> = {
  2: [65, 170, 28, 40, 15, 32],
  3: [45, 85, 42, 37, 21, 25],
};
const MICROS = ["mc1", "mc2", "mc3", "mc4"];
const WEEK_STARTS = ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"];

function tablas(): FakeTables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1", methodology_id: null }],
    athletes: [
      { id: "AT1", weekly_hours_target: 6, available_days: [1, 2, 3, 4, 5, 6, 7], includes_gym: false, modality: "triathlon" },
    ],
    athlete_goal_events: [
      { athlete_id: "AT1", sport: "triathlon", distance: "olympic", periodization_id: "P1", event_date: "2026-06-01" },
    ],
    athlete_discipline_levels: [1, 2, 3].map((d) => ({ athlete_id: "AT1", discipline_id: d, level_id: 6 })),
    athlete_levels: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 })),
    objectives: [{ id: 1, code: "desarrollo_progresion" }],
    coach_dial_overrides: [],
    periodization_day_preferences: [],
    training_phases: [{ id: 1, code: "base" }],
    mesocycles: [
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1, coach_limiter_discipline: null, weekly_hours_target: null },
    ],
    microcycles: MICROS.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: "M1",
      week_start: WEEK_STARTS[i],
      target_tss: 300,
    })),
    microcycle_zone_targets: MICROS.flatMap((id) =>
      [
        { zone_code: "Z1", target_pct: 15 },
        { zone_code: "Z2", target_pct: 55 },
        { zone_code: "Z3", target_pct: 10 },
        { zone_code: "Z4", target_pct: 12 },
        { zone_code: "Z5", target_pct: 5 },
        { zone_code: "Z6", target_pct: 3 },
      ].map((z) => ({ microcycle_id: id, ...z })),
    ),
    disciplines: DISCIPLINES,
    zones: [1, 2, 3].flatMap((d) => ZONES.map((code, zi) => ({ id: zoneId(d, zi), code, discipline_id: d }))),
    workouts: [1, 2, 3].flatMap((d) =>
      ZONES.map((_code, zi) => ({
        id: d * 100 + zi + 1,
        variation_index: 1,
        hardness: null,
        workout_blocks: {
          discipline_id: d,
          zone_id: zoneId(d, zi),
          objective_id: 1,
          level_id: 6,
          estimated_tss: 50,
          family_id: null,
          hardness_span: null,
          progression_semantics: null,
          target_duration_seconds: d === 1 ? null : CATALOGO_N6_MIN[d]![zi]! * 60,
          target_volume_meters: d === 1 ? 2500 : null,
        },
      })),
    ),
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    workout_assignments: [],
    plan_warnings: [],
  };
}

/** El RPC del sembrado de horas, escribiendo de verdad en la tabla en memoria. */
function cliente(t: FakeTables): SupabaseLike {
  return makeFakeSupabase(t, {
    upsertKeys: { microcycle_zone_distribution: ["microcycle_id", "zone_id", "discipline_id"] },
    rpc: async (_name: unknown, args: unknown) => {
      const filas = (args as { p_rows: FakeRow[] }).p_rows;
      t.microcycle_plan_volume = filas.map((r) => ({ ...r }));
      return { data: filas.length, error: null };
    },
  }).client as unknown as SupabaseLike;
}

interface SesionDelCalendario {
  disciplina: number;
  zona: string;
  segundos: number;
  planned_duration_s: number | null;
}

/** Lo que pinta el calendario: la duración que MANDA en cada asignación. */
function calendario(t: FakeTables, microId: string): SesionDelCalendario[] {
  const bloque = new Map(
    (t.workouts ?? []).map((w) => [
      w.id as number,
      w.workout_blocks as { discipline_id: number; zone_id: number; target_duration_seconds: number | null },
    ]),
  );
  return (t.workout_assignments ?? [])
    .filter((a) => a.microcycle_id === microId && a.workout_id != null)
    .map((a) => {
      const b = bloque.get(a.workout_id as number)!;
      const pds = (a.planned_duration_s as number | null) ?? null;
      return {
        disciplina: b.discipline_id,
        zona: ZONES[(b.zone_id % 100) - 1]!,
        segundos: segundosDelEntrenoDirecto({ planned_duration_s: pds, workout: { block: b } }),
        planned_duration_s: pds,
      };
    });
}

/** Lo que pinta la Foto: las horas planeadas de la disciplina (fetch-foto-core `hoursByDisc`). */
function foto(t: FakeTables, microId: string, disciplina: number): number {
  return (t.microcycle_plan_volume ?? [])
    .filter((r) => r.microcycle_id === microId && r.discipline_id === disciplina)
    .reduce((s, r) => s + ((r.planned_duration_s as number | null) ?? 0), 0);
}

const esCalidad = (zona: string) => zona !== "Z1" && zona !== "Z2";

describe("Rellenar foto · las horas del calendario cuadran con las de la Foto", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => vi.useRealTimers());

  async function rellenar() {
    const t = tablas();
    const r = await fillFotoGridCore(cliente(t), "P1", "overwrite", "COACH1");
    expect(r.ok).toBe(true);
    return t;
  }

  it("semana 1: bici y carrera suman en el calendario lo que dice la Foto (antes carrera 167' contra 75')", async () => {
    const t = await rellenar();
    for (const disc of [2, 3]) {
      const presupuesto = foto(t, "mc1", disc);
      expect(presupuesto).toBeGreaterThan(0);
      const asignado = calendario(t, "mc1")
        .filter((s) => s.disciplina === disc)
        .reduce((a, s) => a + s.segundos, 0);
      expect(Math.abs(asignado - presupuesto)).toBeLessThanOrEqual(presupuesto * TOLERANCIA_PRESUPUESTO);
    }
  });

  it("todas las semanas: solo se pasa del presupuesto lo que la CALIDAD no deja cuadrar", async () => {
    const t = await rellenar();
    for (const mc of MICROS) {
      for (const disc of [2, 3]) {
        const presupuesto = foto(t, mc, disc);
        const sesiones = calendario(t, mc).filter((s) => s.disciplina === disc);
        const asignado = sesiones.reduce((a, s) => a + s.segundos, 0);
        const calidad = sesiones.filter((s) => esCalidad(s.zona)).reduce((a, s) => a + s.segundos, 0);
        const suelos = sesiones.filter((s) => !esCalidad(s.zona)).length * SUELO_SESION_SUAVE_MIN * 60;
        const techo = Math.max(presupuesto * (1 + TOLERANCIA_PRESUPUESTO), calidad + suelos);
        expect(asignado, `${mc} disc ${disc}`).toBeLessThanOrEqual(techo);
        // Y por debajo, solo dentro de la tolerancia (las horas no se quedan sin usar).
        expect(asignado, `${mc} disc ${disc}`).toBeGreaterThanOrEqual(presupuesto * (1 - TOLERANCIA_PRESUPUESTO));
      }
    }
  });

  it("la calidad (Z3+) conserva su dosis de catálogo y el nado no recibe duración inventada", async () => {
    const t = await rellenar();
    const todas = MICROS.flatMap((mc) => calendario(t, mc));
    expect(todas.filter((s) => s.disciplina === 1).length).toBeGreaterThan(0);
    for (const s of todas) {
      if (s.disciplina === 1) expect(s.planned_duration_s).toBeNull();
      else if (esCalidad(s.zona)) expect(s.planned_duration_s).toBeNull();
    }
  });

  it("el largo nunca es más corto que un rodaje de su semana (antes, 10' de «largo» frente a 85' de rodaje)", async () => {
    const t = await rellenar();
    for (const mc of MICROS) {
      for (const disc of [2, 3]) {
        const suaves = calendario(t, mc).filter((s) => s.disciplina === disc && !esCalidad(s.zona));
        const conPlan = suaves.filter((s) => s.planned_duration_s != null);
        if (conPlan.length === 0) continue;
        // El largo es la suave con duración de plan más alta: ninguna suave lo supera.
        const largo = Math.max(...conPlan.map((s) => s.segundos));
        for (const s of suaves) expect(s.segundos, `${mc} disc ${disc}`).toBeLessThanOrEqual(largo);
      }
    }
  });
});
