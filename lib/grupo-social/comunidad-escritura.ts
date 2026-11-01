/**
 * Las ESCRITURAS de la pestaña «Comunidad» del grupo (app del entrenador):
 * publicar, fijar y borrar en el tablón (y quitar su foto del bucket), comentar
 * y moderar comentarios, y fijar la meta común del grupo.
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

import { BUCKET_GRUPO, RPC_GRUPO, type ItemTipo } from "@/lib/grupo-social/contrato";
import {
  validarAdjuntoTablon,
  validarComentario,
  validarMetaSemanal,
  validarTextoTablon,
  type AdjuntoDelTablon,
} from "@/lib/grupo-social/comunidad";
import { esSinActivar, mensajeDeError, MIGRACION_GRUPO_SOCIAL, type ErrorDeBd } from "@/lib/grupo-social/comunidad-queries";

export type Escrito<T = undefined> = { ok: true; datos: T } | { ok: false; error: string };

/** El cliente de sesión: RPC, tablas y el storage para quitar la foto. */
export interface ComunidadEscrituraSupabase {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: ErrorDeBd }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
  storage: {
    from: (bucket: string) => {
      remove: (paths: string[]) => PromiseLike<{ error: { message?: string } | null }>;
    };
  };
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
// Tablón
// ---------------------------------------------------------------------------

export interface PublicacionDelTablon {
  groupId: string;
  cuerpo: unknown;
  adjunto?: unknown;
  fijado?: boolean;
}

/** Publica (texto 0..2000, vacío solo con foto ya subida a `grupo-adjuntos/<group_id>/…`). Devuelve el id. */
export async function publicarEnTablon(
  supabase: ComunidadEscrituraSupabase,
  entrada: PublicacionDelTablon,
): Promise<Escrito<{ id: string; cuerpo: string; adjunto: AdjuntoDelTablon | null }>> {
  let adjunto: AdjuntoDelTablon | null = null;
  if (entrada.adjunto != null) {
    const a = validarAdjuntoTablon(entrada.adjunto, entrada.groupId);
    if (!a.ok) return a;
    adjunto = a.valor;
  }
  const t = validarTextoTablon(entrada.cuerpo, adjunto !== null);
  if (!t.ok) return t;

  const { data, error } = await rpc(supabase, RPC_GRUPO.tablonPublicar, {
    p_group_id: entrada.groupId,
    p_cuerpo: t.valor,
    p_adjunto_path: adjunto?.path ?? null,
    p_adjunto_mime: adjunto?.mime ?? null,
    p_adjunto_bytes: adjunto?.bytes ?? null,
    p_fijado: entrada.fijado === true,
  });
  if (error || typeof data !== "string") return fallo(error, "publicar en el tablón", "No se pudo publicar.");
  return { ok: true, datos: { id: data, cuerpo: t.valor, adjunto } };
}

export async function fijarEnTablon(
  supabase: ComunidadEscrituraSupabase,
  id: string,
  fijado: boolean,
): Promise<Escrito> {
  const { data, error } = await rpc(supabase, RPC_GRUPO.tablonFijar, { p_id: id, p_fijado: fijado });
  if (error) return fallo(error, "fijar en el tablón", "No se pudo cambiar.");
  if (data !== true) return { ok: false, error: "Esa entrada ya no está." };
  return { ok: true, datos: undefined };
}

/**
 * Quita la entrada y, si llevaba foto, la borra del bucket (la policy de
 * borrado de `grupo-adjuntos` es del entrenador del grupo). Si el fichero no
 * se puede borrar, la entrada ya no está y eso es lo que importa: se registra.
 */
export async function borrarDelTablon(supabase: ComunidadEscrituraSupabase, id: string): Promise<Escrito> {
  const { data, error } = await rpc(supabase, RPC_GRUPO.tablonBorrar, { p_id: id });
  if (error) return fallo(error, "borrar del tablón", "No se pudo borrar.");
  if (typeof data === "string" && data !== "") {
    try {
      const { error: e } = await supabase.storage.from(BUCKET_GRUPO).remove([data]);
      if (e) console.error("[comunidad] borrar la foto del tablón", e);
    } catch (e) {
      console.error("[comunidad] borrar la foto del tablón", e);
    }
  }
  return { ok: true, datos: undefined };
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
