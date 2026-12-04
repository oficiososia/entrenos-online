import { describe, expect, it } from "vitest";

import { TITULOS_DE_SECCION } from "../informe";
import {
  CLAVE_DE_LA_GUIA,
  CLAVES_DE_SECCION,
  clavesConIa,
  definicionDe,
  esOcultable,
  estaVisible,
  llevaTexto,
  SECCIONES,
  seccionesDelAlcance,
  tituloDe,
  enOrdenDeLectura,
  posicionDeLectura,
} from "./secciones";

describe("SECCIONES (un sitio, MOTOR-UNICO §2.4)", () => {
  it("una fila por clave, en el orden de las claves", () => {
    expect(SECCIONES.map((s) => s.clave)).toEqual([...CLAVES_DE_SECCION]);
  });

  it("el personal: las del informe, en el ORDEN CANÓNICO (mejora 10), con la nota arriba; el recorrido solo con GPX", () => {
    expect(seccionesDelAlcance("personal").map((s) => s.clave)).toEqual([
      "nota",
      "resumen",
      "prueba",
      "tiempo",
      "gestion",
      "avituallamientos",
      "nutricion",
      "dias_previos",
      "logistica",
      "material",
      "dia_d",
      "despues_de_meta",
      "entorno",
    ]);
    expect(seccionesDelAlcance("personal", { conGpx: true }).map((s) => s.clave)).toContain("recorrido");
  });

  it("el genérico: sin resumen, días previos ni gestión; con portada, frase y cierre", () => {
    const g = seccionesDelAlcance("generico").map((s) => s.clave);
    expect(g).toEqual(expect.arrayContaining(["portada", "prueba", "recorrido", "nutricion", "frase", "cierre"]));
    for (const k of ["resumen", "dias_previos", "gestion"] as const) expect(g).not.toContain(k);
  });

  it("la IA: en el personal, las siete de la prosa de siempre (sin logística ni OSM, P4)", () => {
    expect(clavesConIa("personal")).toEqual(["resumen", "prueba", "tiempo", "gestion", "avituallamientos", "nutricion", "dias_previos"]);
    expect(clavesConIa("generico")).toEqual(["portada", "prueba", "tiempo", "recorrido", "avituallamientos", "nutricion", "logistica", "dia_d", "entorno"]);
  });

  it("la nutrición no se oculta (lleva el descargo); la nota solo la escribe el entrenador", () => {
    expect(esOcultable("nutricion")).toBe(false);
    expect(esOcultable("entorno")).toBe(true);
    expect(definicionDe("nota").redacta.personal).toBe("entrenador");
    expect(llevaTexto("material", "personal")).toBe(false);
  });

  it("el orden de lectura: la carrera, el tiempo, el recorrido, el ritmo, comer y beber, la semana antes, el día D y después", () => {
    expect(enOrdenDeLectura([{ clave: "entorno" }, { clave: "dia_d" }, { clave: "otra" }, { clave: "prueba" }, { clave: "gestion" }]).map((x) => x.clave)).toEqual(["prueba", "gestion", "dia_d", "entorno", "otra"]);
    const p = (k: string) => posicionDeLectura(k);
    expect(p("prueba") < p("tiempo") && p("tiempo") < p("recorrido") && p("recorrido") < p("gestion") && p("gestion") < p("nutricion")).toBe(true);
    expect(p("nutricion") < p("dias_previos") && p("dias_previos") < p("dia_d") && p("dia_d") < p("despues_de_meta")).toBe(true);
  });

  it("las claves de la guía se funden con las del informe", () => {
    expect(CLAVE_DE_LA_GUIA).toEqual({ carrera: "prueba", alrededores: "entorno", comer_y_beber: "nutricion" });
    // Mejora 10 (4-dic): el mismo título en la guía y en el plan.
    expect(tituloDe("nutricion", "personal")).toBe("Comer y beber");
    expect(tituloDe("nutricion", "generico")).toBe("Comer y beber");
    // Sin título en ese alcance, el del otro (nunca vacío).
    expect(tituloDe("resumen", "generico")).toBe("Tu plan en cifras");
  });

  it("los títulos del pintor de Nexo salen de aquí (no hay otra lista)", () => {
    for (const k of CLAVES_DE_SECCION) expect(TITULOS_DE_SECCION[k]).toBe(tituloDe(k, "personal"));
  });

  it("estaVisible: solo `visible: false` oculta; las filas de antes se ven", () => {
    expect(estaVisible(null, "entorno")).toBe(true);
    expect(estaVisible([{ clave: "entorno" }], "entorno")).toBe(true);
    expect(estaVisible([{ clave: "entorno", visible: false }], "entorno")).toBe(false);
    expect(estaVisible([{ clave: "entorno", visible: false }], "material")).toBe(true);
  });
});
