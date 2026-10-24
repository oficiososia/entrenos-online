// ESPEJO de entrenos-atleta/lib/intervals-icu/activities.ts — idéntico salvo los imports (`@/lib/intervals/…` aquí, `@/lib/intervals-icu/…` allí). Un arreglo aquí debe llevarse allí (y al revés).
import "server-only";

/**
 * Traer de intervals.icu lo que el atleta ha entrenado — TODO lo que su API da
 * de cada actividad.
 *
 * POR QUÉ: intervals.icu es la vía al RELOJ del atleta (ingiere de Garmin,
 * COROS, Wahoo, Polar, Suunto, Zwift, Concept2…) y recibe el fichero entero.
 * Es la fuente viva de lo hecho; con el histórico de TrainingPeaks se FUNDE al
 * leer (`lib/actividades/`).
 *
 * Se pide la actividad ENTERA (sin `fields=`): lo que la app usa va a columnas
 * (`IcuActivityRow` las de siempre, `IcuActivityExtra` las de la migración
 * 20261013100000) y la actividad completa a `datos`, para no tener que volver
 * a pedirla cuando haga falta otro campo. Las zonas vienen DENTRO de la
 * actividad y se traducen aquí a la forma común (`ZoneBucket`); los streams y las
 * vueltas cuestan una llamada cada una y van en `detalle.ts`.
 *
 * El mapeo sale de su OpenAPI (`https://intervals.icu/api/v1/docs`, modelo
 * `Activity`, leído el 2026-10-13).
 */

import { icuGet, type IcuFetchResult } from "@/lib/intervals/http";
import type { IcuCredential } from "@/lib/intervals/auth";
import type { ZoneBucket } from "@/lib/actividades/zones";

/** Su forma, tal cual llega. Todo opcional: su API omite lo que no aplica. */
export type RawIcuActivity = Record<string, unknown>;

/** Una fila de `intervals_activities` con las columnas DE SIEMPRE. */
export interface IcuActivityRow {
  id: string;
  athlete_id: string;
  source: string | null;
  external_id: string | null;
  start_date: string | null;
  start_date_local: string;
  type: string | null;
  name: string | null;
  description: string | null;
  distance_m: number | null;
  moving_time_s: number | null;
  elapsed_time_s: number | null;
  total_elevation_gain: number | null;
  average_speed: number | null;
  average_heartrate: number | null;
  max_heartrate: number | null;
  average_watts: number | null;
  weighted_average_watts: number | null;
  average_cadence: number | null;
  calories: number | null;
  pool_length: number | null;
  trainer: boolean | null;
  device_name: string | null;
  training_load: number | null;
  intensity: number | null;
}

/** Las columnas que añade la migración 20261013100000. */
export interface IcuActivityExtra {
  max_speed: number | null;
  max_watts: number | null;
  kilojoules: number | null;
  has_heartrate: boolean | null;
  device_watts: boolean | null;
  commute: boolean | null;
  perceived_exertion: number | null;
  feel: number | null;
  trimp: number | null;
  decoupling: number | null;
  efficiency_factor: number | null;
  polarization_index: number | null;
  lap_count: number | null;
  timezone: string | null;
  sub_type: string | null;
  datos: RawIcuActivity;
}

/** Las zonas que vienen dentro de la actividad, ya en la forma común. */
export interface IcuZonas {
  hr_zone_buckets: ZoneBucket[] | null;
  power_zone_buckets: ZoneBucket[] | null;
  pace_zone_times: number[] | null;
}

/** Una actividad traída: su fila, sus columnas nuevas y sus zonas. */
export interface IcuActividadTraida {
  fila: IcuActivityRow;
  extra: IcuActivityExtra;
  zonas: IcuZonas;
}

