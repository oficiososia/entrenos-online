/**
 * resolve-athlete-context.ts — Shared athlete context resolver
 *
 * Fetches the "brain inputs" that both the dialog (refine-mesocycles) and the
 * wizard (orchestrate / macro-pipeline) need to produce consistent AI proposals:
 *
 *   - level_n: the athlete's training level (1–7, from athlete_discipline_levels
 *     → athlete_levels.n, minimum across disciplines, default N5)
 *   - ctl_actual: el CTL de HOY, calculado al vuelo (`ctlAnclaDeHoy`): el
 *     mismo número que ven la Foto, el PMC de la ficha y la app del atleta.
 *
 * This module is the single source of truth for level + CTL resolution.
 * Neither endpoint resolves these independently.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { ctlAnclaDeHoy } from "@/lib/periodization/ctl-de-hoy";

export interface AthleteContext {
  /** Training level N (1 = beginner … 7 = elite). Default: 5 when unknown. */
  level_n: number;
  /**
   * El CTL de hoy, o `null` si no hay ancla (sin carga, o una carga que no
   * sostiene un veredicto). Antes salía 0 en ese caso, y un 0 es
   * indistinguible de «sin medir»: la IA lo leía como un CTL real.
   */
  ctl_actual: number | null;
}

/**
 * Resolves level_n and ctl_actual for the given athlete.
 *
 * level_n resolution:
 *   1. Fetch athlete_discipline_levels for the athlete (JOIN athlete_levels.n).
 *   2. Take the minimum n across all disciplines (weakest-link rule).
 *   3. Default to N5 if no levels configured.
 *
 * ctl_actual resolution: `ctlAnclaDeHoy` (al vuelo; ya no hay CTL guardado).
 *
 * @param supabase    Server-side Supabase client.
 * @param athleteId   UUID of the athlete.
 */
export async function resolveAthleteContext(
  supabase: SupabaseClient,
  athleteId: string,
): Promise<AthleteContext> {
  const [levelN, ctlActual] = await Promise.all([
    resolveLevelN(supabase, athleteId),
    ctlAnclaDeHoy(supabase, athleteId),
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
