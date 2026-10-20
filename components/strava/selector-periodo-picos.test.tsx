// @vitest-environment jsdom

/**
 * El selector de los picos: el histórico marcado por defecto, «Comparar con»
 * en «No» por defecto, y los enlaces conservan el resto de la URL.
 */
import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { SelectorPeriodoPicos } from "./selector-periodo-picos";
import { leerPeriodosDePicos } from "@/lib/strava/periodo-picos";

const HOY = "2026-10-20";
const BASE = "/athletes/a1/analysis";

function pintar(sp: Record<string, string>) {
  return render(<SelectorPeriodoPicos base={BASE} sp={sp} periodos={leerPeriodosDePicos(sp, HOY)} />);
}

const marcados = (nav: HTMLElement) =>
  within(nav).getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent);

describe("SelectorPeriodoPicos", () => {
  it("por defecto: Histórico y sin comparar", () => {
    pintar({});
    expect(marcados(screen.getByRole("navigation", { name: "Periodo (picos)" }))).toEqual(["Histórico"]);
    const comparar = screen.getByRole("navigation", { name: "Comparar con (picos)" });
    expect(marcados(comparar)).toEqual(["No"]);
    // No se compara un periodo consigo mismo.
    expect(within(comparar).queryByRole("link", { name: "Histórico" })).toBeNull();
  });

  it("los enlaces conservan el periodo de la pestaña", () => {
    pintar({ curva: "1a", picos: "ano" });
    const comparar = screen.getByRole("navigation", { name: "Comparar con (picos)" });
    expect(within(comparar).getByRole("link", { name: "6 m" }).getAttribute("href")).toBe(`${BASE}?curva=1a&picos=ano&picosvs=6m`);
    const periodo = screen.getByRole("navigation", { name: "Periodo (picos)" });
    expect(within(periodo).getByRole("link", { name: "Histórico" }).getAttribute("href")).toBe(`${BASE}?curva=1a&picos=todo`);
  });
});
