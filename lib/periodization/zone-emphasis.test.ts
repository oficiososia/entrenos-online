import { describe, it, expect } from "vitest";
import {
  distanceToBand,
  phaseSequenceFactorForZone,
  computeLimiterZoneBias,
  applyZoneEmphasis,
  dialMultiplierForZone,
  DIAL_SCALE,
  DIAL_HARD_CAP,
  ZONE_FLOOR_PCT,
  isAerobicFloorZone,
  type ZoneTargetRow,
  type DialValues,
} from "./zone-emphasis";

describe("distanceToBand", () => {
  it("mapea distancias largas (70.3/ironman/marathon/half_marathon/ultra) a 'long'", () => {
    expect(distanceToBand("ironman")).toBe("long");
    expect(distanceToBand("70.3")).toBe("long");
    expect(distanceToBand("marathon")).toBe("long");
    expect(distanceToBand("half_marathon")).toBe("long");
    expect(distanceToBand("ultra")).toBe("long");
  });

  it("mapea distancias cortas (sprint/olympic/5k/10k) a 'short'", () => {
    expect(distanceToBand("sprint")).toBe("short");
    expect(distanceToBand("olympic")).toBe("short");
    expect(distanceToBand("5k")).toBe("short");
    expect(distanceToBand("10k")).toBe("short");
  });

  it("distancia custom o desconocida cae a 'all' (generico, no inventa banda)", () => {
    expect(distanceToBand("custom")).toBe("all");
    expect(distanceToBand(null)).toBe("all");
    expect(distanceToBand(undefined)).toBe("all");
  });
});

describe("phaseSequenceFactorForZone - corta/all: direccion Filipas 2022 (polariza a la banda alta cerca de A)", () => {
  it("en build la banda alta (Z5-Z8) pesa mas que en base", () => {
    const baseHigh = phaseSequenceFactorForZone("base", "Z6");
    const buildHigh = phaseSequenceFactorForZone("build", "Z6");
    expect(buildHigh).toBeGreaterThan(baseHigh);
  });

  it("en race la banda alta pesa mas que en build (polarizacion maxima pre-taper)", () => {
    const buildHigh = phaseSequenceFactorForZone("build", "Z7");
    const raceHigh = phaseSequenceFactorForZone("race", "Z7");
    expect(raceHigh).toBeGreaterThan(buildHigh);
  });

  it("en base la banda baja (Z1-Z2) pesa mas o igual que en race", () => {
    const baseLow = phaseSequenceFactorForZone("base", "Z1");
    const raceLow = phaseSequenceFactorForZone("race", "Z1");
    expect(baseLow).toBeGreaterThanOrEqual(raceLow);
  });

  it("zona desconocida no revienta (cae en alguna banda valida)", () => {
    expect(() => phaseSequenceFactorForZone("build", "Z9" as never)).not.toThrow();
  });
});

describe("phaseSequenceFactorForZone - especificidad por distancia (Opus P2)", () => {
  it("larga: la banda alta (Z5-Z8) NO se amplifica cerca de A (no VO2 en un IM)", () => {
    const buildHigh = phaseSequenceFactorForZone("build", "Z6", "long");
    const raceHigh = phaseSequenceFactorForZone("race", "Z6", "long");
    expect(raceHigh).toBeLessThanOrEqual(buildHigh);
    expect(raceHigh).toBeLessThanOrEqual(1.0); // nunca empuja la banda alta en larga
  });

  it("larga: la banda MEDIA (Z3/Z4 = ritmo de competicion) sube hacia la carrera", () => {
    const baseMid = phaseSequenceFactorForZone("base", "Z4", "long");
    const raceMid = phaseSequenceFactorForZone("race", "Z4", "long");
    expect(raceMid).toBeGreaterThan(baseMid);
    expect(raceMid).toBeGreaterThan(1.0); // amplifica el ritmo de competicion
  });

  it("en race: corta polariza a la banda ALTA, larga a la MEDIA", () => {
    expect(phaseSequenceFactorForZone("race", "Z6", "short")).toBeGreaterThan(
      phaseSequenceFactorForZone("race", "Z6", "long"),
    );
    expect(phaseSequenceFactorForZone("race", "Z4", "long")).toBeGreaterThan(
      phaseSequenceFactorForZone("race", "Z4", "short"),
    );
  });

  it("'all' se comporta como 'short' (compatibilidad hacia atras)", () => {
    for (const p of ["base", "build", "peak", "race"] as const) {
      for (const z of ["Z1", "Z4", "Z6"]) {
        expect(phaseSequenceFactorForZone(p, z, "all")).toBe(
          phaseSequenceFactorForZone(p, z, "short"),
        );
      }
    }
  });
});

