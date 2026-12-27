// ESPEJO de entrenos-atleta/lib/actividades/leer.ts — idéntico (24-oct-2026: las dos apps sin Strava, solo intervals.icu y TrainingPeaks). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA LECTURA DE ACTIVIDADES — la única puerta por la que la app lee «lo que el
 * atleta hizo». Lee las tablas de fuente (`intervals_activities`, con su
 * detalle si se pide, y `trainingpeaks_activities`) y devuelve actividades ya
 * fundidas (`fusion.ts`): la misma sesión por las dos vías sale UNA vez.
 *
 * La llaman el PMC/CTL (`metrics-sql.ts`), el recálculo del TSS
 * (`metrics-backfill.ts`) y las pantallas de la app (feed, calendario,
 * detalle, analítica, pulso máximo).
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

import type { Database } from "@/lib/database.types";
import {
  esIdIntervals,
  esIdTp,
  resolverActividades,
  type Actividad,
  type CampoDetalle,
  type DetalleActividad,
  type FilaIntervals,
  type FilaTp,
} from "./fusion";

/** El cliente de Supabase de las dos apps (tipado con `database.types.ts`). */
export type ClienteActividades = SupabaseClient<Database>;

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
  /**
   * Solo las emparejadas con estas asignaciones. Las filas de TrainingPeaks no
   * se emparejan con el plan (son anteriores a él), así que con este filtro no
   * se lee esa fuente.
   */
  asignaciones?: readonly string[];
  /** Las N más recientes. */
  limite?: number;
  /** Con descripción, polilínea y tiempo (pesan; solo el detalle los pide). */
  completa?: boolean;
  /** Qué detalle traer (zonas, streams, vueltas…). Sin esto, `detalle: null`. */
  detalle?: readonly CampoDetalle[];
  /**
   * Solo lo que la CARGA necesita (`ICU_CARGA`, `TP_CARGA`): el PMC lee ~545
   * días y de cada fila usa su día, deporte, duración, TSS y emparejado. Las
   * actividades salen fundidas igual (los campos que deciden la pareja y el
   * TSS están dentro); el resto de campos, vacíos. No combina con `completa`
   * ni `detalle`.
   */
  soloCarga?: boolean;
}

/* ------------------------------------------------------------- Columnas */

/** Las columnas de `intervals_activities` que existen desde su creación. */
const ICU_BASE = [
  "id", "athlete_id", "source", "external_id", "start_date", "start_date_local",
  "type", "name", "description", "distance_m", "moving_time_s", "elapsed_time_s",
  "total_elevation_gain", "average_speed", "average_heartrate", "max_heartrate",
  "average_watts", "weighted_average_watts", "average_cadence", "calories",
  "pool_length", "trainer", "device_name",
  "matched_assignment_id",
];
/** Las que añade la migración 20261013100000. */
const ICU_EXTRA = [
  "max_speed", "max_watts", "kilojoules", "has_heartrate",
  "device_watts", "commute", "tss", "if_factor", "manual_pair",
];

/**
 * Las de `trainingpeaks_activities`. Los comentarios van aparte, con las
 * «completas»: son texto libre y las listas no los pintan.
 */
const TP_LIGERAS = [
  "id", "athlete_id", "workout_day", "start_date_local", "sport_type", "name",
  "moving_time_s", "distance_m", "average_heartrate", "max_heartrate",
  "average_watts", "max_watts", "kilojoules", "average_speed_ms", "max_speed",
  "average_cadence", "max_cadence", "rpe", "sensacion", "tss", "if_factor",
  "tss_tp", "if_tp",
];
const TP_COMPLETAS = ["comentario_atleta", "comentario_entrenador"];

/**
 * LA LECTURA DE LA CARGA (`soloCarga`, 14-nov-2026): las columnas que deciden
 * la pareja intervals.icu ↔ TrainingPeaks (`emparejarTp`: día, deporte,
 * duración) y la de lo subido a mano con lo importado (`gemelas.ts`, que mira
 * también el instante: `start_date`), el TSS que se elige (`fusionar`) y lo que
 * leen `cargaDiaria` y `aActividadDelDia` (día, deporte, duración, emparejado, a mano). Ni nombres
 * ni pulsos ni potencias: el PMC lee año y medio de filas en cada visita. Que
 * funda IGUAL que la lectura entera lo comprueba `leer-carga.test.ts`.
 */
export const ICU_CARGA = [
  "id", "athlete_id", "source", "start_date", "start_date_local", "type",
  "moving_time_s", "elapsed_time_s", "matched_assignment_id",
];
/** Las de `ICU_CARGA` que añade la migración 20261013100000. */
export const ICU_CARGA_EXTRA = ["tss", "manual_pair"];
export const TP_CARGA = [
  "id", "athlete_id", "workout_day", "start_date_local", "sport_type",
  "moving_time_s", "tss", "tss_tp",
];

