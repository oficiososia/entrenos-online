// @vitest-environment jsdom
/**
 * La lista de «Últimos cambios» de una temporada: tabla con fecha, qué, dónde
 * y «Deshacer»; lo deshecho tachado y sin botón; deshacer uno que arrastra a
 * los de encima pregunta antes; sin el historial en la base no se enseña.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listar = vi.fn();
const apuntar = vi.fn();
const deshacer = vi.fn();
const refresh = vi.fn();

vi.mock("@/app/(app)/temporada/ultimos-cambios-actions", () => ({
  listarCambiosDeTemporada: (...a: unknown[]) => listar(...a),
  deshacerCambioDeTemporada: (...a: unknown[]) => deshacer(...a),
  apuntarCambioDeTemporada: (...a: unknown[]) => apuntar(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { createPortal } from "react-dom";

import { ApuntarAlPulsar, UltimosCambiosDeLaTemporada } from "./ultimos-cambios";

const PLAN = "30000000-0000-0000-0000-000000000001";
const cambio = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  fecha: "2026-12-19T10:00:00Z",
  que: `Rellenar la semana · ${id}`,
  donde: "Ana · Semana 4",
  deshecho: false,
  posteriores: 0,
  aviso: null,
  ...extra,
});

afterEach(cleanup);
beforeEach(() => {
  listar.mockReset();
  deshacer.mockReset();
  refresh.mockReset();
  apuntar.mockReset();
  apuntar.mockResolvedValue({ ok: true, id: null });
});

describe("UltimosCambiosDeLaTemporada", () => {
  it("una fila por cambio con su Deshacer; lo deshecho sin botón", async () => {
    listar.mockResolvedValue({ ok: true, sinTabla: false, data: [cambio("nuevo"), cambio("viejo", { deshecho: true })] });
    render(<UltimosCambiosDeLaTemporada planId={PLAN} />);
    expect(await screen.findByText("Rellenar la semana · nuevo")).toBeTruthy();
    expect(listar).toHaveBeenCalledWith(PLAN);
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getAllByText("Ana · Semana 4")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Deshacer" })).toHaveLength(1);
    expect(screen.getByText("Deshecho")).toBeTruthy();
  });

  it("deshace al pulsar, relee la lista y refresca la pantalla", async () => {
    listar.mockResolvedValue({ ok: true, sinTabla: false, data: [cambio("nuevo")] });
    deshacer.mockResolvedValue({ ok: true, deshechos: 1, conservadas: 0 });
    render(<UltimosCambiosDeLaTemporada planId={PLAN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(deshacer).toHaveBeenCalledWith("nuevo"));
    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
    expect(refresh).toHaveBeenCalled();
  });

  it("si arrastra cambios posteriores, pregunta antes de deshacer", async () => {
    listar.mockResolvedValue({
      ok: true,
      sinTabla: false,
      data: [cambio("viejo", { posteriores: 2, aviso: "se deshacen también los 2 cambios posteriores." })],
    });
    deshacer.mockResolvedValue({ ok: true, deshechos: 3, conservadas: 0 });
    render(<UltimosCambiosDeLaTemporada planId={PLAN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    expect(deshacer).not.toHaveBeenCalled();
    expect(await screen.findByText(/los 2 cambios posteriores/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Deshacer igualmente" }));
    await waitFor(() => expect(deshacer).toHaveBeenCalledWith("viejo"));
  });

  it("vacía lo dice; sin el historial en la base no enseña nada", async () => {
    listar.mockResolvedValueOnce({ ok: true, sinTabla: false, data: [] });
    const { unmount } = render(<UltimosCambiosDeLaTemporada planId={PLAN} />);
    expect(await screen.findByText("Nada en estos 7 días.")).toBeTruthy();
    unmount();
    listar.mockResolvedValueOnce({ ok: true, sinTabla: true, data: [] });
    const { container } = render(<UltimosCambiosDeLaTemporada planId={PLAN} />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("ApuntarAlPulsar", () => {
  it("apunta ANTES del onClick del botón que escribe, también dentro de un diálogo en portal; no con los demás", () => {
    const orden: string[] = [];
    apuntar.mockImplementation(() => {
      orden.push("apuntar");
      return Promise.resolve({ ok: true, id: null });
    });
    render(
      <ApuntarAlPulsar planId={PLAN} origen="semana_tipo" donde="Ana · Semana 4">
        <button type="button">Usar</button>
        {createPortal(
          <>
            <button type="button">Cancelar</button>
            <button type="button" onClick={() => orden.push("escribir")}>
              Poner 4
            </button>
          </>,
          document.body,
        )}
      </ApuntarAlPulsar>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Usar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(apuntar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Poner 4" }));
    expect(orden).toEqual(["apuntar", "escribir"]);
    expect(apuntar).toHaveBeenCalledWith({ planId: PLAN, tipo: "rellenar", donde: "Ana · Semana 4", detalle: "Semana tipo" });
  });

  it("sin temporada (un grupo) no apunta", () => {
    render(
      <ApuntarAlPulsar planId={null} origen="semana_tipo">
        <button type="button">Poner 4</button>
      </ApuntarAlPulsar>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Poner 4" }));
    expect(apuntar).not.toHaveBeenCalled();
  });
});
