/**
 * lib/temporada/instantanea-queries.ts — las lecturas y escrituras de la
 * INSTANTÁNEA de una temporada (`temporada_instantaneas`, migración
 * 20261220150000, NO aplicada). Lo que se guarda y lo que se restaura lo
 * decide `instantanea.ts` (puro); aquí solo se lee la temporada, se guarda el
 * contenido y se escribe el plan de restauración en su orden.
 *
 * Fail-soft: sin la tabla (`42P01`/`PGRST205`), `guardarInstantanea` devuelve
 * `null` y nadie se entera; el historial queda apagado.
 *
 * Deshacer en UNA transacción: con el id de la instantánea y la migración
 * 20261221110000 (NO aplicada), `restaurarInstantanea` llama a
 * `restaurar_instantanea` (temporada-transaccional.ts); sin la función sigue
 * por el camino de abajo, paso a paso.
 *
 * Lo llama `ultimos-cambios-queries.ts`; lo prueba
 * `ultimos-cambios-queries.test.ts` (PGlite).
 */

import { isMissingRelationError } from "@/lib/errores-de-esquema";

import {
  COLUMNAS_DE_EJERCICIO,
  esContenidoDeInstantanea,
  esIntocable,
  planDeRestauracion,
  type ContenidoDeInstantanea,
  type TemporadaLeida,
} from "./instantanea";
import { restaurarEnUnaTransaccion } from "./temporada-transaccional";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc?: (fn: string, args: Record<string, unknown>) => any;
}

type Fila = Record<string, unknown>;

export const TABLA_INSTANTANEAS = "temporada_instantaneas";

/** Semanas por lectura de sesiones: lejos del tope de 1.000 filas de PostgREST. */
const SEMANAS_POR_TRAMO = 10;
const TOPE = 1000;

function trozos<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Lee `col in ids` por tramos; `null` si algo falla o un tramo llega al tope (se perderían filas). */
async function leerEnTramos(supabase: SupabaseLike, tabla: string, select: string, col: string, ids: readonly string[], tramo: number): Promise<Fila[] | null> {
  const out: Fila[] = [];
  for (const parte of trozos(ids, tramo)) {
    const { data, error } = await supabase.from(tabla).select(select).in(col, parte);
    if (error) return null;
    const filas = (data ?? []) as Fila[];
    if (filas.length >= TOPE) return null;
    out.push(...filas);
  }
  return out;
}

/**
 * La temporada tal como está: bloques, semanas, TODAS sus sesiones, los
 * ejercicios de las de gimnasio y qué sesiones tienen actividad vinculada.
 * `null` si algo no se puede leer entero (sin lectura completa no hay
 * instantánea ni restauración).
 */
export async function leerTemporada(supabase: SupabaseLike, planId: string): Promise<TemporadaLeida | null> {
  const fila = await supabase.from("periodizations").select("*").eq("id", planId).maybeSingle();
  if (fila.error) return null;
  const plan = (fila.data ?? null) as Fila | null;
  const mesos = await supabase.from("mesocycles").select("*").eq("periodization_id", planId);
  if (mesos.error) return null;
  const bloques = (mesos.data ?? []) as Fila[];
  const vacia: TemporadaLeida = { plan, bloques, semanas: [], sesiones: [], items: new Map(), vinculadas: new Set() };
  if (bloques.length === 0) return vacia;

  const semanas = await leerEnTramos(supabase, "microcycles", "*", "mesocycle_id", bloques.map((b) => String(b.id)), 50);
  if (semanas == null) return null;
  if (semanas.length === 0) return { ...vacia, semanas };

  const sesiones = await leerEnTramos(supabase, "workout_assignments", "*", "microcycle_id", semanas.map((s) => String(s.id)), SEMANAS_POR_TRAMO);
  if (sesiones == null) return null;

  // Sin la tabla de actividades no hay nada vinculado; cualquier otro fallo, no se sigue.
  const vinculadas = new Set<string>();
  for (const parte of trozos(sesiones.map((s) => String(s.id)), 200)) {
    const { data, error } = await supabase.from("intervals_activities").select("matched_assignment_id").in("matched_assignment_id", parte);
    if (error) {
      if (isMissingRelationError(error)) break;
      return null;
    }
    for (const r of (data ?? []) as Fila[]) if (r.matched_assignment_id) vinculadas.add(String(r.matched_assignment_id));
  }

  // Los ejercicios cuelgan de las sesiones de gimnasio (sin entreno ni sesión).
  const gimnasio = sesiones.filter((s) => s.workout_id == null && s.session_id == null && !esIntocable(s, vinculadas)).map((s) => String(s.id));
  const items = new Map<string, Fila[]>();
  for (const parte of trozos(gimnasio, 100)) {
    const { data, error } = await supabase.from("strength_session_items").select(COLUMNAS_DE_EJERCICIO.join(", ")).in("assignment_id", parte);
    if (error) {
      if (isMissingRelationError(error)) break;
      return null;
    }
    for (const it of (data ?? []) as Fila[]) {
      const k = String(it.assignment_id);
      const arr = items.get(k);
      if (arr) arr.push(it);
      else items.set(k, [it]);
    }
  }

  return { plan, bloques, semanas, sesiones, items, vinculadas };
}

