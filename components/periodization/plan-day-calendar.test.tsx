// @vitest-environment jsdom

/**
 * Tests para `PlanDayCalendar` — concretamente el cuerpo de la celda del día.
 *
 * El bug: la celda pintaba el `description` CRUDO del catálogo. Esa notación
 * (`lib/workouts/stringify.ts`) pega la medida a la zona SIN espacio y usa
 * metros crudos porque está pensada para el borde de la piscina ("400Z3" se lee
 * perfecto). Aplicada a carrera/ciclismo degeneraba en "19000Z3": 19 km escritos
 * en metros, sin unidad, y repitiendo la zona que la CABECERA de la propia celda
 * ya anuncia ("C Z3").
 *
 * El arreglo reutiliza el criterio que `assignment-card.tsx` ya aplicaba
 * (`formatBlockTarget`, lib/format.ts): distancia si el bloque la fija, si no
 * duración. Sin bloque resuelto se cae al texto libre — ahí el `description` SÍ
 * es la única información que existe y debe salir tal cual.
 *
 * No hace falta mockear nada: el componente solo depende de módulos puros
 * (`build-week-schedule`, `discipline-volume`, `utils`, tokens de zona) — ni
 * router, ni server actions, ni toasts.
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import { PlanDayCalendar } from "./plan-day-calendar";
import type { PeriodizationFoto } from "@/lib/periodization/fetch-foto-core";
import type { AssignmentRow, WorkoutSummary } from "@/lib/periodization/queries";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const MICROCYCLE_ID = "mc-1";
/** Lunes. `groupRealAssignmentsByDay` reparte `week_start` + i días. */
const WEEK_START = "2026-01-05";

function makeWeek(): PeriodizationFoto["weeks"][number] {
  return {
    microcycle_id: MICROCYCLE_ID,
    week_number: 1,
    week_start: WEEK_START,
    mesocycle_id: "m-1",
    mesocycle_label: "1",
    phase_code: "build",
    phase_label: "PREPARATORIO",
    microcycle_type: "CARGA",
    microcycle_type_is_derived: false,
    target_tss: 500,
    tss_real: null,
    eco_planned: null,
    planned_load_is_estimate: true,
    eco_real: null,
    notes: null,
    competition: null,
    test: null,
    plan_volume_by_discipline: {},
    // Vacío a propósito: con asignaciones reales en `assignmentsByMicrocycle`
    // el componente NO usa la previsualización simulada, así que el test es
    // determinista y no depende del scheduler.
    zone_distribution: [],
    zone_targets: [],
    coach_metrics: {
      tsb_projected: null,
      tsb_status: null,
      ctl_projected: null,
      ramp_delta_ctl: null,
      ramp_cap_ctl: 0,
      ramp_exceeds_cap: false,
      long_run_hours: null,
      long_ride_hours: null,
      acwr: null,
      acwr_status: null,
      sessions_total: null,
    },
  };
}

const FOTO: PeriodizationFoto = {
  periodization: {
    id: "p-1",
    name: "Plan",
    start_date: WEEK_START,
    end_date: "2026-06-01",
    methodology_name: null,
    periodization_mode: null,
    recovery_cycle_weeks_override: null,
    athlete: {
      id: "a-1",
      first_name: "Ana",
      last_name: "Gomez",
      weekly_hours_target: 10,
      min_weekly_hours: null,
      max_weekly_hours: null,
      current_fitness_level: null,
      recovery_cycle_weeks: null,
      current_ctl: 60,
    },
  },
  weeks: [makeWeek()],
  disciplines: [
    { id: 1, code: "natacion", name: "Natación", order_index: 1 },
    { id: 2, code: "ciclismo", name: "Ciclismo", order_index: 2 },
    { id: 3, code: "carrera", name: "Carrera", order_index: 3 },
  ],
  zones: [
    { id: 1, code: "Z1", order_index: 1 },
    { id: 2, code: "Z3", order_index: 3 },
  ],
};

function makeBlock(
  overrides: Partial<NonNullable<WorkoutSummary["block"]>> = {},
): NonNullable<WorkoutSummary["block"]> {
  return {
    id: 1,
    target_duration_seconds: null,
    target_volume_meters: null,
    progression_rules: null,
    default_warmup_session_id: null,
    default_cooldown_session_id: null,
    disc_code: "carrera",
    zone_code: "Z3",
    obj_code: "tempo",
    obj_name: "Tempo",
    level_n: 6,
    ...overrides,
  };
}

