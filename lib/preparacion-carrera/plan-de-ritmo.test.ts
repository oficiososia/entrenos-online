import { describe, expect, it } from "vitest";

import type { HoraDelClima } from "./modelo";
import type { LatLon } from "./mapa/trazado";
import { anguloConElViento, claseDelViento, costeDelAire, costeRelativo, kmEnElTiempo, planDeRitmo, rumbo, tiempoEnElKm, type EntradaDelPlanDeRitmo } from "./plan-de-ritmo";
import { parametrosCon, PARAMETROS_POR_DEFECTO } from "./reglas";

const P = PARAMETROS_POR_DEFECTO;
const R = P.RD;
/** Un perfil [km, m] cada 250 m con la altitud que da `f(km)`. */
const perfil = (km: number, f: (k: number) => number): Array<[number, number]> => Array.from({ length: Math.round(km * 4) + 1 }, (_, i) => [i / 4, f(i / 4)] as [number, number]);
const hora = (h: string, kmh: number, dir: number): HoraDelClima => ({ hora: h, temp_c: 12, sensacion_c: null, humedad_pct: 70, viento_kmh: kmh, racha_kmh: null, viento_dir: dir, lluvia_mm: null, lluvia_prob: null });
/** Ida y vuelta de 5 km hacia el NORTE y de vuelta al sur (10 km). */
const NORTE = 5 / 111.2;
const IDA_Y_VUELTA: LatLon[] = [
  [40, -3],
  [40 + NORTE, -3],
  [40, -3],
];
const base = (o: Partial<EntradaDelPlanDeRitmo> = {}): EntradaDelPlanDeRitmo => ({ perfil: null, distancia_km: 10, objetivo_s: 3000, banda_s: 60, ...o });
const suma = (p: ReturnType<typeof planDeRitmo>) => p.tramos.reduce((s, t) => s + t.tiempo_s, 0);

describe("el coste de correr con pendiente (Minetti 2002)", () => {
  it("1 en llano, más en subida, menos en bajada", () => {
    expect(costeRelativo(0, R)).toBe(1);
    expect(costeRelativo(0.05, R)).toBeGreaterThan(1.2);
    expect(costeRelativo(-0.05, R)).toBeLessThan(1);
  });

  it("fuera de lo medido (±45 %), el valor del borde", () => {
    expect(costeRelativo(0.8, R)).toBeCloseTo(costeRelativo(0.45, R), 10);
    expect(costeRelativo(-0.9, R)).toBeCloseTo(costeRelativo(-0.45, R), 10);
  });

  it("el factor de bajada es del entrenador: 0 = la bajada cuesta como el llano", () => {
    const sinBajada = parametrosCon({ RD: { factor_en_bajada: 0 } }).RD;
    expect(costeRelativo(-0.05, sinBajada)).toBe(1);
    expect(costeRelativo(0.05, sinBajada)).toBe(costeRelativo(0.05, R));
  });
});

describe("el coste del aire (Léger y Mercier 1984; Davies 1980)", () => {
  it("en calma ya cuenta (~2 % a ritmo de maratón popular), de cara cuesta más", () => {
    const v = 3.4;
    expect(costeDelAire(v, 0, R) / (3.6 + costeDelAire(v, 0, R))).toBeGreaterThan(0.015);
    expect(costeDelAire(v, 0, R) / (3.6 + costeDelAire(v, 0, R))).toBeLessThan(0.03);
    expect(costeDelAire(v, 2, R)).toBeGreaterThan(costeDelAire(v, 0, R));
  });

  it("a favor ahorra MENOS de lo que cuesta el mismo viento de cara", () => {
    const v = 3.4;
    const calma = costeDelAire(v, 0, R);
    expect(costeDelAire(v, 2, R) - calma).toBeGreaterThan(calma - costeDelAire(v, -2, R));
  });

  it("si el aire empuja, solo `factor_a_favor` del empuje", () => {
    expect(costeDelAire(3, -5, R)).toBeCloseTo(R.k_aire.valor * -4 * R.factor_a_favor.valor, 10);
    expect(costeDelAire(3, -5, parametrosCon({ RD: { factor_a_favor: 0 } }).RD)).toBeCloseTo(0, 12);
  });
});

