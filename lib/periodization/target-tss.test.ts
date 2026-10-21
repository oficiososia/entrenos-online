import { describe, expect, it } from "vitest";

import {
  computeTargetTss,
  computeZoneWeightedTss,
  microcycleTypeFactor,
  tssGuidancePhaseCandidates,
} from "./target-tss";

describe("computeZoneWeightedTss (escala por atleta, P1 it01)", () => {
  const EASY_MIX = [
    { zone_code: "Z1", target_pct: 40 },
    { zone_code: "Z2", target_pct: 48 },
    { zone_code: "Z3", target_pct: 8 },
    { zone_code: "Z4", target_pct: 4 },
  ];

  it("escala con las HORAS: 6h y 16h con el mismo mix ya no comparten TSS", () => {
    const small = computeZoneWeightedTss(6, EASY_MIX)!;
    const big = computeZoneWeightedTss(16, EASY_MIX)!;
    expect(small).not.toBeNull();
    expect(big / small).toBeCloseTo(16 / 6, 1);
  });

  it("con la disciplina: natación con IF³ (sTSS); bici, carrera y sin disciplina, IF²", () => {
    const z2 = [{ zone_code: "Z2", target_pct: 100 }];
    // 10 h a Z2, con el IF del centro de la Z2 de cada deporte (21-oct-2026: IF = centro de la banda de la zona (ifDeLaZona, lib/zones.ts)):
    // bici 0,755² → 570 · carrera 0,88² → 774 · natación 0,835³ → 582 ·
    // sin deporte, la media de los tres (0,8233²) → 678.
    expect(computeZoneWeightedTss(10, z2)).toBe(678);
    expect(computeZoneWeightedTss(10, z2, "ciclismo")).toBe(570);
    expect(computeZoneWeightedTss(10, z2, "carrera")).toBe(774);
    expect(computeZoneWeightedTss(10, z2, "natacion")).toBe(582);
  });

  it("el TSS/hora queda en un rango humano (IF medio < 1)", () => {
    const tss = computeZoneWeightedTss(6.4, EASY_MIX)!;
    // Antes: 620 TSS en 6.4h (IF≈0.98 sostenido, imposible). Ahora IF²
    // ponderado ~0.45 → ~290. Cota: nunca por encima de 100/h (IF=1).
    expect(tss / 6.4).toBeLessThan(70);
    expect(tss / 6.4).toBeGreaterThan(25);
  });

  it("más intensidad en el mix → más TSS a igualdad de horas", () => {
    const hardMix = [
      { zone_code: "Z1", target_pct: 30 },
      { zone_code: "Z2", target_pct: 40 },
      { zone_code: "Z4", target_pct: 20 },
      { zone_code: "Z5", target_pct: 10 },
    ];
    expect(computeZoneWeightedTss(10, hardMix)!).toBeGreaterThan(
      computeZoneWeightedTss(10, EASY_MIX)!,
    );
  });

  it("null sin horas o sin mix (el caller cae al fallback de metodología)", () => {
    expect(computeZoneWeightedTss(null, EASY_MIX)).toBeNull();
    expect(computeZoneWeightedTss(0, EASY_MIX)).toBeNull();
    expect(computeZoneWeightedTss(10, [])).toBeNull();
    expect(computeZoneWeightedTss(10, [{ zone_code: "Z9", target_pct: 100 }])).toBeNull();
  });

  it("PIN del fallback: la zona desconocida se EXCLUYE y el % se renormaliza (no se le inventa un IF)", () => {
    // Política de ESTE consumidor de ZONE_IF (ver docblock de la tabla): con
    // Z4 al 50% + una zona ilegible al 50%, el mix efectivo es 100% Z4 — el
    // resultado debe ser idéntico al de un mix 100% Z4. Si alguien sustituyera
    // la exclusión por el IF de rodaje silencioso de su hermana
    // zoneIfForSessionWeight (assign-catalog-workouts.ts, Z1 ≈ 0,70), aquí
    // saldría ≈746 y no 1000: este test muerde. Se usa Z4 (IF 1,00 ≠ 0,70) a
    // propósito — con Z1 el mutante daría el mismo número.
    const conDesconocida = computeZoneWeightedTss(10, [
      { zone_code: "Z4", target_pct: 50 },
      { zone_code: "ZX", target_pct: 50 },
    ]);
    const soloZ4 = computeZoneWeightedTss(10, [{ zone_code: "Z4", target_pct: 100 }]);
    expect(conDesconocida).not.toBeNull();
    expect(conDesconocida).toBe(soloZ4);
    // 10 h · 1,00² · 100 = 1000 (Z4 = centro de su banda, 21-oct-2026; antes 0,88 → 774).
    expect(soloZ4).toBe(1000);
  });
});

