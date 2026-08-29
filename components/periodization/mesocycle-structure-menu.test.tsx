// @vitest-environment jsdom

/**
 * Tests de MesocycleStructureMenu / AddMesocycleButton (edición estructural de
 * mesociclos — hueco #3 de review-3-en-vivo-y-mcp.md §3).
 *
 * Cubre el PEGAMENTO de UI (la lógica de re-fechado tiene su propio test
 * exhaustivo en lib/periodization/mesocycle-structure.test.ts):
 *  1. El menú lista las cuatro operaciones y deshabilita Subir/Bajar en los
 *     bordes.
 *  2. Subir/Bajar llaman a swapMesocycleOrder con la dirección correcta,
 *     toast + router.refresh() al éxito; el error se muestra tal cual.
 *  3. Eliminar carga el impacto REAL y la confirmación cuenta la verdad
 *     (semanas/sesiones/historial/cola), incluida la rama "no se ha podido
 *     verificar" (fail-closed: nunca afirmar 0 sin comprobarlo).
 *  4. Confirmar el borrado llama a deleteMesocycleStructural y refresca.
 *  5. AddMesocycleButton abre el diálogo y envía el payload con los valores
 *     por defecto (primera fase, 4 semanas, sin modo, al final del plan);
 *     semanas inválidas no llegan a la action.
 *
 * Mismos mocks de plataforma que mesocycle-bar.test.tsx (next/navigation,
 * sonner, actions) y mock de los primitivos de @base-ui (patrón de
 * ai-phase-wizard.test.tsx: en jsdom no se montan los portales reales — Root
 * gatea por `open` en dialogos, el menú se considera siempre abierto, y los
 * Item son <button> nativos para que click/disabled funcionen).
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { refreshMock, makeNs } = vi.hoisted(() => {
  const refreshMock = vi.fn();
  /**
   * Namespace genérico de un primitivo Base UI para jsdom. `gateOnOpen`:
   * Root solo pinta children con `open === true` (Dialog/AlertDialog
   * controlados); sin él, Root pinta siempre (Menu "abierto" para poder
   * clicar items sin plumbing de contexto). Proxy: cualquier miembro no
   * definido cae a un passthrough de children.
   */
  function makeNs(
    ReactMod: typeof import("react"),
    opts: { gateOnOpen?: boolean } = {},
  ) {
    const R = ReactMod;
    type AnyProps = Record<string, unknown> & {
      children?: React.ReactNode;
      render?: React.ReactElement;
      onClick?: (e: unknown) => void;
      disabled?: boolean;
      open?: boolean;
    };
    const Passthrough = ({ children }: AnyProps) =>
      R.createElement(R.Fragment, null, children);
    const Root = opts.gateOnOpen
      ? ({ open, children }: AnyProps) =>
          open ? R.createElement(R.Fragment, null, children) : null
      : Passthrough;
    const Trigger = ({ children, render: renderEl, onClick }: AnyProps) => {
      if (renderEl && R.isValidElement(renderEl)) {
        return children === undefined
          ? R.cloneElement(renderEl as React.ReactElement<AnyProps>, { onClick })
          : R.cloneElement(renderEl as React.ReactElement<AnyProps>, { onClick }, children);
      }
      return R.createElement("button", { type: "button", onClick }, children);
    };
    const Item = ({ children, onClick, disabled }: AnyProps) =>
      R.createElement("button", { type: "button", onClick, disabled }, children);
    const Popup = ({ children }: AnyProps) => R.createElement("div", null, children);
    const Title = ({ children }: AnyProps) => R.createElement("h2", null, children);
    const Description = ({ children }: AnyProps) => R.createElement("p", null, children);
    const base: Record<string, unknown> = {
      Root,
      Trigger,
      Item,
      Popup,
      Title,
      Description,
      Close: Trigger,
      Separator: () => null,
      Portal: Passthrough,
      Backdrop: Passthrough,
      Positioner: Passthrough,
      Value: Passthrough,
      ItemText: Passthrough,
    };
    return new Proxy(base, {
      get(target, prop: string) {
        return prop in target ? target[prop] : Passthrough;
      },
    });
  }
  return { refreshMock, makeNs };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/app/(app)/periodization/mesocycle-structure-actions", () => ({
  insertMesocycleAfter: vi.fn(),
  swapMesocycleOrder: vi.fn(),
  deleteMesocycleStructural: vi.fn(),
  fetchMesocycleDeleteImpact: vi.fn(),
}));

vi.mock("@base-ui/react/menu", async () => {
  const R = await import("react");
  return { Menu: makeNs(R) };
});
vi.mock("@base-ui/react/dialog", async () => {
  const R = await import("react");
  return { Dialog: makeNs(R, { gateOnOpen: true }) };
});
vi.mock("@base-ui/react/alert-dialog", async () => {
  const R = await import("react");
  return { AlertDialog: makeNs(R, { gateOnOpen: true }) };
});
vi.mock("@base-ui/react/select", async () => {
  const R = await import("react");
  return { Select: makeNs(R) };
});

