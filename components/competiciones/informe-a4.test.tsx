import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import MUESTRAS from "@/lib/preparacion-carrera/carreras-de-muestra.json";
import { CONSULTA_ANTES, DESCARGO_CORTO } from "@/lib/preparacion-carrera/guia-textos";
import { entradaDelCatalogoDeFila } from "@/lib/preparacion-carrera/modelo";
import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";

import { ID_DE_LA_HOJA, InformeA4 } from "./informe-a4";

/** La hoja A4 que se entrega en PDF: lo que ve la persona, nada del entrenador. */
const carrera = entradaDelCatalogoDeFila({ id: "k", ...(MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")! });
const e = prepararPorReglas({ carrera, alcance: "personal", respuestas: { objetivo: "terminar", tiempo_objetivo_min: 240 }, adulto: true, prevision: null, entorno: [], hoy: "2026-11-28" });

function pintar(secciones = e.secciones) {
  return renderToStaticMarkup(
    <InformeA4 datos={{ carrera: e.entradas.carrera!, cifras: e.cifras, secciones, respuestas: e.entradas.respuestas, version: 3, fecha: "2026-11-28" }} />,
  );
}

describe("InformeA4", () => {
  it("lleva el descargo de TEXTOS §4 (de guia-textos), la versión y la hoja a imprimir", () => {
    const html = pintar();
    expect(html).toContain(`id="${ID_DE_LA_HOJA}"`);
    expect(html).toContain(DESCARGO_CORTO);
    expect(html).toContain(CONSULTA_ANTES);
    expect(html).toContain("Versión 3");
  });

  it("sin reglas ni grados, y sin las secciones ocultas", () => {
    const oculta = e.secciones.find((s) => s.clave === "dias_previos")!;
    const html = pintar(e.secciones.map((s) => (s.clave === "dias_previos" ? { ...s, visible: false } : s)));
    expect(html).not.toMatch(/R\d{1,2} · (alta|moderada|baja)/);
    expect(html).not.toContain(`aria-label="${oculta.titulo}"`);
  });

  it("las cifras de una sección oculta tampoco salen (el afinamiento es de «Días previos», con su calendario)", () => {
    expect(pintar()).toContain(">Afinamiento</th>");
    expect(pintar()).toContain(">Días previos</h2>");
    const html = pintar(e.secciones.map((s) => (s.clave === "dias_previos" ? { ...s, visible: false } : s)));
    expect(html).not.toContain(">Afinamiento</th>");
    expect(html).not.toContain(">Días previos</h2>");
  });
});
