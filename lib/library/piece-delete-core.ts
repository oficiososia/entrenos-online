/**
 * piece-delete-core.ts — BORRAR UNA PIEZA O SESIÓN PROPIA de la biblioteca
 * (`workout_sessions` con `owner_user_id` = el usuario). Lo llama la action
 * `borrarPieza` (app/(app)/library/piece-actions.ts), que lo monta en la ficha
 * `/library/piezas/[sessionId]`.
 *
 * TRES COSAS QUE ESTE CÓDIGO NO DEJA PASAR:
 *  · Lo COMPARTIDO (`owner_user_id IS NULL`) o de otro dueño no se borra nunca.
 *    La RLS ya lo impide, pero un DELETE sin permiso devuelve éxito con CERO
 *    filas (el error servido como éxito): por eso se mira el dueño ANTES y se
 *    pide la fila borrada DESPUÉS, y si no vuelve ninguna, es un fallo.
 *  · Una pieza que otras cosas USAN no se borra sin avisar. Las claves ajenas
 *    son `on delete set null`: borrarla dejaría a sus bloques sin calentamiento
 *    por defecto y a sus entrenos sin pieza, sin que él lo haya decidido. Se
 *    rechaza diciendo cuántos son; primero se descuelga de ahí.
 *  · Las series se van con la pieza (`on delete cascade`), no hay que tocarlas.
 */

type Fila = Record<string, unknown>;

interface Consulta extends PromiseLike<{ data?: unknown; error: { message?: string } | null; count?: number | null }> {
  eq: (col: string, v: unknown) => Consulta;
  or: (filtro: string) => Consulta;
  maybeSingle: () => PromiseLike<{ data: Fila | null; error: { message?: string } | null }>;
  select: (cols?: string, opts?: { count?: "exact"; head?: boolean }) => Consulta;
}

/** Lo mínimo que se usa del cliente de Supabase (así el test lo imita sin pelear con los tipos). */
export interface ClienteDePiezas {
  from: (tabla: string) => {
    select: (cols: string, opts?: { count?: "exact"; head?: boolean }) => Consulta;
    delete: () => Consulta;
  };
}

export type ResultadoBorrado = { ok: true; nombre: string } | { ok: false; error: string };

export async function borrarPiezaPropia(
  supabase: ClienteDePiezas,
  userId: string,
  sessionId: string,
): Promise<ResultadoBorrado> {
  const { data: pieza, error: lecturaErr } = await supabase
    .from("workout_sessions")
    .select("id, name, owner_user_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (lecturaErr) {
    console.error("[borrarPieza] lectura:", lecturaErr);
    return { ok: false, error: "No he podido leer la pieza. No se ha borrado nada." };
  }
  if (!pieza) return { ok: false, error: "Esa pieza no existe (o no la puedes ver)." };
  if (pieza.owner_user_id !== userId) {
    return {
      ok: false,
      error: "Esta pieza es del catálogo compartido o de otra persona: no se puede borrar. Si quieres cambiarla, duplícala y edita la copia.",
    };
  }
  const nombre = String(pieza.name ?? "la pieza");

  // ¿La usa algo? Bloques (calentamiento / vuelta a la calma por defecto) y entrenos puestos.
  const [bloques, entrenos] = await Promise.all([
    supabase
      .from("workout_blocks")
      .select("id", { count: "exact", head: true })
      .or(`default_warmup_session_id.eq.${sessionId},default_cooldown_session_id.eq.${sessionId}`),
    supabase
      .from("workout_assignments")
      .select("id", { count: "exact", head: true })
      .or(`session_id.eq.${sessionId},override_warmup_session_id.eq.${sessionId}`),
  ]);
  if (bloques.error || entrenos.error) {
    console.error("[borrarPieza] usos:", bloques.error ?? entrenos.error);
    return { ok: false, error: "No he podido comprobar si la usa algo. No se ha borrado nada." };
  }
  const nBloques = bloques.count ?? 0;
  const nEntrenos = entrenos.count ?? 0;
  if (nBloques > 0 || nEntrenos > 0) {
    const partes = [
      nBloques > 0 ? `${nBloques} ${nBloques === 1 ? "bloque" : "bloques"}` : null,
      nEntrenos > 0 ? `${nEntrenos} ${nEntrenos === 1 ? "entreno puesto" : "entrenos puestos"}` : null,
    ].filter(Boolean);
    return {
      ok: false,
      error: `No se puede borrar: la usan ${partes.join(" y ")}. Quítala de ahí primero.`,
    };
  }

  const { data: borradas, error: borradoErr } = await supabase
    .from("workout_sessions")
    .delete()
    .eq("id", sessionId)
    .eq("owner_user_id", userId)
    .select("id");
  if (borradoErr) {
    console.error("[borrarPieza] borrado:", borradoErr);
    return { ok: false, error: "No he podido borrar la pieza." };
  }
  if (!Array.isArray(borradas) || borradas.length === 0) {
    return { ok: false, error: "No se ha borrado: no tienes permiso sobre esta pieza." };
  }
  return { ok: true, nombre };
}
