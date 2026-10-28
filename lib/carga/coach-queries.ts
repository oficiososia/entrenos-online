/**
 * Lecturas del coach sobre las ACTIVIDADES de un atleta (de cualquier fuente:
 * intervals.icu, ya fundidas por `lib/actividades/leer.ts`):
 * asignaciones de un rango (título, disciplina y estructura),
 * actividades recientes, zonas agregadas, los picos (potencia de bici y
 * ritmo de carrera) y lo hecho de cada asignación de un plan.
 *
 * Lo llaman las pestañas Actividades y Carga de la ficha
 * (`app/(app)/athletes/[id]/actividades/page.tsx`, `.../carga/page.tsx`) y,
 * para los tipos, `components/carga/activities-table.tsx`.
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
import type { ZoneBucket } from "@/lib/actividades/zones";
import {
  aggregateZones,
  type AggregatedZones,
  type AggregateZoneRow,
} from "@/lib/actividades/zones-aggregate";
import { cubosDeTp } from "./zonas-de-tp";
import { curvaDelRango, type CurvaDePotencia } from "@/lib/actividades/curva-de-potencia";
import { VENTANAS_DE_PICOS_S } from "@/lib/actividades/mmp-guardada";
import { curvaDeRitmoDelRango, type CurvaDeRitmo } from "./picos-de-carrera";
import { leerDatosDeTrainingPeaks, leerParaPicos } from "./lectura-de-picos";
import { asDisciplineCode } from "@/lib/workouts/codigos";
import { PRESETS_PICOS, rangoDePicos, type PresetPicos } from "./periodo-picos";
import type { Actividad } from "@/lib/actividades/fusion";
import type { Fuente } from "@/lib/actividades/reglas";
import { leerActividades } from "@/lib/actividades/leer";
import { aActividadDelDia, actividadDeCadaSesion } from "@/lib/actividades/hecho-del-dia";
import { medirAsignacion, type AsignacionContable } from "@/lib/periodization/totales-por-disciplina";
import type { AssignmentRow } from "@/lib/periodization/queries";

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
 * Las asignaciones de un atleta en un rango, con su título, disciplina y
 * estructura (de ellas sale el veredicto de cada actividad en la pestaña
 * Actividades). El coach las lee gracias a la RLS de `workout_assignments`.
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

    return {
      id: r.id,
      scheduled_date: r.scheduled_date,
      scheduled_time: r.scheduled_time,
      status,
      title,
      discipline_code: discipline,
      structure,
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
  const tp = idsTp.length > 0 ? await leerDatosDeTrainingPeaks(supabase, idsTp) : { ok: true as const, datos: new Map<string, unknown>() };
  if (!tp.ok) {
    console.error("[fetchAthleteZonas] trainingpeaks_activities", tp.error);
    return { ok: false, error: tp.error };
  }
  const datosTp = tp.datos;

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

/** Un rango de días (`desde: null` = sin límite). */
export interface RangoDeLectura {
  desde: string | null;
  hasta: string;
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
 * LO HECHO de cada asignación de un plan, para la vista de semanas
 * (components/periodization/microcycle-grid.tsx): la actividad que la cumple
 * —emparejada en la base (`matched_assignment_id`, de cualquier fuente) o
 * casada por día y deporte con una suelta (`actividadDeCadaSesion`,
 * lib/actividades/hecho-del-dia.ts: lo que llega por TrainingPeaks no se
 * empareja)— reducida a duración, distancia y TSS. Una sesión sin entrada
 * aquí no tiene actividad: si está marcada hecha es el caso (b) de
 * `estadoDelHecho`, «marcada sin datos».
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

/** Lo que `fetchHechoPorAsignacion` necesita de cada asignación. */
export type AsignacionParaLoHecho = AsignacionContable & Pick<AssignmentRow, "id" | "scheduled_date" | "status">;

export async function fetchHechoPorAsignacion(
  supabase: SupabaseClient,
  athleteId: string,
  asignaciones: readonly AsignacionParaLoHecho[],
): Promise<Record<string, HechoDeAsignacion>> {
  const out: Record<string, HechoDeAsignacion> = {};
  if (asignaciones.length === 0) return out;
  try {
    const fechas = asignaciones.map((a) => a.scheduled_date).sort();
    const [emparejadas, delRango] = await Promise.all([
      leerActividades(supabase, { athleteIds: [athleteId], asignaciones: asignaciones.map((a) => a.id) }),
      // Las sueltas de los días del plan, para casarlas por día y deporte.
      leerActividades(supabase, { athleteIds: [athleteId], desde: fechas[0]!, hasta: fechas[fechas.length - 1]! }),
    ]);
    if (!emparejadas.ok) {
      console.error("[fetchHechoPorAsignacion]", emparejadas.error);
      return out;
    }
    const porId = new Map<string, Actividad>();
    for (const a of emparejadas.actividades) porId.set(a.id, a);
    if (delRango.ok) {
      for (const a of delRango.actividades) if (!a.matched_assignment_id) porId.set(a.id, a);
    } else {
      console.error("[fetchHechoPorAsignacion] sueltas", delRango.error);
    }
    const sesiones = asignaciones.map((a) => {
      const m = medirAsignacion(a);
      return {
        id: a.id,
        fecha: a.scheduled_date,
        status: a.status,
        disciplina: m && !m.fuerza ? asDisciplineCode(m.code) : null,
        esFuerza: m?.fuerza === true,
        // La duración que manda: desempata varias del mismo deporte (la regla de la base).
        duracionS: m ? m.tramos.reduce<number | null>((t, x) => (x.segundos == null ? t : (t ?? 0) + x.segundos), null) : null,
      };
    });
    // Las emparejadas primero: la más antigua manda si una sesión tiene varias (como antes).
    const cumple = actividadDeCadaSesion(sesiones, [...porId.values()].map(aActividadDelDia));
    for (const [sesion, actividad] of cumple) {
      const a = porId.get(actividad);
      if (a) out[sesion] = { moving_time_s: a.moving_time_s, distance_m: a.distance_m, tss: a.tss };
    }
  } catch (err) {
    console.error("[fetchHechoPorAsignacion]", err);
  }
  return out;
}
