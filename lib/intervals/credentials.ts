import "server-only";

/**
 * Con qué credencial hablamos con intervals.icu por cada atleta.
 *
 * Una sola desde el 20-dic-2026: **el token del atleta** (OAuth), si nos lo ha
 * dado. El permiso es suyo, se ve en su cuenta y lo puede revocar cuando
 * quiera. La clave del entrenador (`INTERVALS_ICU_API_KEY`) ya NO es respaldo
 * para sus datos (ver el final de `resolveIcuCredential`); sin sesión, el token
 * sale de `lib/intervals/token-sin-sesion.ts`.
 *
 * El token vive en `intervals_icu_connections`, que no tiene policies: se lee
 * por la RPC `icu_get_token`, que comprueba que quien pregunta es su entrenador
 * (o él mismo). Si la RPC falla, no hay credencial (se dice, y se reintenta).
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
    console.error("[resolveIcuCredential] icu_get_token", err);
  }

  // SIN RESPALDO con la clave del entrenador (revisión 20-dic-2026,
  // docs/intervals-revision-2026-12.md P0-4): sus condiciones de API (31-dic-2026,
  // cl. 3.1) piden OAuth a una app de varios usuarios, y su `upsert` solo
  // reconoce los eventos de la MISMA app, así que mezclar clave y token
  // duplicaba. La clave queda para lo que solo ella sabe: la lista de SUS
  // atletas del entrenador (emparejado, `roster.ts`).
  return { credential: null, source: "none" };
}

/** Mensaje único para cuando no hay ninguna credencial. */
export const SIN_CREDENCIAL_MENSAJE =
  "El atleta aún no ha conectado su intervals.icu con Nexo: tiene que hacerlo él desde su app (Integraciones → Conectar intervals.icu).";
