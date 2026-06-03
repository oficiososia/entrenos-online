import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { getAthletePMC } from "@/lib/strava/metrics-sql";
import {
  fetchGoalEventsByAthlete,
  nextAEventForAthlete,
} from "@/lib/periodization/goal-events-queries";

type SC = SupabaseClient<Database>;

/** Max roster size loaded in one shot. */
const ROSTER_CAP = 30;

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

interface ComplianceResult {
  complianceWeek: number | null;
  missedThisWeek: number;
}

const fetchComplianceWeek = cache(async function fetchComplianceWeek(
  supabase: SC,
  athleteId: string,
  monIso: string,
  sunIso: string,
  todayIsoStr: string,
): Promise<ComplianceResult> {
  // Fetch assignments for this week via the microcycle chain (no direct athlete_id col)
  const { data, error } = await supabase
    .from("workout_assignments")
    .select(
      `id, scheduled_date, status,
       microcycles!inner (
         mesocycles!inner (
           periodizations!inner ( athlete_id )
         )
       )`,
    )
    .eq("microcycles.mesocycles.periodizations.athlete_id", athleteId)
    .gte("scheduled_date", monIso)
    .lte("scheduled_date", sunIso);

  if (error || !data) return { complianceWeek: null, missedThisWeek: 0 };

  const assignments = data as unknown as Array<{
    id: string;
    scheduled_date: string;
    status: string;
  }>;

  if (assignments.length === 0) return { complianceWeek: null, missedThisWeek: 0 };

  let completed = 0;
  let missed = 0;

  for (const a of assignments) {
    if (a.status === "completed") {
      completed++;
    } else if (a.status === "planned" && a.scheduled_date < todayIsoStr) {
      // Past-due and still planned = missed
      missed++;
    }
  }

  const total = assignments.length;
  const complianceWeek = Math.round((completed / total) * 100);

  return { complianceWeek, missedThisWeek: missed };
});

const fetchLastActivityAt = cache(async function fetchLastActivityAt(
  supabase: SC,
  athleteId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("strava_activities")
    .select("start_date_local")
    .eq("athlete_id", athleteId)
    .order("start_date_local", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return (data as { start_date_local: string }).start_date_local ?? null;
});

const fetchAthleteTsbCtl = cache(async function fetchAthleteTsbCtl(
  supabase: SC,
  athleteId: string,
): Promise<{ tsb: number | null; ctl: number | null }> {
  const pmc = await getAthletePMC(supabase, athleteId, 7);
  if (pmc.length === 0) return { tsb: null, ctl: null };
  const last = pmc[pmc.length - 1];
  return { tsb: last.tsb, ctl: last.ctl };
});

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
  const today = todayIso();
  const monIso = weekStartIso();
  const sunIso = weekEndIso();

  const rows = await Promise.all(
    athletes.map(async (a): Promise<AthleteRosterRow> => {
      const [lastActivityAt, compliance, pmc, goalEvents] = await Promise.all([
        fetchLastActivityAt(supabase, a.id),
        fetchComplianceWeek(supabase, a.id, monIso, sunIso, today),
        fetchAthleteTsbCtl(supabase, a.id),
        fetchGoalEventsByAthlete(supabase, a.id, { futureOnly: true, todayIso: today }),
      ]);

      const nextA = nextAEventForAthlete(goalEvents, today);

      let daysSinceSync: number | null = null;
      if (lastActivityAt) {
        const lastMs = new Date(lastActivityAt).getTime();
        daysSinceSync = Math.floor((Date.now() - lastMs) / 86400000);
      }

      // Build a signed photo URL if there's a path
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
        tsbNow: pmc.tsb,
        ctlNow: pmc.ctl,
        nextAEvent: nextA
          ? {
              name: nextA.name,
              date: nextA.event_date,
              weeksUntil: weeksUntil(nextA.event_date, today),
            }
          : null,
      };
    }),
  );

  return rows;
}
