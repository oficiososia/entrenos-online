/**
 * resolve-athlete-context.ts — Shared athlete context resolver
 *
 * Fetches the "brain inputs" that both the dialog (refine-mesocycles) and the
 * wizard (orchestrate / macro-pipeline) need to produce consistent AI proposals:
 *
 *   - level_n: the athlete's training level (1–7, from athlete_discipline_levels
 *     → athlete_levels.n, minimum across disciplines, default N5)
 *   - ctl_actual: current CTL (on-demand via resolveAthleteCtl)
 *
 * This module is the single source of truth for level + CTL resolution.
 * Neither endpoint resolves these independently.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveAthleteCtl } from "@/lib/orchestrator/resolve-athlete-ctl";

export interface AthleteContext {
  /** Training level N (1 = beginner … 7 = elite). Default: 5 when unknown. */
  level_n: number;
  /** Current CTL. 0 when no activities found. */
  ctl_actual: number;
}

/**
 * Resolves level_n and ctl_actual for the given athlete.
 *
 * level_n resolution:
 *   1. Fetch athlete_discipline_levels for the athlete (JOIN athlete_levels.n).
 *   2. Take the minimum n across all disciplines (weakest-link rule).
 *   3. Default to N5 if no levels configured.
 *
 * ctl_actual resolution: delegates to resolveAthleteCtl (on-demand PMC if not cached).
 *
 * @param supabase    Server-side Supabase client.
 * @param athleteId   UUID of the athlete.
 * @param cachedCtl   Optional cached CTL from a previously fetched athlete row
 *                    (pass null to always compute on-demand).
 */
export async function resolveAthleteContext(
  supabase: SupabaseClient,
  athleteId: string,
  cachedCtl: number | null,
): Promise<AthleteContext> {
  const [levelN, ctlActual] = await Promise.all([
    resolveLevelN(supabase, athleteId),
    resolveAthleteCtl(supabase, athleteId, cachedCtl),
  ]);

  return { level_n: levelN, ctl_actual: ctlActual };
}

/**
 * Resolves the athlete's level N from athlete_discipline_levels → athlete_levels.n.
 * Returns 5 (default N5) when no levels are configured or the lookup fails.
 */
export async function resolveLevelN(
  supabase: SupabaseClient,
  athleteId: string,
): Promise<number> {
  const { data: disciplineLevels, error } = await supabase
    .from("athlete_discipline_levels")
    .select("level_id")
    .eq("athlete_id", athleteId);

  if (error || !disciplineLevels || disciplineLevels.length === 0) {
    if (error) {
      console.warn(
        `[resolveLevelN] athlete_discipline_levels fetch failed for ${athleteId} — defaulting to N5`,
        error.message,
      );
    } else {
      console.warn(
        `[resolveLevelN] athlete ${athleteId} has no discipline levels — defaulting to N5`,
      );
    }
    return 5;
  }

  const levelIds = disciplineLevels.map(
    (row: { level_id: number }) => row.level_id,
  );

  const { data: levelRows, error: levelError } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .in("id", levelIds);

  if (levelError || !levelRows || levelRows.length === 0) {
    console.warn(
      `[resolveLevelN] athlete_levels lookup returned no rows for athlete ${athleteId} — defaulting to N5`,
    );
    return 5;
  }

  const ns = (levelRows as Array<{ id: number; n: number }>)
    .map((r) => r.n)
    .filter((n) => typeof n === "number" && Number.isFinite(n));

  if (ns.length === 0) return 5;

  return Math.min(...ns);
}
