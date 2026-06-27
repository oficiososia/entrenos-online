/**
 * workout-matcher.ts
 *
 * Pure utility: given a slot proposal from planWeekStructure(), find
 * workout candidates from a pre-loaded catalog.
 *
 * No I/O. Fully testable in vitest.
 */

import type { SlotProposal, ZoneCode } from "./week-planner";

/** A single row from the catalog query (workouts JOIN workout_blocks) */
export interface CatalogWorkout {
  id: number;
  description: string;
  block_id: number;
  discipline_code: string;
  zone_code: string;
  target_duration_seconds: number | null;
  level_n: number;
  family_id: string | null;        // UUID familia (de workout_blocks.family_id), null si sin familia
  variation_index: number | null;  // Peldaño 1-10 dentro de la familia (de workouts.variation_index)
  /** Raw parsed structure from workouts.structure (JSONB). Null when not yet parsed. */
  structure: unknown | null;
  /** Parser status from workouts.structure_status: 'parsed'|'partial'|'manual'|'unparsed' */
  structure_status: string;
  /** Zone-specific volume in seconds from workout_blocks.zone_volume_seconds. Null if not backfilled. */
  zone_volume_seconds: number | null;
  /** Zone-specific volume in meters from workout_blocks.zone_volume_meters. Null for time-based disciplines. */
  zone_volume_meters: number | null;
}

export interface MatchResult {
  workout: CatalogWorkout;
  score: number; // lower is better
}

/**
 * Zone fallback map — Friel 8-zone system.
 *
 * The catalog now covers all 8 zones (Z1-Z8).
 * Fallbacks allow widening the search when no exact match is found:
 *
 * Physiological groups:
 *   zona_baja  = Z1 + Z2  (recovery, endurance, warm-ups)
 *   zona_media = Z3 + Z4 + Z5 (tempo, sub-threshold, threshold)
 *   zona_alta  = Z6 + Z7 + Z8 (VO2max, anaerobic, neuromuscular)
 *
 * Fallback rules: prefer the neighboring zone within the same physiological group.
 *
 */
const ZONE_FALLBACK: Partial<Record<ZoneCode, ZoneCode[]>> = {
  // zona_baja: Z1 falls back to Z2 (still aerobic), never up to Z3
  Z1: ["Z1", "Z2"],
  // zona_baja: Z2 falls back to Z1 before going to Z3
  Z2: ["Z2", "Z1"],
  // zona_media: Z3 widens to Z4 before anything else
  Z3: ["Z3", "Z4"],
  // zona_media: Z4 can use Z3 or Z5
  Z4: ["Z4", "Z5", "Z3"],
  // zona_media: Z5 (threshold exact) falls to Z4 first
  Z5: ["Z5", "Z4"],
  // zona_alta: Z6 falls to Z7 before going down to Z5
  Z6: ["Z6", "Z7"],
  // zona_alta: Z7 falls to Z6
  Z7: ["Z7", "Z6"],
  // zona_alta: Z8 (neuromuscular) — no good fallback, keep as-is
  Z8: ["Z8"],
};

/**
 * Returns the candidate zones to search for a given primary_zone.
 * Returns [zone, ...fallbacks] using the Friel 8-zone fallback map.
 */
export function resolveCandidateZones(zone: ZoneCode | null): string[] {
  if (!zone) return ["Z3", "Z4", "Z5"];
  const fallbacks = ZONE_FALLBACK[zone];
  if (fallbacks) return fallbacks;
  return [zone];
}

/**
 * Given a slot and a pre-loaded catalog, returns matching workouts
 * sorted by score (ascending = best match).
 *
 * @param slot           SlotProposal from planWeekStructure()
 * @param catalog        Full in-memory catalog (filtered externally by discipline if desired)
 * @param recentIds      Workout IDs used recently (anti-repetition)
 * @param athleteLevelN  Athlete level 1..10 (filter: only blocks at or below this level)
 * @param allowedZones   Zonas permitidas por la metodología activa (opcional; vacío = sin restricción)
 */
