/**
 * DE UNA FILA HECHA DE TRAININGPEAKS A UNA ACTIVIDAD — el ÚNICO sitio donde las
 * columnas de `workouts.csv` se convierten en las de `trainingpeaks_activities`
 * (y, para la pasada en seco, en la fila que lee `lib/actividades/fusion.ts`).
 *
 * Lo llaman `sesiones-core.ts` (que las inserta) y `cruce.ts` (que, antes de
 * escribir nada, las pone frente a Strava e intervals.icu con las MISMAS reglas
 * que usará la lectura real). Puro.
 *
 * ## Unidades (medidas el 14-oct-2026 sobre dos temporadas reales)
 *
 *   · `TimeTotalInHours` (horas decimales) → `moving_time_s` = horas × 3600
 *     redondeado: la duración TOTAL de TP, que es lo que hay.
 *   · `DistanceInMeters` → `distance_m`, ya en metros.
 *   · `VelocityAverage` / `VelocityMax` → `average_speed_ms` / `max_speed`: YA
 *     vienen en m/s (la mediana de VelocityAverage ÷ (distancia ÷ tiempo) sale
 *     1,000 en natación, bici y carrera). No se convierte nada.
 *   · `Energy` → `kilojoules`, tal cual (kJ).
 *   · Cadencia: tal cual la da TP (rpm en bici; en carrera TP da pasos por
 *     minuto, no las zancadas de Strava). No entra en ningún cálculo.
 *
 * ## Un 0 en una medida es «no midió»
 *
 * Distancia, pulso, potencia, energía, velocidad y cadencia a 0 (medido: una
 * sesión de fuerza trae `DistanceInMeters` = 0, una de bici sin potenciómetro
 * `PowerAverage` = 0) se guardan como NULL: un 0 le diría a la fusión que la
 * fuente SÍ midió y no hay nada que rellenar. El `0` original sigue en `datos`.
 * Lo mismo para RPE y sensación (0 = sin rellenar).
 *
 * ## Qué se guarda en `datos`
 *
 * La fila entera, pero SOLO las columnas de la lista firmada del
 * consentimiento (`COLUMNAS_TP`): una columna que TP añada mañana no entra.
 * `tss` y `if_factor` (los NUESTROS) no se escriben aquí: los pone el cálculo
 * de carga (`carga-core.ts`) cuando la actividad va sola.
 */

import type { Json } from "@/lib/database.types";
import type { FilaTp as FilaDeFuente } from "@/lib/actividades/fusion";
import { deporteDeTp } from "./deporte";
import { COLUMNAS_TP, type FilaTp, type Hecho } from "./filas";

/** Lo que se escribe de una sesión, sin el atleta, la importación ni la huella. */
export interface ColumnasDeActividad {
  workout_day: string;
  sport_type: string;
  name: string | null;
  moving_time_s: number;
  distance_m: number | null;
  average_heartrate: number | null;
  max_heartrate: number | null;
  average_watts: number | null;
  max_watts: number | null;
  kilojoules: number | null;
  average_speed_ms: number | null;
  max_speed: number | null;
  average_cadence: number | null;
  max_cadence: number | null;
  rpe: number | null;
  sensacion: number | null;
  comentario_atleta: string | null;
  comentario_entrenador: string | null;
  tss_tp: number | null;
  if_tp: number | null;
  datos: Json;
}

const FIRMADAS: ReadonlySet<string> = new Set(COLUMNAS_TP);

/** De `crudo`, solo las columnas de la lista firmada. */
export function soloLasColumnasFirmadas(crudo: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(crudo)) if (FIRMADAS.has(k)) out[k] = v;
  return out;
}

/** Un 0, un negativo o un no-número en una medida es «no midió». */
const medida = (n: number | null | undefined): number | null => (n != null && Number.isFinite(n) && n > 0 ? n : null);
const texto = (s: string): string | null => (s.trim() === "" ? null : s.trim());
const finito = (n: number | null | undefined): number | null => (n != null && Number.isFinite(n) ? n : null);

/**
 * Las columnas de la actividad de una fila HECHA. `null` si la fila no es una
 * sesión (Day Off): no debería llegar aquí, pero no se inventa un deporte.
 */
export function columnasDeActividad(fila: Pick<FilaTp, "dia" | "tipo" | "titulo" | "crudo"> & { hecho: Hecho }): ColumnasDeActividad | null {
  const sport = deporteDeTp(fila.tipo);
  if (sport === null) return null;
  const h = fila.hecho;
  return {
    workout_day: fila.dia,
    sport_type: sport,
    name: texto(fila.titulo),
    moving_time_s: Math.round(h.duracionH * 3600),
    distance_m: medida(h.distanciaM),
    average_heartrate: medida(h.fcMedia),
    max_heartrate: medida(h.fcMax),
    average_watts: medida(h.potenciaMedia),
    max_watts: medida(h.potenciaMax),
    kilojoules: medida(h.energiaKj),
    average_speed_ms: medida(h.velocidadMedia),
    max_speed: medida(h.velocidadMax),
    average_cadence: medida(h.cadenciaMedia),
    max_cadence: medida(h.cadenciaMax),
    rpe: medida(h.rpe),
    sensacion: medida(h.sensacion),
    comentario_atleta: texto(h.comentarioAtleta),
    comentario_entrenador: texto(h.comentarioEntrenador),
    tss_tp: finito(h.tssTp),
    if_tp: finito(h.ifTp),
    datos: soloLasColumnasFirmadas(fila.crudo),
  };
}

/**
 * La misma sesión con la forma que lee `lib/actividades/fusion.ts` (la de una
 * fila ya guardada), para la pasada en seco: así se casa con Strava e
 * intervals.icu por `emparejarTp`, no por una regla paralela. `id` es la
 * huella (única por atleta, no se enseña) y `start_date_local` la medianoche UTC
 * del día, como la columna generada de la base.
 */
export function filaParaLaFusion(
  columnas: ColumnasDeActividad,
  quien: { id: string; athleteId: string },
): FilaDeFuente {
  const { datos: _datos, ...medidas } = columnas;
  void _datos;
  return {
    ...medidas,
    id: quien.id,
    athlete_id: quien.athleteId,
    start_date_local: `${columnas.workout_day}T00:00:00+00:00`,
  };
}