function texto(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function numero(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function entero(v: unknown): number | null {
  const n = numero(v);
  return n === null ? null : Math.round(n);
}

function booleano(v: unknown): boolean | null {
  return typeof v === "boolean" ? v : null;
}

function numeros(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const out = v.map((x) => (typeof x === "number" && Number.isFinite(x) ? x : 0));
  return out;
}

/**
 * Los campos que NO se guardan en `datos`: gráficos ya pintados y binarios
 * que pesan y no se leen (el resto entra entero).
 */
const FUERA_DE_DATOS = new Set(["skyline_chart_bytes", "attachments"]);

/**
 * Zonas de pulso: `icu_hr_zones` son los TECHOS de cada zona en lpm y
 * `icu_hr_zone_times` los segundos en cada una. A la forma {min,max,time} de
 * `ZoneBucket` (la última zona abierta: `max = -1`).
 */
export function zonasDePulso(raw: RawIcuActivity): ZoneBucket[] | null {
  const techos = numeros(raw.icu_hr_zones);
  const tiempos = numeros(raw.icu_hr_zone_times);
  if (!techos || !tiempos) return null;
  return tiempos.map((time, i) => ({
    min: i === 0 ? 0 : (techos[i - 1] ?? 0),
    max: i < techos.length - 1 ? (techos[i] ?? -1) : -1,
    time,
  }));
}

/**
 * Zonas de potencia: `icu_power_zones` son los techos en % del FTP
 * (`icu_ftp`) e `icu_zone_times` los segundos por zona `{id: "Z1", secs}` —
 * que trae además zonas que no son de la escalera («SS», sweet spot), y esas
 * se quedan fuera. A vatios, en la forma de `ZoneBucket`.
 */
export function zonasDePotencia(raw: RawIcuActivity): ZoneBucket[] | null {
  const techosPct = numeros(raw.icu_power_zones);
  const ftp = numero(raw.icu_ftp);
  const tiempos = Array.isArray(raw.icu_zone_times) ? raw.icu_zone_times : null;
  if (!techosPct || !ftp || !tiempos) return null;

  const porZona = new Map<number, number>();
  for (const t of tiempos as Array<{ id?: unknown; secs?: unknown }>) {
    const m = typeof t?.id === "string" ? /^Z(\d+)$/.exec(t.id) : null;
    if (!m) continue;
    porZona.set(Number(m[1]), numero(t.secs) ?? 0);
  }
  if (porZona.size === 0) return null;

  const vatios = (pct: number) => Math.round((pct * ftp) / 100);
  return techosPct.map((pct, i) => ({
    min: i === 0 ? 0 : vatios(techosPct[i - 1]),
    max: i < techosPct.length - 1 ? vatios(pct) : -1,
    time: porZona.get(i + 1) ?? 0,
  }));
}

/**
 * Su actividad → nuestra fila, sus columnas nuevas y sus zonas. `null` si no
 * trae lo mínimo (id y fecha): una actividad sin cuándo no se puede colocar en
 * ningún calendario ni comparar con nada, y guardarla a medias solo ensucia.
 */
export function deActividadIcu(
  raw: RawIcuActivity,
  athleteId: string,
): IcuActividadTraida | null {
  const id = texto(raw.id);
  const startLocal = texto(raw.start_date_local);
  if (!id || !startLocal) return null;

  const datos: RawIcuActivity = {};
  for (const [k, v] of Object.entries(raw)) if (!FUERA_DE_DATOS.has(k)) datos[k] = v;

  const julios = numero(raw.icu_joules);
  return {
    fila: {
      id,
      athlete_id: athleteId,
      source: texto(raw.source),
      external_id: texto(raw.external_id),
      start_date: texto(raw.start_date),
      start_date_local: startLocal,
      type: texto(raw.type),
      name: texto(raw.name),
      description: texto(raw.description),
      distance_m: numero(raw.distance),
      moving_time_s: entero(raw.moving_time),
      elapsed_time_s: entero(raw.elapsed_time),
      total_elevation_gain: numero(raw.total_elevation_gain),
      average_speed: numero(raw.average_speed),
      average_heartrate: entero(raw.average_heartrate),
      max_heartrate: entero(raw.max_heartrate),
      average_watts: entero(raw.icu_average_watts),
      weighted_average_watts: entero(raw.icu_weighted_avg_watts),
      average_cadence: numero(raw.average_cadence),
      calories: entero(raw.calories),
      pool_length: numero(raw.pool_length),
      trainer: booleano(raw.trainer),
      device_name: texto(raw.device_name),
      training_load: entero(raw.icu_training_load),
      intensity: numero(raw.icu_intensity),
    },
    extra: {
      max_speed: numero(raw.max_speed),
      // No hay `max_watts` en su modelo de actividad: el pico sale de los streams.
      max_watts: null,
      kilojoules: julios != null ? Math.round(julios / 100) / 10 : null,
      has_heartrate: booleano(raw.has_heartrate),
      device_watts: booleano(raw.device_watts),
      commute: booleano(raw.commute),
      perceived_exertion: numero(raw.icu_rpe) ?? numero(raw.perceived_exertion),
      feel: entero(raw.feel),
      trimp: numero(raw.trimp),
      decoupling: numero(raw.decoupling),
      efficiency_factor: numero(raw.icu_efficiency_factor),
      polarization_index: numero(raw.polarization_index),
      lap_count: entero(raw.icu_lap_count),
      timezone: texto(raw.timezone),
      sub_type: texto(raw.sub_type),
      datos,
    },
    zonas: {
      hr_zone_buckets: zonasDePulso(raw),
      power_zone_buckets: zonasDePotencia(raw),
      pace_zone_times: numeros(raw.pace_zone_times),
    },
  };
}

/** Actividades del atleta entre dos fechas (`YYYY-MM-DD`, ambas incluidas), enteras. */
export async function fetchIcuActivities(input: {
  icuAthleteId: string;
  athleteId: string;
  credential: IcuCredential;
  oldest: string;
  newest: string;
  fetchImpl?: typeof fetch;
}): Promise<IcuFetchResult<IcuActividadTraida[]>> {
  const { icuAthleteId, athleteId, credential, oldest, newest, fetchImpl } = input;

  const path =
    `/api/v1/athlete/${encodeURIComponent(icuAthleteId)}/activities` +
    `?oldest=${oldest}&newest=${newest}`;

  const result = await icuGet<RawIcuActivity[]>(path, credential, fetchImpl);
  if (!result.ok) return result;

  const lista = Array.isArray(result.data) ? result.data : [];
  const traidas = lista
    .map((a) => deActividadIcu(a, athleteId))
    .filter((r): r is IcuActividadTraida => r !== null);

  return { ok: true, data: traidas };
}
