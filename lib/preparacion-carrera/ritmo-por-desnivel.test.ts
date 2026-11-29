import { describe, expect, it } from "vitest";

import { parametrosCon, PARAMETROS_POR_DEFECTO } from "./reglas";
import { costeRelativo, ritmoPorDesnivel } from "./ritmo-por-desnivel";

const P = PARAMETROS_POR_DEFECTO;
const R = P.RD;
const ritmo = (rapido: number, lento: number) => ({ aplica: true, tiempo_s: { rapido, lento } });
/** Un perfil [km, m] cada 250 m con la altitud que da `f(km)`. */
const perfil = (km: number, f: (k: number) => number): Array<[number, number]> => Array.from({ length: Math.round(km * 4) + 1 }, (_, i) => [i / 4, f(i / 4)] as [number, number]);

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

describe("ritmoPorDesnivel", () => {
  it("una carrera llana: un tramo, ritmo constante, y la suma es el tiempo de R7", () => {
    const r = ritmoPorDesnivel({ perfil: perfil(42.2, (k) => 5 + Math.sin(k) * 3), distancia_km: 42.195, ritmo: ritmo(14267, 14908) }, P);
    expect(r.aplica).toBe(true);
    expect(r.llano).toBe(true);
    expect(r.tramos).toHaveLength(1);
    expect(r.tramos[0]).toMatchObject({ desde_km: 0, hasta_km: 42.195, tipo: "llano" });
    expect(r.tiempo_s).toEqual({ rapido: 14267, lento: 14908 });
    expect(r.tramos[0]!.s_km).toEqual({ rapido: Math.round(14267 / 42.195), lento: Math.round(14908 / 42.195) });
    expect(r.regla).toBe("RD");
  });

  it("subida y bajada: dos tramos, la subida más lenta; la suma, exacta al segundo", () => {
    const r = ritmoPorDesnivel({ perfil: perfil(10, (k) => (k <= 5 ? k * 30 : 150 - (k - 5) * 30)), distancia_km: 10, ritmo: ritmo(3000, 3100) }, P);
    expect(r.tramos.map((t) => t.tipo)).toEqual(["subida", "bajada"]);
    const [sube, baja] = r.tramos;
    expect(sube!.pendiente_pct).toBeGreaterThan(2);
    expect(baja!.pendiente_pct).toBeLessThan(-2);
    expect(sube!.s_km.rapido).toBeGreaterThan(baja!.s_km.rapido);
    expect(sube!.tiempo_s.rapido + baja!.tiempo_s.rapido).toBe(3000);
    expect(sube!.tiempo_s.lento + baja!.tiempo_s.lento).toBe(3100);
    expect(r.llano).toBe(false);
  });

  it("un repecho más corto que el tramo mínimo no hace tramo: se junta con el vecino", () => {
    // 300 m al 4 % en mitad de 10 km llanos.
    const r = ritmoPorDesnivel({ perfil: perfil(10, (k) => (k < 5 ? 0 : k < 5.3 ? (k - 5) * 40 : 12)), distancia_km: 10, ritmo: ritmo(3000, 3000) }, P);
    expect(r.tramos.every((t) => t.hasta_km - t.desde_km >= R.tramo_minimo_m.valor / 1000 - 1e-9)).toBe(true);
  });

  it("nunca más tramos que el tope", () => {
    const sierra = perfil(42, (k) => (Math.floor(k / 1.5) % 2 === 0 ? (k % 1.5) * 40 : 60 - (k % 1.5) * 40));
    const r = ritmoPorDesnivel({ perfil: sierra, distancia_km: 42, ritmo: ritmo(15000, 15500) }, P);
    expect(r.tramos.length).toBeLessThanOrEqual(R.tramos_max.valor);
    expect(r.tramos.reduce((s, t) => s + t.tiempo_s.rapido, 0)).toBe(15000);
    // Encadenados de 0 a la meta, sin huecos.
    r.tramos.forEach((t, i) => expect(t.desde_km).toBe(i === 0 ? 0 : r.tramos[i - 1]!.hasta_km));
    expect(r.tramos.at(-1)!.hasta_km).toBe(42);
  });

  it("el perfil se lleva a la distancia oficial (como el mapa)", () => {
    const r = ritmoPorDesnivel({ perfil: perfil(41.7, () => 3), distancia_km: 42.195, ritmo: ritmo(14400, 14400) }, P);
    expect(r.tramos.at(-1)!.hasta_km).toBe(42.195);
  });

  it("sin perfil o sin ritmo de R7, no aplica (y no se inventa)", () => {
    expect(ritmoPorDesnivel({ perfil: [], distancia_km: 42.195, ritmo: ritmo(1, 2) }, P)).toMatchObject({ aplica: false, motivo: "sin_perfil", tramos: [] });
    expect(ritmoPorDesnivel({ perfil: perfil(10, () => 0), distancia_km: 10, ritmo: { aplica: false, tiempo_s: null } }, P)).toMatchObject({ aplica: false, motivo: "sin_ritmo" });
  });

  it("cita el modelo con su DOI", () => {
    const r = ritmoPorDesnivel({ perfil: perfil(5, () => 0), distancia_km: 5, ritmo: ritmo(1500, 1600) }, P);
    expect(r.modelo.doi).toBe("10.1152/japplphysiol.01177.2001");
  });
});
