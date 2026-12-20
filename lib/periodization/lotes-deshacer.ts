/**
 * lotes-deshacer.ts — DESHACER la última pasada automática sobre un plan.
 *
 * ── QUÉ CUBRE ───────────────────────────────────────────────────────────────
 * «Rellenar», «Regenerar», «Completar semana», «Duplicar semana» (a una o
 * varias) y el «Rellenar» del horizonte. Cada una se envuelve en `conLote`:
 * se hace una FOTO del plan antes y otra después, y la DIFERENCIA se guarda en
 * `lotes_automaticos` (migración 20261011200000, aplicada en la base). «Deshacer»
 * (`deshacerLote`) borra exactamente las filas que la pasada creó y restaura
 * las que borró (con sus ejercicios de fuerza), la rejilla de la Foto que
 * cambió y el sello `materialized_at` que puso.
 *
 * ── POR QUÉ UNA FOTO Y NO UN `batch_id` ─────────────────────────────────────
 * El `batch_id` obligaba a pasar el lote por los cinco caminos de INSERT del
 * motor y del duplicado, y aun así no veía lo BORRADO («Regenerar» borra lo
 * del motor y lo recrea; «Reemplazar» borra el destino). La diferencia entre
 * dos fotos ve las dos cosas sin tocar el motor. El coste son unas lecturas
 * más por pasada, paginadas (PostgREST corta en 1.000 filas y no avisa).
 *
 * ── LO QUE NO DESHACE ───────────────────────────────────────────────────────
 * Los recálculos deterministas que acompañan a «Rellenar» (horas, TSS
 * planificado, tipo de semana) y los avisos del plan: se rehacen solos en la
 * siguiente pasada y no son trabajo de nadie. Tampoco borra una fila creada
 * que el atleta ya haya marcado hecha o saltada: esa se queda y se dice.
 *
 * ── SIN LA MIGRACIÓN ────────────────────────────────────────────────────────
 * `conLote` mira primero si la tabla existe. Si no, la pasada corre como
 * siempre (ni una lectura de más) y devuelve `loteId: null`: la pantalla no
 * ofrece «Deshacer». Si la foto o el guardado fallan, igual: la pasada nunca
 * se cae por culpa del deshacer.
 *
 * Solo se puede deshacer el ÚLTIMO lote sin deshacer de cada plan: deshacer
 * uno antiguo por debajo de otro más nuevo dejaría el calendario en un estado
 * que nunca existió.
 */

import { isMissingColumnError, isMissingRelationError } from "@/lib/errores-de-esquema";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type TipoDeLote = "rellenar" | "regenerar" | "completar_semana" | "duplicar" | "horizonte" | "grupo";

type Fila = Record<string, unknown>;

/** Lo que hay en el plan en un instante: lo que una pasada puede cambiar. */
export interface FotoDelPlan {
  /** `workout_assignments` por id, fila completa. */
  asignaciones: Map<string, Fila>;
  /** `strength_session_items` de las sesiones de gimnasio, por `assignment_id`. */
  items: Map<string, Fila[]>;
  /** `microcycle_zone_distribution` por `microcycle|zone|discipline`. */
  rejilla: Map<string, Fila>;
  /** `microcycles.materialized_at` por semana. */
  sellos: Map<string, string | null>;
}

/** Lo que se guarda para poder deshacer. */
export interface ContenidoDeLote {
  creadas: string[];
  borradas: Array<{ fila: Fila; items: Fila[] }>;
  rejilla_creada: Array<{ microcycle_id: string; zone_id: number; discipline_id: number }>;
  rejilla_antes: Fila[];
  sellos_antes: Array<{ id: string; materialized_at: string | null }>;
}

const TABLA = "lotes_automaticos";

const claveRejilla = (r: Fila) => `${r.microcycle_id}|${r.zone_id}|${r.discipline_id}`;

/* -------------------------------------------------------------------------- */
/* La diferencia — PURA                                                        */
/* -------------------------------------------------------------------------- */

