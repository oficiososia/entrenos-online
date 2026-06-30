import { describe, it, expect } from "vitest";

import {
  renormalizeTo100,
  rebalanceZoneTargets,
  invertIntensityArc,
  intensityScore,
  type ZoneTargets,
  type PhaseTargets,
} from "./foto-copilot-helpers";

// ---------------------------------------------------------------------------
// Realistic cejuela zone targets (from methodology_zone_templates, engram)
// base: heavy Z1/Z2, very little high zones
// build: Z2 still dominant but Z3/Z4 grow
// peak: Z4/Z5 prominent, Z6 appears
// race: Z2/Z3 competition pace, reduced extremes
// ---------------------------------------------------------------------------
const CEJUELA_BASE: ZoneTargets = { Z1: 18, Z2: 70, Z3: 7, Z4: 3, Z5: 2, Z6: 0, Z7: 0, Z8: 0 };
const CEJUELA_BUILD: ZoneTargets = { Z1: 10, Z2: 50, Z3: 15, Z4: 15, Z5: 7, Z6: 2, Z7: 1, Z8: 0 };
const CEJUELA_PEAK: ZoneTargets = { Z1: 5, Z2: 35, Z3: 15, Z4: 20, Z5: 15, Z6: 7, Z7: 3, Z8: 0 };
const CEJUELA_RACE: ZoneTargets = { Z1: 10, Z2: 50, Z3: 25, Z4: 10, Z5: 4, Z6: 1, Z7: 0, Z8: 0 };

// Helper: sum all values of a ZoneTargets record.
function sum(t: ZoneTargets): number {
  return Object.values(t).reduce((a, b) => a + b, 0);
}

// ---------------------------------------------------------------------------
// renormalizeTo100
// ---------------------------------------------------------------------------

describe("renormalizeTo100", () => {
  it("keeps a perfectly valid distribution unchanged in sum", () => {
    const out = renormalizeTo100(CEJUELA_BASE);
    expect(sum(out)).toBe(100);
  });

  it("corrects a distribution that sums to 99 -> exactly 100", () => {
    const under: ZoneTargets = { Z1: 18, Z2: 69, Z3: 7, Z4: 3, Z5: 2 }; // sum=99
    expect(sum(under)).toBe(99);
    const out = renormalizeTo100(under);
    expect(sum(out)).toBe(100);
  });

  it("corrects a distribution that sums to 101 -> exactly 100", () => {
    const over: ZoneTargets = { Z1: 18, Z2: 71, Z3: 7, Z4: 3, Z5: 2 }; // sum=101
    expect(sum(over)).toBe(101);
    const out = renormalizeTo100(over);
    expect(sum(out)).toBe(100);
  });

  it("preserves zero-valued zones as zero", () => {
    const out = renormalizeTo100(CEJUELA_BASE);
    expect(out["Z6"]).toBe(0);
    expect(out["Z7"]).toBe(0);
    expect(out["Z8"]).toBe(0);
  });

  it("all-zeros input is returned without modification (no crash)", () => {
    const zeros: ZoneTargets = { Z1: 0, Z2: 0, Z3: 0 };
    const out = renormalizeTo100(zeros);
    expect(sum(out)).toBe(0);
  });

  it("empty record is returned as-is", () => {
    expect(renormalizeTo100({})).toEqual({});
  });

  it("output values are all non-negative", () => {
    const out = renormalizeTo100({ Z1: 50, Z2: 50, Z3: -5 });
    for (const v of Object.values(out)) {
      expect(v).toBeGreaterThanOrEqual(0);
    }
    expect(sum(out)).toBe(100);
  });

  it("proportions are preserved (Z2 stays the largest zone in base)", () => {
    const skewed: ZoneTargets = { Z1: 18, Z2: 70, Z3: 7, Z4: 3, Z5: 1 }; // sum=99
    const out = renormalizeTo100(skewed);
    expect(sum(out)).toBe(100);
    expect(out["Z2"]!).toBeGreaterThan(out["Z1"]!);
    expect(out["Z2"]!).toBeGreaterThan(out["Z3"]!);
  });
});

