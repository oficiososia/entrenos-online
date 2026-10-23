/**
 * peldano-selection.ts — Deterministic peldaño (workout variation) selection engine.
 *
 * This module is a PURE, side-effect-free helper that selects which rung of
 * the progression ladder the micro-pipeline should schedule for a given session.
 * It is NOT wired into the live LLM path yet — that wiring is a later step (P3).
 *
 * Exports:
 *   - Continuity            (type)
 *   - SelectionCriteria     (interface)
 *   - PeldanoCandidate      (interface)
 *   - deriveContinuity      (pure function)
 *   - selectPeldano         (pure function)
 */

import { summarizeWorkload } from "@/lib/workouts/progression"
import type { WorkoutStructure } from "@/lib/workouts/structure"

// ---------------------------------------------------------------------------
// Shared contract types (must match agent A's vocabulary exactly)
// ---------------------------------------------------------------------------

export type Continuity = "fragmentado" | "mixto" | "continuo"

export interface SelectionCriteria {
  /** Athlete's numeric level (e.g. 3 for N3). */
  levelN: number
  /** Target training-continuity type for this session. */
  continuityTarget: Continuity
  /** Target zone volume in seconds (time-based disciplines). Null if not applicable. */
  targetZoneVolumeSeconds: number | null
  /** Target zone volume in meters (distance-based / swim). Null if not applicable. */
  targetZoneVolumeMeters: number | null
  /** If true: keep continuityTarget but prefer a LOWER volume-in-zone rung (deload week). */
  deloadVolumeTier: boolean
  /**
   * variation_index of the last assigned peldaño for this (discipline, zone, objective)
   * family. Used to implement the stateful climb: prefer the rung just above.
   * Null on first assignment.
   */
  previousVariationIndex: number | null
}

/**
 * Minimum shape a candidate must expose for selectPeldano.
 * The micro-pipeline enrichment adds these fields; upstream code may supply more.
 */
export interface PeldanoCandidate {
  workout_id: number
  block_id: number
  variation_index: number
  level_n: number
  zone_volume_seconds: number | null
  zone_volume_meters: number | null
  /** Raw parsed structure (JSON from DB). Null/undefined if not parsed. */
  structure: unknown | null
  /** 'ok' | 'error' | 'missing' | … from the parser pipeline. Null if unknown. */
  structure_status: string | null
}

// ---------------------------------------------------------------------------
// deriveContinuity
// ---------------------------------------------------------------------------

/**
 * Derives the continuity type of a peldaño from its structure.
 *
 * Uses `summarizeWorkload` to expand repeats and count effective work intervals:
 *   >= 4  → 'fragmentado'  (many short intervals)
 *   2-3   → 'mixto'
 *   <= 1  → 'continuo'     (one long sustained effort)
 *   null  → structure missing or unparseable
 */
