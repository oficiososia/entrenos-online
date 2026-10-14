/**
 * LA ACTIVIDAD: una sesión que el atleta hizo, con N filas de fuente (hoy
 * `strava_activities`, `intervals_activities` y `trainingpeaks_activities`).
 * Puro: sin red y sin BD.
 *
 *  1. DETECTA qué filas son la misma sesión (`agruparFuentes`): el enlace
 *     guardado (`matched_strava_id`), el id exacto que da intervals.icu cuando
 *     la actividad le llegó de Strava, y si no, comienzo ± duración ± deporte
 *     con las tolerancias de `reglas.ts`. Una sesión de TrainingPeaks (que no
 *     trae hora, solo día) se casa con la fuente viva por día + familia de
 *     deporte + duración (`emparejarTp`); dos filas de TrainingPeaks NUNCA se
 *     funden entre sí (eso lo resuelve la huella al importar).
 *  2. FUNDE cada grupo campo a campo (`fusionar`): de cada campo, el primer
 *     valor no vacío según `REGLAS_FUSION`, y apunta de qué fuente salió. La
 *     fila REPRESENTANTE es la de Strava, y si no la de intervals.icu, y si no
 *     la de TrainingPeaks (que solo representa cuando va sola: entonces la
 *     actividad tiene día pero no hora, `sin_hora`).
 *
 * Lo llaman `lib/actividades/leer.ts` (toda lectura de actividades de las dos
 * apps pasa por ahí) y la traída de intervals.icu de la app del atleta (para
 * saber qué enlazar al guardar). El diseño, en
 * `docs/specs/actividades-multifuente/diseno.md` (entrenos-online).
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (cabecera ESPEJO idéntico en
 * entrenos-atleta).
 */

import type { ActivityForTss } from "@/lib/strava/metrics";
import type { ZoneBucket } from "@/lib/strava/zones";
import {
  CAMPOS_MEDIDOS,
  ORIGENES_STRAVA,
  REGLAS_FUSION,
  TOLERANCIA_DURACION,
  TOLERANCIA_DURACION_TP_S,
  TOLERANCIA_INICIO_MIN,
  TP_RELLENA_MEDIDO,
  TSS_RESPALDO_CARGA_INTERVALS,
  TSS_RESPALDO_TP,
  type CampoFusionable,
  type Fuente,
} from "./reglas";
import type { StreamsCompactos } from "./streams";

/* ------------------------------------------------------------- Las formas */

/** El detalle de una actividad (lo pesado: zonas, streams, vueltas…). */
export interface DetalleActividad {
  hr_zone_buckets: ZoneBucket[] | null;
  power_zone_buckets: ZoneBucket[] | null;
  /** Segundos por zona de ritmo (solo intervals.icu). */
  pace_zone_times: number[] | null;
  streams: StreamsCompactos | null;
  /** Vueltas, con la forma de las de Strava (las de intervals.icu se traducen al traerlas). */
  laps: unknown[] | null;
  splits_metric: unknown[] | null;
  best_efforts: unknown[] | null;
}

export type CampoDetalle = keyof DetalleActividad;

/** Una fila de `strava_activities` tal como la lee `leer.ts`. */
export interface FilaStrava {
  id: number;
  athlete_id: string;
  start_date?: string | null;
  start_date_local: string;
  name?: string | null;
  description?: string | null;
  sport_type?: string | null;
  distance_m?: number | string | null;
  moving_time_s?: number | null;
  elapsed_time_s?: number | null;
  total_elevation_gain?: number | string | null;
  average_speed_ms?: number | string | null;
  max_speed?: number | string | null;
  average_cadence?: number | string | null;
  average_swim_cadence?: number | string | null;
  pool_length?: number | string | null;
  average_heartrate?: number | string | null;
  max_heartrate?: number | string | null;
  has_heartrate?: boolean | null;
  average_watts?: number | string | null;
  weighted_average_watts?: number | string | null;
  max_watts?: number | string | null;
  device_watts?: boolean | null;
  kilojoules?: number | string | null;
  calories?: number | string | null;
  trainer?: boolean | null;
  commute?: boolean | null;
  device_name?: string | null;
  suffer_score?: number | null;
  map_polyline?: string | null;
  weather?: unknown;
  tss?: number | string | null;
  if_factor?: number | string | null;
  manual_pair?: boolean | null;
  matched_assignment_id?: string | null;
  /** Solo si se pidió detalle; `null` = se pidió y no hay fila de detalle. */
  detalle?: Partial<DetalleActividad> | null;
}

