import { describe, expect, it } from "vitest";

import type { HoraDelClima } from "./modelo";
import type { LatLon } from "./mapa/trazado";
import { anguloConElViento, claseDelViento, rumbo, vientoEnElRecorrido, COMPONENTE_MINIMA_KMH } from "./viento-en-el-recorrido";

/** 5 km al norte y 5 km de vuelta al sur (un ida y vuelta de 10 km). */
const IDA: LatLon[] = Array.from({ length: 51 }, (_, i) => [39 + i * 0.0009, 3]);
const IDA_Y_VUELTA: LatLon[] = [...IDA, ...IDA.map(([la]) => [la, 3.0001] as LatLon).reverse()];

const hora = (h: string, viento_kmh: number, viento_dir: number): HoraDelClima => ({
  hora: h,
  temp_c: 12,
  sensacion_c: 11,
  humedad_pct: 70,
  viento_kmh,
  racha_kmh: null,
  viento_dir,
  lluvia_mm: 0,
  lluvia_prob: 0,
});

describe("rumbo y ángulo con el viento", () => {
  it("el rumbo: al norte 0°, al este 90°", () => {
    expect(rumbo([39, 3], [39.01, 3])).toBeCloseTo(0, 0);
    expect(rumbo([39, 3], [39, 3.01])).toBeCloseTo(90, 0);
  });

  it("viento del norte corriendo al norte es de cara; al sur, a favor; al este, de lado", () => {
    expect(claseDelViento(anguloConElViento(0, 0))).toBe("cara");
    expect(claseDelViento(anguloConElViento(180, 0))).toBe("favor");
    expect(claseDelViento(anguloConElViento(90, 0))).toBe("lado");
    // Da la vuelta por 360: rumbo 350°, viento de 10° → 20°, de cara.
    expect(anguloConElViento(350, 10)).toBeCloseTo(20, 6);
  });
});

describe("vientoEnElRecorrido", () => {
  const base = { trazado: IDA_Y_VUELTA, distanciaKm: 10, salida: "09:00", duracionMin: 60 };

  it("viento del norte: la ida (al norte) de cara y la vuelta a favor, con su hora y el resumen escrito", () => {
    const v = vientoEnElRecorrido({ ...base, horas: [hora("09:00", 20, 0)] })!;
    expect(v.kms).toHaveLength(10);
    expect(v.tramos.map((t) => [t.desde_km, t.hasta_km, t.clase])).toEqual([
      [0, 5, "cara"],
      [5, 10, "favor"],
    ]);
    expect(v.tramos[0]!.de_cara_kmh).toBe(20);
    expect(v.tramos[1]!.de_cara_kmh).toBe(-20);
    // La hora a mitad del tramo, redondeada a la media hora: 09:00 + 2,5/10 h = 09:15 → 09:30.
    expect(v.resumen[0]).toBe("km 0–5 con viento de cara ~20 km/h hacia las 09:30");
    // El de la vuelta, a mitad (km 7,5 → 09:45) se redondea a las 10:00.
    expect(v.resumen).toContain("km 5–10 con viento a favor ~20 km/h hacia las 10:00");
    expect(v.marcados).toHaveLength(2);
    expect(v.flojo).toBe(false);
  });

  it("cada km usa la hora de la previsión en que se corre (la hora en punto de debajo)", () => {
    const v = vientoEnElRecorrido({ ...base, duracionMin: 120, horas: [hora("09:00", 20, 0), hora("10:00", 20, 180)] })!;
    // A partir del km 5 se corre después de las 10:00: viento del sur, y la vuelta va al sur: de cara.
    expect(v.kms[0]!.hora).toBe("09:00");
    expect(v.kms[6]!.hora).toBe("10:00");
    expect(v.tramos.every((t) => t.clase === "cara")).toBe(true);
  });

  it("viento flojo: lo dice y no marca nada en el mapa", () => {
    const v = vientoEnElRecorrido({ ...base, horas: [hora("09:00", 6, 0)] })!;
    expect(v.flojo).toBe(true);
    expect(v.marcados).toEqual([]);
    expect(v.resumen[0]).toMatch(/^Viento flojo/);
  });

  it("de lado: sin tramos de cara en el resumen, y no se pinta", () => {
    const v = vientoEnElRecorrido({ ...base, horas: [hora("09:00", 20, 90)] })!;
    expect(v.tramos.every((t) => t.clase === "lado")).toBe(true);
    expect(v.marcados).toEqual([]);
    expect(v.resumen[0]).toMatch(/sobre todo de lado/);
  });

  it("solo se marca lo que se nota: una componente por debajo del mínimo no va al mapa", () => {
    // 40° del rumbo y 12 km/h de viento de lado en otra hora: de cara, pero 7·cos(40°) ≈ 5,4 < 6.
    const v = vientoEnElRecorrido({ ...base, duracionMin: 120, horas: [hora("09:00", 7, 40), hora("10:00", 12, 90)] })!;
    expect(v.flojo).toBe(false);
    expect(v.tramos[0]).toMatchObject({ desde_km: 0, clase: "cara" });
    expect(v.marcados).toEqual([]);
    const fuerte = vientoEnElRecorrido({ ...base, horas: [hora("09:00", 11, 40)] })!;
    expect(fuerte.tramos[0]!.clase).toBe("cara");
    expect(Math.abs(fuerte.tramos[0]!.de_cara_kmh)).toBeGreaterThanOrEqual(COMPONENTE_MINIMA_KMH);
    expect(fuerte.marcados.length).toBeGreaterThan(0);
  });

  it("sin línea, sin horas (lo típico del mes) o sin hora de salida: nada", () => {
    expect(vientoEnElRecorrido({ ...base, horas: [] })).toBeNull();
    expect(vientoEnElRecorrido({ ...base, trazado: null, horas: [hora("09:00", 20, 0)] })).toBeNull();
    expect(vientoEnElRecorrido({ ...base, salida: null, horas: [hora("09:00", 20, 0)] })).toBeNull();
  });

  it("con vueltas, la línea de una vuelta se repite: el km 12 de 2×10 va como el 2", () => {
    const v = vientoEnElRecorrido({ ...base, distanciaKm: 20, vueltas: 2, horas: [hora("09:00", 20, 0)] })!;
    expect(v.kms[12]!.clase).toBe(v.kms[2]!.clase);
    expect(v.kms[17]!.clase).toBe("favor");
  });
});
