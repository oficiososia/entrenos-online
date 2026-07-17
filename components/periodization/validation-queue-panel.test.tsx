// @vitest-environment jsdom

/**
 * Tests for ValidationQueuePanel (Obj6, docs/specs/gaps-ui-objetivos.md · F3
 * de docs/specs/planificacion-3-capas/arquitectura.md).
 *
 * Mocks:
 *  - deleteAssignment → vi.fn()
 *  - sonner toast → vi.fn()
 *  - AssignmentDetailSheet → stub (sus propios internals ya son
 *    responsabilidad de ese componente, no de esta cola)
 *  - components/ui/tooltip → stub inline (evita floating-ui/portales en
 *    jsdom; el botón "Aceptar" solo necesita quedar deshabilitado)
 *
 * Covers:
 *  1. Empty state cuando no hay generados
 *  2. Agrupa por mesociclo y muestra el conteo
 *  3. "Descartar" llama a deleteAssignment(id) y retira la fila (optimista)
 *  4. "Aceptar" está deshabilitado (no existe columna de BD para persistirlo)
 *
 * isGeneratedPendingAssignment / countGeneratedPending (lógica pura) se
 * movieron a lib/periodization/validation-queue.test.ts junto con el módulo
 * plano que las define ahora (P0: ver lib/periodization/validation-queue.ts).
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
  deleteAssignment: vi.fn().mockResolvedValue({ ok: true }),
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
import { deleteAssignment } from "@/app/(app)/periodization/actions";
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

const baseProps = {
  periodizationId: "peri-1",
  athleteZones: [],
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

  it('"Descartar" llama a deleteAssignment con el id y retira la fila', async () => {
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
      expect(deleteAssignment).toHaveBeenCalledWith("a1");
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

  it('"Aceptar" está deshabilitado (sin columna de BD para persistirlo)', () => {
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
    const acceptBtn = screen.getByRole("button", {
      name: /aceptar/i,
    }) as HTMLButtonElement;
    // Sin jest-dom: comprueba tanto el atributo nativo `disabled` como
    // `aria-disabled` (base-ui puede usar cualquiera de los dos según el
    // primitivo) para no acoplar el test a un detalle de implementación.
    const isDisabled =
      acceptBtn.disabled === true ||
      acceptBtn.getAttribute("aria-disabled") === "true";
    expect(isDisabled).toBe(true);
  });
});