/** Guarda el contenido. `null` si la tabla no está o no se pudo (nunca lanza). */
export async function guardarInstantanea(supabase: SupabaseLike, planId: string, contenido: ContenidoDeInstantanea): Promise<string | null> {
  try {
    const { data, error } = await supabase.from(TABLA_INSTANTANEAS).insert({ periodization_id: planId, contenido }).select("id").maybeSingle();
    if (error) {
      if (!isMissingRelationError(error)) console.error("[instantanea] guardar:", error.message);
      return null;
    }
    return ((data as { id?: string } | null)?.id as string | undefined) ?? null;
  } catch (err) {
    console.error("[instantanea] guardar:", err);
    return null;
  }
}

/** Borra una instantánea (la que se quedó sin fila en la lista). No lanza. */
export async function borrarInstantanea(supabase: SupabaseLike, id: string): Promise<void> {
  try {
    await supabase.from(TABLA_INSTANTANEAS).delete().eq("id", id);
  } catch {
    /* no fatal */
  }
}

/**
 * Purga lo SUYO de una temporada anterior a `antesDe` (ISO). No lanza. Filtra
 * por dueño (`owner_id`) aunque la RLS ya lo haga: la super admin entra en
 * planes de otros y no debe borrar las instantáneas de nadie más.
 */
export async function purgarInstantaneas(supabase: SupabaseLike, planId: string, ownerId: string, antesDe: string): Promise<void> {
  try {
    await supabase
      .from(TABLA_INSTANTANEAS)
      .delete()
      .eq("periodization_id", planId)
      .eq("owner_id", ownerId)
      .lte("created_at", antesDe);
  } catch {
    /* no fatal */
  }
}

/** Una instantánea guardada y validada, o `null`. */
export async function leerInstantanea(supabase: SupabaseLike, id: string): Promise<{ periodization_id: string; contenido: ContenidoDeInstantanea } | null> {
  const { data, error } = await supabase.from(TABLA_INSTANTANEAS).select("id, periodization_id, contenido").eq("id", id).maybeSingle();
  if (error || !data) return null;
  const f = data as { periodization_id: string; contenido: unknown };
  const contenido = typeof f.contenido === "string" ? (JSON.parse(f.contenido) as unknown) : f.contenido;
  if (!esContenidoDeInstantanea(contenido)) return null;
  return { periodization_id: f.periodization_id, contenido };
}

export interface RestauracionHecha {
  /** Sesiones devueltas a como estaban o recreadas. */
  puestas: number;
  borradas: number;
  /** Las que se dejan porque ya están hechas o vinculadas. */
  conservadas: number;
}

export const MENSAJE_PISA_SEMANAS = "No puedo deshacer este movimiento sin pisar semanas; deshazlo moviendo la carrera de vuelta.";

/**
 * Vuelve la temporada a `contenido`. Antes de escribir NADA se comprueba que
 * las semanas pueden volver a sus lunes sin pisar el `unique (mesocycle_id,
 * week_start)` (`pisaSemanas`): si no, se niega. Orden: las semanas que sobran
 * VACÍAS (comprobado otra vez justo antes), los bloques, las semanas UNA A UNA
 * en el orden que no pisa, las sesiones, las fechas y el ancla de la
 * temporada, y al final lo que sobra (sesiones, semanas, bloques). Nunca
 * borra una sesión que no sea `planned`.
 */