describe("computeLimiterZoneBias - mismo patron proporcional-a-la-brecha que D-A", () => {
  const zoneTargets: ZoneTargetRow[] = [
    { zone_code: "Z1", target_pct: 20 },
    { zone_code: "Z2", target_pct: 60 },
    { zone_code: "Z3", target_pct: 10 },
    { zone_code: "Z4", target_pct: 5 },
    { zone_code: "Z5", target_pct: 5 },
  ];

  it("sin disciplina limitada -> sin sesgo, rationale [heuristica] explicito", () => {
    const result = computeLimiterZoneBias(zoneTargets, false, 0);
    expect(result.applied).toBe(false);
    expect(result.deltaPctByZone).toEqual({});
    expect(result.rationale).toContain("[heuristica]");
  });

  it("disciplina limitada pero gap=0 -> sin sesgo (no hay brecha real)", () => {
    const result = computeLimiterZoneBias(zoneTargets, true, 0);
    expect(result.applied).toBe(false);
    expect(result.rationale).toContain("[heuristica]");
  });

  it("disciplina limitada con brecha real -> mueve pp hacia Z2, suma delta = 0", () => {
    const result = computeLimiterZoneBias(zoneTargets, true, 0.5, 0.1);
    expect(result.applied).toBe(true);
    expect(result.rationale).toContain("[heuristica]");
    expect(result.rationale).not.toContain("[evidencia]");
    const z2Delta = result.deltaPctByZone.Z2 ?? 0;
    expect(z2Delta).toBeGreaterThan(0);
    const sumDelta = Object.values(result.deltaPctByZone).reduce((s, v) => s + (v ?? 0), 0);
    expect(Math.abs(sumDelta)).toBeLessThan(0.001);
  });

  it("gap mayor -> bonus mayor (proporcionalidad, igual que D-A)", () => {
    const small = computeLimiterZoneBias(zoneTargets, true, 0.2, 0.1);
    const big = computeLimiterZoneBias(zoneTargets, true, 0.9, 0.1);
    expect(big.deltaPctByZone.Z2 ?? 0).toBeGreaterThan(small.deltaPctByZone.Z2 ?? 0);
  });

  it("k mas alto (dial limiter_emphasis subido) -> bonus mayor", () => {
    const lowK = computeLimiterZoneBias(zoneTargets, true, 0.5, 0.05);
    const highK = computeLimiterZoneBias(zoneTargets, true, 0.5, 0.2);
    expect(highK.deltaPctByZone.Z2 ?? 0).toBeGreaterThan(lowK.deltaPctByZone.Z2 ?? 0);
  });

  it("sin Z2 en la plantilla de esa fase -> sin sesgo (no puede reforzar lo que no existe)", () => {
    const noZ2: ZoneTargetRow[] = [
      { zone_code: "Z1", target_pct: 50 },
      { zone_code: "Z6", target_pct: 50 },
    ];
    const result = computeLimiterZoneBias(noZ2, true, 0.5, 0.1);
    expect(result.applied).toBe(false);
  });
});

