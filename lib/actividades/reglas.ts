/**
 * Las reglas de las ACTIVIDADES DE VARIAS FUENTES: cuándo dos filas de fuente
 * son la misma sesión y, cuando lo son, de qué fuente se toma cada campo.
 *
 * Son PARÁMETROS, no verdades: si un caso real los desmiente, se cambian aquí
 * y en ningún otro sitio (UN concepto, UN sitio). Los usan `fusion.ts` (la
 * detección y la fusión, puras) y, a través de ella, todo lector de
 * actividades (`leer.ts`). El porqué de cada valor, en
 * `docs/specs/actividades-multifuente/diseno.md` (entrenos-online).
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (entrenos-atleta lo copia con cabecera
 * ESPEJO idéntico).
 */

/** De dónde llega una fila. */
export type Fuente = "strava" | "intervals";

/**
 * Cuánto puede separarse el comienzo de la misma sesión, en minutos. Los
 * relojes y las plataformas recortan distinto (autopausa, guardar tarde): la
 * misma salida aparece con minutos de diferencia; por encima de esto son dos
 * entrenos del mismo día.
 */
export const TOLERANCIA_INICIO_MIN = 20;

/** Cuánto puede diferir la duración en movimiento, en tanto por uno. */
export const TOLERANCIA_DURACION = 0.1;

/** Campos de la actividad que se funden (los de resumen y los de detalle). */
export type CampoFusionable =
  | "name"
  | "description"
  | "sport_type"
  | "start_date"
  | "start_date_local"
  | "distance_m"
  | "moving_time_s"
  | "elapsed_time_s"
  | "total_elevation_gain"
  | "average_speed_ms"
  | "max_speed"
  | "average_cadence"
  | "pool_length"
  | "average_heartrate"
  | "max_heartrate"
  | "average_watts"
  | "weighted_average_watts"
  | "max_watts"
  | "kilojoules"
  | "calories"
  | "trainer"
  | "commute"
  | "device_name"
  | "map_polyline"
  | "hr_zone_buckets"
  | "power_zone_buckets"
  | "pace_zone_times"
  | "streams"
  | "laps"
  | "splits_metric"
  | "best_efforts";

/** Lo medido por el reloj: manda intervals.icu (recibe el FICHERO). */
const MEDIDO: readonly Fuente[] = ["intervals", "strava"];
/** Lo que pone el atleta a mano o solo da Strava. */
const DE_STRAVA: readonly Fuente[] = ["strava", "intervals"];

/**
 * Prioridad por campo: se toma el PRIMER valor no vacío recorriendo la lista.
 *
 * Lo medido viene antes de intervals.icu por dos razones: recibe el fichero
 * del reloj (Garmin, COROS…) entero, mientras que Strava ve lo que viene de
 * otro reloj de rebote y degradado; y no carga con la licencia de Strava, que
 * prohíbe meter sus datos en la IA (§5.3 de su API Policy). Nombre y
 * descripción, al revés: el atleta titula en Strava e intervals.icu lo copia.
 * Mejores esfuerzos, splits y polilínea solo los da Strava. La hora, de la
 * fila representante (ver abajo).
 */
export const REGLAS_FUSION: Readonly<Record<CampoFusionable, readonly Fuente[]>> = {
  name: DE_STRAVA,
  description: DE_STRAVA,
  sport_type: DE_STRAVA,
  // La hora la da la fila REPRESENTANTE (la de Strava si la hay): es la que
  // usa la base para el «hecho» (`completed_at`), y así coinciden.
  start_date: DE_STRAVA,
  start_date_local: DE_STRAVA,
  distance_m: MEDIDO,
  moving_time_s: MEDIDO,
  elapsed_time_s: MEDIDO,
  total_elevation_gain: MEDIDO,
  average_speed_ms: MEDIDO,
  max_speed: MEDIDO,
  average_cadence: MEDIDO,
  pool_length: MEDIDO,
  average_heartrate: MEDIDO,
  max_heartrate: MEDIDO,
  average_watts: MEDIDO,
  weighted_average_watts: MEDIDO,
  max_watts: MEDIDO,
  kilojoules: MEDIDO,
  calories: MEDIDO,
  trainer: MEDIDO,
  commute: DE_STRAVA,
  device_name: MEDIDO,
  map_polyline: DE_STRAVA,
  hr_zone_buckets: MEDIDO,
  power_zone_buckets: MEDIDO,
  pace_zone_times: MEDIDO,
  streams: MEDIDO,
  laps: MEDIDO,
  splits_metric: DE_STRAVA,
  best_efforts: DE_STRAVA,
};

/**
 * Si la actividad no tiene TSS NUESTRO guardado (sin umbrales, sin recalcular
 * todavía, o sin la migración que da columna `tss` a intervals.icu), ¿se toma
 * la carga que calcula intervals.icu (`icu_training_load`)? Sí: es un TSS
 * calculado con los umbrales del atleta sobre el fichero del reloj, y sin él
 * una actividad que solo llega por intervals.icu no contaría en el PMC.
 */
export const TSS_RESPALDO_CARGA_INTERVALS = true;

/**
 * Plataformas de origen (el `source` de intervals.icu) cuyo dato ES de Strava
 * aunque llegue por intervals.icu: no cuenta como fuente independiente para la
 * licencia (`soloStrava`).
 */
export const ORIGENES_STRAVA: readonly string[] = ["STRAVA"];
