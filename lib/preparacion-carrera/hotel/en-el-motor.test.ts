/**
 * «Mi hotel» en el motor (`motor/preparar.ts`): lo de OSM entra en
 * `entradas.entorno.hotel` SOLO si es del mismo punto que la respuesta, con el
 * trote de SU calentamiento; nunca en la guía ni en lo que ve la IA, y el de una
 * versión anterior no se arrastra.
 */
import { describe, expect, it } from "vitest";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "../entorno-del-informe";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo } from "../modelo";
import { prepararPorReglas, type EntradasDelMotor } from "../motor/preparar";
import type { DatosDelHotel } from "./hotel-del-informe";

function carrera(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}
const LUGARES = (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);
const PUNTO = { lat: 37.39, lon: -5.99 };
const DATOS: DatosDelHotel = {
  punto: PUNTO,
  trayectos: [{ destinos: ["salida"], lat: 37.4, lon: -5.98, linea_m: 1_300, calles_m: 1_650 }],
  tiendas: [{ tipo: "supermercado", nombre: "Súper de muestra", calles_m: 300, linea_m: 220, osm: "node/1" }],
  calculado: "2027-01-10",
  datos_osm: null,
};
const entradas = (o: Partial<EntradasDelMotor> = {}): EntradasDelMotor => ({
  carrera: carrera(),
  alcance: "personal",
  respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300, hotel: PUNTO },
  adulto: true,
  prevision: null,
  entorno: LUGARES,
  hotel: DATOS,
  hoy: "2027-01-10",
  ...o,
});

describe("el hotel en la versión", () => {
  it("entra en el entorno con el trote de su calentamiento y no va a la IA", () => {
    const e = prepararPorReglas(entradas());
    const h = e.entradas.entorno?.hotel;
    expect(h?.trayectos).toEqual(DATOS.trayectos);
    expect(h?.trote?.s_km.rapido).toBeGreaterThan(0);
    expect(h?.trote?.suave_min).toEqual({ min: 5, max: 10 }); // CA4, maratón a mejorar
    expect(e.entradas.entorno?.lugares.length).toBeGreaterThan(0);
    expect(e.entradas.respuestas.hotel).toEqual(PUNTO);
    expect(JSON.stringify(e.entradas_ia)).not.toContain("37.39");
    expect(JSON.stringify(e.entradas_ia)).not.toContain("hotel");
  });

  it("sin marca ni objetivo: el hotel, sin trote", () => {
    const e = prepararPorReglas(entradas({ respuestas: { hotel: PUNTO } }));
    expect(e.entradas.entorno?.hotel?.trote).toBeNull();
  });

  it("de otro punto, o sin la respuesta, no entra; ni el de la versión anterior", () => {
    expect(prepararPorReglas(entradas({ respuestas: { objetivo: "mejorar", hotel: { lat: 37.4, lon: -5.99 } } })).entradas.entorno?.hotel).toBeUndefined();
    const anterior = prepararPorReglas(entradas()).entradas.entorno!;
    const sin = prepararPorReglas(entradas({ respuestas: { objetivo: "mejorar" }, entorno: null, entornoAnterior: anterior, hotel: null }));
    expect(sin.entradas.entorno?.hotel).toBeUndefined();
    expect(sin.entradas.entorno?.lugares.length).toBe(anterior.lugares.length);
  });

  it("sin entorno del catálogo, el hotel solo; en la guía, nada", () => {
    const solo = prepararPorReglas(entradas({ entorno: [] }));
    expect(solo.entradas.entorno?.lugares).toEqual([]);
    expect(solo.entradas.entorno?.hotel?.tiendas).toHaveLength(1);
    expect(prepararPorReglas(entradas({ alcance: "generico" })).entradas.entorno?.hotel).toBeUndefined();
  });
});
