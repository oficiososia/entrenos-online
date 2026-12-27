// ESPEJO de entrenos-atleta/lib/actividades/fusion.ts — idéntico (24-oct-2026: las dos apps sin Strava, solo intervals.icu y TrainingPeaks). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA ACTIVIDAD: una sesión que el atleta hizo, con sus filas de fuente
 * (`intervals_activities`, la viva, y `trainingpeaks_activities`, el
 * histórico). Puro: sin red y sin BD.
 *
 *  1. DETECTA qué filas son la misma sesión (`agruparFuentes`): una sesión de
 *     TrainingPeaks (que no trae hora, solo día) se casa con la fuente viva por
 *     día + familia de deporte + duración (`emparejarTp`); dos filas de
 *     TrainingPeaks NUNCA se funden entre sí (eso lo resuelve la huella al
 *     importar), y dos de intervals.icu tampoco (su id es la sesión). La que
 *     el atleta subió a mano y luego trajo intervals.icu sí es una sola
 *     (`gemelas.ts`).
 *  2. FUNDE cada grupo campo a campo (`fusionar`): de cada campo, el primer
 *     valor no vacío según `REGLAS_FUSION`, y apunta de qué fuente salió. La
 *     fila REPRESENTANTE es la de intervals.icu, y si no la de TrainingPeaks
 *     (que solo representa cuando va sola: entonces la actividad tiene día pero
 *     no hora, `sin_hora`).
 *
 * Lo llaman `lib/actividades/leer.ts` (toda lectura de actividades de las dos
 * apps pasa por ahí) y la traída de intervals.icu de la app del atleta (para
 * saber qué enlazar al guardar). El diseño, en
 * `docs/specs/actividades-multifuente/diseno.md` (entrenos-online).
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (cabecera ESPEJO idéntico en
 * entrenos-atleta).
 */

import { familiaDeporte, sinSubidasRepetidas } from "./gemelas";
import type { ActivityForTss } from "./metrics";
import type { ZoneBucket } from "./zones";
import {
  CAMPOS_MEDIDOS,
  REGLAS_FUSION,
  TOLERANCIA_DURACION,
  TOLERANCIA_DURACION_TP_S,
  TP_RELLENA_MEDIDO,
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
  /** Vueltas (las de intervals.icu se traducen a la forma común al traerlas). */
  laps: unknown[] | null;
}

export type CampoDetalle = keyof DetalleActividad;

/** Una fila de `intervals_activities` tal como la lee `leer.ts`. */
export interface FilaIntervals {
  id: string;
  athlete_id: string;
  /** Plataforma de origen DENTRO de intervals.icu (GARMIN_CONNECT, COROS…). */
  source?: string | null;
  external_id?: string | null;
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
  /** NUESTRO TSS cuando esta fila es la representante (columna nueva). */
  tss?: number | string | null;
  if_factor?: number | string | null;
  manual_pair?: boolean | null;
  matched_assignment_id?: string | null;
  detalle?: Partial<DetalleActividad> | null;
  /** No es una columna: la subida a mano (.FIT) que ya se fundió en esta (`gemelas.ts`). */
  subida_id?: string;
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
  /** En el vocabulario común (`Ride`, `Run`, `WeightTraining`, `Workout`…). */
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
 * opcional para que quien construye un grupo solo con la fuente viva
 * (`{ intervals }`) siga compilando; `agruparFuentes` lo pone siempre.
 */
export interface GrupoDeFuentes {
  intervals: FilaIntervals | null;
  tp?: FilaTp | null;
}

/** La actividad canónica: lo que lee todo el que pregunta por «lo hecho». */
export interface Actividad {
  /**
   * Id canónico, TEXTO: el de intervals.icu, que empieza por `i`; si no
   * tiene, el de TrainingPeaks, que empieza por `tp-`.
   */
  id: string;
  intervals_id: string | null;
  /** `tp-<uuid>` si TrainingPeaks la trae. */
  trainingpeaks_id: string | null;
  /**
   * El id de la que el atleta subió a mano (.FIT), si intervals.icu trajo
   * después la misma salida y ya va fundida en esta (`gemelas.ts`). Ausente
   * en las demás.
   */
  subida_id?: string;
  athlete_id: string;
  /** Qué fuentes la traen (orden fijo: intervals, trainingpeaks). */
  fuentes: Fuente[];
  /** Plataforma de origen según intervals.icu (GARMIN_CONNECT, COROS…), o TRAININGPEAKS. */
  origen: string | null;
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