/** Una fila de `intervals_activities` tal como la lee `leer.ts`. */
export interface FilaIntervals {
  id: string;
  athlete_id: string;
  /** Plataforma de origen DENTRO de intervals.icu (GARMIN_CONNECT, STRAVA…). */
  source?: string | null;
  external_id?: string | null;
  /** El id de Strava que intervals.icu conoce para esta actividad (columna nueva). */
  strava_id?: string | null;
  start_date?: string | null;
  start_date_local: string;
  type?: string | null;
  name?: string | null;
  description?: string | null;
  distance_m?: number | string | null;
  moving_time_s?: number | null;
  elapsed_time_s?: number | null;
  total_elevation_gain?: number | string | null;
  average_speed?: number | string | null;
  max_speed?: number | string | null;
  average_heartrate?: number | string | null;
  max_heartrate?: number | string | null;
  has_heartrate?: boolean | null;
  average_watts?: number | string | null;
  weighted_average_watts?: number | string | null;
  max_watts?: number | string | null;
  device_watts?: boolean | null;
  average_cadence?: number | string | null;
  calories?: number | string | null;
  kilojoules?: number | string | null;
  pool_length?: number | string | null;
  trainer?: boolean | null;
  commute?: boolean | null;
  device_name?: string | null;
  /** Su carga (`icu_training_load`): un TSS calculado por ELLOS. */
  training_load?: number | null;
  /** Su intensidad (`icu_intensity`), en tanto por cien. */
  intensity?: number | string | null;
  /** NUESTRO TSS cuando esta fila es la representante (columna nueva). */
  tss?: number | string | null;
  if_factor?: number | string | null;
  manual_pair?: boolean | null;
  matched_strava_id?: number | string | null;
  matched_assignment_id?: string | null;
  detalle?: Partial<DetalleActividad> | null;
}

/**
 * Una fila de `trainingpeaks_activities` tal como la lee `leer.ts`. No trae
 * hora: `workout_day` es el día del calendario de TrainingPeaks y
 * `start_date_local` es la medianoche UTC de ese día (la base lo calcula), de
 * modo que ordenar y agrupar por día funciona igual que con las otras fuentes.
 */
export interface FilaTp {
  /** Texto: `tp-<uuid>`. */
  id: string;
  athlete_id: string;
  /** `AAAA-MM-DD`: el día de la sesión. Lo único fiable de su comienzo. */
  workout_day: string;
  /** Medianoche UTC de `workout_day` (no es una hora real). */
  start_date_local: string;
  /** En el vocabulario de Strava (`Ride`, `Run`, `WeightTraining`, `Workout`…). */
  sport_type?: string | null;
  name?: string | null;
  /** La duración total que da TrainingPeaks, en segundos. */
  moving_time_s?: number | null;
  distance_m?: number | string | null;
  average_heartrate?: number | string | null;
  max_heartrate?: number | string | null;
  average_watts?: number | string | null;
  max_watts?: number | string | null;
  kilojoules?: number | string | null;
  average_speed_ms?: number | string | null;
  max_speed?: number | string | null;
  average_cadence?: number | string | null;
  max_cadence?: number | string | null;
  /** Lo que el atleta declaró de la sesión. */
  rpe?: number | string | null;
  sensacion?: number | string | null;
  comentario_atleta?: string | null;
  comentario_entrenador?: string | null;
  /** NUESTRO TSS cuando esta fila es la representante (va sola). Nunca el de TrainingPeaks. */
  tss?: number | string | null;
  if_factor?: number | string | null;
  /** El TSS/IF que calculó TrainingPeaks: referencia, nunca carga (`TSS_RESPALDO_TP`). */
  tss_tp?: number | string | null;
  if_tp?: number | string | null;
  /** Solo si se pidió detalle: TrainingPeaks no tiene, así que es `null`. */
  detalle?: Partial<DetalleActividad> | null;
}

/**
 * Un grupo de filas que son LA MISMA sesión. Al menos una no es nula. `tp` es
 * opcional para que quien construye un grupo solo con las dos fuentes vivas
 * (`{ strava, intervals }`) siga compilando; `agruparFuentes` lo pone siempre.
 */
export interface GrupoDeFuentes {
  strava: FilaStrava | null;
  intervals: FilaIntervals | null;
  tp?: FilaTp | null;
}

/** La actividad canónica: lo que lee todo el que pregunta por «lo hecho». */
export interface Actividad {
  /**
   * Id canónico, TEXTO: el de Strava en decimal si tiene fila de Strava (así
   * no se rompe ningún enlace que ya existiera); si no, el de intervals.icu,
   * que ya empieza por `i`; si no, el de TrainingPeaks, que empieza por `tp-`.
   */
  id: string;
  strava_id: number | null;
  intervals_id: string | null;
  /** `tp-<uuid>` si TrainingPeaks la trae. */
  trainingpeaks_id: string | null;
  athlete_id: string;
  /** Qué fuentes la traen (orden fijo: strava, intervals, trainingpeaks). */
  fuentes: Fuente[];
  /** Plataforma de origen según intervals.icu (GARMIN_CONNECT, COROS…), o STRAVA. */
  origen: string | null;
  /**
   * Ninguna de sus fuentes es independiente de Strava (solo Strava, o
   * intervals.icu reenviando lo que importó de Strava). La licencia de Strava
   * prohíbe meter sus datos en la IA: ver el diseño, §5. Una fila de
   * TrainingPeaks cuenta como fuente independiente solo si APORTA lo medido
   * (va sola, o `TP_RELLENA_MEDIDO`): Strava + los comentarios de
   * TrainingPeaks sigue siendo `solo_strava`, porque el pulso, la potencia y
   * el tiempo siguen siendo de Strava.
   */
  solo_strava: boolean;
  /**
   * Esta actividad tiene DÍA pero no hora: su fila representante es la de
   * TrainingPeaks (`start_date` es `null` y `start_date_local` es la medianoche
   * del día). Quien pinte horas no debe pintar una hora inventada.
   */
  sin_hora: boolean;
  /** De qué fuente salió cada campo fundido. */
  procedencia: Partial<Record<CampoFusionable, Fuente>>;

