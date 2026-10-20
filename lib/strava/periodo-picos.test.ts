import { describe, expect, it } from "vitest";

import { hrefDePicos, leerPeriodosDePicos, leyendaDePicos, primerDiaDe, rangoDePicos, urlPideLosPicos } from "./periodo-picos";

const HOY = "2026-10-20";

describe("leerPeriodosDePicos", () => {
  it("por defecto: el mejor histórico y sin comparar", () => {
    expect(leerPeriodosDePicos({}, HOY)).toEqual({ principal: { preset: "todo", desde: null, hasta: HOY }, comparado: null });
  });

  it("año en curso contra los últimos 6 meses", () => {
    const p = leerPeriodosDePicos({ picos: "ano", picosvs: "6m" }, HOY);
    expect(p.principal).toEqual({ preset: "ano", desde: "2026-01-01", hasta: HOY });
    expect(p.comparado).toEqual({ preset: "6m", desde: "2026-04-21", hasta: HOY });
  });

  it("lo que no se entiende cae al histórico; comparar consigo mismo no compara", () => {
    expect(leerPeriodosDePicos({ picos: "xx", picosvs: "todo" }, HOY)).toMatchObject({ principal: { preset: "todo" }, comparado: null });
    expect(leerPeriodosDePicos({ picos: ["90d"], picosvs: "nada" }, HOY).comparado).toBeNull();
  });
});

describe("primerDiaDe", () => {
  it("el más temprano; con uno sin límite, sin límite", () => {
    expect(primerDiaDe([{ desde: "2026-04-01" }, null, { desde: "2026-01-01" }])).toBe("2026-01-01");
    expect(primerDiaDe([{ desde: "2026-04-01" }, { desde: null }])).toBeNull();
  });
});

describe("hrefDePicos", () => {
  it("conserva el resto de la URL y quita el comparado si no hay", () => {
    expect(hrefDePicos("/a", { curva: "1a", vol: "meses", picosvs: "6m" }, "ano", null)).toBe("/a?curva=1a&vol=meses&picos=ano");
    expect(hrefDePicos("/a", {}, "todo", "ano")).toBe("/a?picos=todo&picosvs=ano");
  });
  it("abre la pestaña", () => {
    expect(urlPideLosPicos({ picos: "todo" })).toBe(true);
    expect(urlPideLosPicos({ curva: "90d" })).toBe(false);
  });
});

describe("leyendaDePicos", () => {
  it("con las fechas reales: el histórico desde la primera sesión con dato", () => {
    expect(leyendaDePicos(rangoDePicos("todo", HOY), "2024-11-01")).toBe("Mejor histórico · 1 nov 2024 – 20 oct 2026");
    expect(leyendaDePicos(rangoDePicos("todo", HOY), null)).toBe("Mejor histórico");
    expect(leyendaDePicos(rangoDePicos("ano", HOY), null)).toBe("Año en curso · 1 ene 2026 – 20 oct 2026");
  });
});
