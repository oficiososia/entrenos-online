/**
 * Capa con base de datos de las métricas de `lib/strava/metrics.ts` (que es
 * pura): umbrales fisiológicos del atleta (`getAthleteThresholds`), curva PMC
 * (`getAthletePMC`) y previsión del PMC (`getAthletePmcForecast`).
 *
 * Lo llaman `app/(app)/athletes/[id]/analysis/page.tsx` y
 * `lib/strava/metrics-backfill.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  computePMC,
  computePmcForecast,
  estimatePlannedTss,
  type PhysiologyThresholds,
  type PmcPoint,
} from "./metrics";
import {
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";

type SC = SupabaseClient<Database>;

const DISCIPLINES: DisciplineCode[] = ["natacion", "ciclismo", "carrera"];
function asDiscipline(code: string | null | undefined): DisciplineCode | null {
  return code && (DISCIPLINES as string[]).includes(code)
    ? (code as DisciplineCode)
    : null;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Carga los umbrales fisiológicos del atleta. Devuelve nulls si no hay fila.
 */
export async function getAthleteThresholds(
  supabase: SC,
  athleteId: string,
): Promise<PhysiologyThresholds> {
  const { data, error } = await supabase
    .from("athlete_physiology")
    .select(
      "ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m",
    )
    .eq("athlete_id", athleteId)
    .maybeSingle();

  if (error) console.error("[metrics-sql.getAthleteThresholds]", error);

  return {
    ftpWatts: data?.ftp_watts ?? null,
    thresholdHr: data?.threshold_hr ?? null,
    maxHr: data?.max_hr ?? null,
    thresholdPaceSPerKm: data?.threshold_pace_s_per_km ?? null,
    cssSwimSPer100m: data?.css_swim_s_per_100m ?? null,
  };
}

interface TssDailyRow {
  start_date_local: string;
  tss: number | null;
}

/**
 * Devuelve la curva PMC del atleta durante los últimos `days` días (90 por
 * defecto). Agrupa por fecha local sumando TSS y delega en `computePMC`.
 */
