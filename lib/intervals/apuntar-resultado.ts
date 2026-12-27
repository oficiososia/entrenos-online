import "server-only";

/**
 * Deja apuntado en la base cómo fue la última importación de un atleta, y dice
 * qué actividades ya estaban. Por las RPC con secreto de la migración
 * 20261228100000, porque el cron no tiene sesión. Lo llama
 * `traida-automatica.ts` (el cron y «traer al momento»); lo lee el entrenador
 * por `estado-de-la-traida-queries.ts`.
 *
 * Accesorio: si falla o la migración no está, la importación sigue igual.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ResultadoDeTraida } from "@/lib/intervals/resultado-de-la-traida";

type ConRpc = Pick<SupabaseClient, "rpc">;

function faltaLaFuncion(error: { code?: string | null }): boolean {
  return error.code === "PGRST202" || error.code === "42883";
}

export async function apuntarResultado(
  supabase: unknown,
  secreto: string,
  athleteId: string,
  resultado: ResultadoDeTraida,
): Promise<void> {
  try {
    const { error } = await (supabase as ConRpc).rpc("icu_traida_estado_guardar", {
      p_secret: secreto,
      p_athlete_id: athleteId,
      p_resultado: resultado,
    });
    if (error && !faltaLaFuncion(error)) console.error("[icu.estado] apuntar", athleteId, error.message);
  } catch (e) {
    console.error("[icu.estado] apuntar", athleteId, e instanceof Error ? e.message : "error");
  }
}

/** De esos ids, los que ya estaban guardados; `null` si no se puede saber. */
export async function idsConocidos(
  supabase: unknown,
  secreto: string,
  athleteId: string,
  ids: readonly string[],
): Promise<Set<string> | null> {
  if (ids.length === 0) return new Set();
  try {
    const { data, error } = await (supabase as ConRpc).rpc("icu_traida_conocidas", {
      p_secret: secreto,
      p_athlete_id: athleteId,
      p_ids: [...ids],
    });
    if (error) {
      if (!faltaLaFuncion(error)) console.error("[icu.estado] conocidas", athleteId, error.message);
      return null;
    }
    return Array.isArray(data) ? new Set(data as string[]) : null;
  } catch {
    return null;
  }
}
