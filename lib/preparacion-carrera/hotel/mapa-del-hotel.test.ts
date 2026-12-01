import { describe, expect, it } from "vitest";

import { COLORES_DE_POSITRON, encuadre, ladoDelEncuadreM, type BaseDelMapa, type MapaBaseDeLaCarrera } from "../mapa/base";
import { codificarTrazado, type LatLon } from "../mapa/trazado";

import { flechaHaciaElPunto, lienzoDelPunto, moverConTecla, planoParaElPunto, planosParaElHotel, puntoDelLienzo } from "./mapa-del-hotel";

/** Un bucle de ~10 km al norte de (39, 3). */
const IDA: LatLon[] = Array.from({ length: 51 }, (_, i) => [39 + i * 0.0009, 3]);
const BUCLE: LatLon[] = [...IDA, ...IDA.map(([la]) => [la, 3.0008] as LatLon).reverse()];

const base = (puntos: readonly LatLon[], ladoMinimoM = 1500): BaseDelMapa => ({
  ...encuadre(puntos, { ladoMinimoM })!,
  zoom: 13,
  capas: { agua: "", verde: "", rios: "", tren: "", vias: { principal: "", secundaria: "", local: "" } },
  nombres: [],
  colores: COLORES_DE_POSITRON,
});

const mapaBase: MapaBaseDeLaCarrera = { version: 1, recogido_at: "", teselas: "", mapas: { carrera: base(BUCLE), salida_meta: base(IDA.slice(0, 3)), bici: base(BUCLE, 40_000) } };
const extra = { altimetria: { carrera: { trazado: codificarTrazado(BUCLE), vueltas: 1, distancia_km: 10 } } };
const logistica = { salida: { lat: 39, lon: 3.0004, lugar: "Plaza" }, meta: { lat: 39, lon: 3.0004, lugar: "Plaza" }, consigna: { lat: 39.0006, lon: 3.001, lugar: "Pabellón" } };

describe("el mapita de «mi hotel»", () => {
  it("los planos van del más cerca al más lejos, sin la bici si hay otro y sin hitos ni puestos", () => {
    const p = planosParaElHotel({ extra, mapaBase, triatlon: false, logistica });
    expect(p.map((x) => x.clave)).toEqual(["salida_meta", "carrera"]);
    expect(ladoDelEncuadreM(p[0]!.base.caja)).toBeLessThan(ladoDelEncuadreM(p[1]!.base.caja));
    expect(p.every((x) => x.hitos.length === 0 && x.puestos.length === 0 && x.lugares.length === 0)).toBe(true);
    // La salida, la meta y la consigna, marcadas.
    expect(p[0]!.extremos.map((e) => e.etiqueta)).toEqual(["SALIDA Y META"]);
    expect(p[0]!.sitios.map((s) => s.tipo)).toEqual(["consigna"]);
    // Solo la bici: esa.
    expect(planosParaElHotel({ extra, mapaBase: { ...mapaBase, mapas: { bici: mapaBase.mapas.bici } }, triatlon: true, logistica }).map((x) => x.clave)).toEqual(["bici"]);
    expect(planosParaElHotel({ extra, mapaBase: null, triatlon: false, logistica })).toEqual([]);
  });

  it("se elige el más cerca que contiene el punto; si ninguno, el más lejos", () => {
    const p = planosParaElHotel({ extra, mapaBase, triatlon: false, logistica });
    expect(planoParaElPunto(p, { lat: 39.001, lon: 3 })).toBe(0);
    expect(planoParaElPunto(p, { lat: 39.03, lon: 3 })).toBe(1);
    expect(planoParaElPunto(p, { lat: 40, lon: 3 })).toBe(1);
    expect(planoParaElPunto([], { lat: 40, lon: 3 })).toBe(-1);
  });

  it("del toque al punto y vuelta: el punto, YA redondeado, cae donde se tocó (±1 paso)", () => {
    const b = base(BUCLE);
    const p = puntoDelLienzo(b, 400, 300)!;
    expect(p.lat.toString().split(".")[1]?.length ?? 0).toBeLessThanOrEqual(3);
    const q = lienzoDelPunto(b, p);
    expect(Math.abs(q.x - 400)).toBeLessThan(40);
    expect(Math.abs(q.y - 300)).toBeLessThan(40);
    expect(q.dentro).toBe(true);
    // Un toque fuera del lienzo se lleva al borde.
    expect(lienzoDelPunto(b, puntoDelLienzo(b, -500, -500)!).x).toBeLessThan(40);
  });

  it("las flechas mueven un paso de la rejilla guardada; con Mayúsculas, cinco; otra tecla, nada", () => {
    expect(moverConTecla({ lat: 39.459, lon: -0.351 }, "ArrowUp")).toEqual({ lat: 39.46, lon: -0.351 });
    expect(moverConTecla({ lat: 39.459, lon: -0.351 }, "ArrowLeft", true)).toEqual({ lat: 39.459, lon: -0.356 });
    expect(moverConTecla({ lat: 39.459, lon: -0.351 }, "Enter")).toBeNull();
  });

  it("fuera del mapa, una flecha en el borde que apunta hacia él", () => {
    const b = base(BUCLE);
    expect(flechaHaciaElPunto(b, { lat: 39.02, lon: 3 })).toBeNull();
    const f = flechaHaciaElPunto(b, { lat: 39.02, lon: 3.5 })!;
    expect(Math.abs(f.grados)).toBeLessThan(45); // hacia el este
    expect(f.x).toBeGreaterThan(b.ancho / 2);
    expect(f.x).toBeLessThanOrEqual(b.ancho);
  });
});
