import { describe, it, expect } from "vitest";

import {
  asWorkoutSource,
  badgeForSource,
  resolveLineages,
  hasVersionLineage,
  type LineageInput,
} from "@/lib/library/version-lineage";

describe("asWorkoutSource", () => {
  it("acepta los 3 orígenes conocidos", () => {
    expect(asWorkoutSource("coach")).toBe("coach");
    expect(asWorkoutSource("llm_variation")).toBe("llm_variation");
    expect(asWorkoutSource("voice")).toBe("voice");
  });

  it("devuelve null para null/desconocido", () => {
    expect(asWorkoutSource(null)).toBeNull();
    expect(asWorkoutSource(undefined)).toBeNull();
    expect(asWorkoutSource("otro")).toBeNull();
  });
});

describe("badgeForSource", () => {
  it("mapea coach → Coach", () => {
    expect(badgeForSource("coach")?.label).toBe("Coach");
  });
  it("mapea llm_variation → IA", () => {
    expect(badgeForSource("llm_variation")?.label).toBe("IA");
  });
  it("mapea voice → Voz", () => {
    expect(badgeForSource("voice")?.label).toBe("Voz");
  });
  it("base/catálogo (null) → sin badge", () => {
    expect(badgeForSource(null)).toBeNull();
    expect(badgeForSource("histórico")).toBeNull();
  });
});

describe("resolveLineages", () => {
  it("resuelve el variation_index del padre vía parent_workout_id", () => {
    const workouts: LineageInput[] = [
      { id: 10, variation_index: 1, parent_workout_id: null, source: null },
      { id: 11, variation_index: 2, parent_workout_id: 10, source: "llm_variation" },
      { id: 12, variation_index: 3, parent_workout_id: 11, source: "voice" },
    ];
    const map = resolveLineages(workouts);

    expect(map.get(10)).toEqual({
      badge: null,
      parentVariationIndex: null,
      parentWorkoutId: null,
    });
    expect(map.get(11)?.parentVariationIndex).toBe(1);
    expect(map.get(11)?.badge?.label).toBe("IA");
    expect(map.get(12)?.parentVariationIndex).toBe(2);
    expect(map.get(12)?.badge?.label).toBe("Voz");
  });

  it("padre inexistente → parentVariationIndex null pero conserva el id", () => {
    const workouts: LineageInput[] = [
      { id: 20, variation_index: 1, parent_workout_id: 999, source: "coach" },
    ];
    const map = resolveLineages(workouts);
    expect(map.get(20)?.parentVariationIndex).toBeNull();
    expect(map.get(20)?.parentWorkoutId).toBe(999);
    expect(map.get(20)?.badge?.label).toBe("Coach");
  });
});

describe("hasVersionLineage", () => {
  it("false cuando todo es base/catálogo", () => {
    const workouts: LineageInput[] = [
      { id: 1, variation_index: 1, parent_workout_id: null, source: null },
      { id: 2, variation_index: 2, parent_workout_id: null, source: null },
    ];
    expect(hasVersionLineage(workouts)).toBe(false);
  });

  it("true cuando hay source no nulo", () => {
    const workouts: LineageInput[] = [
      { id: 1, variation_index: 1, parent_workout_id: null, source: "llm_variation" },
    ];
    expect(hasVersionLineage(workouts)).toBe(true);
  });

  it("true cuando hay parent_workout_id", () => {
    const workouts: LineageInput[] = [
      { id: 1, variation_index: 1, parent_workout_id: null, source: null },
      { id: 2, variation_index: 2, parent_workout_id: 1, source: null },
    ];
    expect(hasVersionLineage(workouts)).toBe(true);
  });

  it("false para lista vacía", () => {
    expect(hasVersionLineage([])).toBe(false);
  });
});
