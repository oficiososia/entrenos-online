/**
 * El TOKEN OAuth del atleta cuando no hay sesión (los crons de la traída y del
 * reloj, el webhook). Revisión de intervals.icu del 20-dic-2026
 * (`docs/intervals-revision-2026-12.md`, P0-4 y P1-3).
 *
 * Por qué. Sus condiciones de API (en vigor el 31-dic-2026, cláusula 3.1) piden
 * OAuth a una app de varios usuarios, no una clave personal compartida, y su
 * `upsert` por `external_id` solo reconoce los eventos creados por la MISMA
 * app: con la clave del entrenador en el cron y el token del atleta en «Enviar
 * ahora», el uno duplicaba lo del otro. Una sola credencial por atleta: la suya.
 *
 * Lo da una RPC con secreto (`icu_traida_token` / `reloj_cron_token`, migración
 * `20261222100000_icu_token_sin_sesion.sql`, NO aplicada). Mientras la migración
 * no esté, se sigue con la clave del entrenador como hasta hoy (`sin_migracion`
 * → respaldo): así el despliegue no rompe la traída que ya funciona. Aplicada,
 * un atleta sin token no se trae ni se le manda nada sin sesión.
 *
 * Puro salvo la llamada al puerto `rpc`; nunca lanza.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { IcuCredential } from "@/lib/intervals/auth";

type ConRpc = Pick<SupabaseClient, "rpc">;

export type FuncionDelToken = "icu_traida_token" | "reloj_cron_token";

export type TokenSinSesion =
  | { estado: "token"; credential: IcuCredential }
  | { estado: "sin_token" }
  | { estado: "sin_migracion" }
  | { estado: "error"; mensaje: string };

/** «La función no existe»: la migración aún no está aplicada. */
function faltaLaFuncion(error: { code?: string; message?: string }, funcion: string): boolean {
  return error.code === "42883" || error.code === "PGRST202" || (error.message ?? "").includes(funcion);
}

export async function tokenSinSesion(
  supabase: ConRpc,
  funcion: FuncionDelToken,
  secreto: string,
  athleteId: string,
): Promise<TokenSinSesion> {
  try {
    const { data, error } = await supabase.rpc(funcion as never, { p_secret: secreto, p_athlete_id: athleteId } as never);
    if (error) {
      if (faltaLaFuncion(error, funcion)) return { estado: "sin_migracion" };
      return { estado: "error", mensaje: error.message ?? "error" };
    }
    const t = typeof data === "string" ? data.trim() : "";
    return t ? { estado: "token", credential: { kind: "athlete-token", accessToken: t } } : { estado: "sin_token" };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "error" };
  }
}

/**
 * La credencial con la que se le habla a ESE atleta sin sesión, o `null` si no
 * se le habla. El `respaldo` (la clave del entrenador) solo entra mientras la
 * migración no está aplicada: es lo que había, y quitarlo antes rompería la traída.
 */
export function credencialDelAtleta(t: TokenSinSesion, respaldo: IcuCredential | null): IcuCredential | null {
  if (t.estado === "token") return t.credential;
  if (t.estado === "sin_migracion") return respaldo;
  return null;
}

/** Una credencial por atleta, sin sesión: el resolvedor que reciben los crons y el webhook. */
export type CredencialPorAtleta = (athleteId: string) => Promise<IcuCredential | null>;

export function resolvedorSinSesion(
  supabase: ConRpc,
  funcion: FuncionDelToken,
  secreto: string,
  respaldo: IcuCredential | null,
): CredencialPorAtleta {
  return async (athleteId) => {
    const t = await tokenSinSesion(supabase, funcion, secreto, athleteId);
    if (t.estado === "error") console.error(`[icu.token] ${funcion}`, athleteId, t.mensaje);
    if (t.estado === "sin_migracion") console.warn(`[icu.token] falta ${funcion} (migración 20261222100000): se usa la clave del entrenador`);
    return credencialDelAtleta(t, respaldo);
  };
}
