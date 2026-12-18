/**
 * registro-queries.ts — EL REGISTRO de lo que el entrenador hace con cada
 * propuesta, en `decisiones_del_entrenador` (migración
 * PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql; diseño §3).
 *
 * ── NUNCA BLOQUEA ───────────────────────────────────────────────────────────
 * Todo es best-effort y NINGUNA función lanza: sin la tabla (42P01/PGRST205,
 * la migración aún sin aplicar) no se registra nada y se devuelve `null`; un
 * fallo jamás impide guardar, descartar, poner o deshacer. Es la postura del
 * antiguo registro del «＋» (`sugerencias_decisiones`, absorbido aquí, D1).
 *
 * Quién llama (siempre desde una action que YA existía, con una línea):
 *   · `registrarPropuesta` / `registrarPropuestas` — al ENSEÑAR la propuesta
 *     (pedido, revisión de la semana, swim-pro del hueco, borrador de mensaje,
 *     sugerencias del «＋»). Devuelve el id que viaja con la propuesta.
 *   · `registrarDecision` — tarjetas del copiloto, que no tienen canal de
 *     vuelta al servidor al enseñarse: se registra al decidir, ya decidida.
 *   · `decidir` — al guardar: calcula la diferencia EN EL SERVIDOR con
 *     `diferencia.ts` y pone `aceptada` o `editada`.
 *   · `descartar`, `ponerMotivo` (los botones opcionales, D3), `deshacer`.
 *   · `marcarPorFuente` — editar (o quitar) lo guardado en los 7 días
 *     siguientes corrige la decisión; después, ya es otra decisión (§4).
 *   · `leerDecididas` — lo decidido de un punto (el historial del «＋»).
 */

import { isMissingRelationError } from "@/lib/periodization/validation-queue";

import {
  desenlaceDe,
  diferenciaDeEntreno,
  diferenciaDeEntrenos,
  diferenciaDeSemana,
  type Diferencia,
} from "./diferencia";
import type { Entrada } from "./entrada";
import {
  MAX_MOTIVO,
  type Desenlace,
  type EntrenoEscrito,
  type EntrenosEscritos,
  type MotivoCodigo,
  type Origen,
  type Punto,
  type SemanaEscrita,
} from "./tipos";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const TABLA_DECISIONES = "decisiones_del_entrenador";

/** ⚠️ PARÁMETRO — días en que editar lo guardado cuenta como corrección de la propuesta. */
export const DIAS_PARA_CORREGIR = 7;

export interface NuevaPropuesta {
  punto: Punto;
  origen?: Origen;
  athlete_id?: string | null;
  grupo_id?: string | null;
  tarea?: string | null;
  modelo?: string | null;
  version_prompt?: string | null;
  llamada_id?: string | null;
  disciplina?: string | null;
  fuente_tabla?: string | null;
  fuente_id?: string | null;
  entrada?: Entrada | null;
  con_salud?: boolean;
  propuesto: unknown;
}

export interface Motivo {
  codigo: MotivoCodigo | null;
  texto?: string | null;
}

function avisar(donde: string, error: { code?: string; message?: string } | null | undefined): void {
  if (!error || isMissingRelationError(error as { code: string; message: string })) return;
  console.error(`[retroalimentacion] ${donde}:`, error.code, error.message);
}

function fila(p: NuevaPropuesta): Record<string, unknown> {
  return {
    punto: p.punto,
    origen: p.origen ?? "ia",
    athlete_id: p.athlete_id ?? null,
    grupo_id: p.grupo_id ?? null,
    tarea: p.tarea ?? null,
    modelo: p.modelo ?? null,
    version_prompt: p.version_prompt ?? null,
    llamada_id: p.llamada_id ?? null,
    disciplina: p.disciplina ?? null,
    fuente_tabla: p.fuente_tabla ?? null,
    fuente_id: p.fuente_id ?? null,
    entrada: p.entrada ?? null,
    con_salud: p.con_salud ?? false,
    propuesto: p.propuesto ?? {},
  };
}

function motivoLimpio(m: Motivo | null | undefined): { motivo_codigo: MotivoCodigo | null; motivo: string | null } {
  if (!m) return { motivo_codigo: null, motivo: null };
  const texto = m.texto?.trim().slice(0, MAX_MOTIVO) || null;
  return { motivo_codigo: m.codigo ?? (texto ? "otro" : null), motivo: texto };
}

