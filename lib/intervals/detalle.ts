// ESPEJO de entrenos-atleta/lib/intervals-icu/detalle.ts — idéntico salvo los imports (`@/lib/intervals/…` aquí, `@/lib/intervals-icu/…` allí). Un arreglo aquí debe llevarse allí (y al revés).
import "server-only";

/**
 * El DETALLE de una actividad de intervals.icu: sus streams (las series por
 * segundo del reloj) y sus intervalos/vueltas. Cada uno es una llamada a su
 * API por actividad, así que la traída los pide solo para las más recientes
 * que aún no los tienen, y el detalle de la actividad los pide si faltan.
 *
 *   GET /api/v1/activity/{id}/streams?types=…  → [{ type, data }]
 *   GET /api/v1/activity/{id}/intervals        → { icu_intervals: […] }
 *
 * Los streams se compactan a 1 s con el compactador común
 * (`lib/actividades/streams.ts`) y las vueltas se traducen a la forma común
 * (`lap_index`, `distance`, `moving_time`…) que leen la curva de potencia, el
 * sparkline, la gráfica y la tabla de vueltas. Se guardan en `intervals_activity_details` (migración
 * 20261013100000); sin ella, se avisa y no pasa nada más.
 *
 * Con los streams recién traídos se guarda también la TRAZA RESUMIDA de la
 * actividad (`guardarTrazaIcu` → `actividad_trazas`, migración 20261118110000):
 * lo que pinta el mapa de «Mis rutas» de Nexo y lo que medirán los segmentos.
 *
 * Lo llaman la traída (`app/api/intervals-icu/sync/route.ts`) y el detalle de
 * la actividad (`app/(app)/actividades/[id]/page.tsx`); en entrenos-online,
 * también la traída sin sesión (cron y «traer al momento», que guarda por su
 * RPC con secreto: `pedirDetalleIcu`).
 */

import { icuGet } from "@/lib/intervals/http";
import type { IcuCredential } from "@/lib/intervals/auth";
import { serieDeStreams } from "@/lib/actividades/serie";
import { compactarStreams, type StreamsCompactos } from "@/lib/actividades/streams";
import { trazaParaGuardar } from "@/lib/actividades/traza-resumida";
import { esFaltaDeEsquema, type ClienteActividades } from "@/lib/actividades/leer";
import type { Json, TablesInsert } from "@/lib/database.types";

/**
 * Las series que se piden (las que guardamos, más el tiempo). `latlng`,
 * `distance` y `temp` son las que reconstruyen el mapa, los parciales y el
 * perfil (25-oct-2026): la posición llega como UN stream con la latitud en
 * `data` y la longitud en `data2`.
 */
const TIPOS_STREAM = ["time", "heartrate", "watts", "velocity_smooth", "altitude", "cadence", "grade_smooth", "distance", "latlng", "temp"];

interface StreamIcu {
  type?: unknown;
  data?: unknown;
  data2?: unknown;
}

