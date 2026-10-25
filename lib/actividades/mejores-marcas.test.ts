// ESPEJO de entrenos-atleta/lib/actividades/mejores-marcas.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { leerRitmoGuardado, marcasEnOrden, mejoresDeVelocidad, DISTANCIAS_DE_MARCAS_M } from "./mejores-marcas";

const constante = (v: number, s: number) => Array.from({ length: s }, () => v);

describe("mejoresDeVelocidad — el mejor tramo continuo por distancia", () => {
  it("a ritmo constante, la distancia entre la velocidad", () => {
    // 4 m/s durante 30 min = 7,2 km: 400 m en 100 s, 5 km en 1250 s; no llega a 10 km.
    const r = mejoresDeVelocidad(constante(4, 1800));
    expect(r?.["400"]).toBe(100);
    expect(r?.["1000"]).toBe(250);
    expect(r?.["5000"]).toBe(1250);
    expect(r?.["10000"]).toBeUndefined();
  });

  it("encuentra el tramo rápido aunque esté en medio, e interpola el último segundo", () => {
    // 10 min a 3 m/s, 3 min a 5 m/s (900 m), 10 min a 3 m/s.
    const v = [...constante(3, 600), ...constante(5, 180), ...constante(3, 600)];
    const r = mejoresDeVelocidad(v);
    expect(r?.["400"]).toBe(80);
    expect(r?.["800"]).toBe(160);
    // 1 km: los 900 m rápidos (180 s) y 100 m a 3 m/s (33,3 s).
    expect(r?.["1000"]).toBe(213);
  });

  it("los saltos del GPS no suman distancia; sin distancia cubierta, null", () => {
    expect(mejoresDeVelocidad([...constante(50, 30), ...constante(0, 60)])).toBeNull();
    expect(mejoresDeVelocidad([])).toBeNull();
    expect(mejoresDeVelocidad([null, Number.NaN, 2])).toBeNull();
  });

  it("con cubos de más de 1 s, cuenta el tiempo de cada cubo", () => {
    expect(mejoresDeVelocidad(constante(4, 100), 5)?.["400"]).toBe(100);
  });
});

describe("mejoresDeVelocidad — con los instantes de cada muestra", () => {
  it("cada muestra dura su hueco desde la anterior", () => {
    // 5 m/s, una muestra cada 5 s durante 1000 s = 5 km.
    const tiempos = Array.from({ length: 201 }, (_, k) => k * 5);
    const r = mejoresDeVelocidad(tiempos.map(() => 5), 1, [1000, 5000], tiempos);
    expect(r).toEqual({ "1000": 200, "5000": 1000 });
  });

  it("un hueco de más de 10 s es una pausa: ni suma distancia ni tiempo de más", () => {
    // 1 km, 5 min parado, 1 km: no hay 2 km continuos a 5 m/s… pero tampoco
    // se cuentan los 300 s de la pausa como 1500 m.
    const tiempos = [...Array.from({ length: 201 }, (_, k) => k), ...Array.from({ length: 201 }, (_, k) => 500 + k)];
    const r = mejoresDeVelocidad(tiempos.map(() => 5), 1, [1000, 3000], tiempos);
    expect(r).toEqual({ "1000": 200 });
  });

  it("sin instantes, como siempre: cada muestra es un cubo", () => {
    expect(mejoresDeVelocidad(Array(400).fill(5), 1, [1000])).toEqual({ "1000": 200 });
  });
});

describe("leerRitmoGuardado — la forma estricta", () => {
  it("metros → segundos enteros", () => {
    expect(leerRitmoGuardado({ "400": 82, "5000": 1210 })).toEqual({ "400": 82, "5000": 1210 });
  });
  it("rechaza lo que no tiene la forma", () => {
    expect(leerRitmoGuardado(null)).toBeNull();
    expect(leerRitmoGuardado({})).toBeNull();
    expect(leerRitmoGuardado({ "400": 82.5 })).toBeNull();
    expect(leerRitmoGuardado({ "4k": 82 })).toBeNull();
    expect(leerRitmoGuardado([82])).toBeNull();
  });
});

describe("marcasEnOrden", () => {
  it("devuelve solo las que tiene, en el orden pedido", () => {
    expect(marcasEnOrden({ "5000": 1300, "400": 80, "800": 170 }, DISTANCIAS_DE_MARCAS_M)).toEqual([
      { clave: 400, valor: 80 },
      { clave: 5000, valor: 1300 },
    ]);
    expect(marcasEnOrden(null, DISTANCIAS_DE_MARCAS_M)).toEqual([]);
  });
});
