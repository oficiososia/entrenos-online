/**
 * target-tss.ts — Pure helpers for the PLANNED TSS dimension of the foto.
 *
 * The foto's "TSS PLANEADO" row reads `microcycles.target_tss` directly
 * (lib/periodization/fetch-foto-core.ts). This module owns the deterministic
 * computation of that value from the methodology's per-phase TSS range
 * (methodology_phase_guidance.tss_weekly_min/max), modulated by the microcycle
 * type (recovery/deload weeks carry less load).
 *
 * Pure (no DB, no IA, no server-only) so it can be unit-tested directly and
 * reused by the seeder in foto-fill-core.ts. The DB read + persistence live in
 * the seeder; the math lives here.
 */

import { motorPhaseFromTrainingPhaseCode } from "./phase-map";

/**
 * Per-week load factor by microcycle type — the SAME factors the hours/volume
 * engine uses (seed-plan-volume-core.ts). A deload/recovery week carries a
 * fraction of the phase's reference TSS; an impact week a bit more. Unknown or
 * null types fall back to 1.0 (no modulation).
 *
 *   AJUSTE  0.8  · adjust week (slight unload)
 *   CARGA   1.0  · load week (reference)
 *   IMPACTO 1.1  · impact/overload week
 *   REC     0.5  · recovery week
 *   RECU    0.4  · deep recovery week
 */
export const MICROCYCLE_TYPE_FACTORS: Record<string, number> = {
  AJUSTE: 0.8,
  CARGA: 1.0,
  IMPACTO: 1.1,
  REC: 0.5,
  RECU: 0.4,
};

/**
 * Resolves the load factor for a microcycle type. Null/unknown → 1.0 (no
 * modulation), so a plan without typed weeks still gets the phase midpoint.
 */
export function microcycleTypeFactor(microcycleType: string | null | undefined): number {
  if (microcycleType == null) return 1;
  const f = MICROCYCLE_TYPE_FACTORS[microcycleType];
  return f != null && Number.isFinite(f) && f > 0 ? f : 1;
}

/**
 * Computes the planned weekly TSS for a microcycle: the midpoint of the
 * methodology+phase range [min, max], scaled by the microcycle type factor and
 * rounded to an integer.
 *
 * Returns `null` (do not write) when the range is missing or invalid, so the
 * caller can leave an existing value untouched instead of clobbering it.
 *
 *   target_tss = round( (min + max) / 2 × typeFactor )
 */
export function computeTargetTss(
  tssWeeklyMin: number | null | undefined,
  tssWeeklyMax: number | null | undefined,
  microcycleType: string | null | undefined,
): number | null {
  const min = typeof tssWeeklyMin === "number" && Number.isFinite(tssWeeklyMin) ? tssWeeklyMin : null;
  const max = typeof tssWeeklyMax === "number" && Number.isFinite(tssWeeklyMax) ? tssWeeklyMax : null;
  if (min == null && max == null) return null;
  // Tolerate one bound missing: fall back to the present one as the midpoint.
  const lo = min ?? max!;
  const hi = max ?? min!;
  if (lo < 0 || hi < 0) return null;
  const midpoint = (lo + hi) / 2;
  const factor = microcycleTypeFactor(microcycleType);
  const value = Math.round(midpoint * factor);
  return value > 0 ? value : null;
}

/**
 * Candidate phase_code keys to look up in methodology_phase_guidance for a given
 * training_phases.code, most specific first.
 *
 * The guidance table is seeded with BOTH vocabularies: the Spanish training
 * phase codes (base/especifico/pico/descarga/mantenimiento/transicion) AND the
 * legacy motor codes (base/build/peak/race). training_phases.code is Spanish, so
 * we try it verbatim first (it has TSS seeded), then fall back to the mapped
 * motor phase for any methodology that only carries the legacy rows.
 *
 *   base        → ["base", "base"]
 *   especifico  → ["especifico", "build"]
 *   pico        → ["pico", "peak"]
 *   descarga    → ["descarga", "taper"]
 *   transicion  → ["transicion", "recovery"]
 *   mantenimiento → ["mantenimiento", "base"]
 */
export function tssGuidancePhaseCandidates(
  trainingPhaseCode: string | null | undefined,
): string[] {
  const out: string[] = [];
  if (trainingPhaseCode) out.push(trainingPhaseCode);
  const motor = motorPhaseFromTrainingPhaseCode(trainingPhaseCode);
  if (!out.includes(motor)) out.push(motor);
  return out;
}
