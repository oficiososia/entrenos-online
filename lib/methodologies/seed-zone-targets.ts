/**
 * seed-zone-targets.ts — Auto-seed microcycle_zone_targets from a methodology's
 * zone templates.
 *
 * Shared by:
 *   - createPeriodization (the dialog path) in app/(app)/periodization/actions.ts
 *   - the deterministic integration harness in scripts/eval/integration.ts
 *
 * Extracted into one place so the test exercises the EXACT same code that runs
 * in production. Historically this logic had two silent bugs that produced
 * periodizations with ZERO zone targets:
 *   1. It inserted a non-existent `source` column (now is_manual_override).
 *   2. The microcycle_zone_targets.zone_code check was stuck at Z1-Z5 while the
 *      templates already used Z1-Z8 (fixed in migration 20260614120000).
 * Both were hidden because the caller treats a seed failure as non-fatal.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";

export interface SeedZoneTargetsResult {
  /** Number of microcycle_zone_targets rows inserted. */
  inserted: number;
  /** Non-null when seeding failed (caller decides whether to treat as fatal). */
  error: string | null;
}

/**
 * Seeds microcycle_zone_targets for the given microcycles from the methodology's
 * per-phase zone templates. No-op (inserted: 0, error: null) when the methodology
 * has no templates or there are no microcycles.
 *
 * @param micros            microcycles to seed, each with its parent mesocycle_id
 * @param mesoIdToPhaseCode mesocycle_id → training-phase code (e.g. "base",
 *                          "especifico", "pico"); mapped to methodology phase
 *                          codes via toMethodologyPhaseCode.
 */
export async function seedMicrocycleZoneTargets(
  supabase: SupabaseClient,
  methodologyId: string,
  micros: Array<{ id: string; mesocycle_id: string }>,
  mesoIdToPhaseCode: Map<string, string>,
): Promise<SeedZoneTargetsResult> {
  if (micros.length === 0) return { inserted: 0, error: null };

  const { data: zoneTemplates, error: ztErr } = await supabase
    .from("methodology_zone_templates")
    .select("phase_code, zone_code, target_pct")
    .eq("methodology_id", methodologyId);

  if (ztErr) return { inserted: 0, error: `zone_templates: ${ztErr.message}` };
  if (!zoneTemplates || zoneTemplates.length === 0) {
    return { inserted: 0, error: null };
  }

  // Group templates by phase_code for fast lookup.
  const templatesByPhase = new Map<
    string,
    Array<{ zone_code: string; target_pct: number }>
  >();
  for (const t of zoneTemplates as Array<{
    phase_code: string;
    zone_code: string;
    target_pct: number;
  }>) {
    const arr = templatesByPhase.get(t.phase_code) ?? [];
    arr.push({ zone_code: t.zone_code, target_pct: t.target_pct });
    templatesByPhase.set(t.phase_code, arr);
  }

  const rows: Array<{
    microcycle_id: string;
    zone_code: string;
    target_pct: number;
    is_manual_override: boolean;
  }> = [];
  for (const micro of micros) {
    const rawPhaseCode = mesoIdToPhaseCode.get(micro.mesocycle_id) ?? "base";
    const methodologyPhase = toMethodologyPhaseCode(rawPhaseCode);
    const templates = templatesByPhase.get(methodologyPhase) ?? [];
    for (const t of templates) {
      rows.push({
        microcycle_id: micro.id,
        zone_code: t.zone_code,
        target_pct: t.target_pct,
        is_manual_override: false,
      });
    }
  }

  if (rows.length === 0) return { inserted: 0, error: null };

  const { error: insErr } = await supabase
    .from("microcycle_zone_targets")
    .insert(rows);
  if (insErr) return { inserted: 0, error: `insert: ${insErr.message}` };

  return { inserted: rows.length, error: null };
}