  start_date: string | null;
  start_date_local: string;
  name: string | null;
  description: string | null;
  sport_type: string | null;
  distance_m: number | null;
  moving_time_s: number | null;
  elapsed_time_s: number | null;
  total_elevation_gain: number | null;
  average_speed_ms: number | null;
  max_speed: number | null;
  average_cadence: number | null;
  average_swim_cadence: number | null;
  pool_length: number | null;
  average_heartrate: number | null;
  max_heartrate: number | null;
  has_heartrate: boolean;
  average_watts: number | null;
  weighted_average_watts: number | null;
  max_watts: number | null;
  device_watts: boolean | null;
  kilojoules: number | null;
  calories: number | null;
  trainer: boolean | null;
  commute: boolean | null;
  device_name: string | null;
  suffer_score: number | null;
  map_polyline: string | null;
  weather: unknown;

  /** Lo que el atleta declaró de la sesión (solo TrainingPeaks lo trae). */
  rpe: number | null;
  sensacion: number | null;
  comentario_atleta: string | null;
  comentario_entrenador: string | null;

  /** TSS de la actividad (ver `tss_procedencia`). */
  tss: number | null;
  if_factor: number | null;
  /**
   * `propio` = el NUESTRO, guardado en la fila representante; `intervals` = no
   * hay propio y se tomó la carga de intervals.icu (`TSS_RESPALDO_CARGA_INTERVALS`);
   * `trainingpeaks` = no hay propio y se tomó el que calculó TrainingPeaks
   * (`TSS_RESPALDO_TP`, apagado hoy).
   */
  tss_procedencia: "propio" | "intervals" | "trainingpeaks" | null;
  /** La carga de intervals.icu, tal cual (para contrastar con la nuestra). */
  carga_intervals: number | null;

  matched_assignment_id: string | null;
  manual_pair: boolean;
  /** `null` si no se pidió detalle. */
  detalle: DetalleActividad | null;
}

/* ------------------------------------------------------------ Utilidades */

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

