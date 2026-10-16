// @vitest-environment jsdom

/**
 * El selector del periodo de la pestaña «Carga» (lo siguen la tabla de
 * volúmenes y la curva): enlaces con el periodo en la URL, el
 * activo marcado, «Comparar» que se quita (y no existe en «todo») y el
 * formulario de fechas con su aviso.
 */
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/form", () => ({
  default: ({ action, children, className }: { action: string; children: React.ReactNode; className?: string }) => (
    <form action={action} className={className}>
      {children}
    </form>
  ),
}));

import { SelectorPeriodoCurva } from "./selector-periodo-curva";
import { leerPeriodoCurva } from "@/lib/strava/periodo-curva";

const HOY = "2026-10-15";
const BASE = "/athletes/a1/analysis";

function pintar(sp: Record<string, string>) {
  return render(<SelectorPeriodoCurva base={BASE} periodo={leerPeriodoCurva(sp, HOY)} hoy={HOY} />);
}

describe("SelectorPeriodoCurva", () => {
  it("ocho periodos como enlaces; el de por defecto (90 d) marcado", () => {
    pintar({});
    const nav = screen.getByRole("navigation", { name: "Periodo" });
    const enlaces = Array.from(nav.querySelectorAll("a"));
    expect(enlaces.map((a) => a.textContent)).toEqual([
      "30 d", "90 d", "6 m", "1 año", "Temp. 26/27", "Temp. 25/26", "Todo", "Fechas",
    ]);
    expect(enlaces.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual(["90 d"]);
    expect(screen.getByRole("link", { name: "1 año" }).getAttribute("href")).toBe(`${BASE}?curva=1a`);
    expect(screen.getByRole("link", { name: "Temp. 25/26" }).getAttribute("href")).toBe(
      `${BASE}?curva=temporada-anterior`,
    );
  });

  it("«Fechas» parte del periodo que se ve", () => {
    pintar({ curva: "temporada" });
    expect(screen.getByRole("link", { name: "Fechas" }).getAttribute("href")).toBe(
      `${BASE}?curva=fechas&desde=2026-07-01&hasta=2026-10-15`,
    );
  });

  it("desde «todo», «Fechas» parte de los 90 d y no hay «Comparar»", () => {
    pintar({ curva: "todo" });
    expect(screen.getByRole("link", { name: "Fechas" }).getAttribute("href")).toBe(
      `${BASE}?curva=fechas&desde=2026-07-18&hasta=2026-10-15`,
    );
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("«Comparar» es un interruptor que lleva al mismo periodo sin (o con) anterior, y los demás enlaces lo respetan", () => {
    pintar({ curva: "1a" });
    const sw = screen.getByRole("switch", { name: "Comparar" });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.getAttribute("href")).toBe(`${BASE}?curva=1a&comparar=no`);

    pintar({ curva: "30d", comparar: "no" });
    const apagado = screen.getAllByRole("switch", { name: "Comparar" })[1];
    expect(apagado.getAttribute("aria-checked")).toBe("false");
    expect(apagado.getAttribute("href")).toBe(`${BASE}?curva=30d`);
    expect(screen.getAllByRole("link", { name: "6 m" })[1].getAttribute("href")).toBe(`${BASE}?curva=6m&comparar=no`);
  });

  it("«Comparar» CONSERVA la agrupación de volúmenes (`vol`); los botones de periodo no", () => {
    render(
      <SelectorPeriodoCurva
        base={BASE}
        periodo={leerPeriodoCurva({ curva: "90d" }, HOY)}
        hoy={HOY}
        conservarAlComparar={{ vol: "meses" }}
      />,
    );
    expect(screen.getByRole("switch", { name: "Comparar" }).getAttribute("href")).toBe(`${BASE}?curva=90d&comparar=no&vol=meses`);
    expect(screen.getByRole("link", { name: "1 año" }).getAttribute("href")).toBe(`${BASE}?curva=1a`);
  });

  it("sin «Fechas» no hay formulario", () => {
    pintar({ curva: "6m" });
    expect(screen.queryByLabelText("Desde")).toBeNull();
  });

  it("«Fechas» pinta desde–hasta rellenos y, si no valen, el aviso", () => {
    pintar({ curva: "fechas", desde: "2026-03-01", hasta: "2026-01-01", comparar: "no" });
    const desde = screen.getByLabelText("Desde") as HTMLInputElement;
    const hasta = screen.getByLabelText("Hasta") as HTMLInputElement;
    expect(desde.value).toBe("2026-03-01");
    expect(hasta.value).toBe("2026-01-01");
    expect(desde.getAttribute("max")).toBe(HOY);
    expect(desde.getAttribute("min")).toBe("2000-01-01");
    expect(hasta.getAttribute("min")).toBe("2000-01-01");
    expect(screen.getByRole("alert").textContent).toBe("«Desde» va después de «hasta».");
    const form = desde.closest("form") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe(BASE);
    const ocultos = Array.from(form.querySelectorAll('input[type="hidden"]')).map(
      (i) => `${i.getAttribute("name")}=${i.getAttribute("value")}`,
    );
    expect(ocultos).toEqual(["curva=fechas", "comparar=no"]);
    expect(screen.getByRole("button", { name: "Ver" })).toBeTruthy();
  });
});