/** Qué cambió entre dos fotos del plan. PURA. */
export function diferenciaEntreFotos(antes: FotoDelPlan, despues: FotoDelPlan): ContenidoDeLote {
  const creadas = [...despues.asignaciones.keys()].filter((id) => !antes.asignaciones.has(id));
  const borradas = [...antes.asignaciones.entries()]
    .filter(([id]) => !despues.asignaciones.has(id))
    .map(([id, fila]) => ({ fila, items: antes.items.get(id) ?? [] }));

  const rejilla_creada = [...despues.rejilla.entries()]
    .filter(([k]) => !antes.rejilla.has(k))
    .map(([, r]) => ({
      microcycle_id: String(r.microcycle_id),
      zone_id: Number(r.zone_id),
      discipline_id: Number(r.discipline_id),
    }));
  const rejilla_antes = [...antes.rejilla.entries()]
    .filter(([k, r]) => {
      const d = despues.rejilla.get(k);
      return (
        d == null ||
        d.planned_sessions_count !== r.planned_sessions_count ||
        (d.is_manual_override ?? null) !== (r.is_manual_override ?? null)
      );
    })
    .map(([, r]) => r);

  const sellos_antes = [...antes.sellos.entries()]
    .filter(([id, v]) => despues.sellos.has(id) && despues.sellos.get(id) !== v)
    .map(([id, v]) => ({ id, materialized_at: v }));

  return { creadas, borradas, rejilla_creada, rejilla_antes, sellos_antes };
}

/** ¿No cambió nada? PURA. */
export function loteVacio(c: ContenidoDeLote): boolean {
  return (
    c.creadas.length === 0 &&
    c.borradas.length === 0 &&
    c.rejilla_creada.length === 0 &&
    c.rejilla_antes.length === 0 &&
    c.sellos_antes.length === 0
  );
}

/* -------------------------------------------------------------------------- */
/* La foto — lecturas paginadas                                                */
/* -------------------------------------------------------------------------- */

/** ¿Está la tabla de lotes? Sin ella no hay deshacer (y no se hace ninguna foto). */
export async function deshacerDisponible(supabase: SupabaseLike): Promise<boolean> {
  try {
    const { error } = await supabase.from(TABLA).select("id").limit(1);
    if (!error) return true;
    if (!isMissingRelationError(error)) console.error("[lotes] comprobar la tabla:", error.message);
    return false;
  } catch {
    return false;
  }
}

/** Lee todas las filas de `tabla` con `col in ids`, por tramos y páginas. */
async function leerTodas(
  supabase: SupabaseLike,
  tabla: string,
  select: string,
  col: string,
  ids: readonly string[],
  tramo: number,
): Promise<Fila[] | null> {
  const out: Fila[] = [];
  for (let i = 0; i < ids.length; i += tramo) {
    const parte = ids.slice(i, i + tramo);
    for (let page = 0; page < 50; page++) {
      const { data, error } = await supabase
        .from(tabla)
        .select(select)
        .in(col, parte)
        .order("id")
        .range(page * 1000, page * 1000 + 999);
      if (error) {
        console.error(`[lotes] leer ${tabla}:`, error.message);
        return null;
      }
      const filas = (data ?? []) as Fila[];
      out.push(...filas);
      if (filas.length < 1000) break;
    }
  }
  return out;
}

