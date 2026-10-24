/**
 * Lecturas del coach sobre las ACTIVIDADES de un atleta (de cualquier fuente:
 * intervals.icu, ya fundidas por `lib/actividades/leer.ts`):
 * asignaciones de un rango con sus actividades emparejadas y veredicto,
 * actividades recientes, zonas agregadas, los picos (potencia de bici y
 * ritmo de carrera) y lo hecho de cada asignación de un plan.
 *
 * Lo llaman `app/(app)/athletes/[id]/analysis/page.tsx` y, para los tipos,
 * `components/carga/activities-table.tsx` y
 * `components/carga/compliance-calendar.tsx`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import {
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { computeVerdict, type Verdict } from "@/lib/actividades/match";
import type { ZoneBucket } from "@/lib/actividades/zones";
import {
  aggregateZones,
  type AggregatedZones,
  type AggregateZoneRow,
} from "@/lib/actividades/zones-aggregate";
import { cubosDeTp } from "./zonas-de-tp";
import { curvaDelRango, toMmpInputs, type CurvaDePotencia } from "@/lib/actividades/curva-de-potencia";
import { leerMmpGuardada, VENTANAS_DE_PICOS_S, type MmpGuardada } from "@/lib/actividades/mmp-guardada";
import { curvaDeRitmoDelRango, leerRitmoGuardado, ritmoDeActividad, type CurvaDeRitmo, type RitmoGuardado } from "./picos-de-carrera";
import { asDisciplineCode } from "@/lib/workouts/codigos";
import { PRESETS_PICOS, rangoDePicos, type PresetPicos } from "./periodo-picos";
import type { Actividad } from "@/lib/actividades/fusion";
import type { Fuente } from "@/lib/actividades/reglas";
import { esFaltaDeEsquema, leerActividades } from "@/lib/actividades/leer";

export interface ActivityLite {
  /** Id canónico (lib/actividades): el de intervals.icu (`i…`) o el de TrainingPeaks (`tp-…`). */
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
  /** Plataforma de origen según intervals.icu (GARMIN_CONNECT…) o TRAININGPEAKS. */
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
 * activities and a per-match verdict. The coach app can read these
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
    const lectura = await leerActividades(supabase, {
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
  const lectura = await leerActividades(supabase, {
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

/** Lo que pintan las dos tarjetas de tiempo en zonas: un fallo de lectura es `ok: false`, nunca «sin datos». */
export type LecturaDeZonas =
  | { ok: true; fc: AggregatedZones; potencia: AggregatedZones }
  | { ok: false; error: string };

/**
 * El tiempo en zonas del atleta en el PERIODO de la pestaña «Carga» (el mismo
 * que siguen la curva de potencia y la tabla de volúmenes): FC de todas las
 * disciplinas y potencia de ciclismo, en UNA lectura de actividades. Cada
 * sesión aporta sus cubos de intervals.icu (detalle) y, si no tiene,
 * los de su fila de TrainingPeaks (`HRZone*` / `PWRZone*` del CSV, guardados
 * en `trainingpeaks_activities.datos`: `cubosDeTp`). Las zonas que se pintan
 * son tantas como traiga la sesión que más trae (TrainingPeaks da hasta 7).
 */
export async function fetchAthleteZonas(
  supabase: SupabaseClient,
  athleteId: string,
  rango: { desde: string | null; hasta: string },
): Promise<LecturaDeZonas> {
  const lectura = await leerActividades(supabase, {
    athleteIds: [athleteId],
    desde: rango.desde ?? undefined,
    hasta: rango.hasta,
    detalle: ["hr_zone_buckets", "power_zone_buckets"],
  });
  if (!lectura.ok) {
    console.error("[fetchAthleteZonas]", lectura.error);
    return { ok: false, error: lectura.error };
  }

  const vacio = (b: unknown) => !Array.isArray(b) || b.length === 0;
  const idsTp = lectura.actividades.flatMap((a) =>
    a.trainingpeaks_id && (vacio(a.detalle?.hr_zone_buckets) || vacio(a.detalle?.power_zone_buckets)) ? [a.trainingpeaks_id] : [],
  );
  const datosTp = new Map<string, unknown>();
  for (let i = 0; i < idsTp.length; i += IDS_POR_CONSULTA_MMP) {
    const trozo = idsTp.slice(i, i + IDS_POR_CONSULTA_MMP);
    const r = await supabase.from("trainingpeaks_activities").select("id, datos").in("id", trozo);
    if (r.error) {
      console.error("[fetchAthleteZonas] trainingpeaks_activities", r.error);
      return { ok: false, error: r.error.message };
    }
    for (const f of (r.data ?? []) as Array<{ id: string; datos: unknown }>) datosTp.set(f.id, f.datos);
  }

  const rows: AggregateZoneRow[] = lectura.actividades.map((a) => {
    const hr = a.detalle?.hr_zone_buckets as AggregateZoneRow["hr_zone_buckets"] | undefined;
    const pw = a.detalle?.power_zone_buckets as AggregateZoneRow["power_zone_buckets"] | undefined;
    const tp = a.trainingpeaks_id ? datosTp.get(a.trainingpeaks_id) : undefined;
    return {
      sport_type: a.sport_type,
      start_date_local: a.start_date_local,
      hr_zone_buckets: !vacio(hr) ? hr! : cubosDeTp(tp, "hr"),
      power_zone_buckets: !vacio(pw) ? pw! : cubosDeTp(tp, "power"),
    };
  });
  const zonas = (m: "hr" | "power", disc: DisciplineCode | "all") => {
    const filtradas = rows.filter((r) => disc === "all" || sportToDiscipline(r.sport_type) === disc);
    const largo = Math.max(0, ...filtradas.map((r) => (m === "hr" ? r.hr_zone_buckets : r.power_zone_buckets)?.length ?? 0));
    return aggregateZones(rows, m, disc, largo > 0 ? Math.min(largo, 10) : undefined);
  };
  return { ok: true, fc: zonas("hr", "all"), potencia: zonas("power", "ciclismo") };
}

/* -------------------------------------------------------------------------- */
/* Los picos: potencia de bici (MMP) y ritmo de carrera — coach side.         */
/* No cached aquí; el caller usa el SupabaseClient ya construido (RLS-friendly).
   Sigue patrón de `fetchAthleteZonesAggregate`.                               */
/* -------------------------------------------------------------------------- */

/** Ids por consulta a `trainingpeaks_mmp` (una URL con cientos de ids se pasa de largo). */
const IDS_POR_CONSULTA_MMP = 100;

/**
 * La MMP guardada (de su fichero .FIT) de las sesiones de TrainingPeaks
 * `ids`, por id. Si la tabla `trainingpeaks_mmp` no existe todavía (migración
 * 20261015150000 sin aplicar), no hay ninguna guardada: el mapa sale vacío y
 * la curva es la de siempre. Cualquier OTRO fallo es un error: una curva sin
 * la potencia de TrainingPeaks diría «sin potencia» de salidas que la tienen.
 */
export async function leerMmpDeTrainingPeaks(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<{ ok: true; mmp: Map<string, MmpGuardada> } | { ok: false; error: string }> {
  const mmp = new Map<string, MmpGuardada>();
  const trozos: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA_MMP) trozos.push(ids.slice(i, i + IDS_POR_CONSULTA_MMP));
  const respuestas = await Promise.all(
    trozos.map((trozo) => supabase.from("trainingpeaks_mmp").select("actividad_id, mmp").in("actividad_id", trozo)),
  );
  for (const r of respuestas) {
    if (r.error) {
      if (esFaltaDeEsquema(r.error)) {
        console.warn("[leerMmpDeTrainingPeaks] trainingpeaks_mmp sin la migración 20261015150000: va sin la potencia de TrainingPeaks.");
        return { ok: true, mmp: new Map() };
      }
      return { ok: false, error: r.error.message };
    }
    for (const fila of (r.data ?? []) as Array<{ actividad_id: string; mmp: unknown }>) {
      const m = leerMmpGuardada(fila.mmp);
      if (m) mmp.set(fila.actividad_id, m);
    }
  }
  return { ok: true, mmp };
}

/** Un rango de días (`desde: null` = sin límite). */
export interface RangoDeLectura {
  desde: string | null;
  hasta: string;
}

/**
 * Lo agregado de los ficheros .FIT de las sesiones de TrainingPeaks `ids`: su
 * MMP (bici) y su ritmo por distancia (carrera; columna `ritmo`, migración
 * 20261021110000). Sin la tabla, nada guardado; sin la columna `ritmo`
 * (migración sin aplicar), solo la MMP. Cualquier OTRO fallo es un error.
 */
export async function leerAgregadosDeTrainingPeaks(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<{ ok: true; mmp: Map<string, MmpGuardada>; ritmo: Map<string, RitmoGuardado> } | { ok: false; error: string }> {
  const mmp = new Map<string, MmpGuardada>();
  const ritmo = new Map<string, RitmoGuardado>();
  const trozos: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA_MMP) trozos.push(ids.slice(i, i + IDS_POR_CONSULTA_MMP));
  // Los trozos EN PARALELO: en serie, un histórico de mil sesiones eran diez
  // idas y vueltas seguidas a la base (medido el 21-oct: ~1,8 s de la pestaña).
  const leerTodos = (columnas: string) =>
    Promise.all(trozos.map((trozo) => supabase.from("trainingpeaks_mmp").select(columnas).in("actividad_id", trozo)));
  let respuestas = await leerTodos("actividad_id, mmp, ritmo");
  if (respuestas.some((r) => r.error?.code === "42703")) {
    console.warn("[fetchAthletePicos] trainingpeaks_mmp sin la columna `ritmo` (migración 20261021110000): la curva de carrera va sin los ficheros de TrainingPeaks.");
    respuestas = await leerTodos("actividad_id, mmp");
  }
  for (const r of respuestas) {
    if (r.error) {
      if (esFaltaDeEsquema(r.error)) {
        console.warn("[fetchAthletePicos] trainingpeaks_mmp sin la migración 20261015150000: los picos van sin los ficheros de TrainingPeaks.");
        return { ok: true, mmp: new Map(), ritmo: new Map() };
      }
      return { ok: false, error: r.error.message };
    }
  }
  for (const r of respuestas) {
    for (const fila of (r.data ?? []) as unknown as Array<{ actividad_id: string; mmp: unknown; ritmo?: unknown }>) {
      const m = leerMmpGuardada(fila.mmp);
      if (m) mmp.set(fila.actividad_id, m);
      const t = leerRitmoGuardado(fila.ritmo);
      if (t) ritmo.set(fila.actividad_id, t);
    }
  }
  return { ok: true, mmp, ritmo };
}

/** Lo que pintan las dos curvas de picos y el modelo de potencia. */
export type LecturaDePicos =
  | {
      ok: true;
      potencia: { principal: CurvaDePotencia; comparado: CurvaDePotencia | null };
      ritmo: { principal: CurvaDeRitmo; comparado: CurvaDeRitmo | null };
      /** La curva de siempre (5 s → 1 h) del rango del modelo Monod-Scherrer. */
      modelo: CurvaDePotencia;
    }
  | { ok: false; error: string };

/**
 * LOS PICOS del atleta — la curva de potencia de bici (5 s → 3 h) y la de
 * ritmo de carrera (400 m → maratón) de un periodo y, si se pide, de otro con
 * que compararlo (`periodo-picos.ts`; por defecto el mejor histórico), más la
 * curva del rango del modelo de potencia. UNA lectura de actividades con sus
 * streams y sus best efforts cubre los tres rangos (`leerActividades` pagina:
 * el histórico no se corta en mil filas), y UNA de lo agregado de los .FIT de
 * TrainingPeaks, solo de las sesiones que no traen otra cosa.
 *
 * Un fallo de lectura es `ok: false`, NUNCA unas curvas vacías.
 */
export async function fetchAthletePicos(
  supabase: SupabaseClient,
  athleteId: string,
  rangos: { principal: RangoDeLectura; comparado: RangoDeLectura | null; modelo: RangoDeLectura },
): Promise<LecturaDePicos> {
  const todos = [rangos.principal, rangos.comparado, rangos.modelo].filter((r): r is RangoDeLectura => r != null);
  const desde = todos.some((r) => r.desde == null) ? undefined : todos.map((r) => r.desde!).sort()[0];
  const hasta = todos.map((r) => r.hasta).sort().at(-1)!;
  const l = await leerParaPicos(supabase, athleteId, desde, hasta);
  if (!l.ok) return l;
  const potencia = (x: RangoDeLectura) => curvaDelRango(l.acts, x.desde, x.hasta, l.mmpTp, VENTANAS_DE_PICOS_S);
  const ritmo = (x: RangoDeLectura) => curvaDeRitmoDelRango(l.acts, x.desde, x.hasta, l.ritmoTp);
  return {
    ok: true,
    potencia: { principal: potencia(rangos.principal), comparado: rangos.comparado ? potencia(rangos.comparado) : null },
    ritmo: { principal: ritmo(rangos.principal), comparado: rangos.comparado ? ritmo(rangos.comparado) : null },
    modelo: curvaDelRango(l.acts, rangos.modelo.desde, rangos.modelo.hasta, l.mmpTp),
  };
}

/** Las dos curvas de picos (potencia de bici y ritmo de carrera) de UN periodo. */
export interface PicosDeUnPeriodo {
  potencia: CurvaDePotencia;
  ritmo: CurvaDeRitmo;
}

/** Lo que pinta la tarjeta de picos con TODOS los periodos del selector ya calculados. */
export type LecturaDePicosDeTodosLosPeriodos =
  | {
      ok: true;
      /** Las curvas de cada periodo del selector (`PRESETS_PICOS`), con los días vistos desde `hoy`. */
      porPeriodo: Record<PresetPicos, PicosDeUnPeriodo>;
      /** La curva de siempre (5 s → 1 h) del rango del modelo Monod-Scherrer. */
      modelo: CurvaDePotencia;
    }
  | { ok: false; error: string };

/**
 * LOS PICOS DE TODOS LOS PERIODOS DEL SELECTOR de una vez — para que cambiar
 * de «Periodo» o de «Comparar con» sea instantáneo, sin volver al servidor.
 * UNA lectura (la del histórico, la misma que ya hace el periodo por defecto)
 * y las curvas de cada periodo calculadas en memoria con las MISMAS funciones
 * que `fetchAthletePicos`: la curva de un periodo es la misma sea el principal
 * o el comparado, y no depende de lo que se lea fuera de sus días.
 *
 * Medido el 21-oct (Gonzalo, 1388 sesiones de TrainingPeaks): cada cambio de
 * periodo era una página entera nueva (~70 consultas y 2-7 s en local); ahora
 * no hay ninguna.
 */
export async function fetchPicosDeTodosLosPeriodos(
  supabase: SupabaseClient,
  athleteId: string,
  hoy: string,
  modelo: RangoDeLectura,
): Promise<LecturaDePicosDeTodosLosPeriodos> {
  const rangos = PRESETS_PICOS.map((p) => rangoDePicos(p, hoy));
  const hasta = [...rangos.map((r) => r.hasta), modelo.hasta].sort().at(-1)!;
  const l = await leerParaPicos(supabase, athleteId, undefined, hasta);
  if (!l.ok) return l;
  const porPeriodo = Object.fromEntries(
    rangos.map((r) => [
      r.preset,
      {
        potencia: curvaDelRango(l.acts, r.desde, r.hasta, l.mmpTp, VENTANAS_DE_PICOS_S),
        ritmo: curvaDeRitmoDelRango(l.acts, r.desde, r.hasta, l.ritmoTp),
      },
    ]),
  ) as Record<PresetPicos, PicosDeUnPeriodo>;
  return { ok: true, porPeriodo, modelo: curvaDelRango(l.acts, modelo.desde, modelo.hasta, l.mmpTp) };
}

/**
 * La lectura de los picos: las actividades de `[desde, hasta]` con sus streams
 * y sus best efforts (`leerActividades` pagina: el histórico no se corta en mil
 * filas) y lo agregado de los .FIT de TrainingPeaks, solo de las sesiones que
 * no traen otra cosa. Un fallo es `ok: false`, NUNCA unas curvas vacías.
 */
async function leerParaPicos(
  supabase: SupabaseClient,
  athleteId: string,
  desde: string | undefined,
  hasta: string,
): Promise<
  | { ok: true; acts: Actividad[]; mmpTp: Map<string, MmpGuardada>; ritmoTp: Map<string, RitmoGuardado> }
  | { ok: false; error: string }
> {
  const lectura = await leerActividades(supabase, {
    athleteIds: [athleteId],
    desde,
    hasta,
    detalle: ["streams"],
  });
  if (!lectura.ok) {
    console.error("[fetchAthletePicos]", lectura.error);
    return { ok: false, error: lectura.error };
  }

  const sinRitmoPropio = new Map<string, RitmoGuardado>();
  const idsTp = lectura.actividades.flatMap((a) => {
    if (!a.trainingpeaks_id) return [];
    const d = sportToDiscipline(a.sport_type);
    if (d === "ciclismo" && toMmpInputs([a]).length === 0) return [a.trainingpeaks_id];
    if (d === "carrera" && ritmoDeActividad(a, sinRitmoPropio) == null) return [a.trainingpeaks_id];
    return [];
  });
  let mmpTp = new Map<string, MmpGuardada>();
  let ritmoTp = new Map<string, RitmoGuardado>();
  if (idsTp.length > 0) {
    const r = await leerAgregadosDeTrainingPeaks(supabase, idsTp);
    if (!r.ok) {
      console.error("[fetchAthletePicos] trainingpeaks_mmp", r.error);
      return { ok: false, error: r.error };
    }
    mmpTp = r.mmp;
    ritmoTp = r.ritmo;
  }
  return { ok: true, acts: lectura.actividades, mmpTp, ritmoTp };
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
    const lectura = await leerActividades(supabase, {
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
