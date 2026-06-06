import { describe, it, expect } from "vitest";
import {
  findCatalogMatches,
  bestMatch,
  resolveCandidateZones,
  type CatalogWorkout,
} from "@/lib/ai/workout-matcher";
import type { SlotProposal } from "@/lib/ai/week-planner";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSlot(overrides: Partial<SlotProposal> = {}): SlotProposal {
  return {
    day_of_week: 2,
    session_type: "threshold",
    primary_zone: "Z4",
    duration_min: { min: 60, max: 75 },
    estimated_tss: 80,
    discipline: "carrera",
    rationale: "Test slot",
    ...overrides,
  };
}

function makeWorkout(overrides: Partial<CatalogWorkout> = {}): CatalogWorkout {
  return {
    id: 1,
    description: "Test workout",
    block_id: 1,
    discipline_code: "carrera",
    zone_code: "Z4",
    target_duration_seconds: 4200, // 70 min
    level_n: 5,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// resolveCandidateZones
// ---------------------------------------------------------------------------

describe("resolveCandidateZones — Friel 8z", () => {
  it("Z1 (recovery) stays in zona_baja: returns Z1 and Z2 as fallback", () => {
    const result = resolveCandidateZones("Z1");
    expect(result).toContain("Z1");
    expect(result).toContain("Z2");
    // Must NOT include Z3+ — warmups never go to tempo
    expect(result).not.toContain("Z3");
  });

  it("Z2 (endurance) stays in zona_baja: returns Z2 and Z1 as fallback", () => {
    const result = resolveCandidateZones("Z2");
    expect(result).toContain("Z2");
    expect(result).toContain("Z1");
    expect(result).not.toContain("Z3");
  });

  it("returns Z3 and fallback Z4 for Z3 (tempo) slot", () => {
    const result = resolveCandidateZones("Z3");
    expect(result).toContain("Z3");
  });

  it("returns Z4 for Z4 (sub-threshold) slot", () => {
    const result = resolveCandidateZones("Z4");
    expect(result).toContain("Z4");
  });

  it("returns Z5 for Z5 (threshold exact) slot", () => {
    const result = resolveCandidateZones("Z5");
    expect(result).toContain("Z5");
  });

  it("Z6 (VO2max) returns Z6 with Z7 as fallback", () => {
    const result = resolveCandidateZones("Z6");
    expect(result).toContain("Z6");
    expect(result[0]).toBe("Z6"); // Z6 first
  });

  it("returns Z8 as primary (neuromuscular)", () => {
    const result = resolveCandidateZones("Z8");
    expect(result).toContain("Z8");
  });

  it("handles null zone — returns reasonable fallback array", () => {
    const result = resolveCandidateZones(null);
    expect(result.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// findCatalogMatches — basic filtering
// ---------------------------------------------------------------------------

describe("findCatalogMatches", () => {
  it("returns empty array for rest slot", () => {
    const slot = makeSlot({ session_type: "rest", primary_zone: null });
    const catalog = [makeWorkout()];
    expect(findCatalogMatches(slot, catalog, new Set(), 5)).toHaveLength(0);
  });

  it("returns empty array when catalog is empty", () => {
    const slot = makeSlot();
    expect(findCatalogMatches(slot, [], new Set(), 5)).toHaveLength(0);
  });

  it("filters by discipline", () => {
    const slot = makeSlot({ discipline: "ciclismo" });
    const catalog = [
      makeWorkout({ id: 1, discipline_code: "carrera" }),
      makeWorkout({ id: 2, discipline_code: "ciclismo" }),
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
    expect(matches[0].workout.id).toBe(2);
  });

  it("accepts matching discipline and zone", () => {
    const slot = makeSlot();
    const catalog = [makeWorkout()];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("filters out workouts with wrong zone and no fallback", () => {
    const slot = makeSlot({ primary_zone: "Z8" }); // Z8 has no fallback
    const catalog = [makeWorkout({ zone_code: "Z4" })]; // Z4 ≠ Z8
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(0);
  });

  it("Z2 endurance slot matches Z2 catalog workouts directly", () => {
    const slot = makeSlot({ primary_zone: "Z2", session_type: "endurance" });
    const catalog = [makeWorkout({ zone_code: "Z2" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("Z2 endurance slot falls back to Z1 (not Z3 — stays in zona_baja)", () => {
    const slot = makeSlot({ primary_zone: "Z2", session_type: "endurance" });
    const catalog = [makeWorkout({ zone_code: "Z1" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("Z2 endurance slot does NOT match Z3 (calentamiento en Z3 prohibido)", () => {
    const slot = makeSlot({ primary_zone: "Z2", session_type: "endurance" });
    const catalog = [makeWorkout({ zone_code: "Z3" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(0);
  });

  it("Z1 recovery slot matches Z1 catalog workouts directly", () => {
    const slot = makeSlot({ primary_zone: "Z1", session_type: "recovery" });
    const catalog = [makeWorkout({ zone_code: "Z1" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("Z1 recovery slot falls back to Z2 (not Z3 — stays in zona_baja)", () => {
    const slot = makeSlot({ primary_zone: "Z1", session_type: "recovery" });
    const catalog = [makeWorkout({ zone_code: "Z2" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("filters by athlete level (block level must be <= athlete level)", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1, level_n: 3 }), // below athlete level 5 → ok
      makeWorkout({ id: 2, level_n: 7 }), // above athlete level 5 → filtered
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches.map((m) => m.workout.id)).toEqual([1]);
  });

  it("filters by duration range (with ±10% margin)", () => {
    const slot = makeSlot({ duration_min: { min: 60, max: 75 } }); // 54-82.5 min range
    const catalog = [
      makeWorkout({ id: 1, target_duration_seconds: 3300 }), // 55 min → ok (≥54)
      makeWorkout({ id: 2, target_duration_seconds: 5000 }), // 83.3 min → out (>82.5)
      makeWorkout({ id: 3, target_duration_seconds: 3000 }), // 50 min → out (<54)
      makeWorkout({ id: 4, target_duration_seconds: 4200 }), // 70 min → ok
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    const ids = matches.map((m) => m.workout.id).sort();
    expect(ids).toEqual([1, 4]);
  });

  it("filters out workouts with null duration", () => {
    const slot = makeSlot();
    const catalog = [makeWorkout({ target_duration_seconds: null })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(0);
  });

  // ---------------------------------------------------------------------------
  // Scoring
  // ---------------------------------------------------------------------------

  it("penalizes recent workouts (higher score)", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1 }),
      makeWorkout({ id: 2 }),
    ];
    const recentIds = new Set([1]);
    const matches = findCatalogMatches(slot, catalog, recentIds, 5);

    expect(matches).toHaveLength(2);
    // workout 2 (not recent) should score lower
    const score1 = matches.find((m) => m.workout.id === 1)!.score;
    const score2 = matches.find((m) => m.workout.id === 2)!.score;
    expect(score2).toBeLessThan(score1);
  });

  it("penalizes non-exact zone match", () => {
    const slot = makeSlot({ primary_zone: "Z4" });
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z4" }), // exact
      makeWorkout({ id: 2, zone_code: "Z3" }), // fallback zone
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    const exact = matches.find((m) => m.workout.id === 1)!;
    const fallback = matches.find((m) => m.workout.id === 2)!;
    expect(exact.score).toBeLessThan(fallback.score);
  });

  it("returns results sorted by score ascending", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 10, zone_code: "Z3" }), // fallback zone, higher score
      makeWorkout({ id: 20, zone_code: "Z4" }), // exact zone, lower score
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches[0].workout.id).toBe(20); // exact zone first
  });
});

// ---------------------------------------------------------------------------
// bestMatch
// ---------------------------------------------------------------------------

describe("bestMatch", () => {
  it("returns null for rest slot", () => {
    const slot = makeSlot({ session_type: "rest", primary_zone: null });
    expect(bestMatch(slot, [makeWorkout()], new Set(), 5)).toBeNull();
  });

  it("returns null when no catalog entries match", () => {
    const slot = makeSlot({ discipline: "natacion" });
    const catalog = [makeWorkout({ discipline_code: "carrera" })];
    expect(bestMatch(slot, catalog, new Set(), 5)).toBeNull();
  });

  it("returns the best scoring workout", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z3" }), // fallback
      makeWorkout({ id: 2, zone_code: "Z4" }), // exact
    ];
    const result = bestMatch(slot, catalog, new Set(), 5);
    expect(result?.id).toBe(2);
  });

  it("avoids recently used workout when better option exists", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z4" }), // exact but recent
      makeWorkout({ id: 2, zone_code: "Z4" }), // exact and not recent
    ];
    const recentIds = new Set([1]);
    const result = bestMatch(slot, catalog, recentIds, 5);
    expect(result?.id).toBe(2);
  });
});
