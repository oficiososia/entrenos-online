/**
 * resolveAthleteCtl — CTL on-demand helper
 *
 * If `athlete.current_ctl` is non-null, returns it immediately (cheap).
 * Otherwise computes the PMC from the last 90 days of strava_activities
 * for the given athlete, persists the result to athletes.current_ctl, and
 * returns the computed value.
 *
 * Fallback: if no activities found or computation fails → 0 with a warning.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { computePMC } from "@/lib/strava/metrics";

/** Days of Strava history to pull when computing CTL on-demand. */
const CTL_HISTORY_DAYS = 90;

/**
 * Resolves the current CTL for an athlete.
 *
 * @param supabase  Injected Supabase client (server-side, service-role or coach session).
 * @param athleteId UUID of the athlete.
 * @param cachedCtl Value already fetched from athletes.current_ctl (may be null).
 * @returns         Resolved CTL ≥ 0. Falls back to 0 on error (with console.warn).
 */
export async function resolveAthleteCtl(
  supabase: SupabaseClient,
  athleteId: string,
  cachedCtl: number | null,
): Promise<number> {
  // Fast path — already cached in the DB.
  if (cachedCtl != null && Number.isFinite(cachedCtl)) {
    return cachedCtl;
  }

  // Compute on-demand from Strava activities.
  try {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - CTL_HISTORY_DAYS);
    const sinceIso = since.toISOString();

    const { data, error } = await supabase
      .from("strava_activities")
      .select("start_date_local, tss")
      .eq("athlete_id", athleteId)
      .gte("start_date_local", sinceIso)
      .order("start_date_local", { ascending: true });

    if (error) {
      console.warn(
        "[resolveAthleteCtl] strava_activities fetch failed — fallback CTL=0",
        error.message,
      );
      return 0;
    }

    const rows = (data ?? []) as Array<{
      start_date_local: string;
      tss: number | null;
    }>;

    if (rows.length === 0) {
      console.warn(
        `[resolveAthleteCtl] athlete ${athleteId} has no strava activities in last ${CTL_HISTORY_DAYS} days — fallback CTL=0`,
      );
      return 0;
    }

    // Prepare series: deduplicate by date, sum TSS per day.
    const todayStr = new Date().toISOString().slice(0, 10);
    const dateMap = new Map<string, number>();
    for (const r of rows) {
      if (r.tss == null) continue;
      const d = r.start_date_local.slice(0, 10);
      dateMap.set(d, (dateMap.get(d) ?? 0) + Number(r.tss));
    }
    // Ensure anchor point at today so EWMA advances to current date.
    if (!dateMap.has(todayStr)) {
      dateMap.set(todayStr, 0);
    }

    const series = Array.from(dateMap.entries())
      .map(([date, tss]) => ({ date, tss }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const pmc = computePMC(series, CTL_HISTORY_DAYS);
    if (pmc.length === 0) {
      console.warn(
        `[resolveAthleteCtl] computePMC returned empty for athlete ${athleteId} — fallback CTL=0`,
      );
      return 0;
    }

    const ctl = Math.round(pmc[pmc.length - 1]!.ctl);

    // Persist so subsequent calls are cheap.
    const { error: updateError } = await supabase
      .from("athletes")
      .update({ current_ctl: ctl })
      .eq("id", athleteId);

    if (updateError) {
      // Non-fatal — we still return the computed value.
      console.warn(
        `[resolveAthleteCtl] failed to persist current_ctl for athlete ${athleteId}:`,
        updateError.message,
      );
    }

    return ctl;
  } catch (err) {
    console.warn(
      `[resolveAthleteCtl] unexpected error for athlete ${athleteId} — fallback CTL=0`,
      err,
    );
    return 0;
  }
}
