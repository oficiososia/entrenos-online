/**
 * Lecturas del coach sobre la actividad de Strava de un atleta: asignaciones de
 * un rango con sus actividades emparejadas y veredicto, actividades recientes,
 * zonas agregadas, curva de potencia máxima (MMP) y mejores esfuerzos.
 *
 * Lo llaman `app/(app)/athletes/[id]/analysis/page.tsx` y, para los tipos,
 * `components/strava/activities-table.tsx` y
 * `components/strava/compliance-calendar.tsx`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import {
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import { sportToDiscipline } from "./discipline";
import { computeVerdict, type Verdict } from "./match";
import type { ZoneBucket } from "./zones";
import {
  aggregateZones,
  type AggregatedZones,
  type AggregateZoneRow,
  type ZoneMetric,
} from "./zones-aggregate";
import {
  computeMmp,
  type MmpPoint,
  type MmpStreamInput,
  STANDARD_WINDOWS_S,
} from "./mmp";
import {
  computeBestEffortsAggregated,
  type AggregatedBestEffort,
  type BestEffortRow,
} from "./best-efforts-aggregate";
import { asDisciplineCode } from "@/lib/workouts/codigos";

export interface ActivityLite {
  id: number;
  name: string | null;
  sport_type: string | null;
  start_date_local: string;
  distance_m: number | null;
  moving_time_s: number | null;
  total_elevation_gain: number | null;
  average_heartrate: number | null;
  average_watts: number | null;
  tss: number | null;
  if_factor: number | null;
  manual_pair: boolean;
  matched_assignment_id: string | null;
  hr_zone_buckets?: ZoneBucket[] | null;
}

export interface AssignmentForCoach {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  status: "planned" | "completed" | "skipped";
  title: string;
  discipline_code: DisciplineCode | null;
  structure: WorkoutStructure | null;
  matches: Array<{ activity: ActivityLite; verdict: Verdict }>;
}

interface RawAssignment {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  status: string;
  workouts: {
    structure: unknown;
    workout_blocks: {
      structure: unknown;
      disciplines: { code: string } | null;
    } | null;
  } | null;
  workout_sessions: {
    name: string;
    disciplines: { code: string } | null;
  } | null;
}

const ACTIVITY_FIELDS =
  "id, name, sport_type, start_date_local, distance_m, moving_time_s, " +
  "total_elevation_gain, average_heartrate, average_watts, tss, if_factor, " +
  "manual_pair, matched_assignment_id, " +
  "strava_activity_details ( hr_zone_buckets )";

/**
 * Fetches assignments for one athlete in a date range, with their matched
 * Strava activities and a per-match verdict. The coach app can read these
 * thanks to RLS on `workout_assignments` (coach_id-based).
 */
