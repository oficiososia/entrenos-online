import { describe, expect, it } from "vitest";

import { codificarRuta, decodificarRuta, medidaDeLaRuta, simplificarRuta, type PuntoDeRuta } from "./forma-de-la-ruta";

const GRADO = 111_195; // m por grado de latitud

/** Una recta al norte de `km` km, un punto cada `cada` m, con la altitud que diga `ele(m)`. */
function recta(km: number, ele: (m: number) => number | null = () => 600, cada = 10): PuntoDeRuta[] {
  return Array.from({ length: (km * 1000) / cada + 1 }, (_, i) => ({ lat: 40 + (i * cada) / GRADO, lon: -3.7, ele: ele(i * cada) }));
}

describe("simplificarRuta", () => {
  it("una recta llana se queda en sus dos extremos", () => {
    const r = simplificarRuta(recta(10));
    expect(r).toHaveLength(2);
    expect(r[0].lat).toBe(40);
  });

  it("una recta que sube y baja conserva la cima: la altura cuenta", () => {
    // Sube 100 m en 5 km y baja otros 5: en planta es una recta.
    const r = simplificarRuta(recta(10, (m) => 600 + 100 - Math.abs(m - 5000) * 0.02));
    expect(r.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...r.map((p) => p.ele ?? 0))).toBeCloseTo(700, 0);
  });

  it("un GPX enorme y revirado se simplifica rápido, sin pasar del tope y sin perder el final", () => {
    // 200.000 puntos cada 2 m (400 km) con curvas de 300 m y un repecho cada 2 km.
    const revirada: PuntoDeRuta[] = Array.from({ length: 200_000 }, (_, i) => ({
      lat: 40 + (i * 2) / GRADO,
      lon: -3.7 + 0.002 * Math.sin((i * 2 * Math.PI) / 150),
      ele: 600 + 30 * Math.sin((i * 2 * Math.PI) / 1000),
    }));
    const t0 = performance.now();
    const r = simplificarRuta(revirada);
    expect(r.length).toBeLessThanOrEqual(2000);
    expect(r.length).toBeGreaterThan(1000);
    expect(r.at(-1)).toEqual(revirada.at(-1));
    expect(performance.now() - t0).toBeLessThan(4000);
  });

  it("nunca pasa del tope, aunque la ruta sea de zigzag (el peor caso del algoritmo)", () => {
    const zigzag: PuntoDeRuta[] = Array.from({ length: 20_000 }, (_, i) => ({
      lat: 40 + (i * 10) / GRADO,
      lon: -3.7 + (i % 2) * 0.0005,
      ele: 600 + (i % 7),
    }));
    expect(simplificarRuta(zigzag, 500).length).toBeLessThanOrEqual(500);
  });

  it("quita los puntos pegados (el GPS quieto)", () => {
    const quieto: PuntoDeRuta[] = [
      { lat: 40, lon: -3.7, ele: 600 },
      { lat: 40, lon: -3.7, ele: 600 },
      { lat: 40.000001, lon: -3.7, ele: 600 },
      { lat: 40.01, lon: -3.7, ele: 600 },
    ];
    expect(simplificarRuta(quieto)).toHaveLength(2);
  });
});

describe("codificarRuta / decodificarRuta", () => {
  it("ida y vuelta: la planta a ~1 m y la altitud en metros enteros", () => {
    const puntos: PuntoDeRuta[] = [
      { lat: 40.41681, lon: -3.70379, ele: 650.4 },
      { lat: 40.42, lon: -3.7, ele: null },
      { lat: 40.425, lon: -3.695, ele: 660.6 },
    ];
    const c = codificarRuta(puntos);
    expect(c.alturas).toEqual([650, 650, 661]);
    const d = decodificarRuta(c.polilinea, c.alturas);
    expect(d).toHaveLength(3);
    expect(d[0].lat).toBeCloseTo(40.41681, 5);
    expect(d[2]).toEqual({ lat: 40.425, lon: -3.695, ele: 661 });
  });

  it("sin altitud en la mayoría, no se guarda ninguna", () => {
    const c = codificarRuta([
      { lat: 40, lon: -3, ele: 600 },
      { lat: 40.1, lon: -3, ele: null },
      { lat: 40.2, lon: -3, ele: null },
    ]);
    expect(c.alturas).toBeNull();
    expect(decodificarRuta(c.polilinea, c.alturas).every((p) => p.ele === null)).toBe(true);
  });

  it("si las alturas no casan con la planta, se ignoran", () => {
    const c = codificarRuta(recta(1, () => 600, 500));
    expect(decodificarRuta(c.polilinea, [1, 2]).every((p) => p.ele === null)).toBe(true);
  });
});

describe("medidaDeLaRuta", () => {
  it("el largo y lo que sube", () => {
    const m = medidaDeLaRuta(recta(10, (m) => 600 + m * 0.03, 100))!;
    expect(m.largoM).toBeCloseTo(10_000, -2);
    expect(m.subidaM).toBeGreaterThan(270);
    expect(m.subidaM).toBeLessThan(310);
  });

  it("menos de 100 m no es una ruta", () => {
    expect(medidaDeLaRuta(recta(0.05, () => 600, 10))).toBeNull();
  });
});
