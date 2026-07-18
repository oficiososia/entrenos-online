import { describe, it, expect } from "vitest";

import {
  selectRecentDistinctWorkoutIds,
  type RecentAssignmentIdRow,
} from "./recent-workouts";

/**
 * Tests de la lógica PURA de "Recientes" (Fase 2 de autoría directa,
 * docs/specs/autoria-directa-entrenador/diagnostico.md fricción #5). Sin
 * Supabase — solo la deduplicación/orden a partir de filas
 * `{workout_id, created_at}` ya traídas por
 * lib/periodization/queries.ts:fetchRecentAssignedWorkouts.
 */

function row(workoutId: number | null, createdAt: string): RecentAssignmentIdRow {
  return { workout_id: workoutId, created_at: createdAt };
}

describe("selectRecentDistinctWorkoutIds", () => {
  it("returns [] for an empty input", () => {
    expect(selectRecentDistinctWorkoutIds([])).toEqual([]);
  });

  it("orders by created_at descending (most recent first)", () => {
    const rows = [
      row(1, "2026-07-01T10:00:00Z"),
      row(2, "2026-07-10T10:00:00Z"),
      row(3, "2026-07-05T10:00:00Z"),
    ];
    expect(selectRecentDistinctWorkoutIds(rows)).toEqual([2, 3, 1]);
  });

  it("does not assume the input is pre-sorted", () => {
    // Deliberately out of order — the function must re-sort, not trust the caller's `.order()`.
    const rows = [
      row(1, "2026-07-01T10:00:00Z"),
      row(3, "2026-07-15T10:00:00Z"),
      row(2, "2026-07-08T10:00:00Z"),
    ];
    expect(selectRecentDistinctWorkoutIds(rows)).toEqual([3, 2, 1]);
  });

  it("dedupes repeated workout_id, keeping only its most recent occurrence position", () => {
    const rows = [
      row(7, "2026-07-01T10:00:00Z"),
      row(7, "2026-07-10T10:00:00Z"), // same workout, assigned again more recently
      row(9, "2026-07-05T10:00:00Z"),
    ];
    // 7's most recent assignment (07-10) ranks it before 9 (07-05); 7 appears only once.
    expect(selectRecentDistinctWorkoutIds(rows)).toEqual([7, 9]);
  });

  it("ignores rows with a null workout_id (custom descriptions / full sessions)", () => {
    const rows = [
      row(null, "2026-07-12T10:00:00Z"),
      row(4, "2026-07-11T10:00:00Z"),
      row(null, "2026-07-10T10:00:00Z"),
    ];
    expect(selectRecentDistinctWorkoutIds(rows)).toEqual([4]);
  });

  it("respects the limit even when more distinct ids are available", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((id, idx) =>
      row(id, `2026-07-${String(20 - idx).padStart(2, "0")}T10:00:00Z`),
    );
    expect(selectRecentDistinctWorkoutIds(rows, 3)).toEqual([1, 2, 3]);
  });

  it("defaults the limit to 6", () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      row(i + 1, `2026-07-${String(20 - i).padStart(2, "0")}T10:00:00Z`),
    );
    expect(selectRecentDistinctWorkoutIds(rows)).toHaveLength(6);
  });

  it("returns [] when every row has a null workout_id", () => {
    const rows = [row(null, "2026-07-01T10:00:00Z"), row(null, "2026-07-02T10:00:00Z")];
    expect(selectRecentDistinctWorkoutIds(rows)).toEqual([]);
  });
});