export function findCatalogMatches(
  slot: SlotProposal,
  catalog: CatalogWorkout[],
  recentIds: Set<number>,
  athleteLevelN: number,
  allowedZones: Set<string> = new Set(),  // NUEVO — zonas permitidas por metodología
): MatchResult[] {
  if (slot.session_type === "rest" || !slot.primary_zone) return [];

  const physiologicalZones = resolveCandidateZones(slot.primary_zone);
  // Si allowedZones está configurado (zonas con target_pct>0 de la metodología),
  // el fallback fisiológico NO debe abrir a todas las zonas: eso inyecta zonas
  // fuera de target (p.ej. Z6 -> Z7 cuando el target es Z1-Z5). Restringimos el
  // conjunto de candidatas a la intersección con allowedZones.
  //
  // Si la intersección queda vacía (la zona del slot y todos sus vecinos están
  // fuera de target), NO abrimos el abanico fisiológico completo. En su lugar:
  //  - si la zona principal del slot está permitida, se usa solo esa;
  //  - si no, se devuelve vacío y el caller decide (warning/omisión).
  // Así nunca se cuela una zona ajena al soporte de la distribución sembrada.
  let zonesArr: string[];
  if (allowedZones.size > 0) {
    const intersect = physiologicalZones.filter((z) => allowedZones.has(z));
    if (intersect.length > 0) {
      zonesArr = intersect;
    } else if (allowedZones.has(slot.primary_zone)) {
      zonesArr = [slot.primary_zone];
    } else {
      zonesArr = [];
    }
  } else {
    zonesArr = physiologicalZones;
  }
  const candidateZones = new Set(zonesArr);
  if (candidateZones.size === 0) return [];
  const targetDiscipline = slot.discipline;

  // Expected main block duration: session midpoint × 0.65
  // Rationale: a typical session = warmup (~15%) + main block (~65%) + cooldown (~20%).
  // We compare the block's target_duration_seconds against this expected main block
  // duration (not the full session duration) to avoid incorrectly penalising blocks
  // that are correctly sized for the main set.
  const midSec = ((slot.duration_min.min + slot.duration_min.max) / 2) * 60;
  const expectedMainSeconds = midSec * 0.65;

  const results: MatchResult[] = [];

  for (const w of catalog) {
    // Must match discipline (if slot specifies one)
    if (targetDiscipline && w.discipline_code !== targetDiscipline) continue;

    // Must match zone (with fallback)
    if (!candidateZones.has(w.zone_code)) continue;

    // Athlete level filter
    if (w.level_n > athleteLevelN) continue;

    // NOTE: Duration is NOT a hard filter. A block's target_duration_seconds
    // represents the main set duration, NOT the full session duration. Blocks
    // are wrapped in warmup+main+cooldown to fill the slot. Filtering by session
    // duration here would incorrectly exclude most catalog blocks (~97%).

    // Compute score (lower = better)
    let score = 0;

    // Penalty for zone not being exact match
    if (w.zone_code !== slot.primary_zone) score += 10;

    // Penalty for recent use
    if (recentIds.has(w.id)) score += 50;

    // Soft duration penalty: prefer blocks whose duration is close to the expected
    // main block duration. Blocks with null duration get a small fixed penalty (3)
    // and remain fully eligible — they should not be excluded.
    if (w.target_duration_seconds === null) {
      score += 3; // small fixed penalty for unknown duration
    } else {
      const durationDeviation = Math.abs(w.target_duration_seconds - expectedMainSeconds) / expectedMainSeconds;
      score += durationDeviation * 5; // weight 5: comparable to zone-inexact penalty (10)
    }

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
  allowedZones: Set<string> = new Set(),
): CatalogWorkout | null {
  const matches = findCatalogMatches(slot, catalog, recentIds, athleteLevelN, allowedZones);
  return matches[0]?.workout ?? null;
}