describe("computeTargetTss", () => {
  it("returns the rounded midpoint of [min, max] for a load (null type) week", () => {
    // (450 + 650) / 2 = 550, factor 1
    expect(computeTargetTss(450, 650, null)).toBe(550);
  });

  it("treats CARGA as the reference (factor 1.0)", () => {
    expect(computeTargetTss(450, 650, "CARGA")).toBe(550);
  });

  it("reduces TSS on a recovery week (REC = 0.70 — la descarga por defecto de factor-de-descarga.ts)", () => {
    // 550 * 0.70 = 385. Historia: 0,5 (275) → 0,67 (369, su volumen medido, P8
    // en docs/specs/importacion-historico-coach/metodologia-destilada.md) →
    // 0,70 (17-oct-2026, «la descarga quita demasiadas horas»: el REC lee el
    // factor por defecto de un 3+1, el mismo que usa el mapa).
    expect(computeTargetTss(450, 650, "REC")).toBe(385);
  });

  it("reduces TSS hard on a deep recovery week (RECU = 0.4)", () => {
    // 550 * 0.4 = 220
    expect(computeTargetTss(450, 650, "RECU")).toBe(220);
  });

  it("raises TSS on an impact week (IMPACTO = 1.1)", () => {
    // 550 * 1.1 = 605
    expect(computeTargetTss(450, 650, "IMPACTO")).toBe(605);
  });

  it("rounds to an integer", () => {
    // (200 + 350) / 2 = 275, * 0.8 = 220 (AJUSTE)
    expect(computeTargetTss(200, 350, "AJUSTE")).toBe(220);
    // (130 + 220) / 2 = 175, * 0.4 = 70
    expect(computeTargetTss(130, 220, "RECU")).toBe(70);
  });

  it("falls back to 1.0 for an unknown microcycle type", () => {
    expect(computeTargetTss(450, 650, "DESCONOCIDO")).toBe(550);
  });

  it("returns null when both bounds are missing (do not write)", () => {
    expect(computeTargetTss(null, null, "CARGA")).toBeNull();
    expect(computeTargetTss(undefined, undefined, null)).toBeNull();
  });

  it("tolerates a single missing bound by using the present one", () => {
    expect(computeTargetTss(500, null, null)).toBe(500);
    expect(computeTargetTss(null, 500, null)).toBe(500);
  });

  it("returns null when a present bound is negative", () => {
    expect(computeTargetTss(-10, 100, null)).toBeNull();
  });

  it("treats a non-finite bound as missing (falls back to the present bound)", () => {
    // NaN min is filtered out; max=100 present → midpoint = 100.
    expect(computeTargetTss(Number.NaN, 100, null)).toBe(100);
    // Both non-finite → nothing to compute.
    expect(computeTargetTss(Number.NaN, Number.POSITIVE_INFINITY, null)).toBeNull();
  });

  it("returns null when the result rounds to zero", () => {
    expect(computeTargetTss(0, 0, "CARGA")).toBeNull();
  });
});

describe("microcycleTypeFactor", () => {
  it("maps known types", () => {
    expect(microcycleTypeFactor("CARGA")).toBe(1);
    // REC = 0.70 (factor-de-descarga.ts, 3+1). RECU sigue en 0.4: es la descarga TOTAL.
    expect(microcycleTypeFactor("REC")).toBe(0.7);
    expect(microcycleTypeFactor("RECU")).toBe(0.4);
    expect(microcycleTypeFactor("AJUSTE")).toBe(0.8);
    expect(microcycleTypeFactor("IMPACTO")).toBe(1.1);
  });

  it("falls back to 1 for null/unknown", () => {
    expect(microcycleTypeFactor(null)).toBe(1);
    expect(microcycleTypeFactor(undefined)).toBe(1);
    expect(microcycleTypeFactor("???")).toBe(1);
  });
});

describe("tssGuidancePhaseCandidates", () => {
  it("tries the Spanish code first, then the mapped motor phase", () => {
    expect(tssGuidancePhaseCandidates("especifico")).toEqual(["especifico", "build"]);
    expect(tssGuidancePhaseCandidates("pico")).toEqual(["pico", "peak"]);
    expect(tssGuidancePhaseCandidates("descarga")).toEqual(["descarga", "taper"]);
    expect(tssGuidancePhaseCandidates("transicion")).toEqual(["transicion", "recovery"]);
  });

  it("dedupes when the code already equals the motor phase", () => {
    expect(tssGuidancePhaseCandidates("base")).toEqual(["base"]);
  });

  it("falls back to base for unknown/null codes", () => {
    expect(tssGuidancePhaseCandidates("mantenimiento")).toEqual(["mantenimiento", "base"]);
    expect(tssGuidancePhaseCandidates(null)).toEqual(["base"]);
  });
});