function vacio(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/* -------------------------------------------------------------- Deporte */

/**
 * Familia del deporte (nado / bici / carrera), en el vocabulario de cualquiera
 * de las dos plataformas. Es lo único que necesita la detección: una salida en
 * rodillo y la misma en carretera no van a coincidir en hora de todos modos.
 */
export function familiaDeporte(type: string | null | undefined): string | null {
  if (!type) return null;
  const t = type.toLowerCase();
  if (t.includes("swim")) return "swim";
  if (t.includes("ride") || t.includes("bike") || t.includes("cycl")) return "ride";
  if (t.includes("run") || t.includes("walk") || t.includes("hike")) return "run";
  return t;
}

/**
 * El tipo de intervals.icu en el vocabulario de Strava, que es el que entiende
 * todo lo de aguas abajo (`sportToDiscipline`, las etiquetas…). Coinciden casi
 * todos; estos son los que intervals.icu tiene y Strava no.
 */
const TIPO_INTERVALS_A_STRAVA: Readonly<Record<string, string>> = {
  OpenWaterSwim: "Swim",
  TrackRide: "Ride",
  Cyclocross: "GravelRide",
  VirtualRow: "Rowing",
};

export function deporteComoStrava(type: string | null | undefined): string | null {
  if (!type) return null;
  return TIPO_INTERVALS_A_STRAVA[type] ?? type;
}

/* ------------------------------------------------------------ Detección */

/** Lo mínimo para decidir si dos filas son la misma sesión. */
export interface CandidataSesion {
  /** Comienzo en hora local, ISO. */
  startLocal: string;
  /** Duración en movimiento, en segundos. */
  movingTimeS: number | null;
  /** Deporte, en el vocabulario de cualquiera de las dos plataformas. */
  type: string | null;
}

/**
 * La hora LOCAL como instante comparable. Es hora de reloj de pared, venga
 * como venga escrita: intervals.icu la da sin zona (`2026-08-20T07:00:00`) y
 * la base la devuelve con `+00:00`. `new Date` leería la primera en la zona
 * del servidor y la segunda en UTC — horas de diferencia según dónde corra.
 * Se toman los 19 primeros caracteres y se leen como UTC.
 */
function instanteLocal(s: string): number {
  const pared = s.replace(" ", "T").slice(0, 19);
  return new Date(`${pared}Z`).getTime();
}

function minutosEntre(a: string, b: string): number | null {
  const ta = instanteLocal(a);
  const tb = instanteLocal(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  return Math.abs(ta - tb) / 60000;
}

/** ¿Son plausiblemente la misma sesión? (sin id común) */
export function pareceLaMisma(a: CandidataSesion, b: CandidataSesion): boolean {
  const separacion = minutosEntre(a.startLocal, b.startLocal);
  if (separacion === null || separacion > TOLERANCIA_INICIO_MIN) return false;

  const fa = familiaDeporte(a.type);
  const fb = familiaDeporte(b.type);
  // Si alguna no dice deporte, no se descarta por eso: la hora ya es una
  // señal fuerte. Si las dos lo dicen y no coinciden, son distintas.
  if (fa && fb && fa !== fb) return false;

  const da = a.movingTimeS;
  const db = b.movingTimeS;
  if (da && db) {
    const mayor = Math.max(da, db);
    if (Math.abs(da - db) / mayor > TOLERANCIA_DURACION) return false;
  }
  return true;
}

/**
 * El id de Strava que intervals.icu conoce para esta fila: su campo
 * `strava_id`, o el `external_id` cuando la actividad le llegó de Strava.
 */
export function idStravaConocido(f: FilaIntervals): string | null {
  const directo = texto(f.strava_id);
  if (directo) return directo;
  if (f.source === "STRAVA") return texto(f.external_id);
  return null;
}

function candidataStrava(s: FilaStrava): CandidataSesion {
  return { startLocal: s.start_date_local, movingTimeS: s.moving_time_s ?? null, type: s.sport_type ?? null };
}

function candidataIntervals(i: FilaIntervals): CandidataSesion {
  return { startLocal: i.start_date_local, movingTimeS: i.moving_time_s ?? null, type: i.type ?? null };
}

/**
 * Para cada fila de intervals.icu, el id de su gemela de Strava DENTRO del
 * lote (o `null`). En orden: el enlace guardado, el id exacto, la cercanía.
 * Cada fila de Strava se empareja UNA sola vez: un día de doble sesión no
 * puede reclamar la misma dos veces. Entre varias candidatas cercanas, gana la
 * de comienzo más próximo.
 *
 * Una fila con enlace guardado a una de Strava que NO está en el lote sale
 * como `"fuera"`: su gemela existe, solo que no se ha leído; no es una
 * actividad por sí misma (la regla de la base, ver el diseño §1).
 */
export function detectarGemelas(
  intervals: readonly FilaIntervals[],
  strava: readonly FilaStrava[],
): Map<string, number | "fuera" | null> {
  const porId = new Map<string, FilaStrava>();
  for (const s of strava) porId.set(String(s.id), s);

  const usadas = new Set<number>();
  const out = new Map<string, number | "fuera" | null>();

  // 1. El enlace guardado.
  for (const i of intervals) {
    const enlace = num(i.matched_strava_id);
    if (enlace == null) continue;
    const s = porId.get(String(enlace));
    if (s && !usadas.has(s.id)) {
      out.set(i.id, s.id);
      usadas.add(s.id);
    } else {
      out.set(i.id, "fuera");
    }
  }

  // 2. El id exacto.
  for (const i of intervals) {
    if (out.has(i.id)) continue;
    const conocido = idStravaConocido(i);
    const s = conocido ? porId.get(conocido) : undefined;
    if (s && !usadas.has(s.id)) {
      out.set(i.id, s.id);
      usadas.add(s.id);
    }
  }

  // 3. La cercanía, sobre lo que quede libre: todas las parejas plausibles,
  //    de la más próxima a la más lejana, y cada fila entra en una sola.
  const parejas: { icu: string; strava: number; sep: number }[] = [];
  for (const i of intervals) {
    if (out.has(i.id)) continue;
    const ci = candidataIntervals(i);
    for (const s of strava) {
      if (usadas.has(s.id)) continue;
      const cs = candidataStrava(s);
      if (!pareceLaMisma(ci, cs)) continue;
      parejas.push({ icu: i.id, strava: s.id, sep: minutosEntre(ci.startLocal, cs.startLocal) ?? Infinity });
    }
  }
  parejas.sort((a, b) => a.sep - b.sep);
  for (const p of parejas) {
    if (out.has(p.icu) || usadas.has(p.strava)) continue;
    out.set(p.icu, p.strava);
    usadas.add(p.strava);
  }
  for (const i of intervals) if (!out.has(i.id)) out.set(i.id, null);

  return out;
}

/**
 * Para cada fila de TrainingPeaks, el índice (en `grupos`) del grupo VIVO
 * (Strava y/o intervals.icu) de su misma sesión, o `null` si va sola.
 *
 * TrainingPeaks no trae hora, así que la regla de comienzo ± 20 min no vale:
 * una fila de TrainingPeaks es la misma sesión que un grupo vivo si
 *   · es el mismo DÍA local (el día de `start_date_local` del grupo vivo contra
 *     el `workout_day` de la fila),
 *   · es de la misma familia de deporte (si alguna no dice deporte, no se
 *     descarta por eso, como en `pareceLaMisma`), y
 *   · la duración está a `TOLERANCIA_DURACION` o a `TOLERANCIA_DURACION_TP_S`
 *     segundos, lo que dé más margen (si alguna no la dice, no se descarta;
 *     pero entonces pierde ante cualquier candidata con duración).
 *
 * Entre varias candidatas gana la de duración más cercana, y cada fila entra en
 * una sola pareja: un día de doble sesión no puede hacer que dos filas de
 * TrainingPeaks reclamen el mismo grupo ni que un grupo reclame dos. El
 * reparto es global (todas las parejas plausibles, de la más próxima a la más
 * lejana) y no fila a fila: el resultado no depende del orden de lectura.
 *
 * Las filas de TrainingPeaks NUNCA se emparejan entre sí.
 */
export function emparejarTp(
  grupos: readonly GrupoDeFuentes[],
  tp: readonly FilaTp[],
): Map<string, number | null> {
  // Sin duración en alguna de las dos, la pareja vale pero es la peor.
  const SIN_DURACION = 1;

  const parejas: { fila: number; grupo: number; separacion: number }[] = [];
  tp.forEach((t, fila) => {
    const familiaTp = familiaDeporte(t.sport_type);
    grupos.forEach((g, grupo) => {
      const viva = g.strava ?? g.intervals;
      if (!viva) return;
      if (viva.start_date_local.slice(0, 10) !== t.workout_day.slice(0, 10)) return;

      const tipoVivo = g.strava?.sport_type ?? g.intervals?.type;
      const familiaVivo = familiaDeporte(tipoVivo);
      if (familiaTp && familiaVivo && familiaTp !== familiaVivo) return;

      const duracionVivo = g.strava?.moving_time_s ?? g.intervals?.moving_time_s ?? null;
      const duracionTp = t.moving_time_s ?? null;
      let separacion = SIN_DURACION;
      if (duracionVivo && duracionTp) {
        const diferencia = Math.abs(duracionVivo - duracionTp);
        separacion = diferencia / Math.max(duracionVivo, duracionTp);
        if (separacion > TOLERANCIA_DURACION && diferencia > TOLERANCIA_DURACION_TP_S) return;
      }
      parejas.push({ fila, grupo, separacion });
    });
  });
  parejas.sort((a, b) => a.separacion - b.separacion || a.fila - b.fila || a.grupo - b.grupo);

  const out = new Map<string, number | null>();
  const gruposUsados = new Set<number>();
  for (const p of parejas) {
    const id = tp[p.fila].id;
    if (out.has(id) || gruposUsados.has(p.grupo)) continue;
    out.set(id, p.grupo);
    gruposUsados.add(p.grupo);
  }
  for (const t of tp) if (!out.has(t.id)) out.set(t.id, null);
  return out;
}

/**
 * Las filas de las tres fuentes, agrupadas por sesión. `tp` es opcional: sin
 * filas de TrainingPeaks es exactamente el agrupado de las dos fuentes vivas.
 */
export function agruparFuentes(
  strava: readonly FilaStrava[],
  intervals: readonly FilaIntervals[],
  tp: readonly FilaTp[] = [],
): GrupoDeFuentes[] {
  const gemelas = detectarGemelas(intervals, strava);
  const icuDeStrava = new Map<number, FilaIntervals>();
  const grupos: GrupoDeFuentes[] = [];

  for (const i of intervals) {
    const g = gemelas.get(i.id);
    if (g === "fuera") continue;
    if (typeof g === "number") icuDeStrava.set(g, i);
    else grupos.push({ strava: null, intervals: i, tp: null });
  }
  for (const s of strava) {
    grupos.push({ strava: s, intervals: icuDeStrava.get(s.id) ?? null, tp: null });
  }

  // TrainingPeaks al final: casa con grupos ya formados, o va sola.
  if (tp.length > 0) {
    const pareja = emparejarTp(grupos, tp);
    for (const t of tp) {
      const g = pareja.get(t.id);
      if (g != null) grupos[g].tp = t;
      else grupos.push({ strava: null, intervals: null, tp: t });
    }
  }
  return grupos;
}

/* -------------------------------------------------------------- Fusión */

/** Los valores de resumen de cada fuente, ya en el vocabulario común. */
type Resumen = Partial<Record<CampoFusionable, unknown>>;

function resumenStrava(s: FilaStrava): Resumen {
  return {
    name: texto(s.name),
    description: texto(s.description),
    sport_type: texto(s.sport_type),
    start_date: texto(s.start_date),
    start_date_local: s.start_date_local,
    distance_m: num(s.distance_m),
    moving_time_s: num(s.moving_time_s),
    elapsed_time_s: num(s.elapsed_time_s),
    total_elevation_gain: num(s.total_elevation_gain),
    average_speed_ms: num(s.average_speed_ms),
    max_speed: num(s.max_speed),
    average_cadence: num(s.average_cadence),
    pool_length: num(s.pool_length),
    average_heartrate: num(s.average_heartrate),
    max_heartrate: num(s.max_heartrate),
    average_watts: num(s.average_watts),
    weighted_average_watts: num(s.weighted_average_watts),
    max_watts: num(s.max_watts),
    kilojoules: num(s.kilojoules),
    calories: num(s.calories),
    trainer: s.trainer ?? null,
    commute: s.commute ?? null,
    device_name: texto(s.device_name),
    map_polyline: texto(s.map_polyline),
  };
}

function resumenIntervals(i: FilaIntervals): Resumen {
  return {
    name: texto(i.name),
    description: texto(i.description),
    sport_type: deporteComoStrava(texto(i.type)),
    start_date: texto(i.start_date),
    start_date_local: i.start_date_local,
    distance_m: num(i.distance_m),
    moving_time_s: num(i.moving_time_s),
    elapsed_time_s: num(i.elapsed_time_s),
    total_elevation_gain: num(i.total_elevation_gain),
    average_speed_ms: num(i.average_speed),
    max_speed: num(i.max_speed),
    average_cadence: num(i.average_cadence),
    pool_length: num(i.pool_length),
    average_heartrate: num(i.average_heartrate),
    max_heartrate: num(i.max_heartrate),
    average_watts: num(i.average_watts),
    weighted_average_watts: num(i.weighted_average_watts),
    max_watts: num(i.max_watts),
    kilojoules: num(i.kilojoules),
    calories: num(i.calories),
    trainer: i.trainer ?? null,
    commute: i.commute ?? null,
    device_name: texto(i.device_name),
    map_polyline: null,
  };
}

function resumenTp(t: FilaTp): Resumen {
  return {
    name: texto(t.name),
    sport_type: texto(t.sport_type),
    // Sin hora: la fila trae el día y nada más. `start_date` (el instante real)
    // queda vacío para que `sin_hora` sea verdad; `start_date_local` es la
    // medianoche del día, que ordena y agrupa pero no es una hora.
    start_date: null,
    start_date_local: t.start_date_local,
    distance_m: num(t.distance_m),
    moving_time_s: num(t.moving_time_s),
    average_speed_ms: num(t.average_speed_ms),
    max_speed: num(t.max_speed),
    average_cadence: num(t.average_cadence),
    average_heartrate: num(t.average_heartrate),
    max_heartrate: num(t.max_heartrate),
    average_watts: num(t.average_watts),
    max_watts: num(t.max_watts),
    kilojoules: num(t.kilojoules),
    rpe: num(t.rpe),
    sensacion: num(t.sensacion),
    comentario_atleta: texto(t.comentario_atleta),
    comentario_entrenador: texto(t.comentario_entrenador),
  };
}

const CAMPOS_DETALLE: readonly CampoDetalle[] = [
  "hr_zone_buckets",
  "power_zone_buckets",
  "pace_zone_times",
  "streams",
  "laps",
  "splits_metric",
  "best_efforts",
];

/** Elige, por la regla del campo, el primer valor no vacío. */
function elegir(
  campo: CampoFusionable,
  valores: Partial<Record<Fuente, unknown>>,
  reglas: Readonly<Record<CampoFusionable, readonly Fuente[]>>,
): { valor: unknown; fuente: Fuente | null } {
  for (const f of reglas[campo]) {
    const v = valores[f];
    if (!vacio(v)) return { valor: v, fuente: f };
  }
  return { valor: null, fuente: null };
}

/**
 * Funde un grupo en UNA actividad. De cada campo, el primer valor no vacío
 * según `reglas` (por defecto `REGLAS_FUSION`): si el pulso solo viene en una
 * fuente, se toma de esa.
 */
export function fusionar(
  grupo: GrupoDeFuentes,
  reglas: Readonly<Record<CampoFusionable, readonly Fuente[]>> = REGLAS_FUSION,
): Actividad {
  const { strava: s, intervals: i } = grupo;
  const tp = grupo.tp ?? null;
  const representante = s ?? i ?? tp;
  if (!representante) throw new Error("fusionar: grupo vacío");

  const rs = s ? resumenStrava(s) : {};
  const ri = i ? resumenIntervals(i) : {};
  const rt = tp ? resumenTp(tp) : {};
  const procedencia: Partial<Record<CampoFusionable, Fuente>> = {};
  const res: Resumen = {};

  // TrainingPeaks rellena lo medido solo si va sola (no hay con qué mezclarla)
  // o si `TP_RELLENA_MEDIDO` lo permite: ver el porqué en `reglas.ts`.
  const tpRellenaMedido = TP_RELLENA_MEDIDO || (!s && !i);

  for (const campo of Object.keys(reglas) as CampoFusionable[]) {
    if ((CAMPOS_DETALLE as readonly string[]).includes(campo)) continue;
    const deTp = !tpRellenaMedido && CAMPOS_MEDIDOS.includes(campo) ? undefined : rt[campo];
    const { valor, fuente } = elegir(
      campo,
      { strava: rs[campo], intervals: ri[campo], trainingpeaks: deTp },
      reglas,
    );
    res[campo] = valor;
    if (fuente) procedencia[campo] = fuente;
  }

  // El detalle, solo si alguna de las fuentes lo trae (se pidió). TrainingPeaks
  // no tiene detalle: si se pidió, sale vacío, no ausente.
  let detalle: DetalleActividad | null = null;
  if ((s && s.detalle !== undefined) || (i && i.detalle !== undefined) || (tp && tp.detalle !== undefined)) {
    const ds = s?.detalle ?? {};
    const di = i?.detalle ?? {};
    const d: Record<string, unknown> = {};
    for (const campo of CAMPOS_DETALLE) {
      const { valor, fuente } = elegir(campo, { strava: ds[campo], intervals: di[campo] }, reglas);
      d[campo] = valor;
      if (fuente) procedencia[campo] = fuente;
    }
    detalle = d as unknown as DetalleActividad;
  }

  // El TSS: el NUESTRO, de la representante (o de la otra si allí falta); si
  // no hay, la carga de intervals.icu. El de TrainingPeaks (`tss_tp`) no entra
  // salvo que `TSS_RESPALDO_TP` lo permita. `tp.tss` es NUESTRO (lo calcula el
  // recálculo de TSS con los umbrales del atleta, sobre lo único que trae
  // TrainingPeaks), y solo lo escribe cuando la fila va sola.
  const tssS = num(s?.tss);
  const tssI = num(i?.tss);
  const tssT = num(tp?.tss);
  let tss: number | null = null;
  let ifFactor: number | null = null;
  let tssProcedencia: Actividad["tss_procedencia"] = null;
  if (tssS != null) {
    tss = tssS;
    ifFactor = num(s?.if_factor);
    tssProcedencia = "propio";
  } else if (tssI != null) {
    tss = tssI;
    ifFactor = num(i?.if_factor);
    tssProcedencia = "propio";
  } else if (tssT != null) {
    tss = tssT;
    ifFactor = num(tp?.if_factor);
    tssProcedencia = "propio";
  } else if (TSS_RESPALDO_CARGA_INTERVALS && i && (num(i.training_load) ?? 0) > 0) {
    tss = num(i.training_load);
    const intensidad = num(i.intensity);
    ifFactor = intensidad != null ? Math.round(intensidad * 10) / 1000 : null;
    tssProcedencia = "intervals";
  } else if (TSS_RESPALDO_TP && (num(tp?.tss_tp) ?? 0) > 0) {
    tss = num(tp?.tss_tp);
    ifFactor = num(tp?.if_tp);
    tssProcedencia = "trainingpeaks";
  }

  // El emparejado con el plan: el de la fila que lo tenga (la de Strava
  // primero, que es la representante).
  const conAsignacion = s?.matched_assignment_id ? s : i?.matched_assignment_id ? i : null;

  const fuentes: Fuente[] = [];
  if (s) fuentes.push("strava");
  if (i) fuentes.push("intervals");
  if (tp) fuentes.push("trainingpeaks");
  const origen = texto(i?.source) ?? (s ? "STRAVA" : tp ? "TRAININGPEAKS" : null);
  const icuIndependiente = !!i && !ORIGENES_STRAVA.includes(texto(i.source) ?? "");
  // TrainingPeaks solo es una fuente independiente de Strava si APORTA lo
  // medido (ver `tpRellenaMedido`): sus comentarios y su RPE no hacen que el
  // pulso o la potencia dejen de ser de Strava.
  const tpIndependiente = !!tp && tpRellenaMedido;

  const heartrate =
    s?.has_heartrate === true ||
    i?.has_heartrate === true ||
    (res.average_heartrate != null && (res.average_heartrate as number) > 0);

  return {
    id: s ? String(s.id) : (i?.id ?? tp?.id ?? ""),
    strava_id: s ? s.id : null,
    intervals_id: i ? i.id : null,
    trainingpeaks_id: tp ? tp.id : null,
    athlete_id: representante.athlete_id,
    fuentes,
    origen,
    solo_strava: !icuIndependiente && !tpIndependiente,
    sin_hora: !s && !i,
    procedencia,

    start_date: (res.start_date as string | null) ?? null,
    start_date_local: (res.start_date_local as string | null) ?? representante.start_date_local,
    name: (res.name as string | null) ?? null,
    description: (res.description as string | null) ?? null,
    sport_type: (res.sport_type as string | null) ?? null,
    distance_m: res.distance_m as number | null,
    moving_time_s: res.moving_time_s as number | null,
    elapsed_time_s: res.elapsed_time_s as number | null,
    total_elevation_gain: res.total_elevation_gain as number | null,
    average_speed_ms: res.average_speed_ms as number | null,
    max_speed: res.max_speed as number | null,
    average_cadence: res.average_cadence as number | null,
    average_swim_cadence: num(s?.average_swim_cadence),
    pool_length: res.pool_length as number | null,
    average_heartrate: res.average_heartrate as number | null,
    max_heartrate: res.max_heartrate as number | null,
    has_heartrate: heartrate,
    average_watts: res.average_watts as number | null,
    weighted_average_watts: res.weighted_average_watts as number | null,
    max_watts: res.max_watts as number | null,
    device_watts: s?.device_watts ?? i?.device_watts ?? null,
    kilojoules: res.kilojoules as number | null,
    calories: res.calories as number | null,
    trainer: (res.trainer as boolean | null) ?? null,
    commute: (res.commute as boolean | null) ?? null,
    device_name: (res.device_name as string | null) ?? null,
    suffer_score: s?.suffer_score ?? null,
    map_polyline: (res.map_polyline as string | null) ?? null,
    weather: s?.weather ?? null,

    rpe: num(res.rpe),
    sensacion: num(res.sensacion),
    comentario_atleta: texto(res.comentario_atleta),
    comentario_entrenador: texto(res.comentario_entrenador),

    tss,
    if_factor: ifFactor,
    tss_procedencia: tssProcedencia,
    carga_intervals: num(i?.training_load),

    matched_assignment_id: conAsignacion?.matched_assignment_id ?? null,
    manual_pair: conAsignacion?.manual_pair === true,
    detalle,
  };
}

/**
 * Las filas de las tres fuentes → las actividades, más recientes primero. La
 * misma sesión por varias vías sale UNA vez. `tp` y `reglas` son opcionales.
 */
export function resolverActividades(
  strava: readonly FilaStrava[],
  intervals: readonly FilaIntervals[],
  tp: readonly FilaTp[] = [],
  reglas: Readonly<Record<CampoFusionable, readonly Fuente[]>> = REGLAS_FUSION,
): Actividad[] {
  return agruparFuentes(strava, intervals, tp)
    .map((g) => fusionar(g, reglas))
    .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local));
}

