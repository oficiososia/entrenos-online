/**
 * EL VEREDICTO DEL ENTRENADOR sobre el resumen de una temporada — lo que
 * convierte una interpretación del modelo en SU doctrina (corpus §10: «sin el
 * veredicto el corpus enseña qué hizo pero no qué funcionó»).
 *
 * Tres gestos, y solo sobre un resumen GENERADO (la CHECK
 * `corpus_temporadas_veredicto_sobre_resumen` lo exige igual):
 *   - confirmar (texto opcional): «sí, esto es lo que hice»;
 *   - corregir (texto OBLIGATORIO: la corrección es la doctrina — CHECK
 *     `corpus_temporadas_correccion_con_texto`);
 *   - volver a pendiente (quita texto y fecha — CHECK
 *     `corpus_temporadas_veredicto_fechado`): `VEREDICTO_PENDIENTE`, el MISMO
 *     que escriben regenerar (`resumen-core.ts`) y una temporada que vuelve a
 *     pendiente (`temporadas-core.ts`).
 *
 * `cambiosDeVeredicto` es puro (las reglas, probadas sin base);
 * `ponerVeredicto` recibe el cliente de la request (RLS: solo las temporadas
 * del entrenador). Lo llama la acción fina
 * `app/(app)/athletes/[id]/temporadas-pasadas-actions.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import type { Veredicto } from "@/lib/corpus/leer";
import { leerTemporada } from "@/lib/corpus/sesiones";
import { VEREDICTO_PENDIENTE } from "@/lib/corpus/temporadas-core";

export const ACCIONES_DE_VEREDICTO = ["confirmar", "corregir", "pendiente"] as const;
export type AccionDeVeredicto = (typeof ACCIONES_DE_VEREDICTO)[number];

/** Lo más largo que se guarda de un veredicto. */
export const TOPE_TEXTO_VEREDICTO = 2_000;

export interface CambiosDeVeredicto {
  veredicto: Veredicto;
  veredicto_texto: string | null;
  veredicto_at: string | null;
}

/** Las columnas que cambia un gesto, o por qué no se puede. Puro. */
export function cambiosDeVeredicto(
  accion: AccionDeVeredicto,
  texto: string | null | undefined,
  estado: string,
  ahora: Date,
): { ok: true; cambios: CambiosDeVeredicto } | { ok: false; error: string } {
  if (estado !== "generado") {
    return { ok: false, error: "Primero genera el resumen: el veredicto va sobre un resumen." };
  }
  const limpio = (texto ?? "").trim();
  if (limpio.length > TOPE_TEXTO_VEREDICTO) {
    return { ok: false, error: `El texto pasa de ${TOPE_TEXTO_VEREDICTO} caracteres: acórtalo.` };
  }
  switch (accion) {
    case "confirmar":
      return {
        ok: true,
        cambios: { veredicto: "confirmado", veredicto_texto: limpio || null, veredicto_at: ahora.toISOString() },
      };
    case "corregir":
      if (!limpio) return { ok: false, error: "Escribe qué corriges: la corrección es lo que se guarda." };
      return {
        ok: true,
        cambios: { veredicto: "corregido", veredicto_texto: limpio, veredicto_at: ahora.toISOString() },
      };
    case "pendiente":
      return { ok: true, cambios: { ...VEREDICTO_PENDIENTE } };
  }
}

/** Pone el veredicto de una temporada. Nunca lanza: `{ ok: false, error }` con la frase para él. */
export async function ponerVeredicto(
  supabase: SupabaseClient<Database>,
  input: { temporadaId: string; coachId: string; accion: AccionDeVeredicto; texto: string | null },
  ahora: Date = new Date(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const lectura = await leerTemporada(supabase, input.temporadaId);
  if (!lectura.ok) {
    if (lectura.motivo === "no_existe") return { ok: false, error: "No encuentro esa temporada entre las tuyas." };
    return {
      ok: false,
      error: registrarError("corpus.veredicto.leer", lectura.error, {
        userId: input.coachId,
        queIntentaba: "No he podido leer la temporada",
        contexto: { temporada_id: input.temporadaId },
      }).mensaje,
    };
  }

  const c = cambiosDeVeredicto(input.accion, input.texto, lectura.temporada.estado, ahora);
  if (!c.ok) return c;

  // `estado = 'generado'` también en el filtro: si entre leer y escribir la
  // temporada dejó de tener resumen, no se escribe nada (0 filas).
  const { data, error } = await supabase
    .from("corpus_temporadas")
    .update(c.cambios)
    .eq("id", input.temporadaId)
    .eq("estado", "generado")
    .select("id");
  if (error) {
    return {
      ok: false,
      error: registrarError("corpus.veredicto.guardar", error, {
        userId: input.coachId,
        queIntentaba: "No he podido guardar tu veredicto",
        contexto: { temporada_id: input.temporadaId, accion: input.accion },
      }).mensaje,
    };
  }
  if (!data || data.length === 0) {
    return { ok: false, error: "La temporada ha cambiado mientras tanto: recarga y vuelve a ponerlo." };
  }
  return { ok: true };
}
