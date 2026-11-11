/**
 * Las ESCRITURAS de la pestaña «Comunidad» del grupo (app del entrenador):
 * comentar y moderar comentarios, y fijar la meta común del grupo (el tablón
 * se fundió en el chat del grupo el 11-nov: `lib/grupo-chat/escrituras.ts`).
 *
 * Validan con `comunidad.ts` y escriben por las RPC de `contrato.ts`, que
 * vuelven a comprobar en SQL que el grupo es de quien llama
 * (`fn_grupo_del_entrenador`). La meta es la excepción: es una columna de
 * `athlete_groups` y la escribe un `update` normal, que su RLS de siempre
 * limita a los grupos del entrenador (el comentario de la columna en la
 * migración lo prevé así). Reciben el cliente con la sesión del entrenador:
 * nada de clave de servicio.
 *
 * Las llaman las actions de `app/(app)/athletes/grupos/comunidad-actions.ts`.
 */

import { RPC_GRUPO, type ItemTipo } from "@/lib/grupo-social/contrato";
import { validarComentario, validarMetaSemanal } from "@/lib/grupo-social/comunidad";
import { esSinActivar, mensajeDeError, MIGRACION_GRUPO_SOCIAL, type ErrorDeBd } from "@/lib/grupo-social/comunidad-queries";

export type Escrito<T = undefined> = { ok: true; datos: T } | { ok: false; error: string };

/** El cliente de sesión: RPC y tablas. */
export interface ComunidadEscrituraSupabase {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: ErrorDeBd }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const MENSAJE_SIN_ACTIVAR = `La comunidad está pendiente de activar: falta la migración ${MIGRACION_GRUPO_SOCIAL}.`;

function fallo(error: ErrorDeBd, donde: string, porDefecto: string): { ok: false; error: string } {
  if (esSinActivar(error)) return { ok: false, error: MENSAJE_SIN_ACTIVAR };
  console.error(`[comunidad] ${donde}`, error);
  return { ok: false, error: mensajeDeError(error, porDefecto) };
}

async function rpc(
  supabase: ComunidadEscrituraSupabase,
  fn: string,
  args: Record<string, unknown>,
): Promise<{ data: unknown; error: ErrorDeBd }> {
  try {
    return await supabase.rpc(fn, args);
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
  }
}

// ---------------------------------------------------------------------------
// Comentarios
// ---------------------------------------------------------------------------

/** El entrenador comenta un ítem del feed de su grupo. Devuelve el id. */
export async function comentar(
  supabase: ComunidadEscrituraSupabase,
  tipo: ItemTipo,
  itemId: string,
  cuerpo: unknown,
): Promise<Escrito<{ id: string }>> {
  const c = validarComentario(cuerpo);
  if (!c.ok) return c;
  const { data, error } = await rpc(supabase, RPC_GRUPO.comentar, { p_item_tipo: tipo, p_item_id: itemId, p_cuerpo: c.valor });
  if (error || typeof data !== "string") return fallo(error, "comentar", "No se pudo comentar.");
  return { ok: true, datos: { id: data } };
}

/** Moderación: borra un comentario (borrado lógico) de un ítem de su grupo. */
export async function borrarComentario(supabase: ComunidadEscrituraSupabase, comentarioId: string): Promise<Escrito> {
  const { data, error } = await rpc(supabase, RPC_GRUPO.borrarComentario, { p_comentario_id: comentarioId });
  if (error) return fallo(error, "borrar comentario", "No se pudo borrar.");
  if (data !== true) return { ok: false, error: "Ese comentario ya no está." };
  return { ok: true, datos: undefined };
}

// ---------------------------------------------------------------------------
// Meta común
// ---------------------------------------------------------------------------

/** Fija la meta común (1-100) o la deja vacía (= 85 %). */
export async function guardarMetaSemanal(
  supabase: ComunidadEscrituraSupabase,
  groupId: string,
  raw: unknown,
): Promise<Escrito<{ meta: number | null }>> {
  const v = validarMetaSemanal(raw);
  if (!v.ok) return v;
  try {
    const { data, error } = await supabase
      .from("athlete_groups")
      .update({ meta_semanal_pct: v.valor })
      .eq("id", groupId)
      .select("id");
    if (error) return fallo(error, "guardar la meta", "No se pudo guardar.");
    // La RLS no lanza ante un grupo ajeno: actualiza cero filas.
    if (!Array.isArray(data) || data.length === 0) return { ok: false, error: "Este grupo no es tuyo." };
    return { ok: true, datos: { meta: v.valor } };
  } catch (e) {
    return fallo({ message: e instanceof Error ? e.message : String(e) }, "guardar la meta", "No se pudo guardar.");
  }
}
