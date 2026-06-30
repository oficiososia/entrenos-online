/**
 * foto-copilot-helpers.ts -- Pure deterministic helpers for the foto copilot.
 *
 * These functions transform zone-target distributions (ZoneTargets) without
 * touching the DB, calling any AI model, or importing server-only modules.
 * They are the foundation consumed by:
 *   - the server action  app/(app)/periodization/[id]/foto-actions.ts
 *   - the agent tool     lib/ai/tools.ts  (shape_foto_distribution)
 *   - the UX preview     components/periodization/planning-copilot-panel.tsx
 *
 * All integer rounding uses the largest-remainder method via allocateByWeights
 * (re-exported from foto-fill.ts) so totals are EXACTLY 100 with no drift.
 */

import { allocateByWeights } from "./foto-fill";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A per-zone percentage distribution. Keys are zone codes ("Z1".."Z8");
 * values are integer percentages. The sum SHOULD be 100 for valid targets
 * (renormalizeTo100 enforces this).
 */
export type ZoneTargets = Record<string, number>;

/**
 * The four meta-phases used by the foto grid. Matches the phase_code values
 * stored in methodology_zone_templates and expected by the copilot tools.
 */
export type MetaPhase = "base" | "build" | "peak" | "race";

/**
 * Zone-target distributions indexed by meta-phase. Partial because a given
 * plan may only cover a subset of phases.
 */
export type PhaseTargets = Partial<Record<MetaPhase, ZoneTargets>>;

// ---------------------------------------------------------------------------
// renormalizeTo100
// ---------------------------------------------------------------------------

/**
 * Scales the values in `t` and rounds them using the largest-remainder method
 * so that the integer results sum to EXACTLY 100.
 *
 * Guarantees:
 *   - Sum of output values === 100 (unless all inputs are 0 -- see below).
 *   - Zero-valued zones remain 0.
 *   - No negative values (negatives are treated as 0).
 *   - Proportions are preserved as closely as possible.
 *
 * Edge case: if all values are 0 (or the map is empty), the input is returned
 * unchanged (returning all-zeros is still valid, just not a useful distribution).
 */
export function renormalizeTo100(t: ZoneTargets): ZoneTargets {
  const keys = Object.keys(t);
  if (keys.length === 0) return t;

  const clipped = keys.map((k) => Math.max(0, t[k] ?? 0));
  const total = clipped.reduce((a, b) => a + b, 0);
  if (total === 0) return { ...t };

  const allocated = allocateByWeights(100, clipped);
  const result: ZoneTargets = {};
  for (let i = 0; i < keys.length; i++) {
    result[keys[i]!] = allocated[i] ?? 0;
  }
  return result;
}

// ---------------------------------------------------------------------------
// rebalanceZoneTargets
// ---------------------------------------------------------------------------

/**
 * Shifts zone emphasis toward `emphasize` zones (and/or away from `deemphasize`
 * zones) by `strength`, then renormalizes to 100.
 *
 * Formula (for each zone `z` before renormalization):
 *
 *   weight_z = pct_z + delta_z
 *
 * where:
 *   delta_z =
 *     + strength * average_pct   if z is in `emphasize`   (boost)
 *     - strength * pct_z         if z is in `deemphasize` (proportional cut)
 *     0                          otherwise
 *
 * Using `average_pct` (= 100 / non-zero-zone-count) as the boost magnitude
 * keeps the adjustment independent of how the current budget is distributed.
 * Using `strength * pct_z` for de-emphasis cuts proportionally so zones
 * that already have very little weight are not driven negative.
 *
 * `strength` is clamped to [0, 1] (default 0.3).
 * Negative weights are floored at 0 before renormalization.
 *
 * Usage examples:
 *   "prioriza umbral"   -> emphasize: ["Z3","Z4"]
 *   "mas volumen base"  -> emphasize: ["Z1","Z2"]
 *   "baja intensidad"   -> deemphasize: ["Z5","Z6","Z7","Z8"]
 */
