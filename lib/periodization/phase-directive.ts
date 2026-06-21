/**
 * Phase Directive loader.
 *
 * Reads the structured directive columns from methodology_phase_guidance and
 * returns a typed PhaseDirective object for a given (methodologyId, phaseCode).
 *
 * Canonical phase codes: base, especifico, pico, descarga, transicion, mantenimiento.
 * Legacy codes (build, peak, race) are accepted for backward compat.
 *
 * No server-only import — the Supabase client is injected so this module
 * can be tested with a mock client and also used server-side.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Continuity target values for a zone within a phase */
export type ContinuityTarget = "fragmentado" | "mixto" | "continuo";

/**
 * Structured directive for a (methodology, phase) pair.
 * Encodes sport-science rules the periodization engine uses to constrain
 * workout selection and session structure.
 */
export interface PhaseDirective {
  /** Number of high-intensity (HIT/quality) sessions per week. Null = not specified. */
  qualitySessionsPerWeek: number | null;
  /** Volume reduction % for taper/deload phases (descarga, transicion). Null = not applicable. */
  deloadVolumeReductionPct: number | null;
  /** How to taper: 'volume_down_intensity_hold' (default), 'volume_and_intensity_down', 'intensity_first'. */
  taperStrategy: string;
  /**
   * Returns the continuity target for a given zone code in this phase.
   * Zone codes: Z3, Z4, Z5, Z6, Z7, Z8 (catalog zones; Z1-Z2 parked/unused).
   * Returns null if the zone is not present in this phase's data.
   */
  continuityTargetForZone(zoneCode: string): ContinuityTarget | null;
  /** Raw AI guidance text for prompt injection. */
  aiGuidance: string;
  /** Short focus description for this phase. */
  phaseFocus: string;
}

/**
 * Raw row shape returned from Supabase for phase directive columns.
 * We only select the columns we need.
 */
interface PhaseGuidanceRow {
  phase_focus: string;
  ai_guidance: string;
  quality_sessions_per_week: number | null;
  deload_volume_reduction_pct: number | null;
  taper_strategy: string;
  continuity_target_by_zone: Record<string, string> | null;
}

/**
 * Fetches and returns the PhaseDirective for a given methodology + phase.
 *
 * Returns null if no matching row is found (e.g. legacy phase code not yet
 * migrated, or the methodology has no guidance for this phase).
 *
 * @param client  - Supabase client (server-side or mock in tests)
 * @param methodologyId - UUID of the training_methodology
 * @param phaseCode     - Phase code (canonical: base/especifico/pico/descarga/transicion/mantenimiento;
 *                        legacy: build/peak/race also accepted)
 */
export async function getPhaseDirective(
  client: SupabaseClient<Database>,
  methodologyId: string,
  phaseCode: string,
): Promise<PhaseDirective | null> {
  const { data, error } = await client
    .from("methodology_phase_guidance")
    .select(
      "phase_focus, ai_guidance, quality_sessions_per_week, deload_volume_reduction_pct, taper_strategy, continuity_target_by_zone",
    )
    .eq("methodology_id", methodologyId)
    .eq("phase_code", phaseCode)
    .maybeSingle();

  if (error || !data) return null;

  const row = data as unknown as PhaseGuidanceRow;

  return buildDirective(row);
}

/**
 * Batch-fetches all PhaseDirectives for a methodology, returning a Map keyed
 * by phase_code. Useful when the caller needs to look up multiple phases
 * (e.g. when building a full periodization plan) without multiple round-trips.
 */
export async function getAllPhaseDirectives(
  client: SupabaseClient<Database>,
  methodologyId: string,
): Promise<Map<string, PhaseDirective>> {
  const { data, error } = await client
    .from("methodology_phase_guidance")
    .select(
      "phase_code, phase_focus, ai_guidance, quality_sessions_per_week, deload_volume_reduction_pct, taper_strategy, continuity_target_by_zone",
    )
    .eq("methodology_id", methodologyId);

  if (error || !data) return new Map();

  const map = new Map<string, PhaseDirective>();
  for (const row of data) {
    const r = row as unknown as PhaseGuidanceRow & { phase_code: string };
    map.set(r.phase_code, buildDirective(r));
  }
  return map;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function buildDirective(row: PhaseGuidanceRow): PhaseDirective {
  const zoneMap: Record<string, string> = row.continuity_target_by_zone ?? {};

  return {
    qualitySessionsPerWeek: row.quality_sessions_per_week ?? null,
    deloadVolumeReductionPct: row.deload_volume_reduction_pct ?? null,
    taperStrategy: row.taper_strategy ?? "volume_down_intensity_hold",
    continuityTargetForZone(zoneCode: string): ContinuityTarget | null {
      const val = zoneMap[zoneCode];
      if (val === "fragmentado" || val === "mixto" || val === "continuo") {
        return val;
      }
      return null;
    },
    aiGuidance: row.ai_guidance,
    phaseFocus: row.phase_focus,
  };
}
