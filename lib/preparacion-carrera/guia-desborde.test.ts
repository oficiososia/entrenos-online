// @vitest-environment node
/**
 * LA GUARDA DE «NINGUNA HOJA DESBORDA», con el pintor de verdad y Chromium
 * (Playwright, como el script del PDF): la guía de Sevilla con un mapa del
 * recorrido CUADRADO (el más alto que da `encuadre`, ASPECTO.max = 1) y el pie
 * más largo que lleva (la nota de la línea reconstruida, el crédito del mapa y
 * el del perfil de OSM + EU-DEM). Antes del 1-dic el pie del mapa iba al ancho
 * del DIBUJO y la hoja desbordaba 13 px en el móvil y 12 en el A4, con el
 * crédito del perfil encima del pie de página.
 *
 * Mide con `HOJAS_QUE_DESBORDAN_JS`, la misma expresión que avisa en el script.
 */
import { chromium, type Browser } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import ENTORNO from "./entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "./entorno-del-informe";
import type { PerfilDeLaGuia } from "./guia-carrera";
import { guiaParaLaApp } from "./guia-de-la-version";
import { HOJAS_QUE_DESBORDAN_JS, htmlDeLaGuia, PAGINA_DE_LA_GUIA } from "./guia-html";
import { recursosDeLaGuia } from "./guia-recursos";
import { COLORES_DE_POSITRON, encuadre } from "./mapa/base";
import { planoParaPintar } from "./mapa/plano";
import type { LatLon } from "./mapa/trazado";
import { entradaDelCatalogoDeFila, type HoraDelClima } from "./modelo";
import { planDeRitmo } from "./plan-de-ritmo";
import { PARAMETROS_POR_DEFECTO } from "./reglas";
import { prepararPorReglas } from "./motor/preparar";

