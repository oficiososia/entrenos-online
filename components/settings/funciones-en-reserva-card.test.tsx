// @vitest-environment jsdom

/**
 * Ajustes › En reserva. Lo que importa: todas salen apagadas por defecto,
 * un toque (en el interruptor o en su texto) guarda UNA sola vez lo pedido, un
 * fallo deja el interruptor como estaba, y si no se pudo leer la preferencia
 * lo dice y no se puede conmutar.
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
import { FUNCIONES_EN_RESERVA } from "@/lib/ajustes/funciones-en-reserva";

beforeEach(() => {
  updateMock.mockReset();
});

describe("FuncionesEnReservaCard", () => {
  it("lista todas las del catálogo, apagadas por defecto, con dónde salen", () => {
    render(<FuncionesEnReservaCard inicial={{ estado: "ok", visibles: [] }} />);
    const interruptores = screen.getAllByRole("switch");
    expect(interruptores).toHaveLength(FUNCIONES_EN_RESERVA.length);
    for (const s of interruptores) expect(s.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Generar semanas con IA")).toBeTruthy();
    expect(screen.getByText("Semana de test")).toBeTruthy();
    expect(screen.getByText("Clonar a otro atleta")).toBeTruthy();
    expect(screen.getAllByText("Dónde:")).toHaveLength(FUNCIONES_EN_RESERVA.length);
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

  it("si no se pudo leer lo dice y no deja conmutar", () => {
    render(<FuncionesEnReservaCard inicial={{ estado: "error", visibles: [] }} />);
    expect(screen.getByText(/No he podido leer tus ajustes/)).toBeTruthy();
    for (const s of screen.getAllByRole("switch")) {
      expect(s.getAttribute("aria-disabled") === "true" || s.hasAttribute("data-disabled")).toBe(true);
    }
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