interface IntervaloIcu {
  [k: string]: unknown;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Sus streams (`[{type, data}]`) → compactados a 1 s. `null` si no hay tiempo. */
export function compactarStreamsIcu(streams: readonly StreamIcu[]): StreamsCompactos | null {
  const crudo: Record<string, Array<number | null>> = {};
  for (const s of streams) {
    if (typeof s?.type !== "string" || !Array.isArray(s.data)) continue;
    if (s.type === "latlng") {
      // La latitud en `data` y la longitud en `data2`; por si acaso, también
      // la forma de pares `[[lat, lng], …]`.
      const datos = s.data as unknown[];
      if (Array.isArray(s.data2)) {
        crudo.lat = datos.map((v) => num(v));
        crudo.lng = (s.data2 as unknown[]).map((v) => num(v));
      } else if (datos.some((v) => Array.isArray(v))) {
        crudo.lat = datos.map((v) => (Array.isArray(v) ? num(v[0]) : null));
        crudo.lng = datos.map((v) => (Array.isArray(v) ? num(v[1]) : null));
      }
      continue;
    }
    crudo[s.type] = (s.data as unknown[]).map((v) => num(v));
  }
  return compactarStreams(crudo);
}

/** Sus intervalos → vueltas con la forma común (`lap_index`, `distance`…). */
export function intervalosComoVueltas(intervalos: readonly IntervaloIcu[]): Array<Record<string, unknown>> {
  return intervalos.map((iv, i) => ({
    lap_index: i + 1,
    name: typeof iv.label === "string" && iv.label ? iv.label : `Intervalo ${i + 1}`,
    distance: num(iv.distance) ?? 0,
    moving_time: num(iv.moving_time) ?? 0,
    elapsed_time: num(iv.elapsed_time),
    average_speed: num(iv.average_speed),
    max_speed: num(iv.max_speed),
    average_heartrate: num(iv.average_heartrate),
    max_heartrate: num(iv.max_heartrate),
    average_cadence: num(iv.average_cadence),
    average_watts: num(iv.average_watts),
    weighted_average_watts: num(iv.weighted_average_watts),
    total_elevation_gain: num(iv.total_elevation_gain),
    start_index: num(iv.start_index),
    end_index: num(iv.end_index),
    // Lo suyo, por si sirve: el tipo (WORK/RECOVERY) y la zona que asignan.
    tipo_intervals: typeof iv.type === "string" ? iv.type : null,
    zona_intervals: num(iv.zone),
  }));
}

export type ResultadoDetalleIcu =
  | { ok: true; streams: boolean; vueltas: boolean }
  | { ok: false; motivo: "sin-migracion" | "api" | "base"; mensaje: string };

/** Lo pedido del detalle de UNA actividad, sin guardar. */
export type DetallePedidoIcu =
  | { ok: true; streams: StreamsCompactos | null; vueltas: Array<Record<string, unknown>> | null }
  | { ok: false; mensaje: string };

/**
 * PIDE streams e intervalos de UNA actividad (dos llamadas a su API, en
 * paralelo) y los deja en la forma común, sin guardar. La usan `traerDetalleIcu`
 * (con sesión) y la traída sin sesión (`traida-automatica.ts`), que guarda por
 * su RPC con secreto.
 */
export async function pedirDetalleIcu(input: {
  icuActivityId: string;
  credential: IcuCredential;
  fetchImpl?: typeof fetch;
}): Promise<DetallePedidoIcu> {
  const { icuActivityId, credential, fetchImpl } = input;
  const id = encodeURIComponent(icuActivityId);

  const [rs, ri] = await Promise.all([
    icuGet<StreamIcu[]>(`/api/v1/activity/${id}/streams?types=${TIPOS_STREAM.join(",")}`, credential, fetchImpl),
    icuGet<{ icu_intervals?: IntervaloIcu[] }>(`/api/v1/activity/${id}/intervals`, credential, fetchImpl),
  ]);
  if (!rs.ok && !ri.ok) return { ok: false, mensaje: rs.message };

  const streams = rs.ok && Array.isArray(rs.data) ? compactarStreamsIcu(rs.data) : null;
  const vueltas =
    ri.ok && Array.isArray(ri.data?.icu_intervals) && ri.data.icu_intervals.length > 0
      ? intervalosComoVueltas(ri.data.icu_intervals)
      : null;
  return { ok: true, streams, vueltas };
}

/** El pico de potencia de unos streams (W), o 0 si no hay potencia. Pura. */
export function picoDeVatios(streams: StreamsCompactos | null): number {
  return streams?.watts?.reduce((m: number, w) => (w != null && Number.isFinite(w) && w > m ? w : m), 0) ?? 0;
}

/**
 * Guarda la traza resumida de UNA actividad (`lib/actividades/traza-resumida.ts`)
 * a partir de sus streams, si tiene recorrido: ni rodillo, ni mundo virtual, ni
 * GPS quieto. Lee de la actividad su atleta, su deporte y si fue en rodillo.
 * Es accesorio: nunca tumba la traída; sin la migración 20261118110000 lo dice
 * y sigue. Devuelve si la guardó.
 */
export async function guardarTrazaIcu(supabase: ClienteActividades, icuActivityId: string, streams: StreamsCompactos | null): Promise<boolean> {
  if (!streams?.lat || !streams.lng) return false;
  try {
    const { data: actividad, error } = await supabase
      .from("intervals_activities")
      .select("athlete_id, type, trainer")
      .eq("id", icuActivityId)
      .maybeSingle();
    if (error || !actividad) return false;
    const fila = trazaParaGuardar({
      actividadId: icuActivityId,
      athleteId: actividad.athlete_id,
      tipo: actividad.type,
      rodillo: actividad.trainer,
      serie: serieDeStreams(streams),
    });
    if (!fila) return false;
    const { error: e } = await supabase.from("actividad_trazas").upsert(fila, { onConflict: "actividad_id" });
    if (!e) return true;
    if (esFaltaDeEsquema(e)) console.warn("[icu.detalle] actividad_trazas no existe (migración 20261118110000): la traza no se guarda.");
    else console.warn("[icu.detalle] traza", icuActivityId, e.message);
  } catch (e) {
    console.warn("[icu.detalle] traza", icuActivityId, e instanceof Error ? e.message : "error");
  }
  return false;
}

/**
 * Trae streams e intervalos de UNA actividad de intervals.icu y los guarda en
 * su detalle (sin tocar las zonas, que se guardan al traer la actividad). El
 * pico de potencia (`max_watts`), que su modelo de actividad no da, sale de
 * los streams; y de ellos, también, su traza resumida.
 */
export async function traerDetalleIcu(input: {
  supabase: ClienteActividades;
  icuActivityId: string;
  credential: IcuCredential;
  fetchImpl?: typeof fetch;
}): Promise<ResultadoDetalleIcu> {
  const { supabase, icuActivityId } = input;

  const pedido = await pedirDetalleIcu(input);
  if (!pedido.ok) return { ok: false, motivo: "api", mensaje: pedido.mensaje };
  const { streams, vueltas } = pedido;

  const fila: TablesInsert<"intervals_activity_details"> = { activity_id: icuActivityId, updated_at: new Date().toISOString() };
  if (streams) fila.streams = streams as unknown as Json;
  if (vueltas) fila.laps = vueltas as unknown as Json;

  const { error } = await supabase.from("intervals_activity_details").upsert(fila, { onConflict: "activity_id" });
  if (error) {
    if (esFaltaDeEsquema(error)) {
      return { ok: false, motivo: "sin-migracion", mensaje: "intervals_activity_details no existe (migración 20261013100000)." };
    }
    console.error("[icu.detalle] upsert", icuActivityId, error);
    return { ok: false, motivo: "base", mensaje: error.message };
  }

  await guardarTrazaIcu(supabase, icuActivityId, streams);

  const pico = picoDeVatios(streams);
  if (pico > 0) {
    const { error: e2 } = await supabase
      .from("intervals_activities")
      .update({ max_watts: Math.round(pico) })
      .eq("id", icuActivityId);
    if (e2 && !esFaltaDeEsquema(e2)) console.warn("[icu.detalle] max_watts", icuActivityId, e2.message);
  }

  return { ok: true, streams: !!streams, vueltas: !!vueltas };
}
