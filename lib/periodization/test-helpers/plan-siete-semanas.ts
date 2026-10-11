/**
 * plan-siete-semanas.ts — FIXTURE compartido de los tests de «el motor no pisa
 * al entrenador» y del horizonte encendido: un olímpico de 7 semanas
 * (2 mesociclos), catálogo de un entreno por (disciplina, zona), sin gimnasio
 * salvo que el test siembre `microcycle_plan_volume`.
 *
 * SOLO para tests. Lo usan foto-fill-semanas-del-entrenador.test.ts y
 * horizonte-encendido.test.ts.
 */

import type { FakeRow, FakeTables } from "./fake-supabase";

export const MICRO_IDS = ["mc1", "mc2", "mc3", "mc4", "mc5", "mc6", "mc7"];
export const WEEK_STARTS = [
  "2026-01-05",
  "2026-01-12",
  "2026-01-19",
  "2026-01-26",
  "2026-02-02",
  "2026-02-09",
  "2026-02-16",
];
export const ZONE_TARGETS = [
  { zone_code: "Z1", target_pct: 15 },
  { zone_code: "Z2", target_pct: 50 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 15 },
  { zone_code: "Z5", target_pct: 7 },
  { zone_code: "Z6", target_pct: 3 },
];
export const CORE_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"] as const;
export const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];
export const ENDURANCE = DISCIPLINES.filter((d) => d.code !== "gimnasio");
export const LEVEL_ID = 60;
export const zoneId = (discId: number, zi: number) => discId * 100 + zi + 1;

export function makeTables(): FakeTables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [{ id: "AT1", weekly_hours_target: 10, available_days: [1, 2, 3, 4, 5, 6] }],
    athlete_goal_events: [{ sport: "triathlon", distance: "olympic", periodization_id: "P1" }],
    athlete_discipline_levels: [{ discipline_id: 1 }, { discipline_id: 2 }, { discipline_id: 3 }],
    athlete_levels: [{ id: LEVEL_ID, n: 6 }],
    objectives: [{ id: 1, code: "desarrollo_progresion" }],
    coach_dial_overrides: [],
    periodization_day_preferences: [],
    training_phases: [
      { id: 1, code: "base" },
      { id: 2, code: "especifico" },
    ],
    mesocycles: [
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1 },
      { id: "M2", periodization_id: "P1", loading_pattern: null, phase_id: 2 },
    ],
    microcycles: MICRO_IDS.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: i < 4 ? "M1" : "M2",
      week_start: WEEK_STARTS[i],
      target_tss: 300,
      materialized_at: null,
    })),
    microcycle_zone_targets: MICRO_IDS.flatMap((id) =>
      ZONE_TARGETS.map((z) => ({ microcycle_id: id, ...z })),
    ),
    disciplines: DISCIPLINES,
    zones: ENDURANCE.flatMap((d) =>
      CORE_ZONES.map((code, zi) => ({ id: zoneId(d.id, zi), code, discipline_id: d.id })),
    ),
    workouts: ENDURANCE.flatMap((d) =>
      CORE_ZONES.map((_code, zi) => ({
        id: d.id * 100 + zi + 1,
        variation_index: 1,
        hardness: null,
        workout_blocks: {
          discipline_id: d.id,
          zone_id: zoneId(d.id, zi),
          objective_id: 1,
          level_id: LEVEL_ID,
          estimated_tss: 50,
          family_id: null,
          hardness_span: null,
          progression_semantics: null,
        },
      })),
    ),
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    workout_assignments: [],
    plan_warnings: [],
  };
}

/**
 * Seis entrenos puestos A MANO en una semana, tal cual los escribe
 * `assignWorkout` (actions.ts): workout + fecha + `is_manual_override: true`,
 * sin carga por sesión.
 */
export function semanaDelEntrenador(microId: string, weekStart: string): FakeRow[] {
  const workouts = [102, 201, 302, 104, 202, 301];
  return workouts.map((workoutId, i) => {
    const d = new Date(`${weekStart}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return {
      id: `wa-coach-${microId}-${i}`,
      microcycle_id: microId,
      workout_id: workoutId,
      scheduled_date: d.toISOString().slice(0, 10),
      scheduled_time: null,
      session_id: null,
      custom_description: null,
      status: "planned",
      planned_tss: null,
      generated_status: null,
      is_manual_override: true,
    };
  });
}

export const filasDe = (tables: FakeTables, microId: string) =>
  (tables.workout_assignments ?? []).filter((r) => r.microcycle_id === microId);
