// @vitest-environment jsdom

/**
 * Ajustes › En reserva. Lo que importa: las cuatro salen apagadas por defecto,
 * un toque (en el interruptor o en su texto) guarda UNA sola vez lo pedido, un
 * fallo deja el interruptor como estaba, y sin la columna en la base no se
 * puede conmutar.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const updateMock = vi.fn();
vi.mock("@/app/(app)/settings/actions", () => ({
  updateFuncionEnReserva: (...args: unknown[]) => updateMock(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { FuncionesEnReservaCard } from "./funciones-en-reserva-card";

beforeEach(() => {
  updateMock.mockReset();
});

describe("FuncionesEnReservaCard", () => {
  it("lista las cuatro, apagadas por defecto, con dónde estaban", () => {
    render(<FuncionesEnReservaCard inicial={{ estado: "ok", visibles: [] }} />);
    const interruptores = screen.getAllByRole("switch");
    expect(interruptores).toHaveLength(4);
    for (const s of interruptores) expect(s.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Generar semanas con IA")).toBeTruthy();
    expect(screen.getByText("Semana de test")).toBeTruthy();
    expect(screen.getAllByText("Estaba en:")).toHaveLength(4);
  });

  it("encender una guarda UNA vez esa clave, también tocando su texto", async () => {
    updateMock.mockResolvedValue({ ok: true, data: { visibles: ["semana_test"] } });
    render(<FuncionesEnReservaCard inicial={{ estado: "ok", visibles: [] }} />);
    fireEvent.click(screen.getByText("Semana de test"));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock).toHaveBeenCalledWith("semana_test", true);
    const sw = screen.getByRole("switch", { name: /Semana de test/ });
    await waitFor(() => expect(sw.getAttribute("aria-checked")).toBe("true"));
  });

  it("si no se guarda, el interruptor vuelve a como estaba", async () => {
    updateMock.mockResolvedValue({ ok: false, error: "No he podido guardar el cambio." });
    render(<FuncionesEnReservaCard inicial={{ estado: "ok", visibles: ["plantillas"] }} />);
    const sw = screen.getByRole("switch", { name: /Plantillas de plan/ });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(sw);
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith("plantillas", false));
    await waitFor(() => expect(sw.getAttribute("aria-checked")).toBe("true"));
  });

  it("sin la columna en la base lo dice y no deja conmutar", () => {
    render(<FuncionesEnReservaCard inicial={{ estado: "sin_columna", visibles: [] }} />);
    expect(screen.getByText(/falta aplicar un cambio en la base de datos/)).toBeTruthy();
    for (const s of screen.getAllByRole("switch")) {
      expect(s.getAttribute("aria-disabled") === "true" || s.hasAttribute("data-disabled")).toBe(true);
    }
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
