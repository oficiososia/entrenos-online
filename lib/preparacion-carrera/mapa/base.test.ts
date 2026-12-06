import { describe, expect, it } from "vitest";

import { ASPECTO, desproyector, encuadre, ladoDelEncuadreM, mapaBaseDe, proyector, teselasDe, TESELAS_POR_MAPA, zoomDelEncuadre, ZOOM_MAXIMO } from "./base";
import type { LatLon } from "./trazado";

const SALIDA: LatLon = [39.4566, -0.3558];
const META: LatLon = [39.4558, -0.3526];

describe("la base del mapa", () => {
  it("el encuadre: lado mínimo, aspecto dentro del margen y los puntos dentro del lienzo", () => {
    const e = encuadre([SALIDA, META], { ladoMinimoM: 1600 })!;
    expect(ladoDelEncuadreM(e.caja)).toBeGreaterThan(1500);
    expect(e.alto / e.ancho).toBeGreaterThanOrEqual(ASPECTO.min - 0.01);
    expect(e.alto / e.ancho).toBeLessThanOrEqual(ASPECTO.max + 0.01);
    const p = proyector(e);
    for (const q of [SALIDA, META]) {
      const [x, y] = p(q);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(e.ancho);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(e.alto);
    }
    // El norte, arriba.
    expect(p([39.47, -0.354])[1]).toBeLessThan(p([39.44, -0.354])[1]);
    expect(encuadre([], { ladoMinimoM: 100 })).toBeNull();
  });

  it("desproyector: la vuelta del lienzo a grados (el mapa vivo de Nexo), dentro y fuera del lienzo", () => {
    const e = encuadre([SALIDA, META], { ladoMinimoM: 1600 })!;
    const [ida, vuelta] = [proyector(e), desproyector(e)];
    for (const q of [SALIDA, META, [39.5, -0.4] as LatLon]) {
      const [la, lo] = vuelta(...ida(q));
      expect(la).toBeCloseTo(q[0], 9);
      expect(lo).toBeCloseTo(q[1], 9);
    }
  });

  it("zoom y teselas: de cerca en una ciudad, de lejos en 90 km, nunca más de las que tocan", () => {
    const ciudad = encuadre([SALIDA, META], { ladoMinimoM: 1600 })!;
    expect(zoomDelEncuadre(ciudad.caja)).toBe(ZOOM_MAXIMO);
    const isla = encuadre([[39.85, 3.12], [39.62, 2.75]], { ladoMinimoM: 1500 })!;
    const z = zoomDelEncuadre(isla.caja);
    expect(z).toBeLessThan(13);
    expect(teselasDe(isla.caja, z).length).toBeLessThanOrEqual(TESELAS_POR_MAPA);
  });

  it("lo guardado se lee y lo raro no entra (un trazo con otra cosa, un color con url())", () => {
    const base = {
      caja: [-0.37, 39.45, -0.34, 39.46],
      ancho: 1000,
      alto: 700,
      zoom: 14,
      capas: { agua: "M1 2l3 4z", verde: "", rios: "", tren: "", vias: { principal: "M0 0l10 0", secundaria: "<script>", local: "" } },
      nombres: [{ x: 10, y: 20, texto: "Ruzafa", rango: 3 }, { x: 1, y: 1, texto: "", rango: 1 }],
      colores: { fondo: "url(javascript:x)", agua: "rgb(194,200,202)" },
    };
    const m = mapaBaseDe({ version: 1, recogido_at: "2026-11-29", teselas: "https://tiles.openfreemap.org/x/{z}/{x}/{y}.pbf", mapas: { salida_meta: base, otra: base } })!;
    expect(Object.keys(m.mapas)).toEqual(["salida_meta"]);
    const b = m.mapas.salida_meta!;
    expect(b.capas.vias.secundaria).toBe("");
    expect(b.capas.agua).toBe("M1 2l3 4z");
    expect(b.nombres).toEqual([{ x: 10, y: 20, texto: "Ruzafa", rango: 3 }]);
    expect(b.colores.fondo).not.toContain("url");
    expect(mapaBaseDe({ version: 2, mapas: { salida_meta: base } })).toBeNull();
    expect(mapaBaseDe(null)).toBeNull();
  });
});
