import { describe, expect, it } from "vitest";

import {
  computeTargetTss,
  microcycleTypeFactor,
  tssGuidancePhaseCandidates,
} from "./target-tss";

describe("computeTargetTss", () => {
  it("returns the rounded midpoint of [min, max] for a load (null type) week", () => {
    // (450 + 650) / 2 = 550, factor 1
    expect(computeTargetTss(450, 650, null)).toBe(550);
  });

  it("treats CARGA as the reference (factor 1.0)", () => {
    expect(computeTargetTss(450, 650, "CARGA")).toBe(550);
  });

  it("reduces TSS on a recovery week (REC = 0.5)", () => {
    // 550 * 0.5 = 275
    expect(computeTargetTss(450, 650, "REC")).toBe(275);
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
    expect(microcycleTypeFactor("REC")).toBe(0.5);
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
