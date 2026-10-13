/**
 * LA LECTURA DE ACTIVIDADES — la única puerta por la que las dos apps leen
 * «lo que el atleta hizo». Lee las dos tablas de fuente (`strava_activities` e
 * `intervals_activities`, con su detalle si se pide), y devuelve actividades
 * ya fundidas (`fusion.ts`): la misma sesión por las dos vías sale UNA vez.
 *
 * La llaman el PMC/CTL (`lib/strava/metrics-sql.ts`), el recálculo del TSS
 * (`metrics-backfill.ts`), las consultas del entrenador
 * (`lib/strava/coach-queries.ts`, `lib/athletes/roster-queries.ts`) y las de
 * la app del atleta (feed, calendario, detalle, analítica, pulso máximo).
 *
 * TOLERA QUE LA MIGRACIÓN NO ESTÉ (`20261013100000_actividades_multifuente_intervals.sql`):
 * si faltan las columnas nuevas de `intervals_activities` o la tabla
 * `intervals_activity_details`, repite la consulta sin ellas y lo recuerda un
 * rato. Cualquier OTRO fallo se devuelve (`ok: false`): un PMC con media carga
 * es un CTL falso, no un CTL bajo.
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (cabecera ESPEJO idéntico en
 * entrenos-atleta).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  esIdIntervals,
  resolverActividades,
  type Actividad,
  type CampoDetalle,
  type DetalleActividad,
  type FilaIntervals,
  type FilaStrava,
} from "./fusion";

/**
 * El cliente de Supabase, sin tipar: las columnas y la tabla nuevas no están
 * en `database.types.ts` hasta que se aplique la migración y se regeneren, y
 * este módulo es justo el que sabe vivir con y sin ellas.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ClienteActividades = SupabaseClient<any, any, any>;

export type LecturaActividades =
  | { ok: true; actividades: Actividad[] }
  | { ok: false; error: string };

export interface FiltroActividades {
  /** Uno o varios atletas. */
  athleteIds: readonly string[];
  /** Comienzo (hora local) desde, ISO (`YYYY-MM-DD` o con hora). Incluido. */
  desde?: string;
  /** Comienzo (hora local) hasta, ISO. Incluido; una fecha sola cubre el día entero. */
  hasta?: string;
  /** Solo las emparejadas con estas asignaciones. */
  asignaciones?: readonly string[];
  /** Las N más recientes. */
  limite?: number;
  /** Con descripción, polilínea y tiempo (pesan; solo el detalle los pide). */
  completa?: boolean;
  /** Qué detalle traer (zonas, streams, vueltas…). Sin esto, `detalle: null`. */
  detalle?: readonly CampoDetalle[];
}

/* ------------------------------------------------------------- Columnas */

const STRAVA_LIGERAS = [
  "id", "athlete_id", "start_date", "start_date_local", "name", "sport_type",
  "distance_m", "moving_time_s", "elapsed_time_s", "total_elevation_gain",
  "average_speed_ms", "max_speed", "average_cadence", "average_swim_cadence",
  "pool_length", "average_heartrate", "max_heartrate", "has_heartrate",
  "average_watts", "weighted_average_watts", "max_watts", "device_watts",
  "kilojoules", "calories", "trainer", "commute", "device_name", "suffer_score",
  "tss", "if_factor", "manual_pair", "matched_assignment_id",
];
const STRAVA_COMPLETAS = ["description", "map_polyline", "weather"];

/** Las columnas de `intervals_activities` que existen desde su creación. */
const ICU_BASE = [
  "id", "athlete_id", "source", "external_id", "start_date", "start_date_local",
  "type", "name", "description", "distance_m", "moving_time_s", "elapsed_time_s",
  "total_elevation_gain", "average_speed", "average_heartrate", "max_heartrate",
  "average_watts", "weighted_average_watts", "average_cadence", "calories",
  "pool_length", "trainer", "device_name", "training_load", "intensity",
  "matched_strava_id", "matched_assignment_id",
];
/** Las que añade la migración 20261013100000. */
const ICU_EXTRA = [
  "strava_id", "max_speed", "max_watts", "kilojoules", "has_heartrate",
  "device_watts", "commute", "tss", "if_factor", "manual_pair",
];

