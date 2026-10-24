// @vitest-environment jsdom

/**
 * Los picos de carrera: el mejor tiempo por distancia como ritmo (min/km, el
 * más rápido arriba), la tabla con tiempo, ritmo y día, y la comparación solo
 * si se pide.
 */
import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { fmtTiempoDePico, PicosDeRitmo } from "./picos-de-ritmo";
import { type CurvaDeRitmo } from "@/lib/carga/picos-de-carrera";
import { DISTANCIAS_DE_PICOS_M } from "@/lib/actividades/mejores-marcas";

function curva(tiempos: Record<number, number>, extra: Partial<CurvaDeRitmo> = {}): CurvaDeRitmo {
  return {
    puntos: DISTANCIAS_DE_PICOS_M.map((d) => ({
      distancia_m: d,
      segundos: tiempos[d] ?? null,
      actividad_id: tiempos[d] ? "c1" : null,
      dia: tiempos[d] ? "2026-05-03T08:00:00+00:00" : null,
    })),
    carreras: 5,
    conRitmo: 3,
    primera: "2025-11-02",
    ...extra,
  };
}

const NOMBRES = { principal: "Histórico", comparado: null };
const LEYENDAS = { principal: "Mejor histórico · 2 nov 2025 – 20 oct 2026", comparado: null };

describe("PicosDeRitmo", () => {
  it("sin carreras con ritmo: una frase corta", () => {
    render(<PicosDeRitmo principal={curva({}, { conRitmo: 0 })} comparado={null} nombres={NOMBRES} leyendas={LEYENDAS} />);
    expect(screen.getByText("Sin carreras con ritmo registrado.")).toBeTruthy();
  });

  it("tiempo, ritmo y día por distancia; sin comparación no hay filas de más", () => {
    render(<PicosDeRitmo principal={curva({ 400: 80, 5000: 1110, 21097: 5400 })} comparado={null} nombres={NOMBRES} leyendas={LEYENDAS} />);
    const tabla = screen.getByRole("table");
    expect(within(tabla).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["", "400 m", "5 km", "21,1 km"]);
    const filas = within(tabla).getAllByRole("row").map((r) => r.textContent);
    expect(filas[1]).toBe("Tiempo1:2018:301:30:00");
    expect(filas[2]).toBe("Ritmo3:203:424:16");
    expect(filas).toHaveLength(4);
  });

  it("comparando: el tiempo del otro periodo y la diferencia (más lento, en rojo)", () => {
    render(
      <PicosDeRitmo
        principal={curva({ 5000: 1110 })}
        comparado={curva({ 5000: 1090 })}
        nombres={{ principal: "Año", comparado: "6 m" }}
        leyendas={{ principal: "Año en curso", comparado: "Últimos 6 meses" }}
      />,
    );
    const filas = within(screen.getByRole("table")).getAllByRole("row");
    expect(filas.map((r) => r.textContent)).toContain("6 m18:10");
    const delta = filas.find((r) => r.textContent?.startsWith("Δ"))!;
    expect(delta.textContent).toBe("Δ+0:20");
    expect(within(delta).getAllByRole("cell")[1].className).toMatch(/destructive/);
  });

  it("tiempos con horas", () => {
    expect(fmtTiempoDePico(3725)).toBe("1:02:05");
    expect(fmtTiempoDePico(82)).toBe("1:22");
  });
});
