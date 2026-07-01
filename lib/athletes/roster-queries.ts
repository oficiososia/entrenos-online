import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { computePMC } from "@/lib/strava/metrics";
import {
  type CoachGoalEvent,
  nextAEventForAthlete,
} from "@/lib/periodization/goal-events-queries";

type SC = SupabaseClient<Database>;

/** Max roster size loaded in one shot. */
const ROSTER_CAP = 30;

/** Days of activity history to fetch for PMC/EWMA computation. */
const PMC_DAYS = 7;

export interface AthleteRosterRow {
  id: string;
  name: string;
  avatar_url: string | null;
  is_active: boolean;
  lastActivityAt: string | null;
  daysSinceSync: number | null;
  complianceWeek: number | null; // 0-100 percent
  missedThisWeek: number;
  tsbNow: number | null;
  ctlNow: number | null;
  nextAEvent: { name: string; date: string; weeksUntil: number } | null;
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Returns ISO date for Monday of the current week (UTC). */
function weekStartIso(): string {
  const now = new Date();
  const day = now.getUTCDay(); // 0=Sun..6=Sat
  const daysToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setUTCDate(now.getUTCDate() + daysToMon);
  return mon.toISOString().slice(0, 10);
}

/** Returns ISO date for Sunday of the current week (UTC). */
function weekEndIso(): string {
  const mon = weekStartIso();
  const [y, m, d] = mon.split("-").map(Number);
  const sun = new Date(Date.UTC(y, m - 1, d + 6));
  return sun.toISOString().slice(0, 10);
}

function weeksUntil(eventDateIso: string, todayIsoStr: string): number {
  const [ey, em, ed] = eventDateIso.split("-").map(Number);
  const [ty, tm, td] = todayIsoStr.split("-").map(Number);
  const eventMs = Date.UTC(ey, em - 1, ed);
  const todayMs = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((eventMs - todayMs) / (7 * 86400000)));
}

/* ---------- Batch helpers (1 query each, for ALL athletes) ---------- */

/** One query: latest activity date per athlete. */
async function batchLastActivity(
  supabase: SC,
  athleteIds: string[],
): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("strava_activities")
    .select("athlete_id, start_date_local")
    .in("athlete_id", athleteIds)
    .order("start_date_local", { ascending: false });

  const map = new Map<string, string>();
  if (error || !data) return map;

  for (const row of data as { athlete_id: string; start_date_local: string }[]) {
    // Rows are ordered desc; first seen per athlete is the latest.
    if (!map.has(row.athlete_id)) {
      map.set(row.athlete_id, row.start_date_local);
    }
  }
  return map;
}

interface ComplianceResult {
  complianceWeek: number | null;
  missedThisWeek: number;
}

/** One query: weekly compliance for all athletes.
 *
 * IMPORTANT: PostgREST's `.in()` filter on a deeply-nested relation path
 * (e.g. "microcycles.mesocycles.periodizations.athlete_id") generates broken
 * SQL that references a non-existent `coach_id` column — causing a production
 * error: `column "coach_id" does not exist`.
 *
 * Fix: split into two lightweight queries:
 *   Q-A) `periodizations` filtered by athlete_id IN → collect microcycle IDs
 *   Q-B) `workout_assignments` filtered by microcycle_id IN + date range
 * Each query is a direct `.in()` on a top-level column — no nested path magic.
 */
