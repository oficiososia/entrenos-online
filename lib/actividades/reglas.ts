// ESPEJO de entrenos-atleta/lib/actividades/reglas.ts — idéntico (24-oct-2026: las dos apps sin Strava, solo intervals.icu y TrainingPeaks). Un arreglo aquí debe llevarse allí (y al revés).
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

/**
 * De dónde llega una fila. `trainingpeaks` es la fuente del HISTÓRICO: lo que
 * el entrenador importa de las descargas de TrainingPeaks de sus atletas
 * (`trainingpeaks_activities`). Es anterior al plan vivo y no tiene hora de
 * comienzo, solo día: ver `sin_hora` en `fusion.ts`.
 */
export type Fuente = "intervals" | "trainingpeaks";

/**
 * Cuánto puede diferir la duración en movimiento, en tanto por uno, al casar
 * una sesión de TrainingPeaks con la fuente viva: como no tiene hora, se casa
 * por el MISMO DÍA local, la misma familia de deporte y esta duración.
 */
export const TOLERANCIA_DURACION = 0.1;

/**
 * Margen ABSOLUTO, en segundos, que vale además del relativo al casar una
 * sesión de TrainingPeaks con una viva (gana el que dé más margen). En una
 * sesión corta el 10 % es menos que el redondeo al minuto y que la diferencia
 * entre el tiempo total de TrainingPeaks y el tiempo en movimiento del reloj:
 * en la prueba en vivo del 14-oct, un nado de 6 min en TrainingPeaks y de 7 min
 * en movimiento (14 %) quedó contado DOS veces.
 */
export const TOLERANCIA_DURACION_TP_S = 180;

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
  | "hr_zone_buckets"
  | "power_zone_buckets"
  | "pace_zone_times"
  | "streams"
  | "laps"
  // Lo que solo da TrainingPeaks: lo que el atleta declara de la sesión.
  | "rpe"
  | "sensacion"
  | "comentario_atleta"
  | "comentario_entrenador";

/**
 * Lo medido por el reloj: manda intervals.icu (recibe el FICHERO). TrainingPeaks
 * va la ÚLTIMA: es un histórico sin fichero y, mientras haya una fuente viva de
 * la misma sesión, no rellena nada medido (`TP_RELLENA_MEDIDO`).
 */
const MEDIDO: readonly Fuente[] = ["intervals", "trainingpeaks"];
/** Lo que pone el atleta a mano (nombre, descripción) y la hora. */
const DEL_ATLETA: readonly Fuente[] = ["intervals", "trainingpeaks"];
/**
 * Lo que solo TrainingPeaks sabe (RPE, sensación, comentarios). intervals.icu
 * tiene `perceived_exertion` y `feel`, pero la app no los lee ni los escribe, y
 * su `feel` va de 1 a 5 con el 1 como «fuerte» según su API; la sensación de
 * TrainingPeaks no está contrastada con esa escala. Mezclarlas en un campo sin
 * convertir sería inventar un dato. Si algún día se leen, se añaden aquí
 * DESPUÉS de convertir la escala.
 */
const DE_TRAININGPEAKS: readonly Fuente[] = ["trainingpeaks"];

/**
 * Prioridad por campo: se toma el PRIMER valor no vacío recorriendo la lista.
 * intervals.icu va siempre delante: recibe el fichero del reloj (Garmin,
 * COROS…) entero. La hora, de la fila representante (ver abajo).
 */
export const REGLAS_FUSION: Readonly<Record<CampoFusionable, readonly Fuente[]>> = {
  name: DEL_ATLETA,
  description: DEL_ATLETA,
  sport_type: DEL_ATLETA,
  // La hora la da la fila REPRESENTANTE (la de intervals.icu si la hay): es la
  // que usa la base para el «hecho» (`completed_at`), y así coinciden.
  start_date: DEL_ATLETA,
  start_date_local: DEL_ATLETA,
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
  commute: DEL_ATLETA,
  device_name: MEDIDO,
  hr_zone_buckets: MEDIDO,
  power_zone_buckets: MEDIDO,
  pace_zone_times: MEDIDO,
  streams: MEDIDO,
  laps: MEDIDO,
  rpe: DE_TRAININGPEAKS,
  sensacion: DE_TRAININGPEAKS,
  comentario_atleta: DE_TRAININGPEAKS,
  comentario_entrenador: DE_TRAININGPEAKS,
};

/**
 * ¿TrainingPeaks rellena un campo MEDIDO que la fuente viva de la misma sesión
 * no trae? NO.
 *
 * Por qué: «Deshacer» una importación tiene que devolver el CTL EXACTO. El TSS
 * se calcula sobre los campos fundidos y se GUARDA en la fila representante
 * (la de intervals.icu). Si TrainingPeaks rellenara el pulso que a esa fila
 * le falta, el TSS recalculado saldría de un pulso que solo existe mientras
 * la fila de TrainingPeaks esté, se guardaría en la fila de intervals.icu y
 * SOBREVIVIRÍA a deshacer: un CTL que no se devuelve. Con `false`, el TSS de
 * una actividad con fuente viva depende solo de esas fuentes.
 *
 * Una sesión que SOLO existe en TrainingPeaks sí usa todo lo suyo (no hay con
 * qué mezclarla). Con `true`, TrainingPeaks rellena lo medido que falte, en
 * último lugar (la prioridad de `REGLAS_FUSION`).
 */
export const TP_RELLENA_MEDIDO = false;

/**
 * Los campos que cuentan como «medidos» para `TP_RELLENA_MEDIDO`: los que
 * entran en el TSS (el deporte decide la disciplina) o describen lo que midió
 * el reloj. El nombre, la descripción y la hora quedan fuera: ninguno mueve
 * una carga.
 */
export const CAMPOS_MEDIDOS: readonly CampoFusionable[] = [
  "sport_type",
  "distance_m",
  "moving_time_s",
  "elapsed_time_s",
  "total_elevation_gain",
  "average_speed_ms",
  "max_speed",
  "average_cadence",
  "pool_length",
  "average_heartrate",
  "max_heartrate",
  "average_watts",
  "weighted_average_watts",
  "max_watts",
  "kilojoules",
  "calories",
  "trainer",
  "device_name",
  "hr_zone_buckets",
  "power_zone_buckets",
  "pace_zone_times",
  "streams",
  "laps",
];

/**
 * Si la actividad no tiene TSS NUESTRO guardado (sin umbrales, sin recalcular
 * todavía, o sin la migración que da columna `tss` a intervals.icu), ¿se toma
 * la carga que calcula intervals.icu (`icu_training_load`)? Sí: es un TSS
 * calculado con los umbrales del atleta sobre el fichero del reloj, y sin él
 * una actividad que solo llega por intervals.icu no contaría en el PMC.
 */
export const TSS_RESPALDO_CARGA_INTERVALS = true;

/**
 * Si la actividad no tiene TSS NUESTRO, ¿se toma el TSS que calculó
 * TrainingPeaks (`tss_tp`)? NO: lo calculó con SUS umbrales de entonces (que
 * no son los de hoy) y metería en el CTL una carga que la app no puede
 * explicar ni recalcular. Una sesión de TrainingPeaks cuenta en el PMC con el
 * TSS que calcula la app con los umbrales del atleta (`computeTSS`), o no
 * cuenta. Si algún día cambia, es esta línea (y entonces `tss_tp` entra
 * detrás de la carga de intervals.icu).
 */
export const TSS_RESPALDO_TP = false;