export async function fetchAthleteAssignmentsRange(
  athleteId: string,
  fromIso: string,
  toIso: string,
): Promise<AssignmentForCoach[]> {
  const supabase = await createClient();
  // NOTE: `workout_assignments` no tiene `athlete_id` directo. Filtramos vía
  // la cadena microcycles -> mesocycles -> periodizations.athlete_id usando
  // embeds `!inner` (mismo patrón que `getAthletePmcForecast` en metrics-sql).
  const aRes = await supabase
    .from("workout_assignments")
    .select(
      `
        id, scheduled_date, scheduled_time, status,
        workouts (
          structure,
          workout_blocks ( structure, disciplines ( code ) )
        ),
        workout_sessions!workout_assignments_session_id_fkey (
          name,
          disciplines ( code )
        ),
        microcycles!inner (
          mesocycles!inner (
            periodizations!inner ( athlete_id )
          )
        )
      `,
    )
    .eq("microcycles.mesocycles.periodizations.athlete_id", athleteId)
    .gte("scheduled_date", fromIso)
    .lte("scheduled_date", toIso)
    .order("scheduled_date", { ascending: true });

  if (aRes.error || !aRes.data) {
    if (aRes.error) console.error("[fetchAthleteAssignmentsRange]", aRes.error);
    return [];
  }

  const raws = aRes.data as unknown as RawAssignment[];
  const ids = raws.map((r) => r.id);

  type Joined = ActivityLite & {
    strava_activity_details: { hr_zone_buckets: ZoneBucket[] | null } | null;
  };

  let activities: Joined[] = [];
  if (ids.length > 0) {
    const actRes = await supabase
      .from("strava_activities")
      .select(ACTIVITY_FIELDS)
      .eq("athlete_id", athleteId)
      .in("matched_assignment_id", ids);
    if (actRes.error) {
      console.error("[fetchAthleteAssignmentsRange] act", actRes.error);
    } else {
      activities = (actRes.data ?? []) as unknown as Joined[];
    }
  }

  const byAssignment = new Map<string, ActivityLite[]>();
  for (const a of activities) {
    const id = a.matched_assignment_id;
    if (!id) continue;
    const lite: ActivityLite = {
      id: a.id,
      name: a.name,
      sport_type: a.sport_type,
      start_date_local: a.start_date_local,
      distance_m: a.distance_m,
      moving_time_s: a.moving_time_s,
      total_elevation_gain: a.total_elevation_gain,
      average_heartrate: a.average_heartrate,
      average_watts: a.average_watts,
      tss: a.tss,
      if_factor: a.if_factor,
      manual_pair: a.manual_pair,
      matched_assignment_id: id,
      hr_zone_buckets: a.strava_activity_details?.hr_zone_buckets ?? null,
    };
    const list = byAssignment.get(id) ?? [];
    list.push(lite);
    byAssignment.set(id, list);
  }

  return raws.map<AssignmentForCoach>((r) => {
    const discipline =
      asDisciplineCode(r.workouts?.workout_blocks?.disciplines?.code) ??
      asDisciplineCode(r.workout_sessions?.disciplines?.code);
    const title =
      r.workout_sessions?.name ??
      (discipline
        ? discipline.charAt(0).toUpperCase() + discipline.slice(1)
        : "Entreno");
    // Coalesce: usa workouts.structure si es válida; si no, cae a workout_blocks.structure.
    const structure = isValidStructure(r.workouts?.structure)
      ? (r.workouts!.structure as WorkoutStructure)
      : isValidStructure(r.workouts?.workout_blocks?.structure)
        ? (r.workouts!.workout_blocks!.structure as WorkoutStructure)
        : null;
    const status =
      r.status === "completed" || r.status === "skipped" ? r.status : "planned";

    const ms = byAssignment.get(r.id) ?? [];
    const matches = ms.map((m) => ({
      activity: m,
      verdict: computeVerdict({
        expectedStructure: structure,
        expectedDiscipline: discipline,
        actualDiscipline: sportToDiscipline(m.sport_type),
        hrZoneBuckets: m.hr_zone_buckets ?? null,
        actualMovingTime: m.moving_time_s,
      }),
    }));

    return {
      id: r.id,
      scheduled_date: r.scheduled_date,
      scheduled_time: r.scheduled_time,
      status,
      title,
      discipline_code: discipline,
      structure,
      matches,
    };
  });
}

/** Top-N recent activities for the athlete. */
export async function fetchAthleteRecentActivities(
  athleteId: string,
  limit = 30,
): Promise<ActivityLite[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("strava_activities")
    .select(
      `id, name, sport_type, start_date_local, distance_m, moving_time_s,
       total_elevation_gain, average_heartrate, average_watts, tss, if_factor,
       manual_pair, matched_assignment_id,
       strava_activity_details ( hr_zone_buckets )`,
    )
    .eq("athlete_id", athleteId)
    .order("start_date_local", { ascending: false })
    .limit(limit);
  if (error || !data) {
    if (error) console.error("[fetchAthleteRecentActivities]", error);
    return [];
  }
  return (data as unknown as ActivityLite[]).map((a) => ({
    ...a,
    hr_zone_buckets:
      (a as unknown as { strava_activity_details?: { hr_zone_buckets: ZoneBucket[] | null } | null })
        .strava_activity_details?.hr_zone_buckets ?? null,
  }));
}

/** Fetch the linked workout_assignment for a list of activity matches. */
export async function fetchAssignmentsByIds(
  ids: string[],
): Promise<Map<string, { title: string; scheduled_date: string }>> {
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workout_assignments")
    .select(
      `id, scheduled_date,
       workout_sessions!workout_assignments_session_id_fkey ( name )`,
    )
    .in("id", ids);
  if (error || !data) {
    if (error) console.error("[fetchAssignmentsByIds]", error);
    return new Map();
  }
  const m = new Map<string, { title: string; scheduled_date: string }>();
  for (const r of data as unknown as Array<{
    id: string;
    scheduled_date: string;
    workout_sessions: { name: string } | null;
  }>) {
    m.set(r.id, {
      title: r.workout_sessions?.name ?? "Entreno",
      scheduled_date: r.scheduled_date,
    });
  }
  return m;
}

