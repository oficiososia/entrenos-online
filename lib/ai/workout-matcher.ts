/**
 * workout-matcher.ts
 *
 * Pure utility: given a slot proposal from planWeekStructure(), find
 * workout candidates from a pre-loaded catalog.
 *
 * No I/O. Fully testable in vitest.
 */

import type { SlotProposal, ZoneCode, DisciplineCode } from "./week-planner";

/** A single row from the catalog query (workouts JOIN workout_blocks) */
export interface CatalogWorkout {
  id: number;
  description: string;
  block_id: number;
  discipline_code: string;
  zone_code: string;
  target_duration_seconds: number | null;
  level_n: number;
}

export interface MatchResult {
  workout: CatalogWorkout;
  score: number; // lower is better
}

/**
 * Zone fallback map — because the catalog only has Z3-Z8.
 * When a slot asks for Z1 or Z2, we fall back to the closest available zone.
 * Also used to widen searches: for endurance/recovery slots without catalog entries.
 */
const ZONE_FALLBACK: Partial<Record<ZoneCode, ZoneCode[]>> = {
  Z1: ["Z3"],
  Z2: ["Z3"],
  Z3: ["Z3", "Z4"],
  Z4: ["Z4", "Z3", "Z5"],
  Z5: ["Z5", "Z4", "Z6"],
};

/**
 * Returns the candidate zones to search for a given primary_zone.
 * If the zone is already in the catalog, returns [zone, ...fallbacks].
 */
export function resolveCandidateZones(zone: ZoneCode | null): string[] {
  if (!zone) return ["Z3", "Z4", "Z5"];
  const fallbacks = ZONE_FALLBACK[zone];
  if (fallbacks) return fallbacks;
  return [zone]; // Z6, Z7, Z8 — use as-is
}

/**
 * Given a slot and a pre-loaded catalog, returns matching workouts
 * sorted by score (ascending = best match).
 *
 * @param slot           SlotProposal from planWeekStructure()
 * @param catalog        Full in-memory catalog (filtered externally by discipline if desired)
 * @param recentIds      Workout IDs used recently (anti-repetition)
 * @param athleteLevelN  Athlete level 1..10 (filter: only blocks at or below this level)
 */
export function findCatalogMatches(
  slot: SlotProposal,
  catalog: CatalogWorkout[],
  recentIds: Set<number>,
  athleteLevelN: number,
): MatchResult[] {
  if (slot.session_type === "rest" || !slot.primary_zone) return [];

  const candidateZones = new Set(resolveCandidateZones(slot.primary_zone));
  const targetDiscipline = slot.discipline;

  // Duration range with ±10% margin
  const durationMinSec = slot.duration_min.min * 60 * 0.9;
  const durationMaxSec = slot.duration_min.max * 60 * 1.1;

  const results: MatchResult[] = [];

  for (const w of catalog) {
    // Must match discipline (if slot specifies one)
    if (targetDiscipline && w.discipline_code !== targetDiscipline) continue;

    // Must match zone (with fallback)
    if (!candidateZones.has(w.zone_code)) continue;

    // Athlete level filter
    if (w.level_n > athleteLevelN) continue;

    // Duration filter (skip if block has no duration)
    if (w.target_duration_seconds === null) continue;
    if (w.target_duration_seconds < durationMinSec) continue;
    if (w.target_duration_seconds > durationMaxSec) continue;

    // Compute score (lower = better)
    let score = 0;

    // Penalty for zone not being exact match
    if (w.zone_code !== slot.primary_zone) score += 10;

    // Penalty for recent use
    if (recentIds.has(w.id)) score += 50;

    // Penalty for duration deviation from midpoint
    const midSec = ((slot.duration_min.min + slot.duration_min.max) / 2) * 60;
    const durationDeviation = Math.abs(w.target_duration_seconds - midSec) / midSec;
    score += durationDeviation * 5;

    // Small bonus for level being closer to athlete level
    const levelDiff = Math.abs(w.level_n - athleteLevelN);
    score += levelDiff * 0.5;

    results.push({ workout: w, score });
  }

  return results.sort((a, b) => a.score - b.score);
}

/**
 * Returns the best matching workout (or null if none found).
 */
export function bestMatch(
  slot: SlotProposal,
  catalog: CatalogWorkout[],
  recentIds: Set<number>,
  athleteLevelN: number,
): CatalogWorkout | null {
  const matches = findCatalogMatches(slot, catalog, recentIds, athleteLevelN);
  return matches[0]?.workout ?? null;
}
