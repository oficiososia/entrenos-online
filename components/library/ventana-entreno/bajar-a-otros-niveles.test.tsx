// @vitest-environment jsdom

/**
 * «Bajarlo a los otros niveles» en la ventana: solo lo de DEBAJO del nivel
 * guardado, los que tienen sitio marcados por defecto, y lo que él marca y
 * corrige es lo que viaja a `generarDiezNiveles`.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const previsualizarDiezNiveles = vi.fn();
const generarDiezNiveles = vi.fn();
vi.mock("@/app/(app)/library/generar-diez-niveles-actions", () => ({
  previsualizarDiezNiveles: (...a: unknown[]) => previsualizarDiezNiveles(...a),
  generarDiezNiveles: (...a: unknown[]) => generarDiezNiveles(...a),
  deshacerGenerarDiezNiveles: vi.fn(),
}));
const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { BajarAOtrosNiveles } from "./bajar-a-otros-niveles";
import { propuestoParaSustituir } from "./ventana-de-entreno";

const nivel = (n: number, accion: string, texto: string | null) => ({
  nivel: n,
  accion,
  texto,
  operador: null,
  coincide_con: null,
  ocupante: null,
  objetivo: null,
  volumen: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  previsualizarDiezNiveles.mockResolvedValue({
    ok: true,
    data: {
      coord: {},
      semilla: { workout_id: 7, nivel: 8, variation_index: 2, texto: "8x100Z6" },
      niveles: [
        nivel(10, "escribir", "10x100Z6"),
        nivel(9, "escribir", "9x100Z6"),
        nivel(8, "semilla", "8x100Z6"),
        nivel(7, "escribir", "7x100Z6"),
        nivel(6, "suyo", "6x100Z6"),
        nivel(5, "escribir", "5x100Z6"),
      ],
    },
  });
  generarDiezNiveles.mockResolvedValue({ ok: true, data: { niveles: [], deshacer: { escritos: [{}, {}] } } });
});

describe("BajarAOtrosNiveles", () => {
  it("ofrece solo los niveles de debajo; marca los que tienen sitio y manda lo marcado con su texto corregido", async () => {
    const onCerrar = vi.fn();
    render(<BajarAOtrosNiveles workoutId={7} nivel={8} onCerrar={onCerrar} onCambio={vi.fn()} />);
    await waitFor(() => expect(screen.getByLabelText("Bajar a N7")).toBeTruthy());
    expect(screen.queryByLabelText("Bajar a N9")).toBeNull();
    expect(screen.queryByLabelText("Bajar a N6")).toBeNull();
    expect(screen.getByText("Tuyo")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bajar a 2 niveles" })).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Bajar a N5"));
    fireEvent.change(screen.getByLabelText("Texto de N7"), { target: { value: "7x100Z6 + 50Z1" } });
    fireEvent.click(screen.getByRole("button", { name: "Bajar a 1 nivel" }));

    await waitFor(() => expect(onCerrar).toHaveBeenCalled());
    expect(generarDiezNiveles).toHaveBeenCalledWith(7, { niveles: [7], textos: { "7": "7x100Z6 + 50Z1" } });
  });

  it("«Ahora no» no escribe nada", async () => {
    const onCerrar = vi.fn();
    render(<BajarAOtrosNiveles workoutId={7} nivel={8} onCerrar={onCerrar} onCambio={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(onCerrar).toHaveBeenCalled();
    expect(generarDiezNiveles).not.toHaveBeenCalled();
  });
});

describe("propuestoParaSustituir (nivel lleno)", () => {
  it("el de máquina libre más alto; si no hay, el suyo libre más alto; nunca uno en uso", () => {
    const f = (vi: number, maquina: boolean, en_uso = false) => ({ variation_index: vi, maquina, en_uso });
    expect(propuestoParaSustituir([f(1, false), f(3, true), f(5, true, true), f(9, false)])?.variation_index).toBe(3);
    expect(propuestoParaSustituir([f(1, false), f(4, false), f(9, false, true)])?.variation_index).toBe(4);
    expect(propuestoParaSustituir([f(1, false, true)])).toBeNull();
  });
});