export function deriveContinuity(structure: unknown): Continuity | null {
  if (!structure || typeof structure !== "object") return null

  // Attempt to use summarizeWorkload. If the structure doesn't conform to
  // WorkoutStructure (missing `steps`), catch gracefully and return null.
  try {
    const s = structure as WorkoutStructure
    if (!Array.isArray(s.steps)) return null

    const { total_reps } = summarizeWorkload(s)

    if (total_reps >= 4) return "fragmentado"
    if (total_reps >= 2) return "mixto"
    return "continuo"
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Absolute difference, treating null as Infinity (no data = worst match). */
function volumeDelta(
  candidate: PeldanoCandidate,
  criteria: SelectionCriteria,
): number {
  // Prefer seconds-based comparison when criteria provides it.
  if (criteria.targetZoneVolumeSeconds !== null && candidate.zone_volume_seconds !== null) {
    return Math.abs(candidate.zone_volume_seconds - criteria.targetZoneVolumeSeconds)
  }
  if (criteria.targetZoneVolumeMeters !== null && candidate.zone_volume_meters !== null) {
    return Math.abs(candidate.zone_volume_meters - criteria.targetZoneVolumeMeters)
  }
  // One side has data but not the other — treat as imperfect but not infinite.
  // Candidates without any zone volume data are ranked last among equal-continuity.
  return Infinity
}

// ---------------------------------------------------------------------------
// selectPeldano
// ---------------------------------------------------------------------------

/**
 * Selects the best peldaño from an enriched candidate list.
 *
 * Precondition: `candidates` are already filtered to the right
 * (discipline, zone, objective) family by upstream code.
 *
 * Selection priority (high to low):
 *   1. Exact athlete level (criteria.levelN); fallback: closest level.
 *   2. Among same-level, match continuityTarget from deriveContinuity.
 *   3. Among continuity-matched, minimise |zone_volume – target| (volume matching).
 *   4. STATEFUL CLIMB: if previousVariationIndex is set, prefer variation_index
 *      just above it among otherwise equal candidates.
 *   5. DELOAD: keep continuityTarget unchanged but prefer the LOWER volume rung
 *      among volume-matched candidates.
 *   6. UNPARSED FALLBACK: if NO candidate has a non-null continuity, fall back
 *      to ordering by variation_index and pick previousVariationIndex+1 (or
 *      the lowest rung when no previous index).
 *
 * Returns null only when `candidates` is empty.
 */
export function selectPeldano(
  candidates: PeldanoCandidate[],
  criteria: SelectionCriteria,
): { workout_id: number; variation_index: number } | null {
  if (candidates.length === 0) return null

  // ── 1. Level selection ─────────────────────────────────────────────────────
  const exactLevel = candidates.filter((c) => c.level_n === criteria.levelN)

  let levelPool: PeldanoCandidate[]
  if (exactLevel.length > 0) {
    levelPool = exactLevel
  } else {
    // Find the closest level distance, then collect all at that distance.
    const minDist = Math.min(...candidates.map((c) => Math.abs(c.level_n - criteria.levelN)))
    levelPool = candidates.filter((c) => Math.abs(c.level_n - criteria.levelN) === minDist)
  }

  // ── 6. Unparsed fallback check ─────────────────────────────────────────────
  // If every candidate in the level pool has null continuity, skip to fallback.
  const allUnparsed = levelPool.every((c) => deriveContinuity(c.structure) === null)

  if (allUnparsed) {
    return unparsedFallback(levelPool, criteria)
  }

  // ── 2. Continuity filter ───────────────────────────────────────────────────
  const continuityMatched = levelPool.filter(
    (c) => deriveContinuity(c.structure) === criteria.continuityTarget,
  )

  // If none match continuity, relax to the full level pool (best-effort).
  const continuityPool = continuityMatched.length > 0 ? continuityMatched : levelPool

  // ── 3 + 4 + 5. Volume matching + stateful climb + deload ──────────────────
  return pickByVolume(continuityPool, criteria)
}

// ---------------------------------------------------------------------------
// Volume picking (steps 3-5)
// ---------------------------------------------------------------------------

function pickByVolume(
  pool: PeldanoCandidate[],
  criteria: SelectionCriteria,
): { workout_id: number; variation_index: number } {
  // Sort by volume distance (ascending = best first).
  const sorted = [...pool].sort((a, b) => {
    const da = volumeDelta(a, criteria)
    const db = volumeDelta(b, criteria)
    if (da !== db) return da - db
    // Tiebreak: variation_index ascending (lower rung first, we'll climb next)
    return a.variation_index - b.variation_index
  })

  const prev = criteria.previousVariationIndex

  // Deload: among candidates sorted by volume, prefer LOWER volume rung.
  // "Lower volume rung" = candidate whose volume is <= target (below target),
  // or if all are above target, pick the one with smallest zone volume.
  if (criteria.deloadVolumeTier) {
    return pickDeload(sorted, criteria)
  }

  // Stateful climb: if previousVariationIndex is set, prefer the next rung up.
  if (prev !== null) {
    // First look for the rung strictly above previous.
    const nextRung = sorted.find((c) => c.variation_index > prev)
    if (nextRung) return pick(nextRung)

    // No higher rung available → wrap to the highest rung we have.
    const highest = [...sorted].sort((a, b) => b.variation_index - a.variation_index)[0]
    return pick(highest)
  }

  // Default: best volume match (first in sorted list).
  return pick(sorted[0])
}

function pickDeload(
  sorted: PeldanoCandidate[],
  criteria: SelectionCriteria,
): { workout_id: number; variation_index: number } {
  // ── Degenerate-catalog guard ("se desploma al 1 en vez de bajar UNO") ─────
  // In production every peldaño inside a (family_id, level_id) rung shares the
  // EXACT same zone_volume_seconds/meters — measured: 1.402 consecutive pairs,
  // 0 differ (lib/periodization/assign-catalog-workouts.ts:347-374, which
  // documents this exact degeneracy and is why Motor A does NOT reuse
  // selectPeldano for its own ladder). When every candidate ties on volume (or
  // none has volume data at all) the ranking below is meaningless — everything
  // scores as "equally close to target" — and falling through used to resolve
  // to the LOWEST variation_index in the whole pool (via the tiebreak in the
  // sort that built `sorted`) instead of stepping down ONE rung. Mirror
  // the old index deload rule of the catalog engine instead: go exactly one rung
  // below previousVariationIndex, clamped at the floor (1).
  if (!hasVolumeSignal(sorted, criteria)) {
    return pickDeloadStepDown(sorted, criteria.previousVariationIndex)
  }

  // Deload: keep continuityTarget but prefer LOWER volume-in-zone rung.
  // Strategy: among volume-sorted candidates, pick the one whose zone volume is
  // below the target (or smallest absolute if all are above).

  const useSeconds =
    criteria.targetZoneVolumeSeconds !== null &&
    sorted.some((c) => c.zone_volume_seconds !== null)

  const belowTarget = useSeconds
    ? sorted.filter(
        (c) =>
          c.zone_volume_seconds !== null &&
          c.zone_volume_seconds <= (criteria.targetZoneVolumeSeconds ?? Infinity),
      )
    : sorted.filter(
        (c) =>
          c.zone_volume_meters !== null &&
          c.zone_volume_meters <= (criteria.targetZoneVolumeMeters ?? Infinity),
      )

  if (belowTarget.length > 0) {
    // Among below-target, pick the highest one (closest to target from below).
    const best = belowTarget.sort((a, b) => {
      const va = useSeconds ? (a.zone_volume_seconds ?? 0) : (a.zone_volume_meters ?? 0)
      const vb = useSeconds ? (b.zone_volume_seconds ?? 0) : (b.zone_volume_meters ?? 0)
      return vb - va // descending = closest to target from below
    })[0]
    return pick(best)
  }

  // All candidates are above target — pick the one with the smallest absolute volume
  // (i.e. closest to target from above = first in the volume-delta ascending sort).
  return pick(sorted[0])
}

/**
 * True when at least two candidates score differently against the target
 * volume — i.e. the ranking in pickDeload actually discriminates between
 * rungs. False when every candidate ties: identical real zone_volume_*
 * (production reality, see pickDeload's comment) or no volume data anywhere
 * (volumeDelta === Infinity for all).
 */
function hasVolumeSignal(sorted: PeldanoCandidate[], criteria: SelectionCriteria): boolean {
  if (sorted.length <= 1) return false
  const first = volumeDelta(sorted[0], criteria)
  return sorted.some((c) => volumeDelta(c, criteria) !== first)
}

/**
 * Deload step-down for the degenerate case where volume can't discriminate
 * between rungs (see pickDeload). Same spirit as the old index deload branch
 * of the catalog engine (retired 23-oct-2026; today siguiente-peldano.ts): go exactly one rung
 * below previousVariationIndex, clamped at the floor (1) — never collapse to
 * the bottom of the whole family. No previous rung (family debuts on a
 * deload week) → start at the bottom, same as a normal first assignment.
 */
function pickDeloadStepDown(
  sorted: PeldanoCandidate[],
  previousVariationIndex: number | null,
): { workout_id: number; variation_index: number } {
  const byIndexAsc = [...sorted].sort((a, b) => a.variation_index - b.variation_index)

  if (previousVariationIndex === null) {
    return pick(byIndexAsc[0])
  }

  const target = Math.max(1, previousVariationIndex - 1)

  const exact = byIndexAsc.find((c) => c.variation_index === target)
  if (exact) return pick(exact)

  // Sparse ladder: the highest rung still strictly below target keeps this a
  // real step down; if there isn't one, fall to the lowest rung available.
  // Never climb during a deload.
  const below = [...byIndexAsc].reverse().find((c) => c.variation_index < target)
  return pick(below ?? byIndexAsc[0])
}

function unparsedFallback(
  pool: PeldanoCandidate[],
  criteria: SelectionCriteria,
): { workout_id: number; variation_index: number } {
  const sorted = [...pool].sort((a, b) => a.variation_index - b.variation_index)
  const prev = criteria.previousVariationIndex

  // Deload week: do NOT advance the rung. Maintain previousVariationIndex if it
  // exists among the candidates, otherwise pick the lowest available rung.
  if (criteria.deloadVolumeTier) {
    if (prev !== null) {
      const same = sorted.find((c) => c.variation_index === prev)
      if (same) return pick(same)
      // previousVariationIndex not present — pick the rung just below it, or the lowest.
      const below = [...sorted].reverse().find((c) => c.variation_index < prev)
      if (below) return pick(below)
    }
    return pick(sorted[0])
  }

  // Normal (non-deload): stateful climb — prefer the rung strictly above previous.
  if (prev !== null) {
    const nextRung = sorted.find((c) => c.variation_index > prev)
    if (nextRung) return pick(nextRung)
  }

  // No previous or no higher rung → pick the lowest.
  return pick(sorted[0])
}

function pick(c: PeldanoCandidate): { workout_id: number; variation_index: number } {
  return { workout_id: c.workout_id, variation_index: c.variation_index }
}