export function rebalanceZoneTargets(
  t: ZoneTargets,
  opts: {
    emphasize?: string[];
    deemphasize?: string[];
    /** 0..1 -- how strongly to shift. Default 0.3. */
    strength?: number;
  },
): ZoneTargets {
  const { emphasize = [], deemphasize = [], strength = 0.3 } = opts;
  const s = Math.min(1, Math.max(0, strength));

  const keys = Object.keys(t);
  if (keys.length === 0) return t;

  const current: Record<string, number> = {};
  for (const k of keys) {
    current[k] = Math.max(0, t[k] ?? 0);
  }

  // Average over non-zero zones, used as the boost unit.
  const nonZeroCount = keys.filter((k) => (current[k] ?? 0) > 0).length || 1;
  const avgPct = 100 / nonZeroCount;

  const result: ZoneTargets = {};
  for (const k of keys) {
    let w = current[k] ?? 0;
    if (emphasize.includes(k)) {
      w += s * avgPct;
    }
    if (deemphasize.includes(k)) {
      w -= s * w; // proportional cut -- never drives below 0
    }
    result[k] = Math.max(0, w);
  }

  return renormalizeTo100(result);
}

// ---------------------------------------------------------------------------
// intensityScore (internal helper)
// ---------------------------------------------------------------------------

/**
 * Returns a weighted-average zone index for `t` (Z1=1 .. Z8=8), representing
 * the "intensity level" of the distribution. Higher = more high-zone work.
 *
 * Zones not matching the Z1..Z8 pattern are silently ignored.
 * Returns 0 if the distribution is empty or all weights are 0.
 */
export function intensityScore(t: ZoneTargets): number {
  let weightedSum = 0;
  let totalPct = 0;
  for (const [zone, pct] of Object.entries(t)) {
    const match = zone.match(/^Z(\d+)$/);
    if (!match) continue;
    const idx = parseInt(match[1]!, 10);
    weightedSum += idx * Math.max(0, pct);
    totalPct += Math.max(0, pct);
  }
  if (totalPct === 0) return 0;
  return weightedSum / totalPct;
}

// ---------------------------------------------------------------------------
// invertIntensityArc
// ---------------------------------------------------------------------------

/**
 * Inverts the intensity arc across phases -- implements "periodizacion inversa"
 * (Option A from the spec: reweight zones, do NOT reorder mesocycles).
 *
 * Rule (deterministic):
 *   1. Compute intensityScore for each present phase profile.
 *   2. Rank profiles by score ASCENDING (least intense -> most intense).
 *   3. The chronological phase order is fixed: base -> build -> peak -> race
 *      (only present phases are included, in that order).
 *   4. Assign the profiles in DESCENDING score order to the phases in
 *      chronological order: the most intense profile goes to `base`, the
 *      least intense to the last present phase (e.g. `race`).
 *
 * Effect: a plan that normally has base=low-intensity/race=high-intensity
 * becomes base=high-intensity/race=low-intensity. Each phase keeps the
 * SAME total (100) because we are only reassigning existing profiles.
 * No zones are invented; no values are changed, only redistributed.
 *
 * Phases absent from `byPhase` are ignored and absent from the output.
 */
export function invertIntensityArc(byPhase: PhaseTargets): PhaseTargets {
  const PHASE_ORDER: MetaPhase[] = ["base", "build", "peak", "race"];

  // Present phases in chronological order.
  const presentPhases = PHASE_ORDER.filter((p) => byPhase[p] != null);
  if (presentPhases.length <= 1) return { ...byPhase };

  // Score each profile.
  const scored = presentPhases.map((p) => ({
    phase: p,
    profile: byPhase[p]!,
    score: intensityScore(byPhase[p]!),
  }));

  // Sort profiles by score DESCENDING (most intense first).
  const profilesByScoreDesc = [...scored].sort((a, b) => b.score - a.score);

  // Assign profile[i] (most intense first) to presentPhases[i] (chronological).
  const result: PhaseTargets = {};
  for (let i = 0; i < presentPhases.length; i++) {
    result[presentPhases[i]!] = profilesByScoreDesc[i]!.profile;
  }

  return result;
}