describe("applyZoneEmphasis - invariantes (suma 100, floor 2%)", () => {
  const base: ZoneTargetRow[] = [
    { zone_code: "Z1", target_pct: 20 },
    { zone_code: "Z2", target_pct: 61 },
    { zone_code: "Z3", target_pct: 12 },
    { zone_code: "Z4", target_pct: 5 },
    { zone_code: "Z5", target_pct: 1 },
    { zone_code: "Z6", target_pct: 1 },
  ];

  it("la suma siempre es ~100 (tolerancia float)", () => {
    for (const phase of ["base", "build", "peak", "race"] as const) {
      const result = applyZoneEmphasis({ baseZoneTargets: base, phase });
      const sum = result.zoneTargets.reduce((s, z) => s + z.target_pct, 0);
      expect(sum).toBeCloseTo(100, 0);
    }
  });

  it("el suelo protege SOLO la base aeróbica (Z1/Z2); las de calidad pueden quedar <2% (P0-B)", () => {
    const result = applyZoneEmphasis({ baseZoneTargets: base, phase: "peak" });
    const byZone = new Map(result.zoneTargets.map((z) => [z.zone_code, z.target_pct]));
    // El sustrato aeróbico nunca desaparece (invariante "nunca sin base").
    expect(byZone.get("Z1") ?? 0).toBeGreaterThanOrEqual(ZONE_FLOOR_PCT - 0.01);
    expect(byZone.get("Z2") ?? 0).toBeGreaterThanOrEqual(ZONE_FLOOR_PCT - 0.01);
    // Las zonas de calidad pequeñas NO se inflan al suelo: al menos una queda
    // por debajo de 2% (así base/pico de larga distancia no recibe VO2 forzado).
    const quality = result.zoneTargets.filter((z) => Number(z.zone_code.replace(/\D/g, "")) >= 3);
    expect(quality.some((z) => z.target_pct < ZONE_FLOOR_PCT)).toBe(true);
  });

  /**
   * El predicado se exporta para que NADIE vuelva a escribir su propia versión
   * del suelo: `acceptPeriodObjective` (period-objective-actions.ts) tenía una
   * copia inline con la regla vieja —suelo sobre TODAS las zonas— y por ella
   * aceptar un objetivo de periodo resucitaba el bug P0-B, inflando Z5-Z8 al
   * 2% en una fase base o en el pico de un Ironman.
   */
  it("`isAerobicFloorZone` es la fuente única del suelo: Z1/Z2 sí, Z3+ no", () => {
    expect(isAerobicFloorZone("Z1")).toBe(true);
    expect(isAerobicFloorZone("Z2")).toBe(true);
    for (const z of ["Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      expect(isAerobicFloorZone(z), `${z} NO lleva suelo`).toBe(false);
    }
  });

  it("el suelo de `applyZoneEmphasis` usa ese mismo predicado (nada de Z3+ subido al suelo)", () => {
    const result = applyZoneEmphasis({ baseZoneTargets: base, phase: "peak" });
    const alSuelo = result.zoneTargets.filter(
      (z) => Math.abs(z.target_pct - ZONE_FLOOR_PCT) < 0.01,
    );
    for (const z of alSuelo) {
      expect(isAerobicFloorZone(z.zone_code), `${z.zone_code} clavada en el suelo`).toBe(true);
    }
  });

  it("build/peak suben la banda alta (Z5+Z6) respecto a base", () => {
    // Zonas altas por encima del floor (2%) para que el desplazamiento sea
    // visible sin quedar enmascarado por el suelo minimo.
    const withHighRoom: ZoneTargetRow[] = [
      { zone_code: "Z1", target_pct: 18 },
      { zone_code: "Z2", target_pct: 55 },
      { zone_code: "Z3", target_pct: 12 },
      { zone_code: "Z4", target_pct: 5 },
      { zone_code: "Z5", target_pct: 5 },
      { zone_code: "Z6", target_pct: 5 },
    ];
    const baseResult = applyZoneEmphasis({ baseZoneTargets: withHighRoom, phase: "base" });
    const peakResult = applyZoneEmphasis({ baseZoneTargets: withHighRoom, phase: "peak" });
    const highSum = (rows: ZoneTargetRow[]) =>
      rows.filter((z) => ["Z5", "Z6", "Z7", "Z8"].includes(z.zone_code)).reduce((s, z) => s + z.target_pct, 0);
    expect(highSum(peakResult.zoneTargets)).toBeGreaterThan(highSum(baseResult.zoneTargets));
  });

  it("aplica el sesgo del limitador ademas de la fase (composicion correcta)", () => {
    const bias = computeLimiterZoneBias(base, true, 0.7, 0.1);
    const withoutLimiter = applyZoneEmphasis({ baseZoneTargets: base, phase: "build" });
    const withLimiter = applyZoneEmphasis({ baseZoneTargets: base, phase: "build", limiterBias: bias });
    const z2Without = withoutLimiter.zoneTargets.find((z) => z.zone_code === "Z2")?.target_pct ?? 0;
    const z2With = withLimiter.zoneTargets.find((z) => z.zone_code === "Z2")?.target_pct ?? 0;
    expect(z2With).toBeGreaterThan(z2Without);
    const sum = withLimiter.zoneTargets.reduce((s, z) => s + z.target_pct, 0);
    expect(sum).toBeCloseTo(100, 0);
  });

  it("array vacio no revienta", () => {
    const result = applyZoneEmphasis({ baseZoneTargets: [], phase: "base" });
    expect(result.zoneTargets).toEqual([]);
    expect(result.adjusted).toBe(false);
  });
});

describe("dialMultiplierForZone - los 3 diales del coach (Fase 5)", () => {
  it("sin diales (objeto vacio) -> multiplicador 1 en todas las bandas", () => {
    expect(dialMultiplierForZone({}, "Z1")).toBe(1);
    expect(dialMultiplierForZone({}, "Z4")).toBe(1);
    expect(dialMultiplierForZone({}, "Z7")).toBe(1);
  });

  it("Z3-Z4 (banda media) nunca se mueve por volume_vs_intensity ni progresion_base_vs_especifico", () => {
    const dials: DialValues = { volume_vs_intensity: 1, progresion_base_vs_especifico: -1 };
    expect(dialMultiplierForZone(dials, "Z3")).toBe(1);
    expect(dialMultiplierForZone(dials, "Z4")).toBe(1);
  });

  it("volume_vs_intensity +1 sube low (Z1-Z2) y baja high (Z5-Z8)", () => {
    const dials: DialValues = { volume_vs_intensity: 1 };
    expect(dialMultiplierForZone(dials, "Z1")).toBeGreaterThan(1);
    expect(dialMultiplierForZone(dials, "Z6")).toBeLessThan(1);
  });

  it("progresion_base_vs_especifico +1 sube high (Z5-Z8) y baja low (Z1-Z2) -- efecto opuesto", () => {
    const dials: DialValues = { progresion_base_vs_especifico: 1 };
    expect(dialMultiplierForZone(dials, "Z1")).toBeLessThan(1);
    expect(dialMultiplierForZone(dials, "Z6")).toBeGreaterThan(1);
  });

  it("contrato weight*(1+dial*0.20): dial=1 en un solo eje da swing exacto de DIAL_SCALE", () => {
    const dials: DialValues = { volume_vs_intensity: 1 };
    expect(dialMultiplierForZone(dials, "Z1")).toBeCloseTo(1 + DIAL_SCALE, 5);
    expect(dialMultiplierForZone(dials, "Z6")).toBeCloseTo(1 - DIAL_SCALE, 5);
  });

  it("tope duro: ningun swing supera DIAL_HARD_CAP aunque ambos diales se combinen", () => {
    const dials: DialValues = { volume_vs_intensity: 1, progresion_base_vs_especifico: -1 };
    const multLow = dialMultiplierForZone(dials, "Z1");
    const multHigh = dialMultiplierForZone(dials, "Z6");
    expect(multLow).toBeLessThanOrEqual(1 + DIAL_HARD_CAP + 1e-9);
    expect(multHigh).toBeGreaterThanOrEqual(1 - DIAL_HARD_CAP - 1e-9);
  });

  it("valores fuera de [-1,1] se clampan (no revienta, no dispara mas alla del cap)", () => {
    const dials: DialValues = { volume_vs_intensity: 5 };
    expect(dialMultiplierForZone(dials, "Z1")).toBeLessThanOrEqual(1 + DIAL_HARD_CAP + 1e-9);
  });

  it("limiter_emphasis en el objeto de diales no afecta el multiplicador (se aplica aparte, escalando k)", () => {
    const withLimiterDial: DialValues = { limiter_emphasis: 1 };
    expect(dialMultiplierForZone(withLimiterDial, "Z1")).toBe(1);
    expect(dialMultiplierForZone(withLimiterDial, "Z6")).toBe(1);
  });
});

describe("applyZoneEmphasis - dial_modifier compuesto con la fase (Fase 5)", () => {
  const base: ZoneTargetRow[] = [
    { zone_code: "Z1", target_pct: 18 },
    { zone_code: "Z2", target_pct: 55 },
    { zone_code: "Z3", target_pct: 12 },
    { zone_code: "Z4", target_pct: 5 },
    { zone_code: "Z5", target_pct: 5 },
    { zone_code: "Z6", target_pct: 5 },
  ];

  it("sin dials -> resultado identico a no pasar el campo (compatibilidad hacia atras)", () => {
    const withUndefined = applyZoneEmphasis({ baseZoneTargets: base, phase: "build" });
    const withNull = applyZoneEmphasis({ baseZoneTargets: base, phase: "build", dials: null });
    expect(withNull.zoneTargets).toEqual(withUndefined.zoneTargets);
  });

  it("dial volume_vs_intensity +1 sube Z1/Z2 respecto a sin dial", () => {
    const withoutDial = applyZoneEmphasis({ baseZoneTargets: base, phase: "build" });
    const withDial = applyZoneEmphasis({
      baseZoneTargets: base,
      phase: "build",
      dials: { volume_vs_intensity: 1 },
    });
    const z2Without = withoutDial.zoneTargets.find((z) => z.zone_code === "Z2")?.target_pct ?? 0;
    const z2With = withDial.zoneTargets.find((z) => z.zone_code === "Z2")?.target_pct ?? 0;
    expect(z2With).toBeGreaterThan(z2Without);
  });

  it("la suma sigue siendo ~100 con dial aplicado (invariante no se rompe)", () => {
    const result = applyZoneEmphasis({
      baseZoneTargets: base,
      phase: "peak",
      dials: { volume_vs_intensity: -1, progresion_base_vs_especifico: 1 },
    });
    const sum = result.zoneTargets.reduce((s, z) => s + z.target_pct, 0);
    expect(sum).toBeCloseTo(100, 0);
  });

  it("el floor de 2% se sigue respetando con dial + limitador compuestos", () => {
    const bias = computeLimiterZoneBias(base, true, 0.6, 0.1);
    const result = applyZoneEmphasis({
      baseZoneTargets: base,
      phase: "peak",
      limiterBias: bias,
      dials: { volume_vs_intensity: 1, limiter_emphasis: 1 },
    });
    for (const z of result.zoneTargets) {
      expect(z.target_pct).toBeGreaterThanOrEqual(ZONE_FLOOR_PCT - 0.01);
    }
  });
});
