// @vitest-environment jsdom

/**
 * Los picos de potencia: el mejor histórico por defecto (vatios y día, de 5 s
 * a 3 h, en área), las filas de comparación solo si se compara, y los «sin
 * datos» dichos sin explicar de más.
 */
import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { PicosDePotencia } from "./picos-de-potencia";
import type { CurvaDePotencia } from "@/lib/actividades/curva-de-potencia";
import { VENTANAS_DE_PICOS_S } from "@/lib/actividades/mmp-guardada";

function curva(vatios: Record<number, number>, extra: Partial<CurvaDePotencia> = {}): CurvaDePotencia {
  return {
    puntos: VENTANAS_DE_PICOS_S.map((s) => ({
      duration_s: s,
      max_watts: vatios[s] ?? 0,
      achieved_in_activity_id: vatios[s] ? "r1" : null,
      achieved_at: vatios[s] ? "2026-09-20T08:00:00+00:00" : null,
      degraded: false,
    })),
    salidas: 3,
    conPotencia: 2,
    primera: "2025-03-01",
    ...extra,
  };
}

const NOMBRES = { principal: "Histórico", comparado: null };
const LEYENDAS = { principal: "Mejor histórico · 1 mar 2025 – 20 oct 2026", comparado: null };

describe("PicosDePotencia", () => {
  it("sin salidas, o sin potencia: una frase corta", () => {
    const { rerender } = render(<PicosDePotencia principal={curva({}, { salidas: 0, conPotencia: 0 })} comparado={null} nombres={NOMBRES} leyendas={LEYENDAS} />);
    expect(screen.getByText("Sin salidas de ciclismo.")).toBeTruthy();
    rerender(<PicosDePotencia principal={curva({}, { salidas: 4, conPotencia: 0 })} comparado={null} nombres={NOMBRES} leyendas={LEYENDAS} />);
    expect(screen.getByText("Sin salidas con potencia.")).toBeTruthy();
  });

  it("por defecto (sin comparar): área, leyenda con fechas, Vatios y Día hasta 3 h; sin filas de comparación ni pie", () => {
    const { container } = render(
      <PicosDePotencia principal={curva({ 5: 900, 60: 450, 1200: 300, 10800: 190 })} comparado={null} nombres={NOMBRES} leyendas={LEYENDAS} />,
    );
    expect(screen.getByText(LEYENDAS.principal)).toBeTruthy();
    expect(container.querySelector('[data-serie="principal"] path')?.getAttribute("d")).toMatch(/Z$/);
    expect(container.querySelector('[data-serie="comparado"]')).toBeNull();
    const tabla = screen.getByRole("table");
    const cabecera = within(tabla).getAllByRole("columnheader").map((c) => c.textContent);
    expect(cabecera).toEqual(["", "5s", "1min", "20min", "3h"]);
    const filas = within(tabla).getAllByRole("row").map((r) => within(r).queryAllByRole("cell")[0]?.textContent);
    expect(filas.slice(1)).toEqual(["Vatios", "Día"]);
    expect(screen.getByText("190")).toBeTruthy();
    expect(screen.queryByText(/salidas de ciclismo,/)).toBeNull();
  });

  it("comparando: la segunda área, y las filas del otro periodo y Δ", () => {
    const { container } = render(
      <PicosDePotencia
        principal={curva({ 60: 450, 1200: 300 })}
        comparado={curva({ 60: 500, 1200: 280 })}
        nombres={{ principal: "Año", comparado: "6 m" }}
        leyendas={{ principal: "Año en curso · …", comparado: "Últimos 6 meses · …" }}
      />,
    );
    expect(container.querySelector('[data-serie="comparado"]')).toBeTruthy();
    const filas = within(screen.getByRole("table")).getAllByRole("row");
    const textos = filas.map((r) => r.textContent);
    expect(textos.some((t) => t?.startsWith("6 m500280"))).toBe(true);
    expect(textos.some((t) => t?.startsWith("Δ−10 %+7 %"))).toBe(true);
  });
});