/** Qué detalle tiene la tabla de detalle de intervals.icu. */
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
 * propia y estrecha: los genéricos de supabase-js se pierden con un `select`
 * que se arma en tiempo de ejecución.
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

/** Las tablas de fuente que lee este módulo. */
type TablaDeFuente = "intervals_activities" | "trainingpeaks_activities";

function consultar(supabase: ClienteActividades, tabla: TablaDeFuente, sel: string): Consulta {
  return supabase.from(tabla).select(sel) as unknown as Consulta;
}

/** Filtro común a las tablas: atletas y ventana de fechas. */
function aplicarFiltro(q: Consulta, f: FiltroActividades): Consulta {
  let r = q.in("athlete_id", f.athleteIds);
  if (f.desde) r = r.gte("start_date_local", f.desde.length === 10 ? `${f.desde}T00:00:00Z` : f.desde);
  if (f.hasta) r = r.lte("start_date_local", f.hasta.length === 10 ? `${f.hasta}T23:59:59.999Z` : f.hasta);
  return r;
}

/**
 * EL ORDEN DE LECTURA: por comienzo y, a igualdad, por `id` (la clave de cada
 * tabla). Sin el desempate, paginar con `range` puede REPETIR o PERDER filas:
 * Postgres no promete el mismo orden entre empates de una página a la
 * siguiente, y en TrainingPeaks los empates son la norma (`start_date_local`
 * es la medianoche de su día: dos sesiones el mismo día empatan siempre). Lo
 * mismo que hace `lib/corpus/sesiones.ts` con su `huella`.
 */
function enOrdenEstable(q: Consulta, ascending: boolean): Consulta {
  return q.order("start_date_local", { ascending }).order("id", { ascending });
}

/**
 * Lee filas de una tabla con el filtro dado: por asignaciones (en tramos de
 * 100 ids, que una URL con cientos de uuids se pasa de largo), las N más
 * recientes, o todas las de la ventana (paginando). Siempre en orden estable
 * (`enOrdenEstable`): cada página sigue donde acabó la anterior.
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
        enOrdenEstable(aplicarFiltro(construir(), f).in("matched_assignment_id", parte), true).range(desde, hasta),
      );
      if (r.error) return r;
      filas.push(...r.filas);
    }
    return { filas, error: null };
  }
  if (f.limite != null) {
    const { data, error } = await enOrdenEstable(aplicarFiltro(construir(), f), false).limit(f.limite);
    return { filas: (data ?? []) as T[], error };
  }
  return leerTodas<T>((desde, hasta) => enOrdenEstable(aplicarFiltro(construir(), f), true).range(desde, hasta));
}

/**
 * Lee `intervals_activities` con lo mejor que el esquema permita: columnas
 * nuevas y detalle si existen; si no, sin ellas (y lo recuerda).
 */
