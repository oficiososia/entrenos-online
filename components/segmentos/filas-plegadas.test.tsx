// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { FilasPlegadas, type FilaPlegable } from "./filas-plegadas";

/** Siete filas; se ven de entrada la 2.ª, la 4.ª y la 5.ª. */
const filas = (aLaVista: readonly number[]): FilaPlegable[] =>
  [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    clave: n,
    aLaVista: aLaVista.includes(n),
    fila: (
      <tr>
        <td>fila {n}</td>
      </tr>
    ),
  }));

const pintar = (aLaVista: readonly number[]) =>
  render(
    <table>
      <FilasPlegadas filas={filas(aLaVista)} columnas={1} />
    </table>,
  );

const visibles = () => screen.getAllByText(/^fila \d$/).map((td) => td.textContent);

describe("FilasPlegadas", () => {
  it("de entrada, solo las marcadas (en su orden) y UN control con cuántas son todas", () => {
    pintar([2, 4, 5]);
    expect(visibles()).toEqual(["fila 2", "fila 4", "fila 5"]);
    const control = screen.getByRole("button");
    expect(control.textContent).toBe("Ver las 7");
    expect(control.getAttribute("aria-expanded")).toBe("false");
  });

  it("el control las abre todas y las vuelve a plegar", () => {
    pintar([2, 4, 5]);
    fireEvent.click(screen.getByRole("button"));
    expect(visibles()).toHaveLength(7);
    expect(screen.getByRole("button").textContent).toBe("Ver menos");
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button"));
    expect(visibles()).toEqual(["fila 2", "fila 4", "fila 5"]);
  });

  it("sin filas plegadas no hay control", () => {
    pintar([1, 2, 3, 4, 5, 6, 7]);
    expect(visibles()).toHaveLength(7);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
