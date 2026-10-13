/**
 * LA ACTIVIDAD: una sesión que el atleta hizo, con N filas de fuente (hoy
 * `strava_activities` e `intervals_activities`). Puro: sin red y sin BD.
 *
 *  1. DETECTA qué filas son la misma sesión (`agruparFuentes`): el enlace
 *     guardado (`matched_strava_id`), el id exacto que da intervals.icu cuando
 *     la actividad le llegó de Strava, y si no, comienzo ± duración ± deporte
 *     con las tolerancias de `reglas.ts`.
 *  2. FUNDE cada grupo campo a campo (`fusionar`): de cada campo, el primer
 *     valor no vacío según `REGLAS_FUSION`, y apunta de qué fuente salió.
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
  ORIGENES_STRAVA,
  REGLAS_FUSION,
  TOLERANCIA_DURACION,
  TOLERANCIA_INICIO_MIN,
  TSS_RESPALDO_CARGA_INTERVALS,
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

/** Un grupo de filas que son LA MISMA sesión. Al menos una no es nula. */
export interface GrupoDeFuentes {
  strava: FilaStrava | null;
  intervals: FilaIntervals | null;
}

/** La actividad canónica: lo que lee todo el que pregunta por «lo hecho». */
export interface Actividad {
  /**
   * Id canónico, TEXTO: el de Strava en decimal si tiene fila de Strava (así
   * no se rompe ningún enlace que ya existiera); si no, el de intervals.icu,
   * que ya empieza por `i`.
   */
  id: string;
  strava_id: number | null;
  intervals_id: string | null;
  athlete_id: string;
  /** Qué fuentes la traen (orden fijo: strava, intervals). */
  fuentes: Fuente[];
  /** Plataforma de origen según intervals.icu (GARMIN_CONNECT, COROS…), o STRAVA. */
  origen: string | null;
  /**
   * Ninguna de sus fuentes es independiente de Strava (solo Strava, o
   * intervals.icu reenviando lo que importó de Strava). La licencia de Strava
   * prohíbe meter sus datos en la IA: ver el diseño, §5.
   */
  solo_strava: boolean;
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

  /** TSS de la actividad (ver `tss_procedencia`). */
  tss: number | null;
  if_factor: number | null;
  /**
   * `propio` = el NUESTRO, guardado en la fila representante; `intervals` = no
   * hay propio y se tomó la carga de intervals.icu (`TSS_RESPALDO_CARGA_INTERVALS`).
   */
  tss_procedencia: "propio" | "intervals" | null;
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

/** Las filas de las dos fuentes, agrupadas por sesión. */
export function agruparFuentes(
  strava: readonly FilaStrava[],
  intervals: readonly FilaIntervals[],
): GrupoDeFuentes[] {
  const gemelas = detectarGemelas(intervals, strava);
  const icuDeStrava = new Map<number, FilaIntervals>();
  const grupos: GrupoDeFuentes[] = [];

  for (const i of intervals) {
    const g = gemelas.get(i.id);
    if (g === "fuera") continue;
    if (typeof g === "number") icuDeStrava.set(g, i);
    else grupos.push({ strava: null, intervals: i });
  }
  for (const s of strava) {
    grupos.push({ strava: s, intervals: icuDeStrava.get(s.id) ?? null });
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
  if (!s && !i) throw new Error("fusionar: grupo vacío");

  const rs = s ? resumenStrava(s) : {};
  const ri = i ? resumenIntervals(i) : {};
  const procedencia: Partial<Record<CampoFusionable, Fuente>> = {};
  const res: Resumen = {};

  for (const campo of Object.keys(reglas) as CampoFusionable[]) {
    if ((CAMPOS_DETALLE as readonly string[]).includes(campo)) continue;
    const { valor, fuente } = elegir(campo, { strava: rs[campo], intervals: ri[campo] }, reglas);
    res[campo] = valor;
    if (fuente) procedencia[campo] = fuente;
  }

  // El detalle, solo si alguna de las dos lo trae (se pidió).
  let detalle: DetalleActividad | null = null;
  if ((s && s.detalle !== undefined) || (i && i.detalle !== undefined)) {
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
  // no hay, la carga de intervals.icu.
  const tssS = num(s?.tss);
  const tssI = num(i?.tss);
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
  } else if (TSS_RESPALDO_CARGA_INTERVALS && i && (num(i.training_load) ?? 0) > 0) {
    tss = num(i.training_load);
    const intensidad = num(i.intensity);
    ifFactor = intensidad != null ? Math.round(intensidad * 10) / 1000 : null;
    tssProcedencia = "intervals";
  }

  // El emparejado con el plan: el de la fila que lo tenga (la de Strava
  // primero, que es la representante).
  const conAsignacion = s?.matched_assignment_id ? s : i?.matched_assignment_id ? i : null;

  const fuentes: Fuente[] = [];
  if (s) fuentes.push("strava");
  if (i) fuentes.push("intervals");
  const origen = texto(i?.source) ?? (s ? "STRAVA" : null);
  const icuIndependiente = !!i && !ORIGENES_STRAVA.includes(texto(i.source) ?? "");

  const heartrate =
    s?.has_heartrate === true ||
    i?.has_heartrate === true ||
    (res.average_heartrate != null && (res.average_heartrate as number) > 0);

  return {
    id: s ? String(s.id) : i!.id,
    strava_id: s ? s.id : null,
    intervals_id: i ? i.id : null,
    athlete_id: (s ?? i)!.athlete_id,
    fuentes,
    origen,
    solo_strava: !icuIndependiente,
    procedencia,

    start_date: (res.start_date as string | null) ?? null,
    start_date_local: (res.start_date_local as string | null) ?? (s ?? i)!.start_date_local,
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
 * Las filas de las dos fuentes → las actividades, más recientes primero. La
 * misma sesión por las dos vías sale UNA vez.
 */
export function resolverActividades(
  strava: readonly FilaStrava[],
  intervals: readonly FilaIntervals[],
  reglas: Readonly<Record<CampoFusionable, readonly Fuente[]>> = REGLAS_FUSION,
): Actividad[] {
  return agruparFuentes(strava, intervals)
    .map((g) => fusionar(g, reglas))
    .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local));
}

/* ------------------------------------------------------------ Derivados */

/** La entrada del TSS (`computeTSS`) desde la actividad YA fundida. */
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

/** Etiqueta corta del origen, para el indicador discreto de las listas. */
export function etiquetaOrigen(a: Pick<Actividad, "fuentes" | "origen">): string {
  const plataforma = a.origen && a.origen !== "STRAVA" ? NOMBRE_PLATAFORMA[a.origen] ?? null : null;
  const partes: string[] = [];
  if (a.fuentes.includes("strava")) partes.push("Strava");
  if (a.fuentes.includes("intervals")) {
    partes.push(plataforma ? `intervals.icu (${plataforma})` : "intervals.icu");
  }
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