function sevilla() {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}
const lugares = (): LugarDelEntorno[] => (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

/** Un PNG de 1 × 1 en `data:`: el mapa de los alrededores sin pintarlo (su alto lo pone la hoja). */
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

/** Un circuito que llena un cuadrado (≈ 4 × 4 km): su encuadre sale cuadrado. */
const CUADRADO: LatLon[] = [
  ...Array.from({ length: 21 }, (_, i): LatLon => [37.36 + i * 0.0018, -5.99]),
  ...Array.from({ length: 21 }, (_, i): LatLon => [37.396, -5.99 + i * 0.0023]),
  ...Array.from({ length: 21 }, (_, i): LatLon => [37.396 - i * 0.0018, -5.944]),
  ...Array.from({ length: 21 }, (_, i): LatLon => [37.36, -5.944 - i * 0.0023]),
];

function guiaConMapaCuadrado() {
  const estructura = prepararPorReglas({ carrera: sevilla(), alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: lugares(), hoy: "2026-11-28" });
  const guia = guiaParaLaApp(estructura, { hoy: "2026-11-28", perfil: { display_name: "Borja Langarica" } });
  const plano = planoParaPintar({
    clave: "carrera",
    base: {
      ...encuadre(CUADRADO, { ladoMinimoM: 1400 })!,
      zoom: 13,
      capas: { agua: "", verde: "", rios: "", tren: "", vias: { principal: "M0 500l1000 0", secundaria: "", local: "" } },
      nombres: [{ x: 500, y: 480, texto: "Sevilla", rango: 1 as const }],
      colores: COLORES_DE_POSITRON,
    },
    trazado: CUADRADO,
    distancia_km: 42.195,
    vueltas: 1,
    triatlon: false,
    salida: { lat: 37.36, lon: -5.99, lugar: "Avenida de la Palmera, Sevilla" },
    meta: { lat: 37.362, lon: -5.985, lugar: "Glorieta Buenos Aires, Paseo de las Delicias" },
    puestos: [5, 10, 15, 20, 25, 30, 35, 40].map((km) => ({ km, clases: ["agua"] })),
    lugares: [],
    trazado_de_osm: true,
  });
  const perfil: PerfilDeLaGuia = {
    tramo: "carrera",
    puntos: Array.from({ length: 121 }, (_, i) => ({ km: (i * 42.195) / 120, ele: 12 + Math.sin(i / 6) * 6 })),
    distancia_km: 42.195,
    subida_m: 52,
    bajada_m: 53,
    min_m: 5,
    max_m: 23,
    credito: { desnivel: "calculado", altitudes: "linea", linea: "osm", dem: true, url: null, nota: null },
  };
  return {
    ...guia,
    recorrido: {
      ...guia.recorrido,
      perfiles: [perfil],
      mapas: [{ ...plano, nota: "Línea: trazado reconstruido sobre las calles de OpenStreetMap con la tabla oficial del recorrido (km a km)." }],
      ritmo: planConTodosLosTramos(),
      referencia: { salida: "08:30", duracion_min: 225 },
    },
  };
}

/**
 * La hoja del ritmo en su PEOR caso: un maratón con cuestas y viento por horas que da los
 * `RD.tramos_max` tramos (la tabla más larga) y bandas de viento (una fila más de leyenda).
 */
function planConTodosLosTramos() {
  const horas: HoraDelClima[] = ["08:00", "09:00", "10:00", "11:00", "12:00"].map((hora, i) => ({ hora, temp_c: 12, sensacion_c: 11, humedad_pct: 70, viento_kmh: 22, racha_kmh: 35, viento_dir: i * 40, lluvia_mm: 0, lluvia_prob: 5 }));
  const plan = planDeRitmo(
    {
      perfil: Array.from({ length: 169 }, (_, i): [number, number] => [(i * 42.195) / 168, 20 + 30 * Math.sin(i / 9) + 12 * Math.sin(i / 3.1)]),
      distancia_km: 42.195,
      objetivo_s: 225 * 60,
      banda_s: 0,
      trazado: CUADRADO,
      vueltas: 1,
      salida: "08:30",
      horas,
    },
    PARAMETROS_POR_DEFECTO,
  );
  expect(plan.tramos).toHaveLength(PARAMETROS_POR_DEFECTO.RD.tramos_max.valor);
  expect(plan.viento).toBe("prevision");
  return plan;
}

let navegador: Browser;
beforeAll(async () => {
  navegador = await chromium.launch();
}, 60_000);
// Con toda la batería en paralelo, cerrar Chromium pasa de los 10 s por defecto.
afterAll(async () => {
  await navegador?.close();
}, 60_000);

describe("ninguna hoja de la guía desborda (con el pintor de verdad, en Chromium)", () => {
  const guia = guiaConMapaCuadrado();
  const recursos = recursosDeLaGuia();

  it("el mapa de la prueba es cuadrado (el peor caso que da el encuadre)", () => {
    const b = guia.recorrido.mapas[0]!.base;
    expect(b.alto / b.ancho).toBeGreaterThan(0.95);
  });

  for (const formato of ["movil", "a4"] as const) {
    it(`${formato}: «El recorrido» con un mapa cuadrado cabe, «El ritmo por tramos» con todos sus tramos también, y las demás hojas`, async () => {
      const F = PAGINA_DE_LA_GUIA[formato];
      const pagina = await navegador.newPage({ viewport: { width: F.px, height: Math.round((F.alto_mm / 25.4) * 96) } });
      try {
        // Con los mapas de los alrededores puestos (un PNG cualquiera: el alto lo fija la hoja), que es cuando más ocupan.
        await pagina.setContent(htmlDeLaGuia({ guia, formato, mapas: { alrededores: PNG, compra: PNG }, marcaDePrueba: null, atribucionDelTiempo: null }, recursos), { waitUntil: "load" });
        await pagina.evaluate(() => document.fonts.ready);
        expect(await pagina.locator('.hoja[data-hoja="recorrido"] .mapa-tramo svg[role="img"]').count()).toBe(1);
        // La hoja del ritmo por tramos, con su gráfica y la tabla entera.
        expect(await pagina.locator('.hoja[data-hoja="ritmo"] [data-grafica="ritmo"] tbody tr').count()).toBe(PARAMETROS_POR_DEFECTO.RD.tramos_max.valor);
        // El mapa de los alrededores y la lista de sus números, en la misma hoja (en móvil, dos hojas con su mapa cada una).
        const hojasConMapa = formato === "a4" ? ["alrededores"] : ["alrededores", "compra"];
        for (const h of hojasConMapa) expect(await pagina.locator(`.hoja[data-hoja="${h}"] img.mapa + .cuerpo .lugar-fila`).count()).toBeGreaterThan(0);
        expect(await pagina.locator('.hoja[data-hoja="compra"]').count()).toBe(formato === "a4" ? 0 : 1);
        expect(await pagina.evaluate(HOJAS_QUE_DESBORDAN_JS)).toEqual([]);
      } finally {
        await pagina.close();
      }
    }, 60_000);
  }
});
