import * as React from "react";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Cobertura } from "./cobertura";

// Nombres INVENTADOS.
describe("Cobertura — qué falta por importar", () => {
  it("una fila por atleta: última de TP, semanas sin hecho y las fechas que hay que pedir en TP", () => {
    render(
      <Cobertura
        cobertura={{
          ok: true,
          hoy: "2026-10-24",
          atletas: [
            {
              atletaId: "a1",
              nombre: "Ana Muestra",
              conPlan: true,
              ultimaDeTp: "2026-10-15",
              semanasConHueco: ["2026-08-31", "2026-09-07", "2026-09-14", "2026-09-21", "2026-10-05"],
              descargas: [{ desde: "2026-08-31", hasta: "2026-10-24" }],
            },
            { atletaId: "a2", nombre: "Bea Soto", conPlan: true, ultimaDeTp: null, semanasConHueco: [], descargas: [{ desde: "2025-10-24", hasta: "2026-10-22" }, { desde: "2026-10-23", hasta: "2026-10-24" }] },
          ],
        }}
      />,
    );
    const [ana, bea] = screen.getAllByTestId("cobertura-de-atleta");
    expect(within(ana).getByTestId("celda-ultima-de-tp").textContent).toBe("15 oct 2026");
    // Se nombran las 4 más recientes; la otra, «+1».
    expect(within(ana).getByTestId("celda-semanas-sin-hecho").textContent).toBe("5+1 · 7 sep · 14 sep · 21 sep · 5 oct");
    expect(within(ana).getByTestId("celda-exporta").textContent).toBe("31 ago 2026 → 24 oct 2026");
    expect(within(bea).getByTestId("celda-ultima-de-tp").textContent).toBe("—");
    expect(within(bea).getAllByRole("listitem")).toHaveLength(2);
    expect(within(ana).getByRole("link", { name: "Ana Muestra" }).getAttribute("href")).toBe("/athletes/a1");
  });

  it("si no se pudo leer, lo dice; sin atletas, no pinta nada", () => {
    const { container, rerender } = render(<Cobertura cobertura={{ ok: true, hoy: "2026-10-24", atletas: [] }} />);
    expect(container.textContent).toBe("");
    rerender(<Cobertura cobertura={{ ok: false, error: "Se cortó la conexión." }} />);
    expect(screen.getByTestId("error-de-cobertura").textContent).toMatch(/Se cortó la conexión/);
  });
});
