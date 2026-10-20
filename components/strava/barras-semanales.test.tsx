// @vitest-environment jsdom

/**
 * Las barras por semana: la media en el título y como línea, el plan que
 * falta apilado en la semana en curso, y los dos selectores (deporte y
 * métrica) sin recargar.
 */
import * as React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { BarrasSemanales } from "./barras-semanales";
import type { BarrasSemanales as Datos, SerieDeBarras } from "@/lib/strava/barras-semanales";

const vacia: SerieDeBarras = { semanas: [], media: null };
function datos(carreraDist: SerieDeBarras, carreraTss: SerieDeBarras = vacia): Datos {
  return {
    carrera: { distancia: carreraDist, tiempo: vacia, tss: carreraTss },
    ciclismo: { distancia: { semanas: [{ inicio: "2026-10-19", fin: "2026-10-25", estado: "en_curso", hecho: 80000, plan: null }], media: 120000 }, tiempo: vacia, tss: vacia },
    natacion: { distancia: vacia, tiempo: vacia, tss: vacia },
  };
}

const CARRERA: SerieDeBarras = {
  semanas: [
    { inicio: "2026-10-05", fin: "2026-10-11", estado: "pasada", hecho: 30000, plan: 32000 },
    { inicio: "2026-10-12", fin: "2026-10-18", estado: "pasada", hecho: 32200, plan: null },
    { inicio: "2026-10-19", fin: "2026-10-25", estado: "en_curso", hecho: 10000, plan: 35000 },
    { inicio: "2026-10-26", fin: "2026-11-01", estado: "futura", hecho: 0, plan: 30000 },
  ],
  media: 31100,
};

describe("BarrasSemanales", () => {
  it("por defecto carrera en distancia, con la media en el título y como línea", () => {
    const { container } = render(<BarrasSemanales datos={datos(CARRERA)} />);
    expect(screen.getByRole("heading").textContent).toBe("Distancia por semana · CarreraMedia: 31,1 km");
    expect(container.querySelector("[data-media]")).toBeTruthy();
    expect(container.querySelectorAll("[data-semana]")).toHaveLength(4);
  });

  it("lo planificado que falta, apilado solo en la semana en curso y las que vienen", () => {
    const { container } = render(<BarrasSemanales datos={datos(CARRERA)} />);
    const conPlan = Array.from(container.querySelectorAll('[data-plan="resto"]')).map((r) => r.closest("[data-semana]")?.getAttribute("data-semana"));
    expect(conPlan).toEqual(["2026-10-19", "2026-10-26"]);
  });

  it("cambiar de deporte y de métrica no recarga: cambia la serie", () => {
    render(<BarrasSemanales datos={datos(CARRERA, { semanas: CARRERA.semanas, media: 210 })} />);
    fireEvent.click(screen.getByRole("button", { name: "TSS" }));
    expect(screen.getByRole("heading").textContent).toBe("TSS por semana · CarreraMedia: 210");
    fireEvent.click(screen.getByRole("button", { name: "Distancia" }));
    fireEvent.click(screen.getByRole("button", { name: "Bici" }));
    expect(screen.getByRole("heading").textContent).toBe("Distancia por semana · BiciMedia: 120,0 km");
    expect(screen.getByRole("button", { name: "Bici" }).getAttribute("aria-pressed")).toBe("true");
  });
});