/** Qué detalle tiene cada tabla de detalle. */
const DETALLE_STRAVA: readonly CampoDetalle[] = [
  "hr_zone_buckets", "power_zone_buckets", "splits_metric", "best_efforts", "streams", "laps",
];
const DETALLE_ICU: readonly CampoDetalle[] = [
  "hr_zone_buckets", "power_zone_buckets", "pace_zone_times", "streams", "laps",
];

/* ------------------------------------------- ¿Está la migración aplicada? */

/**
 * Lo que se sabe del esquema de intervals.icu en esta instancia. Se recuerda
 * `RECORDAR_ESQUEMA_MS` para no pagar el reintento en cada lectura, y caduca
 * para notar la migración cuando se aplique sin reiniciar.
 */
const RECORDAR_ESQUEMA_MS = 5 * 60 * 1000;
const esquemaIcu = { extra: true, detalle: true, comprobadoEn: 0 };

function esquemaVigente(): void {
  if (Date.now() - esquemaIcu.comprobadoEn > RECORDAR_ESQUEMA_MS) {
    esquemaIcu.extra = true;
    esquemaIcu.detalle = true;
  }
}

/**
 * ¿El error es «esto no existe en el esquema» (columna, tabla o relación)?
 * 42703 columna, 42P01 tabla (Postgres); PGRST200 relación para el embed,
 * PGRST204 columna y PGRST205 tabla en la caché de PostgREST.
 */
export function esFaltaDeEsquema(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  return ["42703", "42P01", "PGRST200", "PGRST204", "PGRST205"].includes(code);
}

/* ------------------------------------------------------------- Paginar */

/** Tope duro de filas por respuesta de PostgREST. `.limit()` NO lo levanta. */
const PAGINA_POSTGREST = 1000;

type Pagina = PromiseLike<{
  data: unknown[] | null;
  error: { message: string; code?: string } | null;
}>;

/**
 * Lee TODAS las filas, no las primeras mil. PostgREST corta en 1.000 sin
 * avisar, y aquí un corte no daría un error: daría un CTL bajo.
 */
export async function leerTodas<T>(
  consulta: (desde: number, hasta: number) => Pagina,
): Promise<{ filas: T[]; error: { message: string; code?: string } | null }> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA_POSTGREST) {
    const { data, error } = await consulta(desde, desde + PAGINA_POSTGREST - 1);
    if (error) return { filas, error };
    filas.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGINA_POSTGREST) return { filas, error: null };
  }
}

/* ------------------------------------------------------- Las consultas */

