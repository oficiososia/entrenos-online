/**
 * Testable core of the "foto" fetcher.
 *
 * This module deliberately has NO `server-only` import so vitest can exercise
 * it directly. The thin server wrapper lives in `./fetch-foto.ts` and only
 * adds the React `cache` + the real supabase server client.
 */

import { addDays, parseDate, formatDate } from "./utils";

export type PeriodizationFoto = {
  periodization: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    methodology_name: string | null;
    periodization_mode: string | null;
    recovery_cycle_weeks_override: number | null;
    athlete: {
      id: string;
      first_name: string;
      last_name: string;
      weekly_hours_target: number | null;
      min_weekly_hours: number | null;
      max_weekly_hours: number | null;
      current_fitness_level: string | null;
      recovery_cycle_weeks: number | null;
    };
  };
  weeks: Array<{
    microcycle_id: string;
    week_number: number;
    week_start: string;
    mesocycle_id: string;
    mesocycle_label: string;
    phase_code: string | null;
    phase_label: string | null;
    microcycle_type: string | null;
    target_tss: number | null;
    notes: string | null;
    competition: { name: string; priority: string; sport: string | null } | null;
    test: string | null;
    plan_volume_by_discipline: Record<
      string,
      {
        planned_distance_m: number | null;
        planned_duration_s: number | null;
        planned_sessions_count: number | null;
        notes: string | null;
      }
    >;
    zone_distribution: Array<{
      zone_code: string;
      sessions_by_discipline: Record<string, number>;
    }>;
  }>;
  disciplines: Array<{ id: number; code: string; name: string; order_index: number }>;
  zones: Array<{ id: number; code: string; order_index: number }>;
};

/**
 * Maps a `training_phases.code` to its Excel-style Spanish row label.
 *
 *   base + build → PREPARATORIO
 *   peak          → ESPECÍFICO
 *   race          → COMP
 *   transition    → TRANSICION
 *   anything else → upper-cased fallback (keeps grouping deterministic).
 */
