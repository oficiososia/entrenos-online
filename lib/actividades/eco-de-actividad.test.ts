import { describe, expect, it } from "vitest";

import { cargaDeActividad, ecoDeMinutos, minutosPorZona, zonaDeLaFraccion } from "./eco-de-actividad";
import { computeTSS, type ActivityForTss, type PhysiologyThresholds } from "./metrics";
import type { StreamsCompactos } from "./streams";

const UMBRALES: PhysiologyThresholds = { ftpWatts: 250, thresholdHr: 170, maxHr: 190, thresholdPaceSPerKm: 240, cssSwimSPer100m: 90 };
const act = (over: Partial<ActivityForTss>): ActivityForTss => ({
  sportType: "Run",
  movingTimeS: 3600,
  distanceM: null,
  averageHeartrate: null,
  weightedAverageWatts: null,
  averageWatts: null,
  ...over,
});
const st = (series: Partial<StreamsCompactos>, n: number): StreamsCompactos => ({
  bucket_s: 1,
  sampled_at_s: Array.from({ length: n }, (_, i) => i),
  ...series,
});

describe("zonaDeLaFraccion — las bandas de la app (ZONAS_POR_DEPORTE)", () => {
  it("carrera: 0,80 es Z1, 1,00 es Z4, el borde va a la de arriba; por encima de todo, Z8", () => {
    expect(zonaDeLaFraccion(0.8, "carrera")).toBe("Z1");
    expect(zonaDeLaFraccion(0.86, "carrera")).toBe("Z2");
    expect(zonaDeLaFraccion(1.0, "carrera")).toBe("Z4");
    expect(zonaDeLaFraccion(3, "carrera")).toBe("Z8");
  });
  it("por debajo de la Z1 cuenta como Z1 (ECO_BAJO_Z1)", () => {
    expect(zonaDeLaFraccion(0.3, "ciclismo")).toBe("Z1");
  });
});

describe("el ECO de lo HECHO es la misma moneda que el ECO planificado", () => {
  it("1 h de carrera en Z1 por agregados = 60 ECO, lo mismo que el ECO planificado de 60' en Z1", () => {
    // 1 h a 5:00/km con umbral 4:00 → IF 0,8 → Z1.
    const a = act({ distanceM: 12000 });
    const c = cargaDeActividad(a, UMBRALES);
    expect(c.eco).toBe(60);
    // ECO planificado de 60' Z1 en carrera (`ecoLoad`, zone-distribution.ts): 60 × 1 × 1,0 = 60.
    expect(c.eco).toBe(ecoDeMinutos({ Z1: 60 }, "carrera"));
  });

  it("el factor del deporte: la bici vale la mitad (0,5), el nado 0,75", () => {
    expect(ecoDeMinutos({ Z1: 60 }, "ciclismo")).toBe(30);
    expect(ecoDeMinutos({ Z1: 60 }, "natacion")).toBe(45);
  });

  it("con streams, el tiempo se reparte por zonas muestra a muestra", () => {
    const umbral = 1000 / 240;
    // Media hora en Z1 (0,8) y media al umbral (Z4): 30 × 1 + 30 × 4 = 150.
    const vel = [...Array(1800).fill(umbral * 0.8), ...Array(1800).fill(umbral)];
    const a = act({ distanceM: 12000 });
    const s = st({ velocity_smooth: vel }, 3600);
    const tss = computeTSS(a, UMBRALES, s);
    expect(tss.fuente).toBe("streams");
    const min = minutosPorZona(a, UMBRALES, tss, s)!;
    // El suavizado de 30 s mezcla unos segundos en el cambio.
    expect(min.Z1).toBeCloseTo(30, 0);
    expect(min.Z4).toBeGreaterThan(29);
    expect(cargaDeActividad(a, UMBRALES, s).eco).toBeGreaterThanOrEqual(148);
    expect(cargaDeActividad(a, UMBRALES, s).eco).toBeLessThanOrEqual(150);
  });
});

describe("cargaDeActividad — lo que se guarda", () => {
  it("con TSS: base, fuente y sin motivo", () => {
    const c = cargaDeActividad(act({ sportType: "Ride", weightedAverageWatts: 200 }), UMBRALES);
    expect(c).toMatchObject({ tss: 64, ifFactor: 0.8, eco: 90, basis: "power", fuente: "agregados", etiquetaBase: "power·agregados", motivo: null });
  });

  it("sin TSS: todo vacío y el motivo de `motivoSinTss`", () => {
    const c = cargaDeActividad(act({ sportType: "Ride", averageWatts: 200 }), { ...UMBRALES, ftpWatts: null });
    expect(c).toEqual({ tss: null, ifFactor: null, eco: null, basis: "none", fuente: null, etiquetaBase: null, motivo: "falta FTP" });
  });

  it("la fuerza: sin TSS ni ECO, por doctrina", () => {
    const c = cargaDeActividad(act({ sportType: "WeightTraining", averageHeartrate: 140 }), UMBRALES);
    expect(c).toMatchObject({ tss: null, eco: null, motivo: "la fuerza no suma TSS" });
  });

  it("un deporte sin zonas (caminar) tiene hrTSS pero no ECO", () => {
    const c = cargaDeActividad(act({ sportType: "Hike", averageHeartrate: 136 }), UMBRALES);
    expect(c.tss).toBeGreaterThan(0);
    expect(c.basis).toBe("hr");
    expect(c.eco).toBeNull();
  });

  it("aguas abiertas es nado: sTSS con la CSS y ECO de nado", () => {
    // 3000 m en 1 h → 2:00/100 m, CSS 1:30 → IF 0,75 → sTSS 42,2; Z1 → 60 × 0,75 = 45 ECO.
    const c = cargaDeActividad(act({ sportType: "OpenWaterSwim", distanceM: 3000 }), UMBRALES);
    expect(c).toMatchObject({ tss: 42.2, basis: "pace", eco: 45 });
  });
});
