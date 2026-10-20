// @vitest-environment jsdom

/**
 * La tarjeta de la curva separa los tres «sin curva» (error, sin salidas, sin
 * potencia) y, con datos, pinta la tabla de vatios contra el anterior.
 */
import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { CurvaDePotenciaDelPeriodo } from "./curva-de-potencia";
import type { CurvaDePotencia } from "@/lib/strava/curva-de-potencia";
import { STANDARD_WINDOWS_S } from "@/lib/strava/mmp";

function curva(vatios: Record<number, number>, extra: Partial<CurvaDePotencia> = {}): CurvaDePotencia {
  return {
    puntos: STANDARD_WINDOWS_S.map((s) => ({
      duration_s: s,
      max_watts: vatios[s] ?? 0,
      achieved_in_activity_id: vatios[s] ? "r1" : null,
      achieved_at: vatios[s] ? "2026-09-20T08:00:00+00:00" : null,
      degraded: false,
    })),
    salidas: 3,
    conPotencia: 2,
    primera: "2026-09-01",
    ...extra,
  };
}

const ANTERIOR = { desde: "2026-04-19", hasta: "2026-07-17" };

describe("CurvaDePotenciaDelPeriodo", () => {
  it("un error de lectura se dice como error, no como «sin datos»", () => {
    render(<CurvaDePotenciaDelPeriodo lectura={{ ok: false, error: "statement timeout" }} rangoAnterior={null} />);
    expect(screen.getByRole("alert").textContent).toBe("No se pudieron leer las salidas: statement timeout");
  });

  it("sin salidas de ciclismo", () => {
    render(
      <CurvaDePotenciaDelPeriodo
        lectura={{ ok: true, actual: curva({}, { salidas: 0, conPotencia: 0, primera: null }), anterior: null }}
        rangoAnterior={null}
      />,
    );
    expect(screen.getByText("Sin salidas de ciclismo en este periodo.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("salidas, pero ninguna con potencia", () => {
    render(
      <CurvaDePotenciaDelPeriodo
        lectura={{ ok: true, actual: curva({}, { salidas: 4, conPotencia: 0, primera: null }), anterior: null }}
        rangoAnterior={null}
      />,
    );
    expect(screen.getByText("4 salidas de ciclismo en este periodo, ninguna con potencia.")).toBeTruthy();
  });

  it("con anterior: vatios, día, anterior y Δ por duración", () => {
    const { container } = render(
      <CurvaDePotenciaDelPeriodo
        lectura={{
          ok: true,
          actual: curva({ 60: 400, 1200: 250 }),
          anterior: curva({ 60: 420, 1200: 240 }, { salidas: 5, conPotencia: 5 }),
        }}
        rangoAnterior={ANTERIOR}
      />,
    );
    const tabla = screen.getByRole("table");
    const filas = within(tabla).getAllByRole("row").map((f) => f.textContent);
    // Solo las duraciones con vatios.
    expect(filas[0]).toBe("1min20min");
    expect(filas[1]).toBe("Vatios400250");
    expect(filas[2]).toBe("Día20/9/2620/9/26");
    expect(filas[3]).toBe("Anterior420240");
    expect(filas[4]).toBe("Δ−5 %+4 %");
    expect(container.textContent).toContain("3 salidas de ciclismo, 2 con potencia.");
    expect(container.textContent).toContain(
      "Anterior (19 abr 2026 – 17 jul 2026): 5 salidas de ciclismo, 5 con potencia.",
    );
    // La línea discontinua del anterior está en la gráfica.
    const anterior = container.querySelector('path[data-serie="anterior"]');
    expect(anterior).not.toBeNull();
    expect(anterior!.getAttribute("stroke-dasharray")).toBeTruthy();
    // El trazo de las dos series con un color válido (no `hsl(var(--…))` sobre oklch).
    const actual = container.querySelector('path[data-serie="actual"]');
    expect(actual!.getAttribute("stroke")).toBe("var(--primary)");
    expect(container.innerHTML).not.toContain("hsl(var(");
  });

  it("sin comparación no hay filas del anterior ni línea discontinua", () => {
    const { container } = render(
      <CurvaDePotenciaDelPeriodo lectura={{ ok: true, actual: curva({ 60: 400 }), anterior: null }} rangoAnterior={null} />,
    );
    const filas = within(screen.getByRole("table")).getAllByRole("row");
    expect(filas).toHaveLength(3);
    expect(container.querySelector('path[stroke-dasharray="4 4"]')).toBeNull();
    expect(container.textContent).not.toContain("Anterior");
  });

  it("anterior sin potencia: guiones, sin línea", () => {
    const { container } = render(
      <CurvaDePotenciaDelPeriodo
        lectura={{
          ok: true,
          actual: curva({ 60: 400 }),
          anterior: curva({}, { salidas: 2, conPotencia: 0, primera: null }),
        }}
        rangoAnterior={ANTERIOR}
      />,
    );
    const filas = within(screen.getByRole("table")).getAllByRole("row").map((f) => f.textContent);
    expect(filas[3]).toBe("Anterior—");
    expect(filas[4]).toBe("Δ—");
    expect(container.querySelector('path[stroke-dasharray="4 4"]')).toBeNull();
  });
});
