import { describe, it, expect } from "vitest";

import {
  isGeneratedPendingAssignment,
  countGeneratedPending,
  isMissingColumnError,
} from "./validation-queue";
import type { AssignmentRow, MesocycleRow } from "./queries";

/**
 * Tests de la lógica PURA de la cola de validación (Obj6,
 * docs/specs/gaps-ui-objetivos.md · F3 de
 * docs/specs/planificacion-3-capas/arquitectura.md).
 *
 * Movidos desde components/periodization/validation-queue-panel.test.tsx al
 * extraer las funciones puras a este módulo plano (P0: ver
 * lib/periodization/validation-queue.ts para el porqué). Los tests de UI del
 * panel (empty state, agrupación, descartar, aceptar) siguen en el .test.tsx
 * colocado con el componente.
 *
 * Obj6 completo (generated_status): añade cobertura de la prioridad
 * columna-sobre-marcador (`isGeneratedPendingAssignment`) y del detector
 * `isMissingColumnError` que usan `lib/periodization/queries.ts`,
 * `app/(app)/periodization/actions.ts` y
 * `lib/periodization/assign-catalog-workouts.ts` para degradar sin romper
 * cuando la migración de la columna aún no se ha aplicado.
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
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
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
          microcycle_type: null,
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

  /* ------------------------------------------------------------------------ */
  /* Obj6 completo — generated_status (columna) vs marcador de texto          */
  /* ------------------------------------------------------------------------ */

  describe("generated_status presente (columna desplegada) manda sobre el marcador de texto", () => {
    it("'pending' → true, incluso sin el marcador de texto (fila fresca post-migración)", () => {
      expect(
        isGeneratedPendingAssignment({
          custom_description: null,
          generated_status: "pending",
        }),
      ).toBe(true);
    });

    it("'accepted' → false, AUNQUE custom_description conserve el marcador histórico", () => {
      expect(
        isGeneratedPendingAssignment({
          custom_description: GENERATED_NOTE,
          generated_status: "accepted",
        }),
      ).toBe(false);
    });

    it("'rejected' → false, igual que 'accepted'", () => {
      expect(
        isGeneratedPendingAssignment({
          custom_description: GENERATED_NOTE,
          generated_status: "rejected",
        }),
      ).toBe(false);
    });

    it("null (columna presente, asignación NORMAL) → false, aunque el texto coincidiera por casualidad", () => {
      expect(
        isGeneratedPendingAssignment({
          custom_description: GENERATED_NOTE,
          generated_status: null,
        }),
      ).toBe(false);
    });

    it("countGeneratedPending excluye accepted/rejected y cuenta solo pending", () => {
      const pending = makeAssignment({
        id: "a1",
        custom_description: null,
        generated_status: "pending",
      });
      const accepted = makeAssignment({
        id: "a2",
        custom_description: GENERATED_NOTE,
        generated_status: "accepted",
      });
      const rejected = makeAssignment({
        id: "a3",
        custom_description: GENERATED_NOTE,
        generated_status: "rejected",
      });
      expect(
        countGeneratedPending(makeMesocycles([pending, accepted, rejected])),
      ).toBe(1);
    });
  });

  describe("generated_status ausente (undefined, columna sin migrar) — fallback al marcador", () => {
    it("undefined explícito + marcador → true (mismo comportamiento que antes de Obj6 completo)", () => {
      expect(
        isGeneratedPendingAssignment({
          custom_description: GENERATED_NOTE,
          generated_status: undefined,
        }),
      ).toBe(true);
    });

    it("clave `generated_status` completamente ausente del objeto (no solo undefined) también cae al marcador", () => {
      // Simula una fila de una consulta hecha contra una BD sin la migración
      // aplicada: RawAssignment ni siquiera tiene la clave.
      const rowWithoutColumn = { custom_description: GENERATED_NOTE } as Pick<
        AssignmentRow,
        "custom_description" | "generated_status"
      >;
      expect(isGeneratedPendingAssignment(rowWithoutColumn)).toBe(true);
    });
  });

  describe("isMissingColumnError", () => {
    it("true para SQLSTATE 42703 (undefined_column)", () => {
      expect(
        isMissingColumnError({
          code: "42703",
          message: 'column "generated_status" of relation "workout_assignments" does not exist',
        }),
      ).toBe(true);
    });

    it("true por el texto del mensaje aunque el SQLSTATE no sea 42703 (defensivo — PostgrestError.code siempre es un string, nunca undefined)", () => {
      expect(
        isMissingColumnError({
          code: "XX000",
          message: "column workout_assignments.generated_status does not exist",
        }),
      ).toBe(true);
    });

    it("false para un error no relacionado (permiso RLS, etc.)", () => {
      expect(
        isMissingColumnError({ code: "42501", message: "permission denied" }),
      ).toBe(false);
    });

    it("false para null/undefined (sin error)", () => {
      expect(isMissingColumnError(null)).toBe(false);
      expect(isMissingColumnError(undefined)).toBe(false);
    });
  });
});