export async function restaurarInstantanea(
  supabase: SupabaseLike,
  planId: string,
  contenido: ContenidoDeInstantanea,
  /** El id de la instantánea: con él (y la migración 20261221110000) se deshace en UNA transacción. */
  instantaneaId?: string | null,
): Promise<{ ok: true; data: RestauracionHecha } | { ok: false; error: string }> {
  if (instantaneaId) {
    const t = await restaurarEnUnaTransaccion(supabase, instantaneaId, { pisa: MENSAJE_PISA_SEMANAS });
    if (t.estado === "hecho") return { ok: true, data: t.data };
    if (t.estado === "error") return { ok: false, error: t.error };
    // Sin la función (PGRST202 / 42883): paso a paso, como hasta ahora.
  }
  const ahora = await leerTemporada(supabase, planId);
  if (!ahora) return { ok: false, error: "No he podido leer la temporada para deshacer." };
  const p = planDeRestauracion(contenido, ahora, planId);
  if (p.pisaSemanas) return { ok: false, error: MENSAJE_PISA_SEMANAS };

  const poner = async (tabla: string, filas: Fila[]) => {
    for (const parte of trozos(filas, 200)) {
      const { error } = await supabase.from(tabla).upsert(parte, { onConflict: "id" });
      if (error) return error.message as string;
    }
    return null;
  };
  const quitar = async (tabla: string, ids: string[], soloPlanificadas = false) => {
    for (const parte of trozos(ids, 200)) {
      let q = supabase.from(tabla).delete().in("id", parte);
      if (soloPlanificadas) q = q.eq("status", "planned");
      const { error } = await q;
      if (error) return error.message as string;
    }
    return null;
  };

  /** Las semanas, de una en una y en su orden (un upsert de varias puede pisar el lunes de otra a mitad). */
  const ponerSemanas = async () => {
    for (const fila of p.semanasAPoner) {
      const { error } = await supabase.from("microcycles").upsert([fila], { onConflict: "id" });
      if (error) return error.message as string;
    }
    return null;
  };

  // Las semanas vacías que sobran, si SIGUEN vacías: dejan libres sus lunes.
  if (p.semanasAQuitarAntes.length > 0) {
    const siguen = await leerEnTramos(supabase, "workout_assignments", "id", "microcycle_id", p.semanasAQuitarAntes, SEMANAS_POR_TRAMO);
    if (siguen == null) return { ok: false, error: "No he podido leer la temporada para deshacer." };
    if (siguen.length > 0) return { ok: false, error: "La temporada ha cambiado mientras tanto: recarga y vuelve a intentarlo." };
    const e = await quitar("microcycles", p.semanasAQuitarAntes);
    if (e) {
      console.error("[instantanea] quitar las semanas vacías:", e);
      return { ok: false, error: "No he podido devolver la temporada a como estaba." };
    }
  }

  const fallo = (await poner("mesocycles", p.bloquesAPoner)) ?? (await ponerSemanas()) ?? (await poner("workout_assignments", p.sesionesAPoner));
  if (fallo) {
    console.error("[instantanea] restaurar:", fallo);
    return { ok: false, error: "No he podido devolver la temporada a como estaba." };
  }
  if (p.ejerciciosAPoner.length > 0) {
    const { error } = await supabase.from("strength_session_items").insert(p.ejerciciosAPoner);
    if (error) console.error("[instantanea] ejercicios (no fatal):", error.message);
  }
  if (p.temporadaAPoner) {
    const { error } = await supabase.from("periodizations").update(p.temporadaAPoner).eq("id", planId);
    if (error) {
      console.error("[instantanea] fechas de la temporada:", error.message);
      return { ok: false, error: "He devuelto los bloques, pero no las fechas ni la carrera A de la temporada: revísalas." };
    }
  }
  const falloAlQuitar =
    (await quitar("workout_assignments", p.sesionesABorrar, true)) ?? (await quitar("microcycles", p.semanasABorrar)) ?? (await quitar("mesocycles", p.bloquesABorrar));
  if (falloAlQuitar) {
    console.error("[instantanea] quitar lo que sobra:", falloAlQuitar);
    return { ok: false, error: "He devuelto lo que había, pero no he podido quitar lo que se añadió después." };
  }
  return { ok: true, data: { puestas: p.sesionesAPoner.length, borradas: p.sesionesABorrar.length, conservadas: p.conservadas } };
}
