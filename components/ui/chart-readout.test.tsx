// @vitest-environment jsdom

/**
 * `ChartReadout` — la lectura de un gráfico con el ratón o con el dedo. Lo que
 * importa: pasar o tocar elige el punto más cercano (por posición en el
 * gráfico o por la barra tocada), pone la guía y la etiqueta con los valores
 * exactos; arrastrar cambia de punto; con el ratón, al salir se va.
 */

import * as React from "react";
import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { ChartReadout } from "./chart-readout";

/** jsdom no calcula cajas: se las damos al marco y a las barras. */
function caja(left: number, width: number) {
  return () => ({ left, width, right: left + width, top: 0, bottom: 10, height: 10, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
}

describe("ChartReadout", () => {
  it("con el dedo elige el punto más cercano en horizontal y pone su guía", () => {
    const { container } = render(
      <ChartReadout textos={["lunes · 10", "martes · 20", "miércoles · 30"]} xs={[0.1, 0.5, 0.9]}>
        <svg />
      </ChartReadout>,
    );
    const marco = container.querySelector('[data-slot="chart-readout-frame"]') as HTMLElement;
    marco.getBoundingClientRect = caja(100, 200);

    expect(screen.getByRole("status").textContent).toBe("");
    // 100 + 200*0.55 = 210 -> fracción 0,55: el más cercano es el del medio.
    fireEvent.pointerDown(marco, { pointerType: "touch", clientX: 210 });
    expect(screen.getByRole("status").textContent).toBe("martes · 20");
    expect(container.querySelector('[data-slot="chart-readout-guide"]')).not.toBeNull();
    expect(container.querySelector('[data-slot="chart-readout-label"]')?.textContent).toBe("martes · 20");

    // Arrastrar hacia el final cambia de punto.
    fireEvent.pointerMove(marco, { pointerType: "touch", clientX: 290 });
    expect(screen.getByRole("status").textContent).toBe("miércoles · 30");
  });

  it("con elementos marcados gana la barra de centro más cercano al dedo", () => {
    const { container } = render(
      <ChartReadout textos={["día 1", "día 2"]}>
        <div>
          <div data-chart-stop={0} />
          <div data-chart-stop={1} />
        </div>
      </ChartReadout>,
    );
    const marco = container.querySelector('[data-slot="chart-readout-frame"]') as HTMLElement;
    const [a, b] = Array.from(container.querySelectorAll<HTMLElement>("[data-chart-stop]"));
    a.getBoundingClientRect = caja(0, 10);
    b.getBoundingClientRect = caja(20, 10);
    fireEvent.pointerDown(marco, { pointerType: "touch", clientX: 24 });
    expect(screen.getByRole("status").textContent).toBe("día 2");
  });

  it("el ratón encima elige el punto y al salir se va; sin puntos no hay lectura", () => {
    const { container, rerender } = render(
      <ChartReadout
        lecturas={[{ titulo: "14 mar 2026", valores: [{ nombre: "CTL", valor: "87,9", color: "red" }, { nombre: "TSB", valor: "−14,4" }] }]}
        xs={[0.5]}
      >
        <svg />
      </ChartReadout>,
    );
    const marco = container.querySelector('[data-slot="chart-readout-frame"]') as HTMLElement;
    marco.getBoundingClientRect = caja(0, 100);
    fireEvent.pointerMove(marco, { pointerType: "mouse", clientX: 50 });
    expect(screen.getByRole("status").textContent).toBe("14 mar 2026 · CTL 87,9 · TSB −14,4");
    expect(container.querySelector('[data-slot="chart-readout-label"]')?.textContent).toContain("87,9");
    fireEvent.pointerLeave(marco, { pointerType: "mouse" });
    expect(container.querySelector('[data-slot="chart-readout-label"]')).toBeNull();

    rerender(
      <ChartReadout textos={[]}>
        <svg />
      </ChartReadout>,
    );
    expect(screen.queryByRole("status")).toBeNull();
  });
});