/* ------------------------------------------------------------ Derivados */

/**
 * La entrada del TSS (`computeTSS`) desde la actividad YA fundida. Una sesión
 * que solo existe en TrainingPeaks entra con lo que trae: deporte, tiempo,
 * distancia, pulso medio y potencia media (sin normalizada); sin Relative
 * Effort ni carga de intervals.icu porque esas fuentes no están en el grupo.
 */
export function entradaTss(a: Actividad): ActivityForTss {
  return {
    sportType: a.sport_type,
    movingTimeS: a.moving_time_s,
    distanceM: a.distance_m,
    averageHeartrate: a.average_heartrate,
    weightedAverageWatts: a.weighted_average_watts,
    averageWatts: a.average_watts,
    sufferScore: a.suffer_score,
    cargaIntervals: a.carga_intervals,
  };
}

/**
 * ¿Es un id de actividad de intervals.icu? Los suyos empiezan por `i`; los de
 * Strava son solo dígitos.
 */
export function esIdIntervals(id: string): boolean {
  return /^i\d+$/.test(id);
}

/**
 * ¿Es un id de actividad de TrainingPeaks? Los suyos son `tp-<uuid>` (la base
 * los pone por defecto): ni solo dígitos (Strava) ni `i` + dígitos (intervals.icu).
 */