async function batchCompliance(
  supabase: SC,
  athleteIds: string[],
  monIso: string,
  sunIso: string,
  todayIsoStr: string,
): Promise<Map<string, ComplianceResult>> {
  const map = new Map<string, ComplianceResult>();

  // Q-A: get all microcycle IDs (+ their parent athlete_id) for these athletes
  const { data: periodData, error: periodError } = await supabase
    .from("periodizations")
    .select(
      "athlete_id, mesocycles ( microcycles ( id ) )",
    )
    .in("athlete_id", athleteIds);

  if (periodError || !periodData) return map;

  // Build microcycle_id → athlete_id index
  const microToAthlete = new Map<string, string>();
  for (const p of periodData as unknown as Array<{
    athlete_id: string;
    mesocycles: Array<{ microcycles: Array<{ id: string }> }>;
  }>) {
    for (const meso of p.mesocycles ?? []) {
      for (const micro of meso.microcycles ?? []) {
        microToAthlete.set(micro.id, p.athlete_id);
      }
    }
  }

  const microcycleIds = Array.from(microToAthlete.keys());
  if (microcycleIds.length === 0) return map;

  // Q-B: workout_assignments for those microcycles in this week's window
  const { data, error } = await supabase
    .from("workout_assignments")
    .select("id, microcycle_id, scheduled_date, status")
    .in("microcycle_id", microcycleIds)
    .gte("scheduled_date", monIso)
    .lte("scheduled_date", sunIso);

  if (error || !data) return map;

  // Group by athlete_id using our index
  const byAthlete = new Map<
    string,
    Array<{ status: string; scheduled_date: string }>
  >();

  for (const row of data as Array<{
    id: string;
    microcycle_id: string;
    scheduled_date: string;
    status: string;
  }>) {
    const aid = microToAthlete.get(row.microcycle_id);
    if (!aid) continue;
    let arr = byAthlete.get(aid);
    if (!arr) {
      arr = [];
      byAthlete.set(aid, arr);
    }
    arr.push({ status: row.status, scheduled_date: row.scheduled_date });
  }

  for (const [aid, assignments] of byAthlete) {
    let completed = 0;
    let missed = 0;
    for (const a of assignments) {
      if (a.status === "completed") {
        completed++;
      } else if (a.status === "planned" && a.scheduled_date < todayIsoStr) {
        missed++;
      }
    }
    const total = assignments.length;
    map.set(aid, {
      complianceWeek: Math.round((completed / total) * 100),
      missedThisWeek: missed,
    });
  }
  return map;
}

