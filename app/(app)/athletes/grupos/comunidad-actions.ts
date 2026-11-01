"use server";

/**
 * Server actions de la pestaña «Comunidad» del grupo, finas: autentican,
 * validan el borde (uuid) y delegan en `lib/grupo-social/comunidad-escritura.ts`
 * y `comunidad-queries.ts`. No revalidan la página (pesada: mapa de temporada,
 * carreras…): cada una devuelve la sección ya releída y la pantalla
 * (`components/grupos/comunidad/*`) la pone en su sitio.
 *
 * Publicar en el tablón avisa por push a los miembros del grupo
 * (`programarAvisoDelTablon`) y comentar avisa al dueño del ítem
 * (`programarAvisoDeComentario`), los dos con `after()`: nunca retrasan ni
 * tumban la escritura. La foto la sube el navegador a `grupo-adjuntos/<group_id>/…`
 * con la sesión del entrenador; aquí solo se enlaza (y la RPC comprueba que
 * existe y es de la carpeta del grupo).
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { validarItem } from "@/lib/grupo-social/comunidad";
import {
  borrarComentario,
  borrarDelTablon,
  comentar,
  fijarEnTablon,
  guardarMetaSemanal,
  publicarEnTablon,
} from "@/lib/grupo-social/comunidad-escritura";
import {
  leerComentarios,
  leerFeed,
  leerMeta,
  leerTablon,
  type PaginaDelFeed,
  type Seccion,
} from "@/lib/grupo-social/comunidad-queries";
import type { FilaComentario, FilaMeta, FilaTablon } from "@/lib/grupo-social/contrato";
import { programarAvisoDeComentario } from "@/lib/push/comentario-push";
import { programarAvisoDelTablon } from "@/lib/push/tablon-push";

const uuid = z.string().uuid();

/**
 * `datos: null` = la escritura SÍ se hizo pero la relectura falló: la pantalla
 * recarga (y nunca deshace, p. ej. borrando una foto ya enlazada).
 */
export type ResultadoComunidad<T> = { ok: true; datos: T | null } | { ok: false; error: string };

const INVALIDO = { ok: false as const, error: "Petición no válida." };

/** Tras escribir, la sección releída (o `null` si no se pudo releer). */
function conSeccion<T>(s: Seccion<T>): ResultadoComunidad<T> {
  return { ok: true, datos: s.estado === "ok" ? s.datos : null };
}

// ---------------------------------------------------------------------------
// Tablón
// ---------------------------------------------------------------------------

export async function publicarEnTablonAction(entrada: {
  groupId: string;
  cuerpo: string;
  adjunto: { path: string; mime: string; bytes: number } | null;
  fijado: boolean;
}): Promise<ResultadoComunidad<FilaTablon[]>> {
  await requireCoach();
  if (!uuid.safeParse(entrada.groupId).success) return INVALIDO;
  const supabase = await createClient();
  const r = await publicarEnTablon(supabase, {
    groupId: entrada.groupId,
    cuerpo: entrada.cuerpo,
    adjunto: entrada.adjunto,
    fijado: entrada.fijado,
  });
  if (!r.ok) return r;
  programarAvisoDelTablon(supabase, {
    groupId: entrada.groupId,
    cuerpo: r.datos.cuerpo,
    conFoto: r.datos.adjunto !== null,
  });
  return conSeccion(await leerTablon(supabase, entrada.groupId));
}

export async function fijarEnTablonAction(
  groupId: string,
  id: string,
  fijado: boolean,
): Promise<ResultadoComunidad<FilaTablon[]>> {
  await requireCoach();
  if (!uuid.safeParse(groupId).success || !uuid.safeParse(id).success) return INVALIDO;
  const supabase = await createClient();
  const r = await fijarEnTablon(supabase, id, fijado === true);
  if (!r.ok) return r;
  return conSeccion(await leerTablon(supabase, groupId));
}

export async function borrarDelTablonAction(groupId: string, id: string): Promise<ResultadoComunidad<FilaTablon[]>> {
  await requireCoach();
  if (!uuid.safeParse(groupId).success || !uuid.safeParse(id).success) return INVALIDO;
  const supabase = await createClient();
  const r = await borrarDelTablon(supabase, id);
  if (!r.ok) return r;
  return conSeccion(await leerTablon(supabase, groupId));
}

// ---------------------------------------------------------------------------
// Feed y comentarios
// ---------------------------------------------------------------------------

export async function cargarFeedAction(groupId: string, antes: string | null): Promise<Seccion<PaginaDelFeed>> {
  await requireCoach();
  if (!uuid.safeParse(groupId).success) return { estado: "error", mensaje: "Petición no válida." };
  if (antes !== null && (typeof antes !== "string" || antes.length > 200)) return { estado: "error", mensaje: "Petición no válida." };
  return leerFeed(await createClient(), groupId, antes);
}

export async function cargarComentariosAction(tipo: string, itemId: string): Promise<Seccion<FilaComentario[]>> {
  await requireCoach();
  const item = validarItem(tipo, itemId);
  if (!item.ok) return { estado: "error", mensaje: item.error };
  return leerComentarios(await createClient(), item.valor.tipo, item.valor.id);
}

/**
 * Comenta y avisa por push al dueño del ítem («Comentó tu <título>: …»).
 * `tituloItem` es el título que se ve en la fila del feed: solo da forma al
 * aviso (sin él, o si no encaja, «entreno»).
 */
export async function comentarAction(
  tipo: string,
  itemId: string,
  cuerpo: string,
  tituloItem: string | null = null,
): Promise<ResultadoComunidad<FilaComentario[]>> {
  await requireCoach();
  const item = validarItem(tipo, itemId);
  if (!item.ok) return { ok: false, error: item.error };
  const supabase = await createClient();
  const r = await comentar(supabase, item.valor.tipo, item.valor.id, cuerpo);
  if (!r.ok) return r;
  const titulo = typeof tituloItem === "string" && tituloItem.trim().length <= 120 ? tituloItem.trim() || null : null;
  programarAvisoDeComentario(supabase, {
    tipo: item.valor.tipo,
    itemId: item.valor.id,
    cuerpo: typeof cuerpo === "string" ? cuerpo.trim() : "",
    tituloItem: titulo,
  });
  return conSeccion(await leerComentarios(supabase, item.valor.tipo, item.valor.id));
}

export async function borrarComentarioAction(
  tipo: string,
  itemId: string,
  comentarioId: string,
): Promise<ResultadoComunidad<FilaComentario[]>> {
  await requireCoach();
  const item = validarItem(tipo, itemId);
  if (!item.ok || !uuid.safeParse(comentarioId).success) return INVALIDO;
  const supabase = await createClient();
  const r = await borrarComentario(supabase, comentarioId);
  if (!r.ok) return r;
  return conSeccion(await leerComentarios(supabase, item.valor.tipo, item.valor.id));
}

// ---------------------------------------------------------------------------
// Meta común
// ---------------------------------------------------------------------------

export async function guardarMetaAction(
  groupId: string,
  meta: string,
): Promise<ResultadoComunidad<{ fijada: number | null; meta: FilaMeta | null }>> {
  await requireCoach();
  if (!uuid.safeParse(groupId).success) return INVALIDO;
  const supabase = await createClient();
  const r = await guardarMetaSemanal(supabase, groupId, meta);
  if (!r.ok) return r;
  const m = await leerMeta(supabase, groupId);
  return { ok: true, datos: { fijada: r.datos.meta, meta: m.estado === "ok" ? m.datos : null } };
}
