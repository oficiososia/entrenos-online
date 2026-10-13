// @vitest-environment jsdom

/**
 * Tests for ValidationQueuePanel (Obj6, docs/specs/gaps-ui-objetivos.md · F3
 * de docs/specs/planificacion-3-capas/arquitectura.md; Obj6 completo —
 * generated_status — para el flujo de "Aceptar").
 *
 * Mocks:
 *  - rejectGeneratedAssignment / acceptGeneratedAssignment → vi.fn()
 *  - sonner toast → vi.fn()
 *  - AssignmentDetailSheet → stub (sus propios internals ya son
 *    responsabilidad de ese componente, no de esta cola)
 *  - components/ui/tooltip → stub inline (evita floating-ui/portales en
 *    jsdom; solo necesitamos comprobar que el botón queda deshabilitado y que
 *    el contenido del tooltip está presente)
 *
 * Covers:
 *  1. Empty state cuando no hay generados
 *  2. Agrupa por mesociclo y muestra el conteo
 *  3. "Descartar" llama a rejectGeneratedAssignment(id) —el descarte SUAVE,
 *     no el DELETE que llamaba antes— y retira la fila (optimista)
 *  4. "Aceptar" llama a acceptGeneratedAssignment(id) y retira la fila (optimista)
 *  5. "Aceptar" con el error defensivo `code:"missing_column"` (columna sin
 *     desplegar todavía): toast + deshabilita "Aceptar" para TODAS las cards
 *     de la cola (no solo la que falló)
 *
 * isGeneratedPendingAssignment / countGeneratedPending / isMissingColumnError
 * (lógica pura) se movieron a lib/periodization/validation-queue.test.ts junto
 * con el módulo plano que las define ahora (P0: ver
 * lib/periodization/validation-queue.ts).
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/app/(app)/periodization/actions", () => ({
  rejectGeneratedAssignment: vi.fn().mockResolvedValue({ ok: true }),
  acceptGeneratedAssignment: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("./assignment-detail-sheet", () => ({
  AssignmentDetailSheet: () => null,
}));

// Stub del primitivo de tooltip (base-ui + floating-ui no aportan nada a
// estos tests y arrastran portales/ResizeObserver innecesarios en jsdom).
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ render }: { render: React.ReactElement }) => render,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  TooltipProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

import { toast } from "sonner";
import {
  rejectGeneratedAssignment,
  acceptGeneratedAssignment,
} from "@/app/(app)/periodization/actions";
import { ValidationQueuePanel } from "./validation-queue-panel";
import type {
  AssignmentRow,
  MesocycleRow,
} from "@/lib/periodization/queries";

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
          notes: null,
          target_tss: null,
          microcycle_type: null,
          assignments,
        },
      ],
    },
  ];
}

const baseProps = {
  periodizationId: "peri-1",
  athleteLevels: {},
};

describe("ValidationQueuePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("empty state cuando no hay generados", () => {
    render(
      <ValidationQueuePanel mesocycles={makeMesocycles([])} {...baseProps} />,
    );
    // getByText lanza si no hay match — que no lance ya es la aserción;
    // .toBeTruthy() lo deja explícito sin depender de jest-dom (no está
    // cableado en este proyecto, ver vitest.config.ts setupFiles: []).
    expect(
      screen.getByText(/no hay entrenos generados pendientes/i),
    ).toBeTruthy();
  });

  it("unos metros increíbles de catálogo (1 m en «16x1' Z4 r=1'») no se pintan como dosis", () => {
    // Barrido funcional 13-oct: el bloque guardaba 1 «metro» (el conteo de
    // una repetición mal guardado) y la cola pintaba «1 m» mientras la vista
    // de semanas, con los suelos de credibilidad de formatAssignmentTarget,
    // no pintaba nada inventado. La cola usa ahora la misma etiqueta.
    const generated = makeAssignment({
      id: "a1",
      custom_description: GENERATED_NOTE,
      workout: {
        ...makeAssignment({ id: "x" }).workout!,
        description: "16x1' PZ4 en llano. R':1'PZ1",
        block: { ...makeAssignment({ id: "x" }).workout!.block!, target_volume_meters: 1, target_duration_seconds: null },
      },
    });
    render(<ValidationQueuePanel mesocycles={makeMesocycles([generated])} {...baseProps} />);
    expect(screen.queryByText("1 m")).toBeNull();
  });

  it("agrupa por mesociclo y muestra el conteo", () => {
    const generated = makeAssignment({
      id: "a1",
      custom_description: GENERATED_NOTE,
    });
    render(
      <ValidationQueuePanel
        mesocycles={makeMesocycles([generated])}
        {...baseProps}
      />,
    );
    expect(screen.getByText("Serie de umbral")).toBeTruthy();
    expect(screen.getByText(/build/i)).toBeTruthy();
  });

  it('"Descartar" llama a rejectGeneratedAssignment (NO borra) y retira la fila', async () => {
    const generated = makeAssignment({
      id: "a1",
      custom_description: GENERATED_NOTE,
    });
    render(
      <ValidationQueuePanel
        mesocycles={makeMesocycles([generated])}
        {...baseProps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /descartar/i }));

    await waitFor(() => {
      expect(rejectGeneratedAssignment).toHaveBeenCalledWith("a1");
    });
    // Y el toast lo dice: descartar SACA DE LA COLA, no borra del plan. Antes
    // este botón llamaba a `deleteAssignment` —un DELETE real, sin
    // confirmación— mientras el mismo borrado pedido desde el sheet sí abre
    // un diálogo. El mock de actions ya no expone `deleteAssignment`: si
    // alguien vuelve a cablearlo aquí, el módulo revienta al importarlo.
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("sigue en el plan"),
      );
    });
    await waitFor(() => {
      expect(
        screen.getByText(/no hay entrenos generados pendientes/i),
      ).toBeTruthy();
    });
  });

  it('"Aceptar" llama a acceptGeneratedAssignment con el id y retira la fila', async () => {
    const generated = makeAssignment({
      id: "a1",
      custom_description: GENERATED_NOTE,
    });
    render(
      <ValidationQueuePanel
        mesocycles={makeMesocycles([generated])}
        {...baseProps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^aceptar$/i }));

    await waitFor(() => {
      expect(acceptGeneratedAssignment).toHaveBeenCalledWith("a1");
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(
        screen.getByText(/no hay entrenos generados pendientes/i),
      ).toBeTruthy();
    });
  });

  it('"Aceptar" con el error defensivo code:"missing_column" muestra el toast y deshabilita "Aceptar" en TODAS las cards', async () => {
    // Dos entrenos generados en la cola (misma semana) para probar que el
    // disable, tras UN fallo, es GLOBAL — afecta a la card que falló Y a la
    // otra, no solo a la primera.
    const generatedA = makeAssignment({
      id: "a1",
      custom_description: GENERATED_NOTE,
    });
    const generatedB = makeAssignment({
      id: "a2",
      custom_description: GENERATED_NOTE,
      scheduled_date: "2026-07-21",
    });
    const mesocycles = makeMesocycles([generatedA, generatedB]);

    vi.mocked(acceptGeneratedAssignment).mockResolvedValueOnce({
      ok: false,
      error: "Esta función estará disponible tras la próxima actualización.",
      code: "missing_column",
    });

    render(<ValidationQueuePanel mesocycles={mesocycles} {...baseProps} />);

    const acceptButtons = () =>
      screen.getAllByRole("button", { name: /aceptar/i }) as HTMLButtonElement[];
    expect(acceptButtons()).toHaveLength(2);

    fireEvent.click(acceptButtons()[0]!);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Esta función estará disponible tras la próxima actualización.",
      );
    });

    // Ninguna card se oculta (el fallo NO fue un éxito) y AMBOS botones
    // "Aceptar" quedan deshabilitados — hecho de esquema, no de esta fila.
    await waitFor(() => {
      for (const btn of acceptButtons()) {
        const isDisabled =
          btn.disabled === true || btn.getAttribute("aria-disabled") === "true";
        expect(isDisabled).toBe(true);
      }
    });
  });
});