import { toast } from "sonner";
import {
  deleteMesocycleStructural,
  fetchMesocycleDeleteImpact,
  insertMesocycleAfter,
  swapMesocycleOrder,
} from "@/app/(app)/periodization/mesocycle-structure-actions";
import type { MesocycleDeleteImpact } from "@/lib/periodization/mesocycle-structure";
import { AddMesocycleButton, MesocycleStructureMenu } from "./mesocycle-structure-menu";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";

const PHASES: TrainingPhaseRow[] = [
  { id: 1, code: "base", name: "Base", order_index: 1, color_hex: "#94A3B8" },
  { id: 2, code: "especifico", name: "Específico", order_index: 2, color_hex: "#0EA5E9" },
];

const baseProps = {
  periodizationId: "plan-1",
  mesocycleId: "meso-1",
  phaseName: "Base",
  isFirst: false,
  isLast: false,
  phases: PHASES,
};

const IMPACT: MesocycleDeleteImpact = {
  microcycleCount: 3,
  assignmentCount: 5,
  historyCount: 2,
  countsUncertain: false,
  tail: { count: 2, willCloseGap: true, weeksMoved: 4, note: null },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(swapMesocycleOrder).mockResolvedValue({ ok: true });
  vi.mocked(insertMesocycleAfter).mockResolvedValue({
    ok: true,
    data: { mesocycle_id: "meso-new" },
  });
  vi.mocked(deleteMesocycleStructural).mockResolvedValue({
    ok: true,
    data: { closedGap: true, gapNote: null },
  });
  vi.mocked(fetchMesocycleDeleteImpact).mockResolvedValue({ ok: true, data: IMPACT });
});

describe("MesocycleStructureMenu — menú y reordenación", () => {
  it("lista las cuatro operaciones", () => {
    render(<MesocycleStructureMenu {...baseProps} />);
    expect(screen.getByText("Insertar bloque después")).toBeTruthy();
    expect(screen.getByText("Adelantar (intercambiar con el anterior)")).toBeTruthy();
    expect(screen.getByText("Retrasar (intercambiar con el siguiente)")).toBeTruthy();
    expect(screen.getByText("Eliminar bloque…")).toBeTruthy();
  });

  it("deshabilita Adelantar en el primero y Retrasar en el último", () => {
    const { unmount } = render(<MesocycleStructureMenu {...baseProps} isFirst />);
    const up = screen
      .getByText("Adelantar (intercambiar con el anterior)")
      .closest("button") as HTMLButtonElement;
    expect(up.disabled).toBe(true);
    unmount();

    render(<MesocycleStructureMenu {...baseProps} isLast />);
    const down = screen
      .getByText("Retrasar (intercambiar con el siguiente)")
      .closest("button") as HTMLButtonElement;
    expect(down.disabled).toBe(true);
  });

  it("Adelantar llama a swapMesocycleOrder(up), avisa y refresca", async () => {
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Adelantar (intercambiar con el anterior)"));
    await waitFor(() => {
      expect(swapMesocycleOrder).toHaveBeenCalledWith({
        mesocycle_id: "meso-1",
        direction: "up",
      });
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Bloque adelantado."));
    expect(refreshMock).toHaveBeenCalled();
  });

  it("Retrasar llama con dirección down", async () => {
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Retrasar (intercambiar con el siguiente)"));
    await waitFor(() => {
      expect(swapMesocycleOrder).toHaveBeenCalledWith({
        mesocycle_id: "meso-1",
        direction: "down",
      });
    });
  });

  it("un error de reordenación se muestra tal cual y NO refresca", async () => {
    vi.mocked(swapMesocycleOrder).mockResolvedValueOnce({
      ok: false,
      error: "No se puede reordenar: estos bloques tienen 1 sesión completada o saltada y moverlas reescribiría el historial real del atleta.",
    });
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Retrasar (intercambiar con el siguiente)"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("reescribiría el historial"),
      ),
    );
    expect(refreshMock).not.toHaveBeenCalled();
  });
});

