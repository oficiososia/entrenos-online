/**
 * LAS FORMAS QUE ÉL HA DESCARTADO EN UN NIVEL — el veto que sobrevive a cerrar
 * la pantalla.
 *
 * Su decisión del 15-oct (3): en el panel de escribir de una derivada,
 * «Descartar» hace que esa derivada no vuelva a salir en ese nivel, entre
 * sesiones, y se puede deshacer. La casilla queda vacía y muda, y si el motor
 * tiene otra en esa columna, entra la siguiente («las demás, al tocar»).
 *
 * ── LA TABLA ES LA DE ANTES (`rejected_cell_shapes`) ────────────────────────
 * `supabase/migrations/20260824145441_formas_vetadas.sql`, aplicada el 24-ago:
 * `block_id` (el nivel: un `workout_blocks`), `shape_signature`, `sample_text`
 * (el texto que tenía delante, para enseñárselo), `created_by`, `created_at`,
 * UNIQUE `(block_id, shape_signature)`. Con la matriz aritmética se quedó sin
 * nadie que la leyera (0 filas el 16-oct). Vuelve con OTRA clave: la firma
 * EXACTA (`firmaEnLaCelda`, `lib/library/rejilla-derivada.ts`: su notación
 * canónica, descanso y salida incluidos). La de agosto era la FORMA, sin el
 * tamaño del descanso ni la salida, y vetar una −dens que solo mueve el
 * descanso se llevaba la variante con otra salida, que su doctrina del 25-ago
 * da por otra sesión. El comentario de la columna en la base aún describe la
 * clave vieja (no hay filas que migrar).
 *
 * Una consulta que falla NO se sirve como «no has descartado nada»: vuelve
 * como error y la rejilla lo dice.
 *
 * Quién lo llama: `app/(app)/library/rejilla-derivada-actions.ts` (leer al
 * pintar, descartar y deshacer) y el copiloto (`copilot-grid-actions.ts`), que
 * ve la misma tabla.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

type Db = SupabaseClient<Database>;

/** El nombre de la tabla, una vez y en un sitio. */
const TABLA_VETOS = "rejected_cell_shapes";

export type LecturaDeVetos = { ok: true; firmas: Set<string> } | { ok: false; error: string };

/** Las formas descartadas en ese nivel (`workout_blocks.id`). */
export async function vetosDelNivel(supabase: Db, blockId: number): Promise<LecturaDeVetos> {
  const { data, error } = await supabase.from(TABLA_VETOS).select("shape_signature").eq("block_id", blockId);
  if (error) {
    console.error("[vetosDelNivel] la consulta ha fallado:", error);
    return { ok: false, error: "No se han podido leer las formas que has descartado en este nivel." };
  }
  return { ok: true, firmas: new Set((data ?? []).map((f) => f.shape_signature)) };
}

export type ResultadoDeVeto = { ok: true } | { ok: false; error: string };

/** Veta una forma en ese nivel. Idempotente: el UNIQUE hace que vetar dos veces sea vetar una. */
export async function vetarForma(
  supabase: Db,
  blockId: number,
  firma: string,
  texto: string,
  userId: string,
): Promise<ResultadoDeVeto> {
  const { error } = await supabase
    .from(TABLA_VETOS)
    .upsert(
      { block_id: blockId, shape_signature: firma, sample_text: texto, created_by: userId },
      { onConflict: "block_id,shape_signature" },
    );
  if (error) {
    console.error("[vetarForma] no se ha podido escribir el veto:", error);
    return { ok: false, error: "No se ha podido descartar." };
  }
  return { ok: true };
}

/** Quita un veto: el «Deshacer» de descartar. */
export async function quitarVeto(supabase: Db, blockId: number, firma: string): Promise<ResultadoDeVeto> {
  const { error } = await supabase.from(TABLA_VETOS).delete().eq("block_id", blockId).eq("shape_signature", firma);
  if (error) {
    console.error("[quitarVeto] no se ha podido borrar el veto:", error);
    return { ok: false, error: "No se ha podido deshacer el descarte." };
  }
  return { ok: true };
}
