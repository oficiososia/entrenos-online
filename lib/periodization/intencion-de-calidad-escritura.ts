/**
 * intencion-de-calidad-escritura.ts — Guarda el ÉNFASIS y la BANDA de calidad
 * de cada deporte de un bloque (`mesocycle_discipline_intent.quality_emphasis`
 * y `quality_band`) sin tocar NADA de lo que el mapa de temporada guarda en
 * esas mismas filas, y sin borrar NUNCA una fila.
 *
 * Por qué existe: las filas de `mesocycle_discipline_intent` las escriben dos
 * sitios. El mapa (`guardarCasillas`, mapa-temporada/casillas-queries.ts) es
 * EL editor de la casilla de cada deporte —entra / no entra, fase, zona de
 * foco, «sin carga» y la nota (`intent_text`)—. `saveBlockIntents`
 * (app/(app)/periodization/[id]/mesocycle-mode-actions.ts, el que usan las
 * funciones en reserva «Objetivos de los bloques», «Individualización» y
 * «Cuéntame la temporada») escribía antes el conjunto entero y BORRABA los
 * deportes que no estaban en el suyo: cada uno se llevaba por delante lo que
 * había escrito el otro.
 *
 * La regla, ahora:
 *   · nunca se borra una fila (quitar un deporte de un bloque se hace en el
 *     mapa: «no entra»);
 *   · de una fila que ya existe solo se escriben `quality_emphasis`,
 *     `quality_band` y `updated_at` — ni la nota, ni la fase, ni la zona, ni
 *     la carga;
 *   · una fila que no existe se crea con su frase (`intent_text`);
 *   · un bloque SIN filas significa, para el mapa, «los cuatro deportes
 *     entran en blanco» (casillas-guardadas.ts): crear ahí una sola fila lo
 *     convertiría en «solo entra ese». Así que en un bloque sin filas se crean
 *     las de los cuatro deportes, en blanco salvo lo que traiga la llamada.
 *
 * El alta va con `ignoreDuplicates` (una fila que el mapa cree entre la
 * lectura y la escritura no se pisa) y el énfasis, fila a fila.
 *
 * Lo llama `saveBlockIntents`. Cliente estructural (sus tests corren contra un
 * Postgres en memoria, `mapa-temporada/bd-pglite.ts`, junto al escritor del
 * mapa). Nunca lanza.
 */

import { isMissingRelationError } from "@/lib/periodization/validation-queue";
import { DEPORTES_DEL_MAPA } from "@/lib/periodization/mapa-temporada/borrador";
import type { SupabaseLike } from "@/lib/periodization/mapa-temporada/casillas-queries";

const TABLA = "mesocycle_discipline_intent";

/** Lo que `saveBlockIntents` quiere guardar de un deporte en un bloque. */
export interface IntencionDeCalidad {
  mesocycle_id: string;
  discipline_code: string;
  /** Solo se escribe si la fila NO existe todavía (la nota es del mapa). */
  intent_text: string | null;
  quality_emphasis: number;
  quality_band: string | null;
}

export type IntencionGuardada =
  | { ok: true }
  | { ok: false; tablaAusente: boolean; error: string };

type ErrorBD = { code?: string; message?: string } | null | undefined;

function fallo(e: ErrorBD, que: string): IntencionGuardada {
  if (isMissingRelationError({ code: e?.code ?? "", message: e?.message ?? "" })) {
    return { ok: false, tablaAusente: true, error: e?.message ?? "" };
  }
  return { ok: false, tablaAusente: false, error: `${que}: ${e?.message ?? "error"}` };
}

export async function guardarIntencionDeCalidad(
  supabase: SupabaseLike,
  filas: readonly IntencionDeCalidad[],
  ahora: string = new Date().toISOString(),
): Promise<IntencionGuardada> {
  if (filas.length === 0) return { ok: true };
  try {
    const bloques = [...new Set(filas.map((f) => f.mesocycle_id))];
    const leidas = await supabase.from(TABLA).select("mesocycle_id, discipline_code").in("mesocycle_id", bloques);
    if (leidas.error) return fallo(leidas.error, "No se pudieron leer las casillas del bloque");
    const existentes = new Set(
      ((leidas.data ?? []) as Array<{ mesocycle_id: string; discipline_code: string }>).map(
        (r) => `${r.mesocycle_id}|${r.discipline_code}`,
      ),
    );
    const bloquesConFilas = new Set(
      ((leidas.data ?? []) as Array<{ mesocycle_id: string }>).map((r) => r.mesocycle_id),
    );

    // 1. Las filas que faltan: las pedidas y, en un bloque sin ninguna, sus
    //    hermanas en blanco para que «todos entran» siga siendo verdad.
    const altas = new Map<string, Record<string, unknown>>();
    for (const b of bloques) {
      if (bloquesConFilas.has(b)) continue;
      for (const d of DEPORTES_DEL_MAPA) {
        altas.set(`${b}|${d}`, { mesocycle_id: b, discipline_code: d, intent_text: null, quality_emphasis: 0, quality_band: null, updated_at: ahora });
      }
    }
    for (const f of filas) {
      const clave = `${f.mesocycle_id}|${f.discipline_code}`;
      if (existentes.has(clave)) continue;
      altas.set(clave, { ...f, updated_at: ahora });
    }
    if (altas.size > 0) {
      const { error } = await supabase
        .from(TABLA)
        .upsert([...altas.values()], { onConflict: "mesocycle_id,discipline_code", ignoreDuplicates: true });
      if (error) return fallo(error, "Falló al guardar la intención por disciplina");
    }

    // 2. De las que ya existían, solo el énfasis y la banda.
    const cambios = filas.filter((f) => existentes.has(`${f.mesocycle_id}|${f.discipline_code}`));
    const resultados = await Promise.all(
      cambios.map((f) =>
        supabase
          .from(TABLA)
          .update({ quality_emphasis: f.quality_emphasis, quality_band: f.quality_band, updated_at: ahora })
          .eq("mesocycle_id", f.mesocycle_id)
          .eq("discipline_code", f.discipline_code),
      ),
    );
    const conError = (resultados as Array<{ error: ErrorBD }>).find((r) => r.error);
    if (conError) return fallo(conError.error, "Falló al guardar la intención por disciplina");
    return { ok: true };
  } catch (e) {
    return { ok: false, tablaAusente: false, error: e instanceof Error ? e.message : "No se pudo guardar la intención por disciplina." };
  }
}