function makeAssignment(
  overrides: Partial<AssignmentRow> & { id: string; scheduled_date: string },
): AssignmentRow {
  return {
    microcycle_id: MICROCYCLE_ID,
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
    planned_tss: null,
    workout: null,
    session: null,
    ...overrides,
  };
}

function makeWorkout(
  description: string,
  block: WorkoutSummary["block"],
): WorkoutSummary {
  return { id: 1, description, variation_index: 0, structure: null, block };
}

function renderWith(assignments: AssignmentRow[]) {
  return render(
    <PlanDayCalendar
      foto={FOTO}
      assignmentsByMicrocycle={{ [MICROCYCLE_ID]: assignments }}
    />,
  );
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

describe("PlanDayCalendar — cuerpo de la celda del día", () => {
  it("carrera de 19 km: muestra '19.000 m', no el crudo '19000Z3' del catálogo", () => {
    renderWith([
      makeAssignment({
        id: "a-run",
        scheduled_date: WEEK_START,
        workout: makeWorkout(
          "19000Z3",
          makeBlock({ disc_code: "carrera", zone_code: "Z3", target_volume_meters: 19000 }),
        ),
      }),
    ]);

    // El regresor exacto: la notación de piscina aplicada a carrera.
    expect(screen.queryByText("19000Z3")).toBeNull();
    // Lo que sobraba de «19000Z3» NO eran los metros: era la ZONA pegada al
    // número y sin unidad. Desde que `formatVolume` escribe metros crudos
    // (2026-08-29) el número vuelve a ser 19.000 — con unidad, agrupado a la
    // española y sin la zona, que la cabecera ya dice.
    expect(document.body.textContent).not.toContain("19000Z3");

    expect(screen.getByText("19.000 m")).toBeTruthy();
    // La cabecera sigue diciendo disciplina + zona una sola vez.
    expect(screen.getByText("C Z3")).toBeTruthy();
  });

  it("replica el criterio de AssignmentCard: distancia si la hay, si no duración", () => {
    renderWith([
      // Natación: metros por debajo del km — la notación de piscina sigue siendo
      // legible, pero ahora con unidad explícita y sin la zona duplicada.
      makeAssignment({
        id: "a-swim",
        scheduled_date: WEEK_START,
        workout: makeWorkout(
          "800Z1",
          makeBlock({ disc_code: "natacion", zone_code: "Z1", target_volume_meters: 800 }),
        ),
      }),
      // Ciclismo: el bloque NO fija distancia → manda la duración.
      makeAssignment({
        id: "a-bike",
        scheduled_date: "2026-01-06",
        workout: makeWorkout(
          "5400Z1",
          makeBlock({
            disc_code: "ciclismo",
            zone_code: "Z1",
            target_volume_meters: null,
            target_duration_seconds: 5400,
          }),
        ),
      }),
    ]);

    expect(screen.getByText("800 m")).toBeTruthy();
    expect(screen.getByText("1h 30'")).toBeTruthy();
    expect(screen.queryByText("800Z1")).toBeNull();
    expect(screen.queryByText("5400Z1")).toBeNull();
  });

  it("sin bloque resuelto cae al texto libre y lo muestra TAL CUAL", () => {
    renderWith([
      makeAssignment({
        id: "a-free",
        scheduled_date: WEEK_START,
        workout: makeWorkout("Test de campo 5x1000", null),
      }),
      makeAssignment({
        id: "a-custom",
        scheduled_date: "2026-01-06",
        workout_id: null,
        custom_description: "Rodaje por sensaciones",
      }),
    ]);

    expect(screen.getByText("Test de campo 5x1000")).toBeTruthy();
    expect(screen.getByText("Rodaje por sensaciones")).toBeTruthy();
  });

  it("bloque SIN objetivo (ni metros ni segundos): sigue cayendo al texto libre", () => {
    renderWith([
      makeAssignment({
        id: "a-empty-target",
        scheduled_date: WEEK_START,
        workout: makeWorkout(
          "Series a sensación",
          makeBlock({ target_volume_meters: null, target_duration_seconds: null }),
        ),
      }),
    ]);

    expect(screen.getByText("Series a sensación")).toBeTruthy();
  });
});