type Embebido<T> = T | T[] | null | undefined;
const uno = <T,>(v: Embebido<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/** El `select` de una tabla, con su detalle embebido si se pide. */
function seleccion(
  columnas: readonly string[],
  tablaDetalle: string | null,
  detalle: readonly CampoDetalle[],
): string {
  const base = columnas.join(", ");
  if (!tablaDetalle || detalle.length === 0) return base;
  return `${base}, ${tablaDetalle} ( ${detalle.join(", ")} )`;
}

/** Saca el embed de detalle a `detalle` (`null` si se pidió y no hay fila). */
function conDetalle<T extends { detalle?: Partial<DetalleActividad> | null }>(
  fila: Record<string, unknown>,
  tablaDetalle: string | null,
  pedido: boolean,
): T {
  if (!tablaDetalle) return (pedido ? { ...fila, detalle: null } : fila) as unknown as T;
  const { [tablaDetalle]: embebido, ...resto } = fila;
  if (!pedido) return resto as unknown as T;
  const d = uno(embebido as Embebido<Partial<DetalleActividad>>);
  return { ...resto, detalle: d ?? null } as unknown as T;
}

/**
 * Lo que este módulo usa del constructor de consultas de PostgREST. Una forma
 * propia y estrecha: el cliente va sin tipar (ver `ClienteActividades`) y los
 * genéricos de supabase-js se pierden con un `select` que se arma en tiempo de
 * ejecución.
 */
interface Consulta
  extends PromiseLike<{ data: unknown[] | null; error: { message: string; code?: string } | null }> {
  in(columna: string, valores: readonly unknown[]): Consulta;
  gte(columna: string, valor: string): Consulta;
  lte(columna: string, valor: string): Consulta;
  order(columna: string, opciones: { ascending: boolean }): Consulta;
  limit(n: number): Consulta;
  range(desde: number, hasta: number): Consulta;
}

function consultar(supabase: ClienteActividades, tabla: string, sel: string): Consulta {
  return supabase.from(tabla).select(sel) as unknown as Consulta;
}

/** Filtro común a las dos tablas: atletas y ventana de fechas. */
function aplicarFiltro(q: Consulta, f: FiltroActividades): Consulta {
  let r = q.in("athlete_id", f.athleteIds);
  if (f.desde) r = r.gte("start_date_local", f.desde.length === 10 ? `${f.desde}T00:00:00Z` : f.desde);
  if (f.hasta) r = r.lte("start_date_local", f.hasta.length === 10 ? `${f.hasta}T23:59:59.999Z` : f.hasta);
  return r;
}

/**
 * Lee filas de una tabla con el filtro dado: por asignaciones (en tramos de
 * 100 ids, que una URL con cientos de uuids se pasa de largo), las N más
 * recientes, o todas las de la ventana (paginando).
 */
async function leerTabla<T>(
  construir: () => Consulta,
  f: FiltroActividades,
): Promise<{ filas: T[]; error: { message: string; code?: string } | null }> {
  if (f.asignaciones) {
    const filas: T[] = [];
    for (let i = 0; i < f.asignaciones.length; i += 100) {
      const parte = f.asignaciones.slice(i, i + 100);
      const r = await leerTodas<T>((desde, hasta) =>
        aplicarFiltro(construir(), f).in("matched_assignment_id", parte).range(desde, hasta),
      );
      if (r.error) return r;
      filas.push(...r.filas);
    }
    return { filas, error: null };
  }
  if (f.limite != null) {
    const { data, error } = await aplicarFiltro(construir(), f)
      .order("start_date_local", { ascending: false })
      .limit(f.limite);
    return { filas: (data ?? []) as T[], error };
  }
  return leerTodas<T>((desde, hasta) =>
    aplicarFiltro(construir(), f).order("start_date_local", { ascending: true }).range(desde, hasta),
  );
}

async function leerStrava(
  supabase: ClienteActividades,
  f: FiltroActividades,
): Promise<{ filas: FilaStrava[]; error: string | null }> {
  const detalle = (f.detalle ?? []).filter((c) => DETALLE_STRAVA.includes(c));
  const pedido = (f.detalle ?? []).length > 0;
  const tabla = detalle.length > 0 ? "strava_activity_details" : null;
  const columnas = f.completa ? [...STRAVA_LIGERAS, ...STRAVA_COMPLETAS] : STRAVA_LIGERAS;
  const sel = seleccion(columnas, tabla, detalle);
  const r = await leerTabla<Record<string, unknown>>(() => consultar(supabase, "strava_activities", sel), f);
  if (r.error) return { filas: [], error: r.error.message };
  return { filas: r.filas.map((x) => conDetalle<FilaStrava>(x, tabla, pedido)), error: null };
}

/**
 * Lee `intervals_activities` con lo mejor que el esquema permita: columnas
 * nuevas y detalle si existen; si no, sin ellas (y lo recuerda).
 */
async function leerIntervals(
  supabase: ClienteActividades,
  f: FiltroActividades,
  extraFiltro?: (q: Consulta) => Consulta,
): Promise<{ filas: FilaIntervals[]; error: string | null }> {
  esquemaVigente();
  const pedido = (f.detalle ?? []).length > 0;
  const detallePedido = (f.detalle ?? []).filter((c) => DETALLE_ICU.includes(c));

  // Lo que ESTA lectura intenta. Se decide sobre copias locales y no sobre
  // `esquemaIcu`: varias lecturas corren a la vez, y si una baja el listón
  // mientras otra espera su respuesta, la segunda tiene que saber qué pidió
  // ella (medido en pantalla el 2026-10-13: con el estado compartido, una
  // lectura concurrente se quedaba sin nada que quitar y devolvía el 42703).
  let usaExtra = esquemaIcu.extra;
  let usaDetalle = esquemaIcu.detalle && detallePedido.length > 0;

  for (let intento = 0; intento < 3; intento++) {
    const columnas = usaExtra ? [...ICU_BASE, ...ICU_EXTRA] : ICU_BASE;
    const tabla = usaDetalle ? "intervals_activity_details" : null;
    const sel = seleccion(columnas, tabla, tabla ? detallePedido : []);
    const r = await leerTabla<Record<string, unknown>>(() => {
      const q = consultar(supabase, "intervals_activities", sel);
      return extraFiltro ? extraFiltro(q) : q;
    }, f);
    if (!r.error) {
      return { filas: r.filas.map((x) => conDetalle<FilaIntervals>(x, tabla, pedido)), error: null };
    }
    if (!esFaltaDeEsquema(r.error)) return { filas: [], error: r.error.message };
    // Sin la migración. Una relación que falta (PGRST200) es el detalle; una
    // columna (42703/PGRST204), las columnas nuevas. Si no se sabe, primero el
    // detalle y luego las columnas.
    esquemaIcu.comprobadoEn = Date.now();
    const esDetalle = r.error.code === "PGRST200" || r.error.code === "PGRST205";
    let quitado: string;
    if (usaDetalle && (esDetalle || !usaExtra)) {
      usaDetalle = false;
      esquemaIcu.detalle = false;
      quitado = "su detalle";
    } else if (usaExtra) {
      usaExtra = false;
      esquemaIcu.extra = false;
      quitado = "las columnas nuevas";
    } else if (usaDetalle) {
      usaDetalle = false;
      esquemaIcu.detalle = false;
      quitado = "su detalle";
    } else {
      return { filas: [], error: r.error.message };
    }
    console.warn(
      "[actividades.leer] intervals_activities sin la migración 20261013100000 " +
        `(${r.error.code}): se lee sin ${quitado}.`,
    );
  }
  return { filas: [], error: "intervals_activities: esquema inesperado" };
}

/* ------------------------------------------------------------ Lo público */

/**
 * Las actividades de uno o varios atletas, fundidas. Con `limite`, las N más
 * recientes; con `asignaciones`, las emparejadas con esas sesiones; si no,
 * todas las de la ventana. Orden: más recientes primero.
 */
export async function leerActividades(
  supabase: ClienteActividades,
  f: FiltroActividades,
): Promise<LecturaActividades> {
  if (f.athleteIds.length === 0) return { ok: true, actividades: [] };
  if (f.asignaciones && f.asignaciones.length === 0) return { ok: true, actividades: [] };

  const [s, i] = await Promise.all([leerStrava(supabase, f), leerIntervals(supabase, f)]);
  if (s.error || i.error) {
    console.error("[actividades.leer]", s.error ?? i.error);
    return { ok: false, error: (s.error ?? i.error)! };
  }

  // Las gemelas de intervals.icu de las filas de Strava leídas que no hayan
  // entrado por el filtro (con `limite` o `asignaciones` puede pasar: la fila
  // enlazada no lleva asignación). Sin ellas, la actividad saldría sin lo que
  // aporta intervals.icu.
  const leidas = new Set(i.filas.map((x) => x.id));
  const sinGemela = s.filas.map((x) => x.id);
  let gemelas: FilaIntervals[] = [];
  if (sinGemela.length > 0 && (f.limite != null || f.asignaciones)) {
    const extra: FilaIntervals[] = [];
    for (let k = 0; k < sinGemela.length; k += 100) {
      const parte = sinGemela.slice(k, k + 100);
      const g = await leerIntervals(
        supabase,
        { athleteIds: f.athleteIds, detalle: f.detalle },
        (q) => q.in("matched_strava_id", parte),
      );
      if (g.error) {
        console.error("[actividades.leer] gemelas", g.error);
        return { ok: false, error: g.error };
      }
      extra.push(...g.filas);
    }
    gemelas = extra.filter((x) => !leidas.has(x.id));
  }

  let actividades = resolverActividades(s.filas, [...i.filas, ...gemelas]);
  if (f.limite != null) actividades = actividades.slice(0, f.limite);
  return { ok: true, actividades };
}

/**
 * La fecha (hora local, ISO) de la ÚLTIMA actividad de cada atleta, de
 * cualquier fuente. Ligera a propósito (dos columnas por tabla, lo más
 * reciente primero): la usa el roster del entrenador para «última actividad».
 * Una fila de intervals.icu con gemela no cuenta aparte, pero tampoco hace
 * falta fundir: su gemela empieza a la misma hora. Atleta sin nada = ausente.
 * Un fallo se registra y devuelve lo que se pudo leer.
 */
export async function ultimaActividadPorAtleta(
  supabase: ClienteActividades,
  athleteIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (athleteIds.length === 0) return out;
  const [s, i] = await Promise.all([
    consultar(supabase, "strava_activities", "athlete_id, start_date_local")
      .in("athlete_id", athleteIds)
      .order("start_date_local", { ascending: false }),
    consultar(supabase, "intervals_activities", "athlete_id, start_date_local, matched_strava_id")
      .in("athlete_id", athleteIds)
      .order("start_date_local", { ascending: false }),
  ]);
  for (const r of [s, i]) {
    if (r.error) {
      console.error("[actividades.ultimaActividadPorAtleta]", r.error.message);
      continue;
    }
    for (const fila of (r.data ?? []) as Array<{ athlete_id: string; start_date_local: string; matched_strava_id?: unknown }>) {
      if (fila.matched_strava_id != null) continue;
      const previa = out.get(fila.athlete_id);
      if (!previa || fila.start_date_local.slice(0, 19) > previa.slice(0, 19)) {
        out.set(fila.athlete_id, fila.start_date_local);
      }
    }
  }
  return out;
}

/**
 * UNA actividad por su id canónico (el de Strava en decimal, o el de
 * intervals.icu que empieza por `i`), con lo que aporte su gemela de la otra
 * fuente. `actividad: null` = no existe (o no es de quien pregunta: RLS).
 *
 * Si se pide por el id de intervals.icu de una fila que tiene gemela de
 * Strava, devuelve la actividad con el id CANÓNICO (el de Strava): quien pinta
 * puede redirigir.
 */
export async function leerActividad(
  supabase: ClienteActividades,
  id: string,
  opciones: { completa?: boolean; detalle?: readonly CampoDetalle[] } = {},
): Promise<{ ok: true; actividad: Actividad | null } | { ok: false; error: string }> {
  const deIntervals = esIdIntervals(id);
  if (!deIntervals && !/^\d+$/.test(id)) return { ok: true, actividad: null };

  // 1. La fila pedida, para saber de quién es y cuándo empezó.
  const tabla = deIntervals ? "intervals_activities" : "strava_activities";
  const { data, error } = await supabase
    .from(tabla)
    .select("athlete_id, start_date_local")
    .eq("id", deIntervals ? id : Number(id))
    .maybeSingle();
  if (error) {
    console.error("[actividades.leerActividad]", error);
    return { ok: false, error: error.message };
  }
  if (!data) return { ok: true, actividad: null };

  // 2. Las dos tablas en una ventana estrecha alrededor: ahí está su gemela,
  //    si la tiene (la tolerancia de la detección es de minutos).
  const inicio = new Date((data as { start_date_local: string }).start_date_local);
  const margen = 6 * 60 * 60 * 1000;
  const lectura = await leerActividades(supabase, {
    athleteIds: [(data as { athlete_id: string }).athlete_id],
    desde: new Date(inicio.getTime() - margen).toISOString(),
    hasta: new Date(inicio.getTime() + margen).toISOString(),
    completa: opciones.completa,
    detalle: opciones.detalle,
  });
  if (!lectura.ok) return lectura;

  const encontrada = lectura.actividades.find((a) =>
    deIntervals ? a.intervals_id === id : a.strava_id === Number(id),
  );
  return { ok: true, actividad: encontrada ?? null };
}