// ---------------------------------------------------------------------------
// rebalanceZoneTargets
// ---------------------------------------------------------------------------

describe("rebalanceZoneTargets", () => {
  it("sum is always 100 after rebalance", () => {
    const out = rebalanceZoneTargets(CEJUELA_BASE, { emphasize: ["Z3", "Z4"] });
    expect(sum(out)).toBe(100);
  });

  it("emphasize increases the combined % of the target zones", () => {
    const before = (CEJUELA_BASE["Z3"] ?? 0) + (CEJUELA_BASE["Z4"] ?? 0);
    const out = rebalanceZoneTargets(CEJUELA_BASE, { emphasize: ["Z3", "Z4"] });
    const after = (out["Z3"] ?? 0) + (out["Z4"] ?? 0);
    expect(after).toBeGreaterThan(before);
  });

  it("deemphasize decreases the combined % of the target zones", () => {
    const before = (CEJUELA_BASE["Z1"] ?? 0) + (CEJUELA_BASE["Z2"] ?? 0);
    const out = rebalanceZoneTargets(CEJUELA_BASE, { deemphasize: ["Z1", "Z2"] });
    const after = (out["Z1"] ?? 0) + (out["Z2"] ?? 0);
    expect(after).toBeLessThan(before);
  });

  it("no values are negative after rebalance", () => {
    const out = rebalanceZoneTargets(CEJUELA_PEAK, {
      deemphasize: ["Z4", "Z5", "Z6", "Z7", "Z8"],
      strength: 1.0,
    });
    for (const v of Object.values(out)) {
      expect(v).toBeGreaterThanOrEqual(0);
    }
    expect(sum(out)).toBe(100);
  });

  it("strength=0 leaves the distribution unchanged", () => {
    const out = rebalanceZoneTargets(CEJUELA_BUILD, {
      emphasize: ["Z5", "Z6"],
      strength: 0,
    });
    // After renormalization the values should be the same (build already sums to 100).
    expect(sum(out)).toBe(100);
    expect(out["Z2"]).toBe(CEJUELA_BUILD["Z2"]);
  });

  it("emphasize and deemphasize can be used together", () => {
    const out = rebalanceZoneTargets(CEJUELA_BUILD, {
      emphasize: ["Z3", "Z4"],
      deemphasize: ["Z5", "Z6", "Z7", "Z8"],
      strength: 0.4,
    });
    expect(sum(out)).toBe(100);
    const emphAfter = (out["Z3"] ?? 0) + (out["Z4"] ?? 0);
    const emphBefore = (CEJUELA_BUILD["Z3"] ?? 0) + (CEJUELA_BUILD["Z4"] ?? 0);
    expect(emphAfter).toBeGreaterThan(emphBefore);
  });

  it("strength is clamped to [0,1] -- values >1 behave as 1", () => {
    const normal = rebalanceZoneTargets(CEJUELA_BASE, { emphasize: ["Z4"], strength: 1.0 });
    const clamped = rebalanceZoneTargets(CEJUELA_BASE, { emphasize: ["Z4"], strength: 5.0 });
    expect(sum(normal)).toBe(100);
    expect(sum(clamped)).toBe(100);
    // clamped should give the same result as strength=1
    expect(clamped["Z4"]).toBe(normal["Z4"]);
  });

  it("does not crash on empty input", () => {
    const out = rebalanceZoneTargets({}, { emphasize: ["Z1"] });
    expect(out).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// intensityScore (exported helper -- tested separately for clarity)
// ---------------------------------------------------------------------------

describe("intensityScore", () => {
  it("base profile (Z1/Z2 heavy) has a lower score than peak (Z4/Z5 heavy)", () => {
    const baseScore = intensityScore(CEJUELA_BASE);
    const peakScore = intensityScore(CEJUELA_PEAK);
    expect(baseScore).toBeLessThan(peakScore);
  });

  it("returns 0 for empty distribution", () => {
    expect(intensityScore({})).toBe(0);
  });

  it("returns 0 for all-zero distribution", () => {
    expect(intensityScore({ Z1: 0, Z2: 0 })).toBe(0);
  });

  it("ignores non-Zn keys silently", () => {
    const t: ZoneTargets = { Z1: 50, Z2: 50, aerobic: 100 };
    const score = intensityScore(t);
    expect(score).toBeGreaterThan(0);
    // Should equal score of pure Z1/Z2 50/50
    expect(score).toBeCloseTo(intensityScore({ Z1: 50, Z2: 50 }), 5);
  });
});

// ---------------------------------------------------------------------------
// invertIntensityArc
// ---------------------------------------------------------------------------

describe("invertIntensityArc", () => {
  const byPhase: PhaseTargets = {
    base: CEJUELA_BASE,
    build: CEJUELA_BUILD,
    peak: CEJUELA_PEAK,
    race: CEJUELA_RACE,
  };

  it("after inversion, base has higher intensityScore than race", () => {
    const inverted = invertIntensityArc(byPhase);
    const baseScore = intensityScore(inverted.base!);
    const raceScore = intensityScore(inverted.race!);
    expect(baseScore).toBeGreaterThan(raceScore);
  });

  it("before inversion, base had LOWER intensityScore than race (sanity check)", () => {
    // Confirms the cejuela profiles actually have the normal arc.
    expect(intensityScore(CEJUELA_BASE)).toBeLessThan(intensityScore(CEJUELA_RACE));
  });

  it("each phase still sums to 100 after inversion", () => {
    const inverted = invertIntensityArc(byPhase);
    for (const phase of ["base", "build", "peak", "race"] as const) {
      expect(sum(inverted[phase]!)).toBe(100);
    }
  });

  it("no zones are lost -- same set of keys in every phase", () => {
    const inverted = invertIntensityArc(byPhase);
    const originalKeys = new Set(Object.keys(CEJUELA_BASE));
    for (const phase of ["base", "build", "peak", "race"] as const) {
      const keys = new Set(Object.keys(inverted[phase]!));
      expect(keys).toEqual(originalKeys);
    }
  });

  it("the intensity arc is strictly non-increasing after inversion", () => {
    const inverted = invertIntensityArc(byPhase);
    const scores = (["base", "build", "peak", "race"] as const).map((p) =>
      intensityScore(inverted[p]!),
    );
    // base >= build >= peak >= race (descending)
    for (let i = 0; i < scores.length - 1; i++) {
      expect(scores[i]!).toBeGreaterThanOrEqual(scores[i + 1]!);
    }
  });

  it("idempotent after first inversion: applying invert again changes nothing", () => {
    // Once the arc is already descending, a second inversion leaves it unchanged.
    const once = invertIntensityArc(byPhase);
    const twice = invertIntensityArc(once);
    expect(intensityScore(twice.base!)).toBeCloseTo(intensityScore(once.base!), 5);
    expect(intensityScore(twice.race!)).toBeCloseTo(intensityScore(once.race!), 5);
  });

  it("single-phase input is returned unchanged", () => {
    const single: PhaseTargets = { base: CEJUELA_BASE };
    const out = invertIntensityArc(single);
    expect(out.base).toEqual(CEJUELA_BASE);
  });

  it("absent phases stay absent from the output", () => {
    const partial: PhaseTargets = { base: CEJUELA_BASE, peak: CEJUELA_PEAK };
    const out = invertIntensityArc(partial);
    expect(out.build).toBeUndefined();
    expect(out.race).toBeUndefined();
    // base and peak should be swapped in intensity
    expect(intensityScore(out.base!)).toBeGreaterThanOrEqual(intensityScore(out.peak!));
  });
});
