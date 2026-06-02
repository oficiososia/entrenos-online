import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { computeTSS, type ActivityForTss } from "./metrics";
import { getAthleteThresholds } from "./metrics-sql";

type SC = SupabaseClient<Database>;

export interface BackfillResult {
  updated: number;
  skipped: number;
  /** Actividades sin base utilizable (basis = "none"). */
  unscored: number;
}

interface ActivityRow {
  id: number;
  sport_type: string | null;
  moving_time_s: number | null;
  distance_m: number | null;
  average_heartrate: number | null;
  weighted_average_watts: number | null;
  average_watts: number | null;
  suffer_score: number | null;
}

const SELECT_COLS =
  "id, sport_type, moving_time_s, distance_m, average_heartrate, " +
  "weighted_average_watts, average_watts, suffer_score";

/**
 * Recalcula y persiste TSS/IF de las actividades de `athleteId` que aún no
 * tengan TSS. Devuelve el balance (actualizadas / saltadas / sin base).
 *
 * Si `forceAll` es `true`, recalcula también las que ya tenían TSS
 * (útil cuando el atleta acaba de cambiar sus umbrales).
 */
export async function backfillTssForAthlete(
  supabase: SC,
  athleteId: string,
  options: { forceAll?: boolean } = {},
): Promise<BackfillResult> {
  const thresholds = await getAthleteThresholds(supabase, athleteId);

  let q = supabase
    .from("strava_activities")
    .select(SELECT_COLS)
    .eq("athlete_id", athleteId);
  if (!options.forceAll) q = q.is("tss", null);

  const { data, error } = await q;
  if (error) {
    console.error("[metrics-backfill]", error);
    return { updated: 0, skipped: 0, unscored: 0 };
  }

  const rows = (data ?? []) as unknown as ActivityRow[];
  let updated = 0;
  let skipped = 0;
  let unscored = 0;

  for (const r of rows) {
    const input: ActivityForTss = {
      sportType: r.sport_type,
      movingTimeS: r.moving_time_s,
      distanceM: r.distance_m != null ? Number(r.distance_m) : null,
      averageHeartrate: r.average_heartrate,
      weightedAverageWatts: r.weighted_average_watts,
      averageWatts: r.average_watts,
      sufferScore: r.suffer_score,
    };
    const result = computeTSS(input, thresholds);
    if (result.tss == null) {
      unscored++;
      skipped++;
      continue;
    }
    const { error: upErr } = await supabase
      .from("strava_activities")
      .update({ tss: result.tss, if_factor: result.ifFactor })
      .eq("id", r.id);
    if (upErr) {
      console.error("[metrics-backfill] update", r.id, upErr);
      skipped++;
    } else {
      updated++;
    }
  }

  return { updated, skipped, unscored };
}