describe("MesocycleStructureMenu — borrado con la verdad delante", () => {
  it("abrir Eliminar carga el impacto real y la confirmación lo enumera (incl. historial y cola)", async () => {
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Eliminar bloque…"));

    expect(fetchMesocycleDeleteImpact).toHaveBeenCalledWith("meso-1");
    // Conteos reales: 3 semanas + 5 sesiones.
    expect(await screen.findByText("3 semanas")).toBeTruthy();
    expect(screen.getByText("5 sesiones asignadas")).toBeTruthy();
    // Historial real destacado.
    expect(screen.getByText(/historial real del atleta/)).toBeTruthy();
    // La cola se adelanta 4 semanas.
    expect(screen.getByText(/se adelantarán 4 semanas para cerrar el hueco/)).toBeTruthy();
  });

  it("si el impacto no se puede verificar, lo DICE en vez de afirmar 0 (fail-closed)", async () => {
    vi.mocked(fetchMesocycleDeleteImpact).mockResolvedValueOnce({
      ok: false,
      error: "Mesociclo no encontrado.",
    });
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Eliminar bloque…"));
    expect(
      await screen.findByText(/No se ha podido verificar todo el contenido del bloque/),
    ).toBeTruthy();
  });

  it("cuando la cola NO se adelanta, la confirmación explica el porqué", async () => {
    vi.mocked(fetchMesocycleDeleteImpact).mockResolvedValueOnce({
      ok: true,
      data: {
        ...IMPACT,
        historyCount: 0,
        tail: {
          count: 1,
          willCloseGap: false,
          weeksMoved: 0,
          note: "Este bloque no dura semanas completas: los bloques posteriores conservarán sus fechas (quedará un hueco).",
        },
      },
    });
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Eliminar bloque…"));
    expect(
      await screen.findByText(/conservarán sus fechas \(quedará un hueco\)/),
    ).toBeTruthy();
  });

  it("confirmar llama a deleteMesocycleStructural, avisa del cierre de hueco y refresca", async () => {
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Eliminar bloque…"));
    // Esperar a que el impacto cargue (el botón se deshabilita mientras).
    await screen.findByText("3 semanas");

    fireEvent.click(screen.getByText("Eliminar bloque"));
    await waitFor(() => {
      expect(deleteMesocycleStructural).toHaveBeenCalledWith({ mesocycle_id: "meso-1" });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("se han adelantado para cerrar el hueco"),
      ),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("si el borrado falla, muestra el error y no refresca", async () => {
    vi.mocked(deleteMesocycleStructural).mockResolvedValueOnce({
      ok: false,
      error: "No hemos podido eliminar el mesociclo.",
    });
    render(<MesocycleStructureMenu {...baseProps} />);
    fireEvent.click(screen.getByText("Eliminar bloque…"));
    await screen.findByText("3 semanas");
    fireEvent.click(screen.getByText("Eliminar bloque"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No hemos podido eliminar el mesociclo."),
    );
    expect(refreshMock).not.toHaveBeenCalled();
  });
});

describe("AddMesocycleButton — añadir al final", () => {
  /*
   * El disparador de la barra decía «Añadir mesociclo» y el botón de
   * confirmar del MISMO diálogo decía «Añadir bloque»: la misma acción con
   * dos nombres. Unificado a «bloque» (la palabra del entrenador), los dos
   * botones comparten nombre accesible y ya no se distinguen por texto — se
   * distinguen por ORDEN DE DOM, que es estable: el diálogo se monta después
   * del disparador.
   */
  const abrirDialogo = () =>
    fireEvent.click(screen.getByRole("button", { name: "Añadir bloque" }));
  const confirmar = async () => {
    const botones = await screen.findAllByRole("button", { name: "Añadir bloque" });
    fireEvent.click(botones[botones.length - 1]!);
  };

  it("abre el diálogo y envía el payload por defecto (primera fase, 4 semanas, sin modo, al final)", async () => {
    render(<AddMesocycleButton periodizationId="plan-1" phases={PHASES} />);
    abrirDialogo();
    expect(await screen.findByRole("heading", { name: "Añadir bloque" })).toBeTruthy();

    await confirmar();
    await waitFor(() => {
      expect(insertMesocycleAfter).toHaveBeenCalledWith({
        periodization_id: "plan-1",
        after_mesocycle_id: null,
        phase_id: 1,
        weeks: 4,
        coach_block_mode: null,
      });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Bloque añadido (4 semanas)."),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("semanas inválidas → toast de error y la action no se llama", async () => {
    render(<AddMesocycleButton periodizationId="plan-1" phases={PHASES} />);
    abrirDialogo();
    const weeksInput = await screen.findByLabelText("Semanas");
    fireEvent.change(weeksInput, { target: { value: "0" } });
    await confirmar();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Número de semanas no válido (1-26)."),
    );
    expect(insertMesocycleAfter).not.toHaveBeenCalled();
  });

  it("el error de la action llega tal cual al coach", async () => {
    vi.mocked(insertMesocycleAfter).mockResolvedValueOnce({
      ok: false,
      error: "No se puede insertar aquí: los bloques posteriores tienen 2 sesiones completadas o saltadas y desplazarlas reescribiría el historial. Añade el bloque al final.",
    });
    render(<AddMesocycleButton periodizationId="plan-1" phases={PHASES} />);
    abrirDialogo();
    await confirmar();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("desplazarlas reescribiría el historial"),
      ),
    );
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
