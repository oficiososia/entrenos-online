/**
 * LAS FORMAS QUE ÉL HA RECHAZADO — el veto que sobrevive a cerrar la pantalla.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * Preguntado y contestado, 2026-08-21:
 *   *«El veto es de esa FORMA en toda la celda, no de esa celda concreta: si
 *   rechaza `24x25`, no se la vuelves a proponer en ninguna columna de esa
 *   coordenada. Es lo que evita que borre lo mismo dos veces.»*
 *   *«Sobrevive a cerrar la pantalla.»*
 *
 * Antes de esto, lo único parecido era desmarcar una casilla en el cartel — y
 * eso vivía en estado de React: al cerrar se perdía, porque el panel remonta el
 * diálogo con una `key` nueva. Si volvía a pulsar, le salía lo mismo.
 *
 * ── LA CLAVE ES `firmaDeForma`, NO OTRA ─────────────────────────────────────
 * `volumen|partes|b{series enganchadas}|r{recuperaciones}`. Lleva la estructura
 * pero NO el tamaño del descanso, a propósito y medido: si el tamaño entrara,
 * `14x100 r=25"` y `14x100 r=15"` serían formas distintas y el veto de una no
 * cubriría la otra — el dial prohibido de mover el recupero para fabricar una
 * fila que no existe. Es la misma firma con la que el verificador detecta
 * duplicados, para que vetar y deduplicar hablen de lo mismo.
 *
 * ── LA TABLA YA ESTÁ APLICADA (2026-08-24) ──────────────────────────────────
 * `supabase/migrations/20260824145441_formas_vetadas.sql` se ejecutó contra
 * producción y se verificó después: la tabla existe, con RLS y su policy. Hasta
 * ese día el botón nacía muerto —la consulta caía siempre en «no hay tabla»— y
 * este módulo llevaba un camino aparte para decirlo en voz alta. **Ese camino
 * ya no está**: si hoy la tabla no contesta, eso NO es un caso esperado, es una
 * avería, y se sirve como error. Servirlo como «no has rechazado nada» sería la
 * avería de la que este proyecto lleva doce instancias contadas.
 *
 * ── LO ÚNICO QUE QUEDA DEL RODEO ────────────────────────────────────────────
 * `lib/database.types.ts` todavía no conoce la tabla —no se ha regenerado desde
 * que se aplicó la migración— así que el cliente tipado no la admite y se habla
 * con ella por un camino tipado A MANO, acotado a este fichero y a estas cuatro
 * columnas. **En cuanto se regeneren los tipos, `ClienteConVetos` se borra** y
 * el compilador vuelve a cubrir las columnas.
 */

import type { ClienteDeLectura } from "@/lib/library/ritmo-de-celda";

/** El nombre de la tabla, una vez y en un sitio. */
export const TABLA_VETOS = "rejected_cell_shapes";

/** Una forma vetada, tal como se guarda. */
export interface VetoDeForma {
  /** `firmaDeForma`. */
  firma: string;
  /** El entreno que él tenía delante al rechazarla. Para poder enseñárselo. */
  texto: string | null;
}

export interface VetosDeLaCelda {
  /** Las firmas vetadas. */
  vetos: VetoDeForma[];
  /**
   * `null` = la consulta ha ido bien. Con texto = NO se ha podido preguntar, y
   * eso hay que decirlo: no es lo mismo que no haya vetos.
   */
  error: string | null;
}

/**
 * El rodeo tipado a mano. `from()` del cliente generado solo admite tablas que
 * estén en `Database`, y ésta todavía no lo está porque los tipos no se han
 * regenerado desde que la migración se aplicó. Se acota aquí para que el resto
 * del repo siga tipado de verdad.
 */
type ClienteConVetos = {
  from: (tabla: string) => {
    select: (cols: string) => {
      eq: (col: string, val: number) => Promise<{ data: unknown[] | null; error: { code?: string; message: string } | null }>;
    };
    upsert: (
      fila: Record<string, unknown>,
      opts: { onConflict: string },
    ) => Promise<{ error: { code?: string; message: string } | null }>;
    delete: () => {
      eq: (col: string, val: number) => {
        eq: (col2: string, val2: string) => Promise<{ error: { code?: string; message: string } | null }>;
      };
    };
  };
};

/** Las formas que él ha rechazado en esta coordenada. */
export async function vetosDeLaCelda(
  supabase: ClienteDeLectura,
  blockId: number,
): Promise<VetosDeLaCelda> {
  const cliente = supabase as unknown as ClienteConVetos;
  const { data, error } = await cliente
    .from(TABLA_VETOS)
    .select("shape_signature, sample_text")
    .eq("block_id", blockId);

  if (error) {
    console.error("[vetosDeLaCelda] la consulta ha fallado:", error);
    return {
      vetos: [],
      error: "no se han podido leer las formas que has rechazado en esta celda",
    };
  }

  const filas = (data ?? []) as Array<{ shape_signature: string; sample_text: string | null }>;
  return {
    vetos: filas.map((f) => ({ firma: f.shape_signature, texto: f.sample_text })),
    error: null,
  };
}

export type ResultadoDeVeto = { ok: true } | { ok: false; error: string };

/**
 * VETA una forma en toda la coordenada. Idempotente: vetar dos veces la misma
 * forma es vetarla una vez (lo garantiza el UNIQUE, no una lectura previa).
 */
export async function vetarForma(
  supabase: ClienteDeLectura,
  blockId: number,
  firma: string,
  texto: string | null,
  userId: string | null,
): Promise<ResultadoDeVeto> {
  const cliente = supabase as unknown as ClienteConVetos;
  const { error } = await cliente.from(TABLA_VETOS).upsert(
    {
      block_id: blockId,
      shape_signature: firma,
      sample_text: texto,
      created_by: userId,
    },
    { onConflict: "block_id,shape_signature" },
  );
  if (error) {
    console.error("[vetarForma] no se ha podido escribir el veto:", error);
    return { ok: false, error: "No se ha podido guardar el rechazo." };
  }
  return { ok: true };
}

/** Quita un veto. Para que rechazar se pueda deshacer. */
export async function quitarVeto(
  supabase: ClienteDeLectura,
  blockId: number,
  firma: string,
): Promise<ResultadoDeVeto> {
  const cliente = supabase as unknown as ClienteConVetos;
  const { error } = await cliente.from(TABLA_VETOS).delete().eq("block_id", blockId).eq("shape_signature", firma);
  if (error) {
    console.error("[quitarVeto] no se ha podido borrar el veto:", error);
    return { ok: false, error: "No se ha podido quitar el rechazo." };
  }
  return { ok: true };
}