/**
 * La diferencia según la forma de lo propuesto: varios entrenos, una semana o
 * un entreno. `null` si no se reconoce (se guarda sin diferencia).
 */
export function compararGuardado(propuesto: unknown, guardado: unknown): Diferencia | null {
  if (!propuesto || !guardado || typeof propuesto !== "object" || typeof guardado !== "object") return null;
  const p = propuesto as Record<string, unknown>;
  const g = guardado as Record<string, unknown>;
  if (Array.isArray(p.entrenos) && Array.isArray(g.entrenos)) return diferenciaDeEntrenos(p as unknown as EntrenosEscritos, g as unknown as EntrenosEscritos);
  if (Array.isArray(p.huecos) && Array.isArray(g.huecos)) {
    return diferenciaDeSemana(p as unknown as SemanaEscrita, g as unknown as SemanaEscrita, Number(g.otras_ediciones) || 0);
  }
  if (typeof p.texto === "string" && typeof g.texto === "string") return diferenciaDeEntreno(p as unknown as EntrenoEscrito, g as unknown as EntrenoEscrito);
  return null;
}

/** ¿`decididoEn` cae dentro de los días en que editar es corregir? PURA. */
export function dentroDelPlazo(decididoEn: string | null | undefined, ahora: Date = new Date()): boolean {
  if (!decididoEn) return false;
  const t = Date.parse(decididoEn);
  return Number.isFinite(t) && ahora.getTime() - t <= DIAS_PARA_CORREGIR * 86_400_000;
}

/* -------------------------------------------------------------------------- */
/* Escribir                                                                    */
/* -------------------------------------------------------------------------- */

/** Una propuesta enseñada (`mostrada`). Su id, o `null` sin registro. */
export async function registrarPropuesta(supabase: SupabaseLike, p: NuevaPropuesta): Promise<string | null> {
  const ids = await registrarPropuestas(supabase, [p]);
  return ids?.[0] ?? null;
}

/** Varias de una vez, con sus ids EN EL MISMO ORDEN; `null` sin registro. */
export async function registrarPropuestas(supabase: SupabaseLike, ps: readonly NuevaPropuesta[]): Promise<string[] | null> {
  if (ps.length === 0) return [];
  try {
    const { data, error } = await supabase.from(TABLA_DECISIONES).insert(ps.map(fila)).select("id");
    if (error) {
      avisar("registrar propuestas", error);
      return null;
    }
    const ids = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
    return ids.length === ps.length ? ids : null;
  } catch (err) {
    console.error("[retroalimentacion] registrar propuestas:", err);
    return null;
  }
}

/**
 * Una propuesta registrada YA decidida (las tarjetas del copiloto: se enseñan
 * sin pasar por el servidor). Con `guardado`, la diferencia se calcula aquí.
 */
export async function registrarDecision(
  supabase: SupabaseLike,
  p: NuevaPropuesta & { desenlace: Exclude<Desenlace, "mostrada">; guardado?: unknown; diferencia?: Diferencia | null; motivo?: Motivo | null },
): Promise<string | null> {
  try {
    const diferencia = p.diferencia ?? (p.guardado != null ? compararGuardado(p.propuesto, p.guardado) : null);
    const desenlace = p.desenlace === "aceptada" && diferencia ? desenlaceDe(diferencia) : p.desenlace;
    const { data, error } = await supabase
      .from(TABLA_DECISIONES)
      .insert({
        ...fila(p),
        guardado: p.guardado ?? null,
        desenlace,
        diferencia: diferencia ?? null,
        distancia: diferencia?.distancia ?? null,
        ...motivoLimpio(p.motivo),
        decidido_en: new Date().toISOString(),
      })
      .select("id")
      .maybeSingle();
    if (error) {
      avisar("registrar decisión", error);
      return null;
    }
    return (data as { id?: string } | null)?.id ?? null;
  } catch (err) {
    console.error("[retroalimentacion] registrar decisión:", err);
    return null;
  }
}

/**
 * Guardó la propuesta (tal cual o tocada): calcula la diferencia con lo
 * propuesto y deja `aceptada` o `editada`. Con `diferencia` ya hecha (el
 * borrador de mensajes, que no guarda texto) se usa esa. Devuelve el
 * desenlace, o `null` si no se registró.
 */
