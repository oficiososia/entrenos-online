import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import ENTORNO from "./entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "./entorno-del-informe";
import { FOTOS_DE_LA_GUIA, fotosDeLaCarrera, titulosDeLaCarrera } from "./fotos-de-la-guia";
import { estructuraParaVer, guiaParaLaApp } from "./guia-de-la-version";
import { htmlDeLaGuia, htmlDeLaGuiaEnLaApp, MARCA_DE_VISTA_PREVIA } from "./guia-html";
import { recursosDeLaGuia } from "./guia-recursos";
import { TEXTOS_DEL_TIEMPO } from "./guia-textos";
import { entradaDelCatalogoDeFila } from "./modelo";
import type { VersionEntera } from "./motor/queries";
import { prepararPorReglas } from "./motor/preparar";

/*
 * LA GUÍA EN LA APP: un solo HTML (`htmlDeLaGuia`, el pintor de verdad) para
 * la vista previa de la revisión, la hoja para imprimir y el PDF del script;
 * las fotos, las públicas de Wikimedia con su crédito; y qué estructura se
 * enseña de cada versión (`estructuraParaVer`).
 */

const LICENCIAS = /^(cc0|public domain|pd|cc by(-sa)? \d(\.\d)?)/i;

describe("fotos de la guía (Wikimedia, con su crédito)", () => {
  it("cada foto de la lista tiene crédito, licencia libre y una URL pública de Wikimedia", () => {
    const todas = Object.values(FOTOS_DE_LA_GUIA.lugares).flatMap((l) => l.fotos);
    expect(todas.length).toBeGreaterThan(0);
    for (const t of todas) {
      const c = FOTOS_DE_LA_GUIA.creditos[t];
      expect(c, t).toBeDefined();
      expect(c!.src).toMatch(/^https:\/\/(upload|thumb)\.wikimedia\.org\//);
      expect(c!.licencia).toMatch(LICENCIAS);
      expect(c!.autor.trim()).not.toBe("");
      expect(c!.origen_url).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    }
  });

  it("cada carrera apunta a un lugar que existe y tiene fotos (nunca una lista vacía ni un lugar inventado)", () => {
    for (const [clave, lugar] of Object.entries(FOTOS_DE_LA_GUIA.carreras)) {
      expect(FOTOS_DE_LA_GUIA.lugares[lugar], `${clave} → ${lugar}`).toBeDefined();
      expect(FOTOS_DE_LA_GUIA.lugares[lugar]!.fotos.length, lugar).toBeGreaterThan(0);
    }
  });

  it("no hay fotos genéricas: sin las de su lugar, la carrera va sin foto (portada neutra) — QA 29-nov, Mallorca con un puente de California", () => {
    expect(FOTOS_DE_LA_GUIA).not.toHaveProperty("genericas");
    expect(fotosDeLaCarrera("no-existe")).toEqual({ portada: null, secciones: [] });
    expect(JSON.stringify(FOTOS_DE_LA_GUIA)).not.toMatch(/McCullough|Santa Rosa/);
  });

  it("las del lugar de la carrera, en su orden: la primera, de portada", () => {
    const v = fotosDeLaCarrera("maraton-valencia");
    const lugar = FOTOS_DE_LA_GUIA.lugares[FOTOS_DE_LA_GUIA.carreras["maraton-valencia"]!]!;
    expect(v.portada?.src).toBe(FOTOS_DE_LA_GUIA.creditos[lugar.fotos[0]!]!.src);
    expect(v.secciones).toHaveLength(titulosDeLaCarrera("maraton-valencia").length - 1);
    // Dos carreras de la misma ciudad comparten las fotos.
    expect(fotosDeLaCarrera("media-valencia").portada?.src).toBe(v.portada?.src);
  });
});

function sevilla() {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}
const lugares = (): LugarDelEntorno[] => (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);
const generica = () => prepararPorReglas({ carrera: sevilla(), alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: lugares(), hoy: "2026-11-28" });

describe("htmlDeLaGuia: el documento entero, con el pintor de verdad", () => {
  const s = generica();
  const conNota = { ...s, secciones: [...s.secciones.map((x) => (x.clave === "logistica" ? { ...x, visible: false } : x)), { clave: "nota" as const, titulo: "Nota", fuentes: [], visible: true, texto: "Nos vemos en la salida, sin prisa.", origen: "entrenador" as const }] };
  const guia = guiaParaLaApp(conNota, { hoy: "2026-11-28", perfil: { display_name: "Club de Prueba" } });
  const recursos = recursosDeLaGuia();
  const html = (marca: string | null, formato: "movil" | "a4" = "a4") =>
    htmlDeLaGuia({ guia, formato, mapas: { alrededores: null }, marcaDePrueba: marca, atribucionDelTiempo: null, enNavegador: true }, recursos);

  it("es un documento con la letra, el CSS de la guía y su tamaño de página", () => {
    const h = html(null);
    expect(h.startsWith("<!doctype html>")).toBe(true);
    expect(h).toContain('font-family:"Nexo"');
    expect(h).toContain(".hoja");
    expect(h).toContain("@page{size:210mm 297mm;margin:0}");
    expect(html(null, "movil")).toContain("@page{size:120mm 240mm;margin:0}");
    expect(h).toContain('class="guia a4"');
  });

  it("lleva las fotos de Wikimedia con su crédito", () => {
    const h = html(null);
    expect(h).toContain(guia.fotos.portada!.src);
    expect(h).toContain("Wikimedia Commons");
  });

  it("la nota sale y la sección oculta no (como en el PDF)", () => {
    const h = html(null);
    expect(h).toContain("Nos vemos en la salida, sin prisa.");
    expect(h).not.toContain('data-hoja="logistica"');
    expect(guia.ocultas).toContain("logistica");
  });

  it("el tiempo sin previsión dice el horizonte DE VERDAD (15 días) solo si la carrera aún está más lejos; dentro, que se hizo sin ella; nunca «16 días»", () => {
    const lejos = html(null);
    expect(guia.tiempo.sin_prevision).toBe("lejos");
    expect(lejos).toContain("a partir de 15 días antes de la carrera");
    expect(lejos).not.toMatch(/16\s+días/);
    // 3-dic: la guía pintada a D-10 sin previsión (p. ej. se consultó y no llegó) no promete lo que ya debería tener.
    const cerca = guiaParaLaApp(prepararPorReglas({ carrera: sevilla(), alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: lugares(), hoy: "2027-02-11" }), { hoy: "2027-02-11", perfil: null });
    expect(cerca.tiempo.sin_prevision).toBe("sin_consultar");
    const h = htmlDeLaGuia({ guia: cerca, formato: "a4", mapas: { alrededores: null }, marcaDePrueba: null, atribucionDelTiempo: null }, recursos);
    expect(h).not.toContain("a partir de");
    expect(h).toContain(TEXTOS_DEL_TIEMPO.sin_consultar);
  });

  it("en la app, la marca de vista previa solo si no está aprobada", () => {
    expect(htmlDeLaGuiaEnLaApp({ guia, aprobada: false, atribucionDelTiempo: null, formato: "a4" }, recursos)).toContain(MARCA_DE_VISTA_PREVIA);
    expect(htmlDeLaGuiaEnLaApp({ guia, aprobada: true, atribucionDelTiempo: null, formato: "movil" }, recursos)).not.toContain(MARCA_DE_VISTA_PREVIA);
  });

  it("RIA art. 50.2: con una sección visible de la IA, los <meta> legibles por máquina tras <head>; sin IA, ninguno", () => {
    const conIa = guiaParaLaApp({ ...conNota, secciones: conNota.secciones.map((x) => (x.clave === "prueba" ? { ...x, origen: "ia" as const } : x)) }, { hoy: "2026-11-28", perfil: { display_name: "Club de Prueba" } });
    expect(conIa.secciones_ia).toEqual(["prueba"]);
    const h = htmlDeLaGuia({ guia: conIa, formato: "a4", mapas: { alrededores: null }, marcaDePrueba: null, atribucionDelTiempo: null }, recursos);
    expect(h).toContain('<head><meta name="ai-generated" content="partial; Anthropic Claude"><meta name="keywords" content="Contiene texto generado por IA">');
    expect(guia.secciones_ia).toEqual([]);
    expect(html(null)).not.toContain('name="ai-generated"');
    // Oculta, no cuenta.
    const oculta = guiaParaLaApp({ ...conNota, secciones: conNota.secciones.map((x) => (x.clave === "prueba" ? { ...x, origen: "ia" as const, visible: false } : x)) }, { hoy: "2026-11-28", perfil: null });
    expect(oculta.secciones_ia).toEqual([]);
  });

  it("imprimir al abrir añade el diálogo; sin pedirlo, ni un script", () => {
    expect(html(null)).not.toContain("<script");
    const h = htmlDeLaGuiaEnLaApp({ guia, aprobada: true, atribucionDelTiempo: null, formato: "a4", imprimirAlAbrir: true }, recursos);
    expect(h).toContain("print()");
  });
});

describe("estructuraParaVer: qué se enseña de cada versión", () => {
  const s = generica();
  const version = (o: Partial<VersionEntera>): VersionEntera =>
    ({ n: 1, estado: "borrador", motivo: "solicitud", entradas: s.entradas, entradas_ia: s.entradas_ia, cifras: s.cifras, secciones: s.secciones, final: null, ...o }) as VersionEntera;

  it("la abierta, con las enmiendas encima, sin aprobar", () => {
    const r = estructuraParaVer(version({}), [], true);
    expect(r?.aprobada).toBe(false);
    expect(r?.estructura.entradas.carrera?.clave).toBe("maraton-sevilla");
  });

  it("una aprobada, su final", () => {
    const final = { ...s, secciones: s.secciones.map((x) => (x.clave === "recorrido" ? { ...x, visible: false } : x)) };
    const r = estructuraParaVer(version({ estado: "aprobada", final: final as unknown as Record<string, unknown> }), [], false);
    expect(r?.aprobada).toBe(true);
    expect(r?.estructura.secciones.find((x) => x.clave === "recorrido")?.visible).toBe(false);
  });

  it("un informe personal no se enseña como guía", () => {
    const p = prepararPorReglas({ carrera: sevilla(), alcance: "personal", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: "2026-11-28" });
    expect(estructuraParaVer(version({ entradas: p.entradas, cifras: p.cifras, secciones: p.secciones }), [], true)).toBeNull();
  });
});