/** Foto del plan. `null` si algo no se puede leer (la pasada sigue sin deshacer). */
export async function fotoDelPlan(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<FotoDelPlan | null> {
  const { data: mesos, error: mErr } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("periodization_id", periodizationId);
  if (mErr) return null;
  const mesoIds = ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id);
  const sellos = new Map<string, string | null>();
  const vacia: FotoDelPlan = { asignaciones: new Map(), items: new Map(), rejilla: new Map(), sellos };
  if (mesoIds.length === 0) return vacia;

  // `materialized_at` llegó por migración: sin ella, foto sin sellos.
  let micros = await supabase.from("microcycles").select("id, materialized_at").in("mesocycle_id", mesoIds);
  if (micros.error && isMissingColumnError(micros.error)) {
    micros = await supabase.from("microcycles").select("id").in("mesocycle_id", mesoIds);
  }
  if (micros.error) return null;
  const microIds: string[] = [];
  for (const m of (micros.data ?? []) as Array<{ id: string; materialized_at?: string | null }>) {
    microIds.push(m.id);
    if ("materialized_at" in m) sellos.set(m.id, m.materialized_at ?? null);
  }
  if (microIds.length === 0) return vacia;

  const filas = await leerTodas(supabase, "workout_assignments", "*", "microcycle_id", microIds, 20);
  if (filas == null) return null;
  const asignaciones = new Map<string, Fila>();
  for (const f of filas) if (typeof f.id === "string") asignaciones.set(f.id, f);

  // Los ejercicios cuelgan de las sesiones de gimnasio (sin workout, sin sesión).
  const gimnasio = filas
    .filter((f) => f.workout_id == null && f.session_id == null && typeof f.id === "string")
    .map((f) => f.id as string);
  const items = new Map<string, Fila[]>();
  if (gimnasio.length > 0) {
    const its = await leerTodas(
      supabase,
      "strength_session_items",
      "assignment_id, exercise_id, ord, sets, reps, duration_s, pct_1rm, rest_s, principal, note",
      "assignment_id",
      gimnasio,
      200,
    );
    if (its == null) return null;
    for (const it of its) {
      const k = String(it.assignment_id);
      const arr = items.get(k);
      if (arr) arr.push(it);
      else items.set(k, [it]);
    }
  }

  let rej = await leerTodas(
    supabase,
    "microcycle_zone_distribution",
    "microcycle_id, zone_id, discipline_id, planned_sessions_count, is_manual_override",
    "microcycle_id",
    microIds,
    20,
  );
  if (rej == null) {
    rej = await leerTodas(
      supabase,
      "microcycle_zone_distribution",
      "microcycle_id, zone_id, discipline_id, planned_sessions_count",
      "microcycle_id",
      microIds,
      20,
    );
  }
  if (rej == null) return null;
  const rejilla = new Map<string, Fila>();
  for (const r of rej) rejilla.set(claveRejilla(r), r);

  return { asignaciones, items, rejilla, sellos };
}