export async function decidir(
  supabase: SupabaseLike,
  decisionId: string | null | undefined,
  d: {
    guardado?: unknown;
    /** Lo guardado se arma A PARTIR de lo propuesto (la semana: qué fue de cada corrección). */
    guardadoDe?: (propuesto: unknown) => unknown;
    diferencia?: Diferencia | null;
    fuente?: { tabla: string; id: string } | null;
  },
): Promise<Desenlace | null> {
  if (!decisionId) return null;
  try {
    let diferencia = d.diferencia ?? null;
    let guardado = d.guardado;
    if (!diferencia && (guardado != null || d.guardadoDe)) {
      const { data, error } = await supabase.from(TABLA_DECISIONES).select("propuesto").eq("id", decisionId).maybeSingle();
      if (error) {
        avisar("leer la propuesta", error);
        return null;
      }
      const propuesto = (data as { propuesto?: unknown } | null)?.propuesto;
      if (d.guardadoDe) guardado = d.guardadoDe(propuesto);
      diferencia = compararGuardado(propuesto, guardado);
    }
    const desenlace = diferencia ? desenlaceDe(diferencia) : "aceptada";
    const { error } = await supabase
      .from(TABLA_DECISIONES)
      .update({
        desenlace,
        guardado: guardado ?? null,
        diferencia,
        distancia: diferencia?.distancia ?? null,
        decidido_en: new Date().toISOString(),
        ...(d.fuente ? { fuente_tabla: d.fuente.tabla, fuente_id: d.fuente.id } : {}),
      })
      .eq("id", decisionId);
    if (error) {
      avisar("decidir", error);
      return null;
    }
    return desenlace;
  } catch (err) {
    console.error("[retroalimentacion] decidir:", err);
    return null;
  }
}

/** «Descartar»: la propuesta no le sirve (el motivo es opcional). */
export async function descartar(supabase: SupabaseLike, decisionId: string | null | undefined, motivo?: Motivo | null): Promise<boolean> {
  if (!decisionId) return false;
  try {
    const { error } = await supabase
      .from(TABLA_DECISIONES)
      .update({ desenlace: "descartada", decidido_en: new Date().toISOString(), ...motivoLimpio(motivo) })
      .eq("id", decisionId);
    avisar("descartar", error);
    return !error;
  } catch (err) {
    console.error("[retroalimentacion] descartar:", err);
    return false;
  }
}

/** El botón de motivo, DESPUÉS de descartar (D3): opcional, se puede cambiar. */
export async function ponerMotivo(supabase: SupabaseLike, decisionId: string, motivo: Motivo): Promise<boolean> {
  try {
    const { error } = await supabase
      .from(TABLA_DECISIONES)
      .update(motivoLimpio(motivo))
      .eq("id", decisionId)
      .eq("desenlace", "descartada");
    avisar("poner motivo", error);
    return !error;
  } catch (err) {
    console.error("[retroalimentacion] poner motivo:", err);
    return false;
  }
}

/**
 * «Deshacer» tras aceptar: `deshecha`, y el desenlace de antes queda en
 * `diferencia.antes_de_deshacer`. Si nunca se decidió, no hace nada.
 */
export async function deshacer(supabase: SupabaseLike, decisionId: string | null | undefined, extra: Record<string, unknown> = {}): Promise<void> {
  if (!decisionId) return;
  try {
    const { data, error } = await supabase
      .from(TABLA_DECISIONES)
      .select("desenlace, diferencia")
      .eq("id", decisionId)
      .maybeSingle();
    if (error) return avisar("leer para deshacer", error);
    const fila = data as { desenlace?: string; diferencia?: Record<string, unknown> | null } | null;
    if (!fila || fila.desenlace === "mostrada" || fila.desenlace === "deshecha") return;
    const u = await supabase
      .from(TABLA_DECISIONES)
      .update({
        desenlace: "deshecha",
        diferencia: { ...(fila.diferencia ?? {}), ...extra, antes_de_deshacer: fila.desenlace },
        decidido_en: new Date().toISOString(),
      })
      .eq("id", decisionId);
    avisar("deshacer", u.error);
  } catch (err) {
    console.error("[retroalimentacion] deshacer:", err);
  }
}

