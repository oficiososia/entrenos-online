// @vitest-environment jsdom

/**
 * La línea del material de TODO el entreno sale encima de los bloques (el
 * modal del hueco la enseña bajo «Estructura»), y no en la columna compacta.
 */

import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { EntrenoPorBloquesDeTexto } from "@/components/workouts/entreno-por-bloques";

const NADO_1 = `Natación\n6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`;

afterEach(cleanup);

describe("EntrenoPorBloquesDeTexto — la línea de material", () => {
  it("encima de los bloques: Pull · Palas · Tubo · Aletas, con sus metros", () => {
    render(<EntrenoPorBloquesDeTexto texto={NADO_1} disciplina="natacion" />);
    const linea = screen.getByTestId("material-de-sesion");
    expect([...linea.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "Pull800 m",
      "Palas800 m",
      "Tubo800 m",
      "Aletas800 m",
    ]);
    const vista = screen.getByTestId("entreno-por-bloques");
    expect(vista.firstElementChild).toBe(linea);
  });

  it("no en la columna compacta de los niveles", () => {
    render(<EntrenoPorBloquesDeTexto texto={NADO_1} disciplina="natacion" compacto />);
    expect(screen.queryByTestId("material-de-sesion")).toBeNull();
  });
});
