import { describe, it, expect } from "vitest";

import { isGeneratedPendingAssignment, countGeneratedPending } from "./validation-queue";
import type { AssignmentRow, MesocycleRow } from "./queries";

/**
 * Tests de la lógica PURA de la cola de validación (Obj6,
 * docs/specs/gaps-ui-objetivos.md · F3 de
 * docs/specs/planificacion-3-capas/arquitectura.md).
 *
 * Movidos desde components/periodization/validation-queue-panel.test.tsx al
 * extraer las funciones puras a este módulo plano (P0: ver
 * lib/periodization/validation-queue.ts para el porqué). Los tests de UI del
 * panel (empty state, agrupación, descartar, aceptar deshabilitado) siguen en
 * el .test.tsx colocado con el componente.
 */
const GENERATED_NOTE =
  "⚙ GENERADO: adaptado de Z3 para Z4 — carga estimada según Z3, pendiente de validación del coach";

function makeAssignment(
  overrides: Partial<AssignmentRow> & Pick<AssignmentRow, "id">,
): AssignmentRow {
  return {
    microcycle_id: "mc-1",
    scheduled_date: "2026-07-20",
    scheduled_time: null,
    workout_id: 1,
    session_id: null,
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    workout: {
      id: 1,
      description: "Serie de umbral",
      variation_index: 0,
      structure: null,
      block: {
        id: 1,
        target_duration_seconds: 3600,
        target_volume_meters: null,
        progression_rules: null,
        default_warmup_session_id: null,
        default_cooldown_session_id: null,
        disc_code: "natacion",
        zone_code: "Z3",
        obj_code: "umbral",
        obj_name: "Umbral",
        level_n: 5,
      },
    },
    session: null,
    ...overrides,
  };
}

function makeMesocycles(assignments: AssignmentRow[]): MesocycleRow[] {
  return [
    {
      id: "meso-1",
      phase_id: 1,
      start_date: "2026-07-14",
      end_date: "2026-08-10",
      order_index: 0,
      notes: null,
      weekly_hours_target: null,
      coach_block_mode: null,
      phase: {
        id: 1,
        code: "build",
        name: "Build",
        order_index: 1,
        color_hex: "#000000",
      },
      microcycles: [
        {
          id: "mc-1",
          week_start: "2026-07-14",
          intensity_target: null,
          notes: null,
          target_tss: null,
          assignments,
        },
      ],
    },
  ];
}

describe("isGeneratedPendingAssignment / countGeneratedPending", () => {
  it("detecta el marcador ⚙ GENERADO: en custom_description", () => {
    expect(
      isGeneratedPendingAssignment({ custom_description: GENERATED_NOTE }),
    ).toBe(true);
  });

  it("false para null, vacío, o texto sin el marcador", () => {
    expect(isGeneratedPendingAssignment({ custom_description: null })).toBe(
      false,
    );
    expect(isGeneratedPendingAssignment({ custom_description: "" })).toBe(
      false,
    );
    expect(
      isGeneratedPendingAssignment({
        custom_description: "nota normal del coach",
      }),
    ).toBe(false);
  });

  it("countGeneratedPending cuenta a través de meso/micro/assignments anidados", () => {
    const generated = makeAssignment({
      id: "a1",
      custom_description: GENERATED_NOTE,
    });
    const normal = makeAssignment({ id: "a2", custom_description: null });
    expect(countGeneratedPending(makeMesocycles([generated, normal]))).toBe(
      1,
    );
  });
});
