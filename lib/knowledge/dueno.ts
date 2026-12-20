/**
 * ¿Era tuyo el documento de conocimiento que intentabas cambiar o borrar?
 *
 * Desde 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql la RLS solo deja
 * escribir un documento a su dueño (`knowledge_documents.coach_id`), al admin, o
 * a cualquier coach si es del catálogo global (coach_id null). Un UPDATE/DELETE
 * que la RLS no deja NO da error en PostgREST: devuelve 0 filas. Sin esta
 * comprobación, guardar el documento de otro entrenador «salía bien», borraba
 * 0 fragmentos y fallaba después al insertar los nuevos con un error de RLS
 * ilegible.
 *
 * Lo llaman `saveDocumentAction` / `deleteDocumentAction`
 * (app/(app)/knowledge/knowledge-actions.ts) e `ingestLongDocumentAction`
 * (lib/knowledge/ingest.ts), con las filas que devuelve `.select("id")` tras el
 * update/delete. Puro: sin red ni Supabase.
 */

export const NO_ES_TUYO =
  "Este documento es de otro entrenador: solo él (o un administrador) puede cambiarlo o borrarlo.";

/** Lanza si el update/delete no tocó ninguna fila (no existe o no es tuyo). */
export function exigirDocumentoPropio(filas: readonly unknown[] | null | undefined): void {
  if (!filas || filas.length === 0) {
    throw new Error(NO_ES_TUYO);
  }
}
