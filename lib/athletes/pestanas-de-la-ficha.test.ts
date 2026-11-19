import { describe, expect, it } from "vitest";

import {
  PESTANAS_DE_LA_FICHA,
  destinoDelAnalisisViejo,
  hrefDePestana,
  pestanaActiva,
  pestanaDeLaPagina,
} from "./pestanas-de-la-ficha";

const A = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

describe("las pestañas de la ficha", () => {
  it("son las ocho del entrenador, en su orden, sin «Análisis y carga» ni «Calendario»", () => {
    expect(PESTANAS_DE_LA_FICHA.map((p) => p.etiqueta)).toEqual([
      "Resumen",
      "Zonas",
      "Carreras",
      "Temporada",
      "PMC",
      "Carga",
      "Actividades",
      "Segmentos",
    ]);
  });

  it("Resumen, Zonas y Carreras son `?tab=` de la ficha; las demás, rutas anidadas bajo ella", () => {
    expect(hrefDePestana(A, "overview")).toBe(`/athletes/${A}`);
    expect(hrefDePestana(A, "zones")).toBe(`/athletes/${A}?tab=zones`);
    expect(hrefDePestana(A, "carreras")).toBe(`/athletes/${A}?tab=carreras`);
    expect(hrefDePestana(A, "temporada")).toBe(`/athletes/${A}/temporada`);
    expect(hrefDePestana(A, "pmc")).toBe(`/athletes/${A}/pmc`);
    expect(hrefDePestana(A, "carga")).toBe(`/athletes/${A}/carga`);
    expect(hrefDePestana(A, "actividades")).toBe(`/athletes/${A}/actividades`);
    expect(hrefDePestana(A, "segmentos")).toBe(`/athletes/${A}/segmentos`);
  });

  it("la marcada sale del segmento y, en la página, de `?tab=`", () => {
    expect(pestanaActiva(null, null)).toBe("overview");
    expect(pestanaActiva(null, "zones")).toBe("zones");
    expect(pestanaActiva(null, "analysis")).toBe("overview");
    expect(pestanaActiva("temporada", null)).toBe("temporada");
    expect(pestanaActiva("pmc", "zones")).toBe("pmc");
    expect(pestanaActiva("carga", null)).toBe("carga");
    expect(pestanaActiva("actividades", null)).toBe("actividades");
    expect(pestanaActiva("segmentos", null)).toBe("segmentos");
    // Un segmento que no es pestaña (ni uno de `?tab=` disfrazado) no marca ninguna.
    expect(pestanaActiva("analysis", null)).toBeNull();
    expect(pestanaActiva("zones", null)).toBeNull();
    expect(pestanaDeLaPagina("carreras")).toBe("carreras");
    expect(pestanaDeLaPagina(undefined)).toBe("overview");
  });
});

describe("destinoDelAnalisisViejo — los enlaces viejos a /analysis", () => {
  it("sin periodo de Carga abría el calendario retirado: va al PMC", () => {
    expect(destinoDelAnalisisViejo(A, {})).toBe(`/athletes/${A}/pmc`);
  });

  it("con `?curva=` o `?picos=` abría «Carga»: va a /carga con la misma consulta", () => {
    expect(destinoDelAnalisisViejo(A, { curva: "90d", vol: "meses" })).toBe(`/athletes/${A}/carga?curva=90d&vol=meses`);
    expect(destinoDelAnalisisViejo(A, { picos: "ano" })).toBe(`/athletes/${A}/carga?picos=ano`);
  });
});