/** One query: TSS data for PMC computation for all athletes. */
async function batchPmc(
  supabase: SC,
  athleteIds: string[],
  days: number,
): Promise<Map<string, { tsb: number; ctl: number }>> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);
  const sinceIso = since.toISOString();

  const { data, error } = await supabase
    .from("strava_activities")
    .select("athlete_id, start_date_local, tss")
    .in("athlete_id", athleteIds)
    .gte("start_date_local", sinceIso)
    .order("start_date_local", { ascending: true });

  const map = new Map<string, { tsb: number; ctl: number }>();
  if (error || !data) return map;

  // Group TSS rows by athlete
  const byAthlete = new Map<string, Array<{ date: string; tss: number }>>();
  for (const row of data as {
    athlete_id: string;
    start_date_local: string;
    tss: number | null;
  }[]) {
    if (row.tss == null) continue;
    let arr = byAthlete.get(row.athlete_id);
    if (!arr) {
      arr = [];
      byAthlete.set(row.athlete_id, arr);
    }
    arr.push({ date: row.start_date_local.slice(0, 10), tss: Number(row.tss) });
  }

  // Compute PMC per athlete using the same pure function as before
  const todayStr = new Date().toISOString().slice(0, 10);
  for (const [aid, series] of byAthlete) {
    // Ensure an anchor point at today so EWMA reaches the current date
    const hasToday = series.some((s) => s.date === todayStr);
    if (!hasToday) series.push({ date: todayStr, tss: 0 });

    // Deduplicate by date (sum TSS per date) before passing to computePMC
    const dateMap = new Map<string, number>();
    for (const s of series) {
      dateMap.set(s.date, (dateMap.get(s.date) ?? 0) + s.tss);
    }
    const deduped = Array.from(dateMap.entries())
      .map(([date, tss]) => ({ date, tss }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const pmc = computePMC(deduped, days);
    if (pmc.length > 0) {
      const last = pmc[pmc.length - 1];
      map.set(aid, { tsb: last.tsb, ctl: last.ctl });
    }
  }

  return map;
}

/** One query: future goal events for all athletes. */
async function batchGoalEvents(
  supabase: SC,
  athleteIds: string[],
  todayStr: string,
): Promise<Map<string, CoachGoalEvent[]>> {
  const { data, error } = await supabase
    .from("athlete_goal_events")
    .select(
      "id, athlete_id, periodization_id, event_date, name, priority, sport, distance, notes, created_by, created_at, updated_at, target_ctl, tsb_target_race_day",
    )
    .in("athlete_id", athleteIds)
    .gte("event_date", todayStr)
    .order("event_date", { ascending: true });

  const map = new Map<string, CoachGoalEvent[]>();
  if (error || !data) return map;

  const VALID_DISTANCES = new Set<string>([
    "sprint", "olympic", "70.3", "ironman",
    "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
  ]);

  for (const row of data as Array<{
    id: string;
    athlete_id: string;
    periodization_id: string | null;
    event_date: string;
    name: string;
    priority: string;
    sport: string | null;
    distance: string | null;
    notes: string | null;
    created_by: string | null;
    created_at: string;
    updated_at: string;
    target_ctl: number | null;
    tsb_target_race_day: number | null;
  }>) {
    let arr = map.get(row.athlete_id);
    if (!arr) {
      arr = [];
      map.set(row.athlete_id, arr);
    }
    arr.push({
      id: row.id,
      athlete_id: row.athlete_id,
      periodization_id: row.periodization_id ?? null,
      event_date: row.event_date,
      name: row.name,
      priority:
        row.priority === "A" || row.priority === "B" || row.priority === "C"
          ? row.priority
          : "C",
      sport: coerceSport(row.sport),
      distance: (row.distance && VALID_DISTANCES.has(row.distance)
        ? row.distance
        : null) as import("@/lib/periodization/goal-events-queries").GoalDistance | null,
      notes: row.notes,
      created_by: row.created_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
      target_ctl: row.target_ctl ?? null,
      tsb_target_race_day: row.tsb_target_race_day ?? 20,
    });
  }
  return map;
}

function coerceSport(
  s: string | null,
): "triathlon" | "run" | "bike" | "swim" | "duathlon" | "other" | null {
  if (!s) return null;
  return s === "triathlon" ||
    s === "run" ||
    s === "bike" ||
    s === "swim" ||
    s === "duathlon" ||
    s === "other"
    ? (s as "triathlon" | "run" | "bike" | "swim" | "duathlon" | "other")
    : null;
}

/* ---------- Main roster fetch (4 queries total instead of 4×N) ---------- */

export async function fetchCoachRoster(
  supabase: SC,
  coachId: string,
): Promise<AthleteRosterRow[]> {
  const { data, error } = await supabase
    .from("athletes")
    .select("id, first_name, last_name, photo_path, is_active")
    .eq("coach_id", coachId)
    .eq("is_active", true)
    .order("first_name", { ascending: true })
    .limit(ROSTER_CAP);

  if (error || !data) {
    if (error) console.error("[fetchCoachRoster] athletes", error);
    return [];
  }

  type RawAthlete = {
    id: string;
    first_name: string;
    last_name: string;
    photo_path: string | null;
    is_active: boolean;
  };

  const athletes = data as RawAthlete[];
  if (athletes.length === 0) return [];

  const athleteIds = athletes.map((a) => a.id);
  const today = todayIso();
  const monIso = weekStartIso();
  const sunIso = weekEndIso();

  // 4 parallel batch queries instead of 4×N sequential queries
  const [lastActivityMap, complianceMap, pmcMap, goalEventsMap] =
    await Promise.all([
      batchLastActivity(supabase, athleteIds),
      batchCompliance(supabase, athleteIds, monIso, sunIso, today),
      batchPmc(supabase, athleteIds, PMC_DAYS),
      batchGoalEvents(supabase, athleteIds, today),
    ]);

  return athletes.map((a): AthleteRosterRow => {
    const lastActivityAt = lastActivityMap.get(a.id) ?? null;
    const compliance = complianceMap.get(a.id) ?? {
      complianceWeek: null,
      missedThisWeek: 0,
    };
    const pmc = pmcMap.get(a.id) ?? null;
    const goalEvents = goalEventsMap.get(a.id) ?? [];
    const nextA = nextAEventForAthlete(goalEvents, today);

    let daysSinceSync: number | null = null;
    if (lastActivityAt) {
      const lastMs = new Date(lastActivityAt).getTime();
      daysSinceSync = Math.floor((Date.now() - lastMs) / 86400000);
    }

    let avatar_url: string | null = null;
    if (a.photo_path) {
      const { data: urlData } = supabase.storage
        .from("athlete-photos")
        .getPublicUrl(a.photo_path);
      avatar_url = urlData?.publicUrl ?? null;
    }

    return {
      id: a.id,
      name: `${a.first_name} ${a.last_name}`,
      avatar_url,
      is_active: a.is_active,
      lastActivityAt,
      daysSinceSync,
      complianceWeek: compliance.complianceWeek,
      missedThisWeek: compliance.missedThisWeek,
      tsbNow: pmc?.tsb ?? null,
      ctlNow: pmc?.ctl ?? null,
      nextAEvent: nextA
        ? {
            name: nextA.name,
            date: nextA.event_date,
            weeksUntil: weeksUntil(nextA.event_date, today),
          }
        : null,
    };
  });
}