/**
 * Tiempo-en-zonas agregado para un atleta sobre los últimos `days` días
 * (use `9999` para "All"). Aplicable por métrica (HR/Power/Pace) y por
 * disciplina (`"all"` para no filtrar).
 *
 * Acepta el cliente Supabase ya construido (el caller suele tener uno).
 */
export async function fetchAthleteZonesAggregate(
  supabase: SupabaseClient,
  athleteId: string,
  days: number,
  metric: ZoneMetric,
  discipline: DisciplineCode | "all",
): Promise<AggregatedZones> {
  let query = supabase
    .from("strava_activities")
    .select(
      "sport_type, start_date_local, strava_activity_details ( hr_zone_buckets, power_zone_buckets )",
    )
    .eq("athlete_id", athleteId)
    .order("start_date_local", { ascending: false });

  if (days < 9999) {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - days);
    query = query.gte("start_date_local", since.toISOString());
  }

  const { data, error } = await query;
  if (error || !data) {
    if (error) console.error("[fetchAthleteZonesAggregate]", error);
    return aggregateZones([], metric, discipline);
  }

  type Joined = {
    sport_type: string | null;
    start_date_local: string;
    strava_activity_details:
      | { hr_zone_buckets: unknown; power_zone_buckets: unknown }
      | { hr_zone_buckets: unknown; power_zone_buckets: unknown }[]
      | null;
  };

  const rows: AggregateZoneRow[] = (data as unknown as Joined[]).map((r) => {
    const detRaw = Array.isArray(r.strava_activity_details)
      ? r.strava_activity_details[0]
      : r.strava_activity_details;
    return {
      sport_type: r.sport_type,
      start_date_local: r.start_date_local,
      hr_zone_buckets:
        (detRaw?.hr_zone_buckets as AggregateZoneRow["hr_zone_buckets"]) ??
        null,
      power_zone_buckets:
        (detRaw?.power_zone_buckets as AggregateZoneRow["power_zone_buckets"]) ??
        null,
    };
  });

  return aggregateZones(rows, metric, discipline);
}

/* -------------------------------------------------------------------------- */
/* Phase C2 — MMP curve & aggregated Best Efforts (running) — coach side.     */
/* No cached aquí; el caller usa el SupabaseClient ya construido (RLS-friendly).
   Sigue patrón de `fetchAthleteZonesAggregate`.                               */
/* -------------------------------------------------------------------------- */

interface CompactStreamsShape {
  bucket_s: number;
  sampled_at_s?: number[];
  watts?: number[];
}

const CYCLING_SPORTS = [
  "Ride",
  "VirtualRide",
  "GravelRide",
  "MountainBikeRide",
  "EBikeRide",
  "EMountainBikeRide",
];

const RUNNING_SPORTS = ["Run", "TrailRun", "VirtualRun"];

interface MmpRowRaw {
  id: number;
  sport_type: string | null;
  start_date_local: string;
  strava_activity_details:
    | { streams: CompactStreamsShape | null }
    | { streams: CompactStreamsShape | null }[]
    | null;
}

function extractStreams(row: MmpRowRaw): CompactStreamsShape | null {
  const det = Array.isArray(row.strava_activity_details)
    ? row.strava_activity_details[0]
    : row.strava_activity_details;
  return det?.streams ?? null;
}

function toMmpInputs(rows: MmpRowRaw[]): MmpStreamInput[] {
  const out: MmpStreamInput[] = [];
  for (const r of rows) {
    const s = extractStreams(r);
    if (!s || !Array.isArray(s.watts) || s.watts.length === 0) continue;
    if (!Number.isFinite(s.bucket_s) || s.bucket_s <= 0) continue;
    out.push({
      activity_id: r.id,
      start_date_local: r.start_date_local,
      bucket_s: s.bucket_s,
      watts: s.watts,
    });
  }
  return out;
}

function emptyMmp(): MmpPoint[] {
  return STANDARD_WINDOWS_S.map((w) => ({
    duration_s: w,
    max_watts: 0,
    achieved_in_activity_id: null,
    achieved_at: null,
    degraded: false,
  }));
}

/**
 * MMP del atleta: current = últimos `days` días, previous = `days` previos
 * para comparación. Solo actividades de ciclismo (con watts).
 */
