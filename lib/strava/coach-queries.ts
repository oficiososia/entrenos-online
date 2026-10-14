/**
 * Lecturas del coach sobre las ACTIVIDADES de un atleta (de cualquier fuente:
 * Strava o intervals.icu, ya fundidas por `lib/actividades/leer.ts`):
 * asignaciones de un rango con sus actividades emparejadas y veredicto,
 * actividades recientes, zonas agregadas, curva de potencia máxima (MMP),
 * mejores esfuerzos y lo hecho de cada asignación de un plan.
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
import type { Actividad } from "@/lib/actividades/fusion";
import type { Fuente } from "@/lib/actividades/reglas";
import { leerActividades, type ClienteActividades } from "@/lib/actividades/leer";

export interface ActivityLite {
  /** Id canónico (lib/actividades): el de Strava en decimal, el de intervals.icu (`i…`) o el de TrainingPeaks (`tp-…`). */
  id: string;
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
  /** De qué fuentes llega (para el indicador discreto de origen). */
  fuentes: Fuente[];
  /** Plataforma de origen según intervals.icu (GARMIN_CONNECT…), STRAVA o TRAININGPEAKS. */
  origen: string | null;
  /**
   * Solo tiene día, no hora (viene de TrainingPeaks): `start_date_local` es la
   * medianoche de su día. Ninguna pantalla debe pintar esa hora como si fuera
   * real; la fecha sí.
   */
  sin_hora: boolean;
}

/** La actividad fundida, reducida a lo que pintan las pantallas del coach. */
function aLite(a: Actividad): ActivityLite {
  return {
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
    matched_assignment_id: a.matched_assignment_id,
    hr_zone_buckets: a.detalle?.hr_zone_buckets ?? null,
    fuentes: a.fuentes,
    origen: a.origen,
    sin_hora: a.sin_hora,
  };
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

  // Las actividades emparejadas con esas asignaciones, de cualquier fuente.
  const byAssignment = new Map<string, ActivityLite[]>();
  if (ids.length > 0) {
    const lectura = await leerActividades(supabase as ClienteActividades, {
      athleteIds: [athleteId],
      asignaciones: ids,
      detalle: ["hr_zone_buckets"],
    });
    if (!lectura.ok) {
      console.error("[fetchAthleteAssignmentsRange] act", lectura.error);
    } else {
      for (const a of lectura.actividades) {
        const id = a.matched_assignment_id;
        if (!id) continue;
        const list = byAssignment.get(id) ?? [];
        list.push(aLite(a));
        byAssignment.set(id, list);
      }
    }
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

/** Las N actividades más recientes del atleta (de cualquier fuente). */
export async function fetchAthleteRecentActivities(
  athleteId: string,
  limit = 30,
): Promise<ActivityLite[]> {
  const supabase = await createClient();
  const lectura = await leerActividades(supabase as ClienteActividades, {
    athleteIds: [athleteId],
    limite: limit,
    detalle: ["hr_zone_buckets"],
  });
  if (!lectura.ok) {
    console.error("[fetchAthleteRecentActivities]", lectura.error);
    return [];
  }
  return lectura.actividades.map(aLite);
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
  let desde: string | undefined;
  if (days < 9999) {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - days);
    desde = since.toISOString();
  }

  const lectura = await leerActividades(supabase as ClienteActividades, {
    athleteIds: [athleteId],
    desde,
    detalle: ["hr_zone_buckets", "power_zone_buckets"],
  });
  if (!lectura.ok) {
    console.error("[fetchAthleteZonesAggregate]", lectura.error);
    return aggregateZones([], metric, discipline);
  }

  const rows: AggregateZoneRow[] = lectura.actividades.map((a) => ({
    sport_type: a.sport_type,
    start_date_local: a.start_date_local,
    hr_zone_buckets: (a.detalle?.hr_zone_buckets as AggregateZoneRow["hr_zone_buckets"]) ?? null,
    power_zone_buckets: (a.detalle?.power_zone_buckets as AggregateZoneRow["power_zone_buckets"]) ?? null,
  }));

  return aggregateZones(rows, metric, discipline);
}

/* -------------------------------------------------------------------------- */
/* Phase C2 — MMP curve & aggregated Best Efforts (running) — coach side.     */
/* No cached aquí; el caller usa el SupabaseClient ya construido (RLS-friendly).
   Sigue patrón de `fetchAthleteZonesAggregate`.                               */
/* -------------------------------------------------------------------------- */

function toMmpInputs(actividades: readonly Actividad[]): MmpStreamInput[] {
  const out: MmpStreamInput[] = [];
  for (const a of actividades) {
    const s = a.detalle?.streams;
    if (!s || !Array.isArray(s.watts) || s.watts.length === 0) continue;
    if (!Number.isFinite(s.bucket_s) || s.bucket_s <= 0) continue;
    out.push({
      activity_id: a.id,
      start_date_local: a.start_date_local,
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

  const lectura = await leerActividades(supabase as ClienteActividades, {
    athleteIds: [athleteId],
    desde: previousSince.toISOString(),
    detalle: ["streams"],
  });
  if (!lectura.ok) {
    console.error("[fetchAthleteMmp]", lectura.error);
    return { current: emptyMmp(), previous: emptyMmp() };
  }

  // Solo ciclismo (con vatios).
  const rows = lectura.actividades.filter((a) => sportToDiscipline(a.sport_type) === "ciclismo");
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

  const lectura = await leerActividades(supabase as ClienteActividades, {
    athleteIds: [athleteId],
    desde: since.toISOString(),
    detalle: ["best_efforts"],
  });
  if (!lectura.ok) {
    console.error("[fetchAthleteBestEfforts]", lectura.error);
    return [];
  }

  // Solo carrera.
  const rows: BestEffortRow[] = lectura.actividades
    .filter((a) => sportToDiscipline(a.sport_type) === "carrera")
    .map((a) => {
      const be = a.detalle?.best_efforts;
      return {
        activity_id: a.id,
        start_date_local: a.start_date_local,
        best_efforts: Array.isArray(be)
          ? (be as { name: string; distance: number; moving_time: number }[])
          : null,
      };
    });

  return computeBestEffortsAggregated(rows);
}

/**
 * LO HECHO de cada asignación de un plan, para la vista de semanas
 * (components/periodization/microcycle-grid.tsx): la actividad emparejada
 * (`matched_assignment_id`, de cualquier fuente) reducida a duración,
 * distancia y TSS.
 *
 * NUNCA lanza: ante un fallo devuelve vacío y la vista simplemente no pinta el
 * «✓» — lo hecho es un extra sobre lo planificado, no algo que tumbe la
 * pantalla.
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
  try {
    const lectura = await leerActividades(supabase as ClienteActividades, {
      athleteIds: [athleteId],
      asignaciones: assignmentIds,
    });
    if (!lectura.ok) {
      console.error("[fetchHechoPorAsignacion]", lectura.error);
      return out;
    }
    for (const a of lectura.actividades) {
      const id = a.matched_assignment_id;
      if (!id || out[id]) continue;
      out[id] = { moving_time_s: a.moving_time_s, distance_m: a.distance_m, tss: a.tss };
    }
  } catch (err) {
    console.error("[fetchHechoPorAsignacion]", err);
  }
  return out;
}