describe("la geometría del viento", () => {
  it("rumbo, ángulo con el origen del viento y su clase", () => {
    expect(rumbo([40, -3], [41, -3])).toBeCloseTo(0, 5);
    expect(rumbo([40, -3], [40, -2])).toBeCloseTo(90, 0);
    expect(claseDelViento(anguloConElViento(0, 10))).toBe("cara");
    expect(claseDelViento(anguloConElViento(0, 180))).toBe("favor");
    expect(claseDelViento(anguloConElViento(0, 90))).toBe("lado");
  });
});

describe("planDeRitmo", () => {
  it("llano y sin viento: un tramo, ritmo constante, y la suma es la meta", () => {
    const r = planDeRitmo({ perfil: perfil(42.2, (k) => 5 + Math.sin(k) * 3), distancia_km: 42.195, objetivo_s: 14400, banda_s: 60 }, P);
    expect(r).toMatchObject({ aplica: true, llano: true, viento: "sin_prevision", objetivo_s: 14400, banda_s: 60, regla: "RD" });
    expect(r.tramos).toHaveLength(1);
    expect(r.tramos[0]).toMatchObject({ desde_km: 0, hasta_km: 42.195, tipo: "llano", viento: null, desde_s: 0, tiempo_s: 14400, s_km: Math.round(14400 / 42.195) });
    expect(r.perfil.length).toBeGreaterThan(100);
  });

  it("LA SUMA DE LOS TRAMOS ES LA META, al segundo (con desnivel y con viento)", () => {
    const sierra = perfil(42, (k) => (Math.floor(k / 1.5) % 2 === 0 ? (k % 1.5) * 40 : 60 - (k % 1.5) * 40));
    const r = planDeRitmo({ perfil: sierra, distancia_km: 42, objetivo_s: 15017, banda_s: 60 }, P);
    expect(r.tramos.length).toBeLessThanOrEqual(R.tramos_max.valor);
    expect(suma(r)).toBe(15017);
    r.tramos.forEach((t, i) => expect(t.desde_km).toBe(i === 0 ? 0 : r.tramos[i - 1]!.hasta_km));
    r.tramos.forEach((t, i) => expect(t.desde_s).toBe(i === 0 ? 0 : r.tramos[i - 1]!.desde_s + r.tramos[i - 1]!.tiempo_s));
    expect(r.tramos.at(-1)!.hasta_km).toBe(42);
    const v = planDeRitmo(base({ trazado: IDA_Y_VUELTA, salida: "09:00", horas: [hora("09:00", 25, 0)] }), P);
    expect(suma(v)).toBe(3000);
    expect(tiempoEnElKm(v, 10)).toBe(3000);
  });

  it("las cuestas, más lentas; las bajadas, más rápidas", () => {
    const r = planDeRitmo({ perfil: perfil(10, (k) => (k <= 5 ? k * 30 : 150 - (k - 5) * 30)), distancia_km: 10, objetivo_s: 3000, banda_s: 60 }, P);
    const sube = r.tramos.find((t) => t.tipo === "subida")!;
    const baja = r.tramos.find((t) => t.tipo === "bajada")!;
    expect(sube.s_km).toBeGreaterThan(300);
    expect(baja.s_km).toBeLessThan(300);
    expect(suma(r)).toBe(3000);
  });

  it("viento de cara, más lento; a favor, más rápido, pero devuelve menos de lo que cuesta", () => {
    // Viento del norte a 25 km/h: la ida (al norte) de cara, la vuelta a favor.
    const r = planDeRitmo(base({ trazado: IDA_Y_VUELTA, salida: "09:00", horas: [hora("09:00", 25, 0)] }), P);
    expect(r.viento).toBe("prevision");
    const cara = r.tramos.find((t) => t.viento === "cara")!;
    const favor = r.tramos.find((t) => t.viento === "favor")!;
    expect(cara.desde_km).toBe(0);
    expect(cara.de_cara_kmh).toBeGreaterThan(20);
    expect(favor.de_cara_kmh).toBeLessThan(-20);
    expect(cara.s_km).toBeGreaterThan(300);
    expect(favor.s_km).toBeLessThan(300);
    expect(cara.viento_s_km).toBeGreaterThan(0);
    expect(favor.viento_s_km).toBeLessThan(0);
    // Frente a correr en llano y en calma (1): lo que cuesta de cara pasa de lo que ahorra a favor.
    expect(cara.coste_relativo - 1).toBeGreaterThan(1 - favor.coste_relativo);
    expect(cara.coste_relativo - 1).toBeGreaterThan(0.02);
  });

  it("sin previsión (o con viento 0) es EL MISMO plan que el del desnivel solo", () => {
    const p = perfil(21.1, (k) => 20 + Math.max(0, 40 - Math.abs(k - 10) * 10));
    const solo = planDeRitmo({ perfil: p, distancia_km: 21.0975, objetivo_s: 6300, banda_s: 60 }, P);
    const calma = planDeRitmo({ perfil: p, distancia_km: 21.0975, objetivo_s: 6300, banda_s: 60, trazado: IDA_Y_VUELTA, vueltas: 2, salida: "09:00", horas: [hora("09:00", 0, 0)] }, P);
    const forma = (x: typeof solo) => x.tramos.map((t) => [t.desde_km, t.hasta_km, t.tipo, t.tiempo_s, t.s_km]);
    expect(solo.viento).toBe("sin_prevision");
    expect(calma.viento).toBe("prevision");
    expect(forma(calma)).toEqual(forma(solo));
    expect(solo.tramos.every((t) => t.viento === null && t.viento_s_km === 0)).toBe(true);
  });

  it("el viento va con la HORA a la que pasa: cambia a mitad de carrera", () => {
    // 09:00 del norte, 09:25 del sur: la vuelta (desde ~09:25) también de cara.
    const r = planDeRitmo(base({ trazado: IDA_Y_VUELTA, salida: "09:00", horas: [hora("09:00", 25, 0), hora("09:25", 25, 180)] }), P);
    expect(r.tramos.every((t) => t.viento === "cara")).toBe(true);
  });

  it("sin la línea o sin su salida, sin viento y lo dice", () => {
    expect(planDeRitmo(base({ horas: [hora("09:00", 25, 0)], salida: "09:00" }), P).viento).toBe("sin_trazado");
    expect(planDeRitmo(base({ trazado: IDA_Y_VUELTA, horas: [hora("09:00", 25, 0)] }), P).viento).toBe("sin_trazado");
  });

  it("los km y el tiempo, de ida y vuelta", () => {
    const r = planDeRitmo({ perfil: perfil(10, (k) => (k <= 5 ? k * 30 : 150 - (k - 5) * 30)), distancia_km: 10, objetivo_s: 3000, banda_s: 60 }, P);
    for (const k of [0, 2.5, 5, 7.3, 10]) expect(kmEnElTiempo(r, tiempoEnElKm(r, k)!)).toBeCloseTo(k, 6);
  });

  it("el perfil se lleva a la distancia oficial (como el mapa)", () => {
    const r = planDeRitmo({ perfil: perfil(41.7, () => 3), distancia_km: 42.195, objetivo_s: 14400, banda_s: 60 }, P);
    expect(r.tramos.at(-1)!.hasta_km).toBe(42.195);
  });

  it("sin perfil: llano, a ritmo parejo; sin meta, no aplica", () => {
    expect(planDeRitmo(base(), P)).toMatchObject({ aplica: true, con_perfil: false, llano: true, perfil: [] });
    expect(planDeRitmo(base({ objetivo_s: null }), P)).toMatchObject({ aplica: false, motivo: "sin_ritmo", tramos: [] });
  });

  it("cita los dos modelos con su DOI", () => {
    const r = planDeRitmo(base(), P);
    expect(r.modelo.map((m) => m.doi)).toEqual(["10.1152/japplphysiol.01177.2001", "10.2165/00007256-198401040-00003"]);
  });
});
