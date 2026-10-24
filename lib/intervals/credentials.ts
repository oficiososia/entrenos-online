import "server-only";

/**
 * Con qué credencial hablamos con intervals.icu por cada atleta.
 *
 * Hay dos y el orden importa:
 *
 *  1. **El token del atleta** (OAuth), si nos lo ha dado. Es la vía nativa: el
 *     permiso es suyo, se ve en su cuenta y lo puede revocar cuando quiera. No
 *     depende de que nos acepte como entrenador dentro de intervals.icu.
 *  2. **La clave del entrenador** (`INTERVALS_ICU_API_KEY`), como respaldo. Es
 *     con lo que nació esta integración y sigue funcionando; exige que el
 *     atleta haya aceptado al entrenador allí.
 *
 * El token vive en `intervals_icu_connections`, que no tiene policies: se lee
 * por la RPC `icu_get_token`, que comprueba que quien pregunta es su entrenador
 * (o él mismo). Si la RPC falla, se cae al respaldo en vez de dejar al
 * entrenador sin publicar por un fallo transitorio de la base de datos.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { IcuCredential } from "@/lib/intervals/auth";

/** De dónde salió la credencial, para que la interfaz pueda decirlo. */
export type IcuCredentialSource = "athlete-token" | "coach-key" | "none";

export interface ResolvedIcuCredential {
  credential: IcuCredential | null;
  source: IcuCredentialSource;
}

/** La clave del entrenador, del entorno. `null` si no está configurada. */
export function coachApiKey(): string | null {
  const key = process.env.INTERVALS_ICU_API_KEY;
  return key && key.trim() ? key.trim() : null;
}

/**
 * La mejor credencial disponible para ese atleta.
 *
 * Nunca lanza: sin nada configurado devuelve `{credential: null, source:
 * "none"}` y el llamante decide qué contarle al entrenador.
 */
export async function resolveIcuCredential(
  athleteId: string,
  /** Con qué sesión se pregunta; por defecto la de cookies. «Mandar a mi reloj» pasa la del atleta. */
  cliente?: SupabaseClient,
): Promise<ResolvedIcuCredential> {
  try {
    const supabase = cliente ?? (await createClient());
    const { data, error } = await supabase.rpc("icu_get_token", {
      p_athlete_id: athleteId,
    });
    if (!error && typeof data === "string" && data.trim()) {
      return {
        credential: { kind: "athlete-token", accessToken: data.trim() },
        source: "athlete-token",
      };
    }
  } catch (err) {
    // Un fallo leyendo el token no puede impedir publicar con la clave del
    // entrenador, que es el camino que ya funcionaba.
    console.error("[resolveIcuCredential] icu_get_token", err);
  }

  const key = coachApiKey();
  if (key) return { credential: { kind: "coach-key", apiKey: key }, source: "coach-key" };

  return { credential: null, source: "none" };
}

/** Mensaje único para cuando no hay ninguna credencial. */
export const SIN_CREDENCIAL_MENSAJE =
  "No hay forma de hablar con intervals.icu: ni el atleta ha conectado su cuenta ni hay clave de entrenador configurada (INTERVALS_ICU_API_KEY).";