async function leerIntervals(
  supabase: ClienteActividades,
  f: FiltroActividades,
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
    const columnas = f.soloCarga
      ? usaExtra ? [...ICU_CARGA, ...ICU_CARGA_EXTRA] : ICU_CARGA
      : usaExtra ? [...ICU_BASE, ...ICU_EXTRA] : ICU_BASE;
    const tabla = usaDetalle ? "intervals_activity_details" : null;
    const sel = seleccion(columnas, tabla, tabla ? detallePedido : []);
    const r = await leerTabla<Record<string, unknown>>(() => consultar(supabase, "intervals_activities", sel), f);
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

/** Lee `trainingpeaks_activities`. No tiene detalle ni emparejado con el plan. */
async function leerTp(
  supabase: ClienteActividades,
  f: FiltroActividades,
): Promise<{ filas: FilaTp[]; error: string | null }> {
  if (f.asignaciones) return { filas: [], error: null };
  const pedido = (f.detalle ?? []).length > 0;
  const columnas = f.soloCarga ? TP_CARGA : f.completa ? [...TP_LIGERAS, ...TP_COMPLETAS] : TP_LIGERAS;
  const sel = seleccion(columnas, null, []);
  const r = await leerTabla<Record<string, unknown>>(() => consultar(supabase, "trainingpeaks_activities", sel), f);
  if (r.error) return { filas: [], error: r.error.message };
  return { filas: r.filas.map((x) => conDetalle<FilaTp>(x, null, pedido)), error: null };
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

  const [i, t] = await Promise.all([leerIntervals(supabase, f), leerTp(supabase, f)]);
  if (i.error || t.error) {
    console.error("[actividades.leer]", i.error ?? t.error);
    return { ok: false, error: (i.error ?? t.error)! };
  }

  let actividades = resolverActividades(i.filas, t.filas);
  if (f.limite != null) actividades = actividades.slice(0, f.limite);
  return { ok: true, actividades };
}

/**
 * La fecha (hora local, ISO) de la ÚLTIMA actividad de cada atleta, de
 * cualquier fuente. Ligera a propósito (dos columnas por tabla, lo más
 * reciente primero): la usa el roster del entrenador para «última actividad».
 * No hace falta fundir: una de TrainingPeaks cuenta
 * con su día (a medianoche): si tiene gemela viva, la gemela es más tardía el
 * mismo día y gana; si va sola, es lo último que el atleta hizo. Atleta sin
 * nada = ausente. Un fallo se registra y devuelve lo que se pudo leer.
 */
export async function ultimaActividadPorAtleta(
  supabase: ClienteActividades,
  athleteIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (athleteIds.length === 0) return out;
  const [i, t] = await Promise.all([
    consultar(supabase, "intervals_activities", "athlete_id, start_date_local")
      .in("athlete_id", athleteIds)
      .order("start_date_local", { ascending: false }),
    consultar(supabase, "trainingpeaks_activities", "athlete_id, start_date_local")
      .in("athlete_id", athleteIds)
      .order("start_date_local", { ascending: false }),
  ]);
  for (const r of [i, t]) {
    if (r.error) {
      console.error("[actividades.ultimaActividadPorAtleta]", r.error.message);
      continue;
    }
    for (const fila of (r.data ?? []) as Array<{ athlete_id: string; start_date_local: string }>) {
      const previa = out.get(fila.athlete_id);
      if (!previa || fila.start_date_local.slice(0, 19) > previa.slice(0, 19)) {
        out.set(fila.athlete_id, fila.start_date_local);
      }
    }
  }
  return out;
}

/**
 * UNA actividad por su id canónico (el de intervals.icu que empieza por `i`, o
 * el de TrainingPeaks `tp-…`), con lo que aporte su gemela de la otra fuente.
 * `actividad: null` = no existe (o no es de quien pregunta: RLS).
 *
 * Si se pide por el id de TrainingPeaks de una fila que tiene gemela de
 * intervals.icu, o por el de una subida a mano que ya está importada, devuelve
 * la actividad con el id CANÓNICO (el de intervals.icu): quien pinta puede
 * redirigir.
 *
 * `delDia`: todas las leídas para decidirlo (las de su día, ±6 h), fundidas.
 */
export async function leerActividad(
  supabase: ClienteActividades,
  id: string,
  opciones: { completa?: boolean; detalle?: readonly CampoDetalle[] } = {},
): Promise<{ ok: true; actividad: Actividad | null; delDia?: Actividad[] } | { ok: false; error: string }> {
  const deIntervals = esIdIntervals(id);
  const deTp = esIdTp(id);
  if (!deIntervals && !deTp) return { ok: true, actividad: null };

  // 1. La fila pedida, para saber de quién es y cuándo empezó.
  const tabla = deTp ? "trainingpeaks_activities" : "intervals_activities";
  const { data, error } = await supabase
    .from(tabla)
    .select(deTp ? "athlete_id, start_date_local, workout_day" : "athlete_id, start_date_local")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("[actividades.leerActividad]", error);
    return { ok: false, error: error.message };
  }
  if (!data) return { ok: true, actividad: null };

  // 2. Las dos tablas alrededor: ahí están sus gemelas, si las tiene. Una
  //    sesión de TrainingPeaks no tiene hora (es la medianoche de su día) y su
  //    gemela viva puede estar a cualquier hora del día: la ventana es el DÍA
  //    ENTERO. Para una fila viva es el día entero ∪ ±6 h: sin el día entero no
  //    se vería su gemela de TrainingPeaks, y con solo una parte del día el
  //    reparto entre dos sesiones del mismo día podría salir distinto al de la
  //    lista (la pareja de cada una se decide mirando TODAS las del día).
  const fila = data as unknown as { athlete_id: string; start_date_local: string; workout_day?: string };
  const dia = deTp ? (fila.workout_day ?? fila.start_date_local).slice(0, 10) : new Date(fila.start_date_local).toISOString().slice(0, 10);
  const inicioDia = Date.parse(`${dia}T00:00:00.000Z`);
  const finDia = Date.parse(`${dia}T23:59:59.999Z`);
  let desde = inicioDia;
  let hasta = finDia;
  if (!deTp) {
    const inicio = new Date(fila.start_date_local).getTime();
    const margen = 6 * 60 * 60 * 1000;
    desde = Math.min(desde, inicio - margen);
    hasta = Math.max(hasta, inicio + margen);
  }
  const lectura = await leerActividades(supabase, {
    athleteIds: [fila.athlete_id],
    desde: new Date(desde).toISOString(),
    hasta: new Date(hasta).toISOString(),
    completa: opciones.completa,
    detalle: opciones.detalle,
  });
  if (!lectura.ok) return lectura;

  const encontrada = lectura.actividades.find((a) =>
    deTp ? a.trainingpeaks_id === id : a.intervals_id === id || a.subida_id === id,
  );
  return { ok: true, actividad: encontrada ?? null, delDia: lectura.actividades };
}