  /** Lo que el atleta declaró de la sesión (solo TrainingPeaks lo trae). */
  rpe: number | null;
  sensacion: number | null;
  comentario_atleta: string | null;
  comentario_entrenador: string | null;

  /** TSS de la actividad (ver `tss_procedencia`). */
  tss: number | null;
  if_factor: number | null;
  /**
   * `propio` = el NUESTRO, guardado en la fila representante;
   * `trainingpeaks` = no hay propio y se tomó el que calculó TrainingPeaks
   * (`TSS_RESPALDO_TP`, apagado hoy). La carga de intervals.icu NUNCA
   * (28-oct-2026, decisión del dueño): sin TSS nuestro, `null`.
   */
  tss_procedencia: "propio" | "trainingpeaks" | null;

  matched_assignment_id: string | null;
  /** Lo puso el atleta a mano. Sin sesión: la descasó, y no se casa sola. */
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
export { familiaDeporte };

/**
 * El tipo de intervals.icu en el vocabulario común (`Ride`, `Run`, `Swim`…),
 * el que entiende todo lo de aguas abajo (`sportToDiscipline`, las
 * etiquetas…). Coinciden casi todos; estos son los suyos que se pliegan.
 */
const TIPO_INTERVALS_A_COMUN: Readonly<Record<string, string>> = {
  OpenWaterSwim: "Swim",
  TrackRide: "Ride",
  Cyclocross: "GravelRide",
  VirtualRow: "Rowing",
};

export function deporteComun(type: string | null | undefined): string | null {
  if (!type) return null;
  return TIPO_INTERVALS_A_COMUN[type] ?? type;
}

/* ------------------------------------------------------------ Detección */

/**
 * Para cada fila de TrainingPeaks, el índice (en `grupos`) del grupo VIVO
 * (intervals.icu) de su misma sesión, o `null` si va sola.
 *
 * TrainingPeaks no trae hora, así que una fila de TrainingPeaks es la misma sesión que un grupo vivo si
 *   · es el mismo DÍA local (el día de `start_date_local` del grupo vivo contra
 *     el `workout_day` de la fila),
 *   · es de la misma familia de deporte (si alguna no dice deporte, no se
 *     descarta por eso), y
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
      const viva = g.intervals;
      if (!viva) return;
      if (viva.start_date_local.slice(0, 10) !== t.workout_day.slice(0, 10)) return;

      const familiaVivo = familiaDeporte(viva.type);
      if (familiaTp && familiaVivo && familiaTp !== familiaVivo) return;

      const duracionVivo = viva.moving_time_s ?? null;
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
 * Las filas de las dos fuentes, agrupadas por sesión: cada fila de
 * intervals.icu es una sesión, y TrainingPeaks casa con ellas o va sola. `tp`
 * es opcional.
 *
 * Antes de nada, la que el atleta subió a mano y luego llegó de intervals.icu
 * es UNA (27-dic-2026, `gemelas.ts`): queda la importada, con lo que le falte
 * de la subida.
 */
export function agruparFuentes(
  intervals: readonly FilaIntervals[],
  tp: readonly FilaTp[] = [],
): GrupoDeFuentes[] {
  const grupos: GrupoDeFuentes[] = sinSubidasRepetidas(intervals).map((i) => ({ intervals: i, tp: null }));

  // TrainingPeaks al final: casa con grupos ya formados, o va sola.
  if (tp.length > 0) {
    const pareja = emparejarTp(grupos, tp);
    for (const t of tp) {
      const g = pareja.get(t.id);
      if (g != null) grupos[g].tp = t;
      else grupos.push({ intervals: null, tp: t });
    }
  }
  return grupos;
}

/* -------------------------------------------------------------- Fusión */

/** Los valores de resumen de cada fuente, ya en el vocabulario común. */
type Resumen = Partial<Record<CampoFusionable, unknown>>;

function resumenIntervals(i: FilaIntervals): Resumen {
  return {
    name: texto(i.name),
    description: texto(i.description),
    sport_type: deporteComun(texto(i.type)),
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
  const { intervals: i } = grupo;
  const tp = grupo.tp ?? null;
  const representante = i ?? tp;
  if (!representante) throw new Error("fusionar: grupo vacío");

  const ri = i ? resumenIntervals(i) : {};
  const rt = tp ? resumenTp(tp) : {};
  const procedencia: Partial<Record<CampoFusionable, Fuente>> = {};
  const res: Resumen = {};

  // TrainingPeaks rellena lo medido solo si va sola (no hay con qué mezclarla)
  // o si `TP_RELLENA_MEDIDO` lo permite: ver el porqué en `reglas.ts`.
  const tpRellenaMedido = TP_RELLENA_MEDIDO || !i;

  for (const campo of Object.keys(reglas) as CampoFusionable[]) {
    if ((CAMPOS_DETALLE as readonly string[]).includes(campo)) continue;
    const deTp = !tpRellenaMedido && CAMPOS_MEDIDOS.includes(campo) ? undefined : rt[campo];
    const { valor, fuente } = elegir(
      campo,
      { intervals: ri[campo], trainingpeaks: deTp },
      reglas,
    );
    res[campo] = valor;
    if (fuente) procedencia[campo] = fuente;
  }

  // El detalle, solo si alguna de las fuentes lo trae (se pidió). TrainingPeaks
  // no tiene detalle: si se pidió, sale vacío, no ausente.
  let detalle: DetalleActividad | null = null;
  if ((i && i.detalle !== undefined) || (tp && tp.detalle !== undefined)) {
    const di = i?.detalle ?? {};
    const d: Record<string, unknown> = {};
    for (const campo of CAMPOS_DETALLE) {
      const { valor, fuente } = elegir(campo, { intervals: di[campo] }, reglas);
      d[campo] = valor;
      if (fuente) procedencia[campo] = fuente;
    }
    detalle = d as unknown as DetalleActividad;
  }

  // El TSS: el NUESTRO, de la representante (o de la otra si allí falta). La
  // carga de intervals.icu no entra nunca (28-oct-2026: «no nos fiamos de
  // intervals en los cálculos»). El de TrainingPeaks (`tss_tp`) no entra
  // salvo que `TSS_RESPALDO_TP` lo permita. `tp.tss` es NUESTRO (lo calcula el
  // recálculo de TSS con los umbrales del atleta, sobre lo único que trae
  // TrainingPeaks), y solo lo escribe cuando la fila va sola.
  const tssI = num(i?.tss);
  const tssT = num(tp?.tss);
  let tss: number | null = null;
  let ifFactor: number | null = null;
  let tssProcedencia: Actividad["tss_procedencia"] = null;
  if (tssI != null) {
    tss = tssI;
    ifFactor = num(i?.if_factor);
    tssProcedencia = "propio";
  } else if (tssT != null) {
    tss = tssT;
    ifFactor = num(tp?.if_factor);
    tssProcedencia = "propio";
  } else if (TSS_RESPALDO_TP && (num(tp?.tss_tp) ?? 0) > 0) {
    tss = num(tp?.tss_tp);
    ifFactor = num(tp?.if_tp);
    tssProcedencia = "trainingpeaks";
  }

  const fuentes: Fuente[] = [];
  if (i) fuentes.push("intervals");
  if (tp) fuentes.push("trainingpeaks");
  const origen = texto(i?.source) ?? (tp ? "TRAININGPEAKS" : null);

  const heartrate =
    i?.has_heartrate === true ||
    (res.average_heartrate != null && (res.average_heartrate as number) > 0);

  return {
    id: i?.id ?? tp?.id ?? "",
    intervals_id: i ? i.id : null,
    trainingpeaks_id: tp ? tp.id : null,
    ...(i?.subida_id ? { subida_id: i.subida_id } : {}),
    athlete_id: representante.athlete_id,
    fuentes,
    origen,
    sin_hora: !i,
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
    pool_length: res.pool_length as number | null,
    average_heartrate: res.average_heartrate as number | null,
    max_heartrate: res.max_heartrate as number | null,
    has_heartrate: heartrate,
    average_watts: res.average_watts as number | null,
    weighted_average_watts: res.weighted_average_watts as number | null,
    max_watts: res.max_watts as number | null,
    device_watts: i?.device_watts ?? null,
    kilojoules: res.kilojoules as number | null,
    calories: res.calories as number | null,
    trainer: (res.trainer as boolean | null) ?? null,
    commute: (res.commute as boolean | null) ?? null,
    device_name: (res.device_name as string | null) ?? null,

    rpe: num(res.rpe),
    sensacion: num(res.sensacion),
    comentario_atleta: texto(res.comentario_atleta),
    comentario_entrenador: texto(res.comentario_entrenador),

    tss,
    if_factor: ifFactor,
    tss_procedencia: tssProcedencia,

    // El emparejado con el plan: el de la fila viva (TrainingPeaks no se
    // empareja: es anterior al plan). `manual_pair` va aunque no haya sesión: sin
    // ella dice que el atleta la DESCASÓ a mano, y quien lee no la casa sola
    // (`casarSueltasDelDia`). Hasta el 27-dic-2026 se perdía y volvía a casarse.
    matched_assignment_id: i?.matched_assignment_id || null,
    manual_pair: i?.manual_pair === true,
    detalle,
  };
}

/**
 * Las filas de las dos fuentes → las actividades, más recientes primero. La
 * misma sesión por las dos vías sale UNA vez. `tp` y `reglas` son opcionales.
 */
export function resolverActividades(
  intervals: readonly FilaIntervals[],
  tp: readonly FilaTp[] = [],
  reglas: Readonly<Record<CampoFusionable, readonly Fuente[]>> = REGLAS_FUSION,
): Actividad[] {
  return agruparFuentes(intervals, tp)
    .map((g) => fusionar(g, reglas))
    .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local));
}

/* ------------------------------------------------------------ Derivados */

/**
 * La entrada del TSS (`computeTSS`) desde la actividad YA fundida. Una sesión
 * que solo existe en TrainingPeaks entra con lo que trae: deporte, tiempo,
 * distancia, pulso medio y potencia media (sin normalizada). Ninguna carga
 * de un proveedor: el TSS es siempre el nuestro (`computeTSS`).
 */
export function entradaTss(a: Actividad): ActivityForTss {
  return {
    sportType: a.sport_type,
    movingTimeS: a.moving_time_s,
    distanceM: a.distance_m,
    averageHeartrate: a.average_heartrate,
    weightedAverageWatts: a.weighted_average_watts,
    averageWatts: a.average_watts,
  };
}

/** ¿Es un id de actividad de intervals.icu? Los suyos son `i` + dígitos. */
export function esIdIntervals(id: string): boolean {
  return /^i\d+$/.test(id);
}

/** ¿Es un id de actividad de TrainingPeaks? Los suyos son `tp-<uuid>` (la base los pone por defecto). */
export function esIdTp(id: string): boolean {
  return /^tp-[0-9a-f-]{36}$/i.test(id);
}

/**
 * ¿Es el id de una actividad que puede tener su traza resumida guardada
 * (`actividad_trazas.actividad_id`)? Las de intervals.icu y las de
 * TrainingPeaks: de las dos se corta un segmento.
 */
export function esIdConTraza(id: string): boolean {
  return esIdIntervals(id) || esIdTp(id);
}

/** Etiqueta corta del origen, para el indicador discreto de las listas. */
export function etiquetaOrigen(a: Pick<Actividad, "fuentes" | "origen">): string {
  const plataforma = a.origen ? NOMBRE_PLATAFORMA[a.origen] ?? null : null;
  const partes: string[] = [];
  // Subida a mano en la app del atleta (21-dic-2026, entrenos-atleta
  // `lib/actividades/fit/subida.ts`): vive en la tabla de intervals.icu, pero
  // no vino de allí.
  if (a.fuentes.includes("intervals") && a.origen === "NEXO_FIT") partes.push("subida a mano (.FIT)");
  else if (a.fuentes.includes("intervals")) {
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