/** El plan al que pertenece una semana (para envolver «Duplicar», que llega por semana). */
export async function planDeLaSemana(supabase: SupabaseLike, microcycleId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("microcycles")
      .select("id, mesocycles ( periodization_id )")
      .eq("id", microcycleId)
      .maybeSingle();
    if (error || !data) return null;
    return (data as { mesocycles?: { periodization_id?: string } | null }).mesocycles?.periodization_id ?? null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Envolver una pasada                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Corre `pasada` y, si se puede, guarda lo que cambió como un lote
 * deshacible. NUNCA cambia el resultado de la pasada ni la hace fallar.
 * `loteId: null` = no hay nada que deshacer (no cambió nada, o la tabla de
 * lotes no existe, o la foto falló).
 */
export async function conLote<T>(
  supabase: SupabaseLike,
  args: { periodizationId: string; tipo: TipoDeLote; resumen?: string },
  pasada: () => Promise<T>,
): Promise<{ resultado: T; loteId: string | null }> {
  if (!(await deshacerDisponible(supabase))) return { resultado: await pasada(), loteId: null };

  const plan = args.periodizationId;
  const antes = await fotoDelPlan(supabase, plan).catch(() => null);
  const resultado = await pasada();
  if (!antes) return { resultado, loteId: null };

  try {
    const despues = await fotoDelPlan(supabase, plan);
    if (!despues) return { resultado, loteId: null };
    const contenido = diferenciaEntreFotos(antes, despues);
    return { resultado, loteId: await guardarLote(supabase, { ...args, contenido }) };
  } catch (err) {
    console.error("[lotes] guardar el lote:", err);
    return { resultado, loteId: null };
  }
}

/**
 * Guarda un lote ya calculado. Lo usa `conLote` (diferencia entre dos fotos)
 * y quien sabe EXACTAMENTE qué cambió sin necesidad de foto — «Aplicar» el
 * plan del grupo (`lib/grupos/plan-del-grupo-escritura.ts`), que además
 * actualiza filas en su sitio: una fila actualizada va en `creadas` (su
 * versión nueva) Y en `borradas` (la de antes), y `deshacerLote` la borra y
 * la devuelve tal cual estaba, con su mismo id. `null` si no hay nada que
 * guardar o no se pudo (nunca lanza).
 */
export async function guardarLote(
  supabase: SupabaseLike,
  args: { periodizationId: string; tipo: TipoDeLote; resumen?: string; contenido: ContenidoDeLote },
): Promise<string | null> {
  if (loteVacio(args.contenido)) return null;
  try {
    const { data, error } = await supabase
      .from(TABLA)
      .insert({ periodization_id: args.periodizationId, tipo: args.tipo, resumen: args.resumen ?? null, ...args.contenido })
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("[lotes] guardar el lote:", error.message);
      return null;
    }
    return (data as { id?: string } | null)?.id ?? null;
  } catch (err) {
    console.error("[lotes] guardar el lote:", err);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Deshacer                                                                    */
/* -------------------------------------------------------------------------- */

export interface ResultadoDeshacer {
  periodizationId: string;
  /** Filas que la pasada había creado y se han borrado. */
  borradas: number;
  /** Filas que la pasada había borrado y vuelven a estar. */
  restauradas: number;
  /** Creadas que NO se borran porque el atleta ya las hizo o saltó. */
  conservadas: number;
}

export async function deshacerLote(
  supabase: SupabaseLike,
  loteId: string,
): Promise<{ ok: true; data: ResultadoDeshacer } | { ok: false; error: string }> {
  const { data: lote, error } = await supabase.from(TABLA).select("*").eq("id", loteId).maybeSingle();
  if (error) {
    return {
      ok: false,
      error: isMissingRelationError(error)
        ? "Deshacer no está disponible todavía en esta base de datos."
        : "No he podido leer qué hizo esa acción.",
    };
  }
  if (!lote) return { ok: false, error: "No encuentro esa acción para deshacerla." };
  const l = lote as Fila & ContenidoDeLote & { periodization_id: string; deshecho_en: string | null };
  if (l.deshecho_en) return { ok: false, error: "Esa acción ya estaba deshecha." };

  // Solo la ÚLTIMA sin deshacer de este plan.
  const { data: vivos, error: vErr } = await supabase
    .from(TABLA)
    .select("id, creado_en")
    .eq("periodization_id", l.periodization_id)
    .is("deshecho_en", null);
  if (vErr) return { ok: false, error: "No he podido comprobar si hay acciones más recientes." };
  const ultima = ((vivos ?? []) as Array<{ id: string; creado_en: string }>).sort((a, b) =>
    String(b.creado_en).localeCompare(String(a.creado_en)),
  )[0];
  if (ultima && ultima.id !== loteId) {
    return { ok: false, error: "Solo se puede deshacer la última acción automática de este plan." };
  }

  // 1. Borrar lo creado — salvo lo que el atleta ya hizo o saltó.
  const creadas = (l.creadas ?? []) as string[];
  let borradas = 0;
  let conservadas = 0;
  for (let i = 0; i < creadas.length; i += 200) {
    const parte = creadas.slice(i, i + 200);
    const { data: actuales, error: aErr } = await supabase
      .from("workout_assignments")
      .select("id, status")
      .in("id", parte);
    if (aErr) return { ok: false, error: "No he podido leer los entrenos que creó esa acción." };
    const filas = (actuales ?? []) as Array<{ id: string; status: string }>;
    const borrables = filas.filter((f) => f.status === "planned").map((f) => f.id);
    conservadas += filas.length - borrables.length;
    if (borrables.length > 0) {
      const { error: dErr } = await supabase.from("workout_assignments").delete().in("id", borrables);
      if (dErr) return { ok: false, error: "No he podido borrar los entrenos que creó esa acción." };
      borradas += borrables.length;
    }
  }

  // 2. Restaurar lo borrado, con su mismo id, y sus ejercicios.
  const rest = await restaurarSesiones(supabase, (l.borradas ?? []) as SesionGuardada[]);
  if (!rest.ok) {
    return { ok: false, error: "He borrado lo que creó, pero no he podido restaurar lo que borró." };
  }
  const restauradas = rest.restauradas;

  // 3. La rejilla de la Foto.
  const creadasRejilla = (l.rejilla_creada ?? []) as ContenidoDeLote["rejilla_creada"];
  const porSemana = new Map<string, number[]>();
  for (const c of creadasRejilla) {
    const arr = porSemana.get(c.microcycle_id);
    if (arr) arr.push(c.zone_id);
    else porSemana.set(c.microcycle_id, [c.zone_id]);
  }
  for (const [mc, zonas] of porSemana) {
    const { error: zErr } = await supabase
      .from("microcycle_zone_distribution")
      .delete()
      .eq("microcycle_id", mc)
      .in("zone_id", zonas);
    if (zErr) console.error("[lotes] borrar rejilla creada (no fatal):", zErr.message);
  }
  const rejillaAntes = (l.rejilla_antes ?? []) as Fila[];
  if (rejillaAntes.length > 0) {
    const { error: uErr } = await supabase
      .from("microcycle_zone_distribution")
      .upsert(rejillaAntes, { onConflict: "microcycle_id,zone_id,discipline_id" });
    if (uErr) console.error("[lotes] restaurar rejilla (no fatal):", uErr.message);
  }

  // 4. Los sellos del horizonte: sin esto, una semana «materializada» y vacía
  //    no se volvería a proponer nunca.
  for (const s of (l.sellos_antes ?? []) as ContenidoDeLote["sellos_antes"]) {
    const { error: sErr } = await supabase
      .from("microcycles")
      .update({ materialized_at: s.materialized_at })
      .eq("id", s.id);
    if (sErr) console.error("[lotes] restaurar sello (no fatal):", sErr.message);
  }

  const { error: mErr } = await supabase
    .from(TABLA)
    .update({ deshecho_en: new Date().toISOString() })
    .eq("id", loteId);
  if (mErr) console.error("[lotes] marcar deshecho:", mErr.message);

  return { ok: true, data: { periodizationId: l.periodization_id, borradas, restauradas, conservadas } };
}

/* -------------------------------------------------------------------------- */
/* UNA sesión: quitar con deshacer                                             */
/* -------------------------------------------------------------------------- */

/** Una sesión borrada, tal cual estaba, con sus ejercicios de fuerza. */
export interface SesionGuardada {
  fila: Fila;
  items: Fila[];
}

/**
 * Las columnas de `workout_assignments` que se pueden devolver al restaurar.
 * Lista CERRADA: la sesión guardada viaja por el navegador entre «Quitar» y
 * «Deshacer», y lo que vuelve no puede escribir más que esto (RLS ya impide
 * escribir en planes ajenos).
 */
const COLUMNAS_RESTAURABLES = [
  "id",
  "microcycle_id",
  "scheduled_date",
  "scheduled_time",
  "workout_id",
  "session_id",
  "custom_description",
  "status",
  "athlete_feedback",
  "athlete_rpe",
  "athlete_feeling",
  "override_warmup_session_id",
  "override_cooldown_session_id",
  "actual_tss",
  "completed_at",
  "planned_tss",
  "planned_duration_s",
  "planned_distance_m",
  "generated_status",
  "is_manual_override",
  "created_at",
  // El vínculo con el plan del grupo (migración 20261013200100): una fila
  // devuelta vuelve con su hueco, su revisión y su aviso. Sin la migración la
  // fila no los trae y `soloColumnas` no los escribe.
  "group_slot_id",
  "group_slot_revision",
  "group_application_id",
  "grupo_aviso",
] as const;
const COLUMNAS_DE_EJERCICIO = [
  "assignment_id",
  "exercise_id",
  "ord",
  "sets",
  "reps",
  "duration_s",
  "pct_1rm",
  "rest_s",
  "principal",
  "note",
] as const;

function soloColumnas(fila: Fila, columnas: readonly string[]): Fila {
  const out: Fila = {};
  for (const c of columnas) if (c in fila) out[c] = fila[c];
  return out;
}

/**
 * QUITA una sesión y devuelve lo necesario para devolverla tal cual estaba
 * (mismo id, mismo estado, sus ejercicios). Es el «Quitar» de la vista de
 * semanas; su «Deshacer» es `restaurarSesiones`.
 */
export async function quitarSesionGuardandola(
  supabase: SupabaseLike,
  assignmentId: string,
): Promise<{ ok: true; periodizationId: string | null; guardada: SesionGuardada } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("workout_assignments")
    .select("*, microcycles ( mesocycles ( periodization_id ) )")
    .eq("id", assignmentId)
    .maybeSingle();
  if (error) return { ok: false, error: "No he podido leer esa sesión." };
  if (!data) return { ok: false, error: "Esa sesión ya no existe." };
  const cruda = data as Fila & { microcycles?: { mesocycles?: { periodization_id?: string } | null } | null };
  const periodizationId = cruda.microcycles?.mesocycles?.periodization_id ?? null;
  const fila = soloColumnas(cruda, COLUMNAS_RESTAURABLES);

  let items: Fila[] = [];
  const its = await supabase
    .from("strength_session_items")
    .select(COLUMNAS_DE_EJERCICIO.join(", "))
    .eq("assignment_id", assignmentId);
  if (its.error) {
    if (!isMissingRelationError(its.error)) {
      return { ok: false, error: "No he podido leer sus ejercicios: no la quito para no perderlos." };
    }
  } else {
    items = (its.data ?? []) as Fila[];
  }

  const { error: dErr } = await supabase.from("workout_assignments").delete().eq("id", assignmentId);
  if (dErr) return { ok: false, error: "No he podido quitar esa sesión." };
  return { ok: true, periodizationId, guardada: { fila, items } };
}

/**
 * Devuelve sesiones borradas con su MISMO id, y sus ejercicios. Lo usan el
 * deshacer de una pasada automática (`deshacerLote`) y el de «Quitar».
 * `ignoreDuplicates`: si la sesión ya volvió (doble clic), no se toca.
 */
export async function restaurarSesiones(
  supabase: SupabaseLike,
  guardadas: readonly SesionGuardada[],
): Promise<{ ok: true; restauradas: number } | { ok: false; error: string }> {
  let restauradas = 0;
  for (let i = 0; i < guardadas.length; i += 200) {
    const parte = guardadas.slice(i, i + 200);
    const { error: rErr } = await supabase.from("workout_assignments").upsert(
      parte.map((p) => soloColumnas(p.fila, COLUMNAS_RESTAURABLES)),
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (rErr) {
      console.error("[lotes] restaurar filas:", rErr.message);
      return { ok: false, error: "No he podido devolver lo que se quitó." };
    }
    restauradas += parte.length;
    // `strength_session_items.id` es identidad GENERATED ALWAYS: la foto ya
    // los lee sin id, así que se insertan con uno nuevo.
    const items = parte.flatMap((p) => p.items.map((it) => soloColumnas(it, COLUMNAS_DE_EJERCICIO)));
    if (items.length > 0) {
      const { error: iErr } = await supabase.from("strength_session_items").insert(items);
      if (iErr) console.error("[lotes] restaurar ejercicios de fuerza (no fatal):", iErr.message);
    }
  }
  return { ok: true, restauradas };
}