export async function fetchAthleteMmp(
  supabase: SupabaseClient,
  athleteId: string,
  days = 90,
): Promise<{ current: MmpPoint[]; previous: MmpPoint[] }> {
  const now = new Date();
  const currentSince = new Date(now);
  currentSince.setUTCDate(currentSince.getUTCDate() - days);
  const previousSince = new Date(now);
  previousSince.setUTCDate(previousSince.getUTCDate() - days * 2);

  const { data, error } = await supabase
    .from("strava_activities")
    .select(
      "id, sport_type, start_date_local, strava_activity_details ( streams )",
    )
    .eq("athlete_id", athleteId)
    .in("sport_type", CYCLING_SPORTS)
    .gte("start_date_local", previousSince.toISOString())
    .order("start_date_local", { ascending: false });

  if (error || !data) {
    if (error) console.error("[fetchAthleteMmp]", error);
    return { current: emptyMmp(), previous: emptyMmp() };
  }

  const rows = data as unknown as MmpRowRaw[];
  const currentIso = currentSince.toISOString();
  const currentRows = rows.filter((r) => r.start_date_local >= currentIso);
  const previousRows = rows.filter((r) => r.start_date_local < currentIso);

  return {
    current: computeMmp(toMmpInputs(currentRows)),
    previous: computeMmp(toMmpInputs(previousRows)),
  };
}

/**
 * Best efforts agregados (running) en los últimos `days` días.
 */
export async function fetchAthleteBestEfforts(
  supabase: SupabaseClient,
  athleteId: string,
  days = 90,
): Promise<AggregatedBestEffort[]> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);

  const { data, error } = await supabase
    .from("strava_activities")
    .select(
      "id, sport_type, start_date_local, strava_activity_details ( best_efforts )",
    )
    .eq("athlete_id", athleteId)
    .in("sport_type", RUNNING_SPORTS)
    .gte("start_date_local", since.toISOString())
    .order("start_date_local", { ascending: false });

  if (error || !data) {
    if (error) console.error("[fetchAthleteBestEfforts]", error);
    return [];
  }

  type Joined = {
    id: number;
    start_date_local: string;
    sport_type: string | null;
    strava_activity_details:
      | { best_efforts: unknown }
      | { best_efforts: unknown }[]
      | null;
  };

  const rows: BestEffortRow[] = (data as unknown as Joined[]).map((r) => {
    const det = Array.isArray(r.strava_activity_details)
      ? r.strava_activity_details[0]
      : r.strava_activity_details;
    const be = det?.best_efforts;
    return {
      activity_id: r.id,
      start_date_local: r.start_date_local,
      best_efforts: Array.isArray(be)
        ? (be as { name: string; distance: number; moving_time: number }[])
        : null,
    };
  });

  return computeBestEffortsAggregated(rows);
}

/**
 * LO HECHO de cada asignación de un plan, para la vista de semanas
 * (components/periodization/microcycle-grid.tsx): la actividad de Strava
 * emparejada (`matched_assignment_id`) reducida a duración, distancia y TSS.
 *
 * Una lectura por tramos de 100 ids (la URL de PostgREST con cientos de uuids
 * se pasa de largo). NUNCA lanza: ante un fallo devuelve lo que pudo leer y la
 * vista simplemente no pinta el «✓» de las que faltan — lo hecho es un extra
 * sobre lo planificado, no algo que tumbe la pantalla.
 */
export interface HechoDeAsignacion {
  moving_time_s: number | null;
  distance_m: number | null;
  tss: number | null;
}

export async function fetchHechoPorAsignacion(
  supabase: SupabaseClient,
  athleteId: string,
  assignmentIds: readonly string[],
): Promise<Record<string, HechoDeAsignacion>> {
  const out: Record<string, HechoDeAsignacion> = {};
  const num = (v: unknown): number | null => {
    if (v == null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  for (let i = 0; i < assignmentIds.length; i += 100) {
    const parte = assignmentIds.slice(i, i + 100);
    try {
      const { data, error } = await supabase
        .from("strava_activities")
        .select("matched_assignment_id, moving_time_s, distance_m, tss")
        .eq("athlete_id", athleteId)
        .in("matched_assignment_id", parte);
      if (error) {
        console.error("[fetchHechoPorAsignacion]", error.message);
        continue;
      }
      for (const r of (data ?? []) as Array<Record<string, unknown>>) {
        const id = r.matched_assignment_id;
        if (typeof id !== "string" || out[id]) continue;
        out[id] = {
          moving_time_s: num(r.moving_time_s),
          distance_m: num(r.distance_m),
          tss: num(r.tss),
        };
      }
    } catch (err) {
      console.error("[fetchHechoPorAsignacion]", err);
    }
  }
  return out;
}