export function mapPhaseCodeToLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const c = code.toLowerCase();
  if (c === "base" || c === "build") return "PREPARATORIO";
  if (c === "peak") return "ESPECÍFICO";
  if (c === "race") return "COMP";
  if (c === "transition" || c === "transicion" || c === "transición") return "TRANSICION";
  return code.toUpperCase();
}

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export async function fetchPeriodizationFotoWithClient(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<PeriodizationFoto | null> {
  const { data: periodData, error: pErr } = await supabase
    .from("periodizations")
    .select(
      `
      id, name, start_date, end_date,
      periodization_mode, recovery_cycle_weeks_override, methodology_id,
      athletes!inner (
        id, first_name, last_name, weekly_hours_target,
        min_weekly_hours, max_weekly_hours, current_fitness_level,
        recovery_cycle_weeks
      ),
      mesocycles (
        id, phase_id, start_date, end_date, order_index,
        microcycles ( id, week_start, target_tss, notes, microcycle_type )
      )
      `,
    )
    .eq("id", periodizationId)
    .maybeSingle();

  if (pErr) {
    console.error("[fetchPeriodizationFoto] Q1", pErr);
    return null;
  }
  if (!periodData) return null;

  interface RawPeriodization {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    periodization_mode: string | null;
    recovery_cycle_weeks_override: number | null;
    methodology_id: string | null;
    athletes: {
      id: string;
      first_name: string;
      last_name: string;
      weekly_hours_target: number | null;
      min_weekly_hours: number | null;
      max_weekly_hours: number | null;
      current_fitness_level: string | null;
      recovery_cycle_weeks: number | null;
    } | null;
    mesocycles: Array<{
      id: string;
      phase_id: number;
      start_date: string;
      end_date: string;
      order_index: number;
      microcycles: Array<{
        id: string;
        week_start: string;
        target_tss: number | null;
        notes: string | null;
        microcycle_type: string | null;
      }>;
    }>;
  }
  const raw = periodData as unknown as RawPeriodization;
  if (!raw.athletes) return null;

  const allMicrocycleIds = raw.mesocycles.flatMap((m) =>
    (m.microcycles ?? []).map((mc) => mc.id),
  );

  const methodologyPromise = raw.methodology_id
    ? supabase
        .from("training_methodologies")
        .select("id, name")
        .eq("id", raw.methodology_id)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null });

  const [
    phasesResult,
    disciplinesResult,
    zonesResult,
    methodologyResult,
    eventsResult,
    planVolumeResult,
    zoneDistResult,
    testsResult,
  ] = await Promise.all([
    supabase.from("training_phases").select("id, code, name, order_index"),
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase.from("zones").select("id, code, discipline_id, order_index"),
    methodologyPromise,
    supabase
      .from("athlete_goal_events")
      .select("name, event_date, priority, sport")
      .eq("athlete_id", raw.athletes.id),
    allMicrocycleIds.length > 0
      ? supabase
          .from("microcycle_plan_volume")
          .select(
            "microcycle_id, discipline_id, planned_distance_m, planned_duration_s, planned_sessions_count, notes",
          )
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
    allMicrocycleIds.length > 0
      ? supabase
          .from("microcycle_zone_distribution")
          .select(
            "microcycle_id, zone_id, discipline_id, planned_sessions_count",
          )
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
    allMicrocycleIds.length > 0
      ? supabase
          .from("microcycle_tests")
          .select("microcycle_id, description")
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  // Surface sub-query failures (e.g. the authenticated role's statement_timeout)
  // instead of silently rendering a foto with missing volume/zone data.
  for (const [label, r] of [
    ["phases", phasesResult],
    ["disciplines", disciplinesResult],
    ["zones", zonesResult],
    ["events", eventsResult],
    ["plan_volume", planVolumeResult],
    ["zone_dist", zoneDistResult],
    ["tests", testsResult],
  ] as const) {
    const err = (r as { error?: unknown }).error;
    if (err) console.error(`[fetchPeriodizationFoto] ${label}`, err);
  }

  interface PhaseRow {
    id: number;
    code: string;
    name: string;
    order_index: number;
  }
  interface DisciplineRow {
    id: number;
    code: string;
    name: string;
    order_index: number;
  }
  interface ZoneRow {
    id: number;
    code: string;
    discipline_id: number;
    order_index: number;
  }
  interface EventRow {
    name: string;
    event_date: string;
    priority: string;
    sport: string | null;
  }
  interface PlanVolumeRow {
    microcycle_id: string;
    discipline_id: number;
    planned_distance_m: number | null;
    planned_duration_s: number | null;
    planned_sessions_count: number | null;
    notes: string | null;
  }
  interface ZoneDistRow {
    microcycle_id: string;
    zone_id: number;
    discipline_id: number;
    planned_sessions_count: number;
  }
  interface TestRow {
    microcycle_id: string;
    description: string;
  }

  const phases = (phasesResult.data ?? []) as PhaseRow[];
  const phaseById = new Map(phases.map((p) => [p.id, p] as const));

  const disciplines = ((disciplinesResult.data ?? []) as DisciplineRow[])
    .slice()
    .sort((a, b) => a.order_index - b.order_index);
  const disciplineById = new Map(disciplines.map((d) => [d.id, d] as const));

  const zonesAll = (zonesResult.data ?? []) as ZoneRow[];
  const zoneById = new Map(zonesAll.map((z) => [z.id, z] as const));
  const zonesByCode = new Map<string, { id: number; code: string; order_index: number }>();
  for (const z of zonesAll) {
    if (!zonesByCode.has(z.code)) {
      zonesByCode.set(z.code, { id: z.id, code: z.code, order_index: z.order_index });
    }
  }
  const zones = [...zonesByCode.values()].sort((a, b) => a.order_index - b.order_index);

  const methodologyName =
    methodologyResult.data && (methodologyResult.data as { name: string }).name
      ? (methodologyResult.data as { name: string }).name
      : null;

  const events = (eventsResult.data ?? []) as EventRow[];

  const planVolumeByMicrocycle = new Map<
    string,
    Map<
      number,
      {
        planned_distance_m: number | null;
        planned_duration_s: number | null;
        planned_sessions_count: number | null;
        notes: string | null;
      }
    >
  >();
  for (const r of (planVolumeResult.data ?? []) as PlanVolumeRow[]) {
    let inner = planVolumeByMicrocycle.get(r.microcycle_id);
    if (!inner) {
      inner = new Map();
      planVolumeByMicrocycle.set(r.microcycle_id, inner);
    }
    inner.set(r.discipline_id, {
      planned_distance_m: r.planned_distance_m,
      planned_duration_s: r.planned_duration_s,
      planned_sessions_count: r.planned_sessions_count,
      notes: r.notes,
    });
  }

  const zoneDistByMicrocycle = new Map<
    string,
    Map<string, Map<string, number>>
  >();
  for (const r of (zoneDistResult.data ?? []) as ZoneDistRow[]) {
    const zone = zoneById.get(r.zone_id);
    const disc = disciplineById.get(r.discipline_id);
    if (!zone || !disc) continue;
    let byZone = zoneDistByMicrocycle.get(r.microcycle_id);
    if (!byZone) {
      byZone = new Map();
      zoneDistByMicrocycle.set(r.microcycle_id, byZone);
    }
    let byDisc = byZone.get(zone.code);
    if (!byDisc) {
      byDisc = new Map();
      byZone.set(zone.code, byDisc);
    }
    byDisc.set(disc.code, r.planned_sessions_count);
  }

  const testsByMicrocycle = new Map<string, string>();
  for (const r of (testsResult.data ?? []) as TestRow[]) {
    testsByMicrocycle.set(r.microcycle_id, r.description);
  }

  const mesoSorted = [...raw.mesocycles].sort((a, b) => {
    const oa = a.order_index ?? 0;
    const ob = b.order_index ?? 0;
    if (oa !== ob) return oa - ob;
    return a.start_date.localeCompare(b.start_date);
  });

  const weeks: PeriodizationFoto["weeks"] = [];
  let weekCounter = 0;
  for (let mIdx = 0; mIdx < mesoSorted.length; mIdx += 1) {
    const m = mesoSorted[mIdx];
    const mesoLabel = String(m.order_index ?? mIdx + 1);
    const phase = phaseById.get(m.phase_id);
    const microsSorted = [...(m.microcycles ?? [])].sort((a, b) =>
      a.week_start.localeCompare(b.week_start),
    );

    for (const mc of microsSorted) {
      weekCounter += 1;

      const weekEnd = formatDate(addDays(parseDate(mc.week_start), 6));
      const competitionEvent = events.find(
        (e) => e.event_date >= mc.week_start && e.event_date <= weekEnd,
      );

      const planMap = planVolumeByMicrocycle.get(mc.id) ?? new Map();
      const planByDisc: PeriodizationFoto["weeks"][number]["plan_volume_by_discipline"] = {};
      for (const d of disciplines) {
        const v = planMap.get(d.id);
        if (v) planByDisc[d.code] = v;
      }

      const zdMap = zoneDistByMicrocycle.get(mc.id) ?? new Map();
      const zoneDistribution: PeriodizationFoto["weeks"][number]["zone_distribution"] = zones.map((z) => {
        const inner = zdMap.get(z.code);
        const sessionsByDiscipline: Record<string, number> = {};
        if (inner) {
          for (const [discCode, count] of inner.entries()) {
            sessionsByDiscipline[discCode] = count;
          }
        }
        return { zone_code: z.code, sessions_by_discipline: sessionsByDiscipline };
      });

      weeks.push({
        microcycle_id: mc.id,
        week_number: weekCounter,
        week_start: mc.week_start,
        mesocycle_id: m.id,
        mesocycle_label: mesoLabel,
        phase_code: phase?.code ?? null,
        phase_label: mapPhaseCodeToLabel(phase?.code ?? null),
        microcycle_type: mc.microcycle_type,
        target_tss: mc.target_tss,
        notes: mc.notes,
        competition: competitionEvent
          ? {
              name: competitionEvent.name,
              priority: competitionEvent.priority,
              sport: competitionEvent.sport,
            }
          : null,
        test: testsByMicrocycle.get(mc.id) ?? null,
        plan_volume_by_discipline: planByDisc,
        zone_distribution: zoneDistribution,
      });
    }
  }

  return {
    periodization: {
      id: raw.id,
      name: raw.name,
      start_date: raw.start_date,
      end_date: raw.end_date,
      methodology_name: methodologyName,
      periodization_mode: raw.periodization_mode,
      recovery_cycle_weeks_override: raw.recovery_cycle_weeks_override,
      athlete: {
        id: raw.athletes.id,
        first_name: raw.athletes.first_name,
        last_name: raw.athletes.last_name,
        weekly_hours_target: raw.athletes.weekly_hours_target,
        min_weekly_hours: raw.athletes.min_weekly_hours,
        max_weekly_hours: raw.athletes.max_weekly_hours,
        current_fitness_level: raw.athletes.current_fitness_level,
        recovery_cycle_weeks: raw.athletes.recovery_cycle_weeks,
      },
    },
    weeks,
    disciplines,
    zones,
  };
}