export async function getAthletePMC(
  supabase: SC,
  athleteId: string,
  days = 90,
): Promise<PmcPoint[]> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);
  const sinceIso = since.toISOString();

  const { data, error } = await supabase
    .from("strava_activities")
    .select("start_date_local, tss")
    .eq("athlete_id", athleteId)
    .gte("start_date_local", sinceIso)
    .order("start_date_local", { ascending: true });

  if (error) {
    console.error("[metrics-sql.getAthletePMC]", error);
    return [];
  }

  const daily = new Map<string, number>();
  for (const row of (data ?? []) as TssDailyRow[]) {
    if (row.tss == null) continue;
    const date = row.start_date_local.slice(0, 10);
    daily.set(date, (daily.get(date) ?? 0) + Number(row.tss));
  }

  // Si no hay nada, devuelve serie vacía: el caller decide qué mostrar.
  if (daily.size === 0) return [];

  // Asegura un punto "ancla" hoy para que la EWMA llegue a hoy aunque la
  // última actividad sea de hace una semana.
  const todayIso = new Date().toISOString().slice(0, 10);
  if (!daily.has(todayIso)) daily.set(todayIso, 0);

  const series = Array.from(daily.entries())
    .map(([date, tss]) => ({ date, tss }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return computePMC(series, days);
}

/* -------------------------------------------------------- Forecast (A3) ---- */

interface FutureAssignmentRow {
  scheduled_date: string;
  workouts: {
    structure: unknown;
    workout_blocks: {
      structure: unknown;
      disciplines: { code: string } | null;
    } | null;
  } | null;
  workout_sessions: {
    disciplines: { code: string } | null;
  } | null;
}

/**
 * Devuelve histórico real (últimos `historicalDays`) + forecast futuro
 * (`futureDays`) usando TSS planeado de los `workout_assignments` futuros
 * del atleta.
 *
 * Cadena: para cada assignment futuro lee `workouts.structure` y la
 * disciplina (workout_blocks.disciplines.code o workout_sessions.disciplines.code),
 * estima TSS via `estimatePlannedTss`, agrupa por fecha y delega a
 * `computePmcForecast` partiendo del último punto histórico.
 *
 * RLS: filtra por la cadena `periodizations.athlete_id = athleteId` (no hay
 * `athlete_id` directo en `workout_assignments`).
 */
export async function getAthletePmcForecast(
  supabase: SC,
  athleteId: string,
  historicalDays = 30,
  futureDays = 60,
): Promise<{ historical: PmcPoint[]; forecast: PmcPoint[] }> {
  // Las TRES lecturas son independientes entre sí: el histórico no condiciona
  // qué assignments se piden (la ventana futura sale de la fecha de hoy, no del
  // último punto de la serie) y los umbrales no dependen de ninguna de las dos.
  // Encadenadas con `await` sumaban tres viajes a la base en serie; a la vez se
  // paga el más lento, no la suma (traído de entrenos-atleta, 413be85).
  //
  // Ningún resultado cambia: `lastH`, el filtro de fechas y la estimación de
  // TSS se calculan igual, con los tres valores ya resueltos. La única diferencia
  // es que los umbrales se leen también cuando la consulta de assignments falla
  // (antes no se llegaba a pedirlos); `getAthleteThresholds` nunca lanza.
  const today = todayIso();
  // Ventana futura: today+1 .. today+futureDays. Se filtra por atleta vía
  // periodizations.athlete_id con el join embebido (`!inner`).
  const fromIso = addDaysIso(today, 1);
  const toIso = addDaysIso(today, futureDays);

  const [historical, assignmentsRes, thresholds] = await Promise.all([
    getAthletePMC(supabase, athleteId, historicalDays),
    supabase
      .from("workout_assignments")
      .select(
        `
        scheduled_date,
        workouts (
          structure,
          workout_blocks ( structure, disciplines ( code ) )
        ),
        workout_sessions!workout_assignments_session_id_fkey (
          disciplines ( code )
        ),
        microcycles!inner (
          mesocycles!inner (
            periodizations!inner ( athlete_id )
          )
        )
      `,
      )
      .gte("scheduled_date", fromIso)
      .lte("scheduled_date", toIso)
      .eq("microcycles.mesocycles.periodizations.athlete_id", athleteId),
    // Los umbrales no se usan en la fórmula relativa, pero forman parte de la
    // API de `estimatePlannedTss`.
    getAthleteThresholds(supabase, athleteId),
  ]);

  const lastH: PmcPoint =
    historical.at(-1) ?? {
      date: today,
      tss: 0,
      ctl: 0,
      atl: 0,
      tsb: 0,
    };

  const { data, error } = assignmentsRes;
  if (error) {
    console.error("[metrics-sql.getAthletePmcForecast]", error);
    return { historical, forecast: [] };
  }

  // 4. estimar TSS por assignment y agregar por fecha.
  const plannedByDate = new Map<string, number>();
  for (const row of (data ?? []) as unknown as FutureAssignmentRow[]) {
    if (!row.workouts) continue;
    // Coalesce: usa workouts.structure si es válida; si no, cae a workout_blocks.structure.
    const structure = isValidStructure(row.workouts.structure)
      ? (row.workouts.structure as WorkoutStructure)
      : isValidStructure(row.workouts.workout_blocks?.structure)
        ? (row.workouts.workout_blocks!.structure as WorkoutStructure)
        : null;
    const discipline =
      asDiscipline(row.workouts.workout_blocks?.disciplines?.code) ??
      asDiscipline(row.workout_sessions?.disciplines?.code);
    if (!structure) continue;
    const tss = estimatePlannedTss(structure, discipline, thresholds);
    if (tss == null || tss <= 0) continue;
    const date = row.scheduled_date.slice(0, 10);
    plannedByDate.set(date, (plannedByDate.get(date) ?? 0) + tss);
  }

  // 5. forecast
  const forecast = computePmcForecast(lastH, plannedByDate, today, futureDays);
  return { historical, forecast };
}
