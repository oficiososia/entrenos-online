/**
 * ctl-objetivo.ts — Pure function to derive a default CTL objective from
 * current CTL and training phase.
 *
 * Used when the caller hasn't provided an explicit ctl_objetivo (e.g. in
 * cascade from macro to meso).
 */

export type TrainingPhase =
  | "base"
  | "build"
  | "peak"
  | "race"
  | "transition"
  | string; // allow unknown phases — fall back to conservative default

/** Gain multipliers per phase (applied to current CTL). */
const PHASE_GAIN_FACTOR: Record<string, number> = {
  base: 1.20,       // +20% — aerobic base building
  build: 1.15,      // +15% — quality + volume
  peak: 1.05,       // +5%  — sharpen, slight taper ramp
  race: 0.95,       // -5%  — taper / race week
  transition: 0.90, // -10% — recovery / off-season
};

const DEFAULT_GAIN_FACTOR = 1.10; // conservative default for unknown phases

/**
 * Returns a default CTL objective derived from current CTL and training phase.
 *
 * The result is clamped to [0, 400] (same range as the Zod schema).
 */
export function defaultCtlObjetivo(
  currentCtl: number,
  phase: TrainingPhase,
): number {
  const factor = PHASE_GAIN_FACTOR[phase] ?? DEFAULT_GAIN_FACTOR;
  return Math.min(400, Math.max(0, Math.round(currentCtl * factor)));
}
