/**
 * registro-de-sugerencias.ts — LA SEMILLA DEL APRENDIZAJE: qué sugerencias
 * vio el entrenador y qué hizo con cada una (puesta / descartada / editada /
 * quitada), en `sugerencias_decisiones` (migración 20261012100000, SIN
 * APLICAR).
 *
 * Quién escribe:
 *  · `registrarMostradas` — el panel del hueco, al enseñar las sugerencias
 *    (app/(app)/periodization/[id]/planificador-actions.ts).
 *  · `marcarDesenlace` — «Poner», «Descartar» y el «Deshacer» de un «Poner».
 *  · `marcarPorSesion` — después: editar la estructura de una sesión puesta
 *    (edit-assignment-actions.ts) la marca `editada`; quitarla, `quitada`.
 * Quién lee: `cargarHistorial` → la regla (d) del sugeridor
 * (`sugeridor-de-huecos.ts`), con `agregarHistorial` (PURA).
 *
 * ── SIN LA TABLA ────────────────────────────────────────────────────────────
 * Todo es best-effort y NUNCA lanza: sin la tabla (42P01/PGRST205) no se
 * registra nada, el historial sale vacío y el sugeridor sugiere igual. Un
 * fallo del registro jamás impide poner, quitar o descartar.
 */

import { claveDeHistorial, type HistorialDeFamilia } from "./sugeridor-de-huecos";
import { isMissingRelationError } from "@/lib/errores-de-esquema";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

const TABLA = "sugerencias_decisiones";

export type Desenlace = "mostrada" | "puesta" | "descartada" | "editada" | "quitada";

/** Una sugerencia enseñada, con su contexto mínimo. */
export interface FilaDeDecision {
  periodization_id: string;
  athlete_id: string;
  microcycle_id: string;
  fecha: string;
  dia_semana: number;
  disciplina: string;
  fase: string;
  regla: string;
  workout_id: number | null;
  familia: string | null;
  copiar_de: string | null;
  porque: string;
}

/**
 * La regla tal como cabe en el registro: su CHECK (migración 20261012100000)
 * solo admite `semana_anterior` · `fase_y_semana` · `nivel`. La regla del mapa
 * (`mapa_del_bloque`) es «lo que pide la semana» dicho por el mapa: se guarda
 * como `fase_y_semana`, y su porqué («mapa: Z5») dice de dónde salió. Lo mismo
 * la mini semana del bloque (`mini_semana`, porqué «mini semana»). Así no
 * hace falta migración y el registro no falla entero por una fila. PURA.
 */
export function reglaDelRegistro(regla: string): string {
  return regla === "mapa_del_bloque" || regla === "mini_semana" ? "fase_y_semana" : regla;
}

function avisar(donde: string, error: { code?: string; message?: string } | null | undefined): void {
  if (!error || isMissingRelationError(error as { code: string; message: string })) return;
  console.error(`[registro-de-sugerencias] ${donde}:`, error.message);
}

/**
 * Guarda las sugerencias enseñadas como `mostrada` y devuelve sus ids EN EL
 * MISMO ORDEN. `null` si no hay registro (tabla ausente o fallo): la pantalla
 * entonces no registra desenlaces.
 */
export async function registrarMostradas(
  supabase: SupabaseLike,
  filas: readonly FilaDeDecision[],
): Promise<string[] | null> {
  if (filas.length === 0) return [];
  try {
    const { data, error } = await supabase.from(TABLA).insert([...filas]).select("id");
    if (error) {
      avisar("registrar mostradas", error);
      return null;
    }
    const ids = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
    return ids.length === filas.length ? ids : null;
  } catch (err) {
    console.error("[registro-de-sugerencias] registrar mostradas:", err);
    return null;
  }
}

/** Cambia el desenlace de UNA decisión. No lanza. */
export async function marcarDesenlace(
  supabase: SupabaseLike,
  decisionId: string,
  desenlace: Desenlace,
  assignmentId: string | null = null,
): Promise<void> {
  try {
    const { error } = await supabase
      .from(TABLA)
      .update({
        desenlace,
        assignment_id: desenlace === "mostrada" ? null : assignmentId,
        decidido_en: desenlace === "mostrada" ? null : new Date().toISOString(),
      })
      .eq("id", decisionId);
    avisar("marcar desenlace", error);
  } catch (err) {
    console.error("[registro-de-sugerencias] marcar desenlace:", err);
  }
}

/**
 * Lo que pasó DESPUÉS con una sesión que salió de una sugerencia: editada o
 * quitada. Solo toca decisiones `puesta` de esa sesión (una sesión puesta a
 * mano sin sugerencia no tiene ninguna, y no pasa nada). No lanza.
 */
export async function marcarPorSesion(
  supabase: SupabaseLike,
  assignmentId: string,
  desenlace: "editada" | "quitada",
): Promise<void> {
  try {
    const { error } = await supabase
      .from(TABLA)
      .update({ desenlace, decidido_en: new Date().toISOString() })
      .eq("assignment_id", assignmentId)
      .eq("desenlace", "puesta");
    avisar("marcar por sesión", error);
  } catch (err) {
    console.error("[registro-de-sugerencias] marcar por sesión:", err);
  }
}

/** Lo que cuenta del registro para la regla (d). PURA. */
export function agregarHistorial(
  filas: ReadonlyArray<{ fase: string; disciplina: string; familia: string | null; desenlace: string }>,
): Map<string, HistorialDeFamilia> {
  const out = new Map<string, HistorialDeFamilia>();
  for (const f of filas) {
    if (!f.familia) continue;
    // `editada` cuenta como puesta: la quiso, y la ajustó. `quitada` cuenta
    // como descarte tardío. `mostrada` (vista e ignorada) no cuenta todavía:
    // ignorar no es rechazar.
    const puesta = f.desenlace === "puesta" || f.desenlace === "editada";
    const descartada = f.desenlace === "descartada" || f.desenlace === "quitada";
    if (!puesta && !descartada) continue;
    const k = claveDeHistorial(f.fase, f.disciplina, f.familia);
    const h = out.get(k) ?? { puestas: 0, descartadas: 0 };
    if (puesta) h.puestas += 1;
    else h.descartadas += 1;
    out.set(k, h);
  }
  return out;
}

/**
 * El historial del entrenador (RLS ya acota a sus planes), las últimas
 * decisiones con desenlace, paginado (PostgREST corta en 1.000 sin avisar).
 * Vacío sin tabla o ante un fallo.
 */
export async function cargarHistorial(
  supabase: SupabaseLike,
  opts: { maxFilas?: number } = {},
): Promise<Map<string, HistorialDeFamilia>> {
  const max = opts.maxFilas ?? 3000;
  const filas: Array<{ fase: string; disciplina: string; familia: string | null; desenlace: string }> = [];
  try {
    for (let desde = 0; desde < max; desde += 1000) {
      const { data, error } = await supabase
        .from(TABLA)
        .select("fase, disciplina, familia, desenlace")
        .neq("desenlace", "mostrada")
        .order("creado_en", { ascending: false })
        .range(desde, Math.min(desde + 999, max - 1));
      if (error) {
        avisar("cargar historial", error);
        break;
      }
      const lote = (data ?? []) as typeof filas;
      filas.push(...lote);
      if (lote.length < 1000) break;
    }
  } catch (err) {
    console.error("[registro-de-sugerencias] cargar historial:", err);
  }
  return agregarHistorial(filas);
}