/**
 * Lo que pasó DESPUÉS con lo guardado de una propuesta (la fila de dominio
 * `fuente`): editarlo en los `DIAS_PARA_CORREGIR` días siguientes corrige la
 * decisión (`aceptada` → `editada`, con la diferencia nueva); quitarlo la deja
 * `deshecha` con `quitada: true`. Pasado el plazo, no se toca: ya es otra
 * decisión. Sin decisión enlazada (lo puso a mano), no pasa nada.
 *
 * `{ entreno }`: se reescribió UNO de los entrenos guardados (el de la fuente,
 * `guardado.base`, 0 si no se dijo) — el resto de lo guardado se queda igual.
 */
export async function marcarPorFuente(
  supabase: SupabaseLike,
  fuente: { tabla: string; id: string },
  cambio: { guardado: unknown } | { entreno: EntrenoEscrito } | { quitada: true },
  ahora: Date = new Date(),
): Promise<void> {
  try {
    const { data, error } = await supabase
      .from(TABLA_DECISIONES)
      .select("id, propuesto, guardado, desenlace, diferencia, decidido_en")
      .eq("fuente_tabla", fuente.tabla)
      .eq("fuente_id", fuente.id)
      .in("desenlace", ["aceptada", "editada"]);
    if (error) return avisar("leer por fuente", error);
    type Fila = {
      id: string;
      propuesto: unknown;
      guardado: unknown;
      desenlace: string;
      diferencia: Record<string, unknown> | null;
      decidido_en: string | null;
    };
    for (const f of (data ?? []) as Fila[]) {
      if (!dentroDelPlazo(f.decidido_en, ahora)) continue;
      let update: Record<string, unknown>;
      if ("quitada" in cambio) {
        update = { desenlace: "deshecha", diferencia: { ...(f.diferencia ?? {}), quitada: true, antes_de_deshacer: f.desenlace } };
      } else {
        const guardado = "entreno" in cambio ? conEntreno(f.guardado, cambio.entreno) : cambio.guardado;
        const diferencia = compararGuardado(f.propuesto, guardado);
        // Lo que no se puede comparar (la sesión que puso el «＋»): editarla es editarla.
        update = diferencia
          ? { desenlace: desenlaceDe(diferencia), guardado, diferencia, distancia: diferencia.distancia ?? null }
          : { desenlace: "editada", diferencia: { ...(f.diferencia ?? {}), editada_despues: true } };
      }
      const u = await supabase.from(TABLA_DECISIONES).update(update).eq("id", f.id);
      avisar("marcar por fuente", u.error);
    }
  } catch (err) {
    console.error("[retroalimentacion] marcar por fuente:", err);
  }
}

/** Lo guardado con el entreno de la fuente (`base`) reescrito. PURA. */
export function conEntreno(guardado: unknown, entreno: EntrenoEscrito): EntrenosEscritos & { base?: number } {
  const g = guardado as { entrenos?: unknown; base?: unknown } | null;
  if (!g || !Array.isArray(g.entrenos)) return { entrenos: [entreno] };
  const base = typeof g.base === "number" && g.base >= 0 && g.base < g.entrenos.length ? g.base : 0;
  const entrenos = [...(g.entrenos as EntrenoEscrito[])];
  entrenos[base] = entreno;
  return { ...g, entrenos, base } as EntrenosEscritos & { base?: number };
}

/* -------------------------------------------------------------------------- */
/* Leer                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Lo decidido (sin `mostrada`) de un punto, lo más reciente primero, paginado
 * (PostgREST corta en 1.000 sin avisar). RLS acota al entrenador. Vacío sin
 * tabla o ante un fallo.
 */
export async function leerDecididas<T>(
  supabase: SupabaseLike,
  punto: Punto,
  columnas: string,
  opts: { maxFilas?: number } = {},
): Promise<T[]> {
  const max = opts.maxFilas ?? 3000;
  const filas: T[] = [];
  try {
    for (let desde = 0; desde < max; desde += 1000) {
      const { data, error } = await supabase
        .from(TABLA_DECISIONES)
        .select(columnas)
        .eq("punto", punto)
        .neq("desenlace", "mostrada")
        .order("creado_en", { ascending: false })
        .range(desde, Math.min(desde + 999, max - 1));
      if (error) {
        avisar("leer decididas", error);
        break;
      }
      const lote = (data ?? []) as T[];
      filas.push(...lote);
      if (lote.length < 1000) break;
    }
  } catch (err) {
    console.error("[retroalimentacion] leer decididas:", err);
  }
  return filas;
}
