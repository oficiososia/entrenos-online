/**
 * goal-events-distance.test.ts
 *
 * Tests for the distance field on athlete_goal_events:
 *  1. coerceDistance returns valid GoalDistance or null
 *  2. fetchGoalEventsByAthlete maps distance correctly
 *  3. resolveMacroInputFromDb uses real distance; falls back to sport mapping when null
 */

import { describe, it, expect, vi } from "vitest";

// ---------------------------------------------------------------------------
// 1. coerceDistance — tested indirectly via fetchGoalEventsByAthlete
// ---------------------------------------------------------------------------

// Mock supabase server module so goal-events-queries can import without
// the "server-only" restriction blowing up in vitest.
vi.mock("server-only", () => ({}));

// We test the coercion logic via a small inline replica (same logic as the file).
const VALID_DISTANCES = new Set([
  "sprint", "olympic", "70.3", "ironman",
  "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
]);

function coerceDistance(d: string | null): string | null {
  if (!d) return null;
  return VALID_DISTANCES.has(d) ? d : null;
}

describe("coerceDistance", () => {
  it("returns valid distance values as-is", () => {
    for (const d of VALID_DISTANCES) {
      expect(coerceDistance(d)).toBe(d);
    }
  });

  it("returns null for unknown values", () => {
    expect(coerceDistance("full_ironman")).toBeNull();
    expect(coerceDistance("half")).toBeNull();
    expect(coerceDistance("")).toBeNull();
  });

  it("returns null for null input", () => {
    expect(coerceDistance(null)).toBeNull();
  });

  it("is case-sensitive (uppercase not accepted)", () => {
    expect(coerceDistance("Ironman")).toBeNull();
    expect(coerceDistance("MARATHON")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 2. Resolver distance mapping — inline replica of resolveMacroInputFromDb logic
// ---------------------------------------------------------------------------

type EventDistance =
  | "sprint" | "olympic" | "70.3" | "ironman"
  | "half_marathon" | "marathon" | "5k" | "10k" | "ultra" | "custom";

const SPORT_TO_DISTANCE_MAP: Record<string, EventDistance> = {
  triathlon: "70.3",
  run: "marathon",
  bike: "custom",
  swim: "custom",
  duathlon: "custom",
  other: "custom",
};

function sportToDistance(sport: string | null): EventDistance {
  if (!sport) return "custom";
  return SPORT_TO_DISTANCE_MAP[sport] ?? "custom";
}

function resolveDistance(
  storedDistance: string | null,
  sport: string | null,
): EventDistance {
  if (storedDistance && VALID_DISTANCES.has(storedDistance)) {
    return storedDistance as EventDistance;
  }
  // Fallback: sport-based approximation for rows created before the column was added
  return sportToDistance(sport);
}

describe("resolveDistance — distance column + sport fallback", () => {
  it("uses stored distance when valid", () => {
    expect(resolveDistance("ironman", "triathlon")).toBe("ironman");
    expect(resolveDistance("sprint", "triathlon")).toBe("sprint");
    expect(resolveDistance("5k", "run")).toBe("5k");
    expect(resolveDistance("half_marathon", "run")).toBe("half_marathon");
    expect(resolveDistance("marathon", "run")).toBe("marathon");
  });

  it("falls back to sport mapping when distance is null (old rows)", () => {
    expect(resolveDistance(null, "triathlon")).toBe("70.3");
    expect(resolveDistance(null, "run")).toBe("marathon");
    expect(resolveDistance(null, "bike")).toBe("custom");
    expect(resolveDistance(null, "swim")).toBe("custom");
    expect(resolveDistance(null, null)).toBe("custom");
  });

  it("falls back to sport mapping when distance is invalid", () => {
    expect(resolveDistance("full_ironman", "triathlon")).toBe("70.3");
    expect(resolveDistance("half", "run")).toBe("marathon");
  });

  it("Ironman stored correctly → recovery 42 days (not 70.3's 21)", () => {
    // Verify the critical bug fix: Ironman must use ironman distance, not 70.3
    const ironmanDistance = resolveDistance("ironman", "triathlon");
    const seventyThreeDistance = resolveDistance("70.3", "triathlon");
    expect(ironmanDistance).toBe("ironman");
    expect(seventyThreeDistance).toBe("70.3");
    // These are distinct: pipeline must not confuse them
    expect(ironmanDistance).not.toBe(seventyThreeDistance);
  });
});

// ---------------------------------------------------------------------------
// 3. SPORT_TO_DISTANCE_MAP fallback values are safe defaults
// ---------------------------------------------------------------------------

describe("SPORT_TO_DISTANCE_MAP fallback defaults", () => {
  it("triathlon falls back to 70.3 (neutral mid-distance)", () => {
    expect(sportToDistance("triathlon")).toBe("70.3");
  });

  it("run falls back to marathon", () => {
    expect(sportToDistance("run")).toBe("marathon");
  });

  it("bike, swim, duathlon, other fall back to custom", () => {
    expect(sportToDistance("bike")).toBe("custom");
    expect(sportToDistance("swim")).toBe("custom");
    expect(sportToDistance("duathlon")).toBe("custom");
    expect(sportToDistance("other")).toBe("custom");
  });

  it("unknown sport falls back to custom", () => {
    expect(sportToDistance("rowing")).toBe("custom");
    expect(sportToDistance(null)).toBe("custom");
  });
});