export function esIdTp(id: string): boolean {
  return /^tp-[0-9a-f-]{36}$/i.test(id);
}

/** Etiqueta corta del origen, para el indicador discreto de las listas. */
export function etiquetaOrigen(a: Pick<Actividad, "fuentes" | "origen">): string {
  const plataforma = a.origen && a.origen !== "STRAVA" ? NOMBRE_PLATAFORMA[a.origen] ?? null : null;
  const partes: string[] = [];
  if (a.fuentes.includes("strava")) partes.push("Strava");
  if (a.fuentes.includes("intervals")) {
    partes.push(plataforma ? `intervals.icu (${plataforma})` : "intervals.icu");
  }
  if (a.fuentes.includes("trainingpeaks")) partes.push("TrainingPeaks");
  return partes.join(" + ");
}

const NOMBRE_PLATAFORMA: Readonly<Record<string, string>> = {
  GARMIN_CONNECT: "Garmin",
  COROS: "COROS",
  POLAR: "Polar",
  SUUNTO: "Suunto",
  WAHOO: "Wahoo",
  ZWIFT: "Zwift",
  ZEPP: "Zepp",
  CONCEPT2: "Concept2",
  HUAWEI: "Huawei",
  UPLOAD: "fichero",
  MANUAL: "a mano",
};
