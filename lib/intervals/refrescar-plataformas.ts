import "server-only";

/**
 * refrescar-plataformas.ts — vuelve a preguntarle a intervals.icu qué tiene
 * enlazado UN atleta (`GET /athlete/{id}/connections`), lo guarda en
 * `intervals_icu_connections.platforms` y contesta si el entreno le llega al
 * reloj (`relojDelAtleta`).
 *
 * Por qué existe (24-oct): un atleta hizo los tres pasos del asistente pero en
 * intervals.icu enlazó Garmin solo para ACTIVIDADES (`garmin_health`) y no
 * marcó «Upload planned workouts» (`garmin_training`). «Mandar a mi reloj»
 * publicaba en su calendario y al Garmin no llegaba nada, y nadie lo veía: la
 * foto de plataformas solo se refrescaba cuando el entrenador pulsaba
 * «Comprobar» en su ficha. Ahora se refresca también cuando el ATLETA lo pide
 * desde su app, con la misma credencial con que se le publica.
 *
 * Lo llaman `lib/publish/mandar-a-mi-reloj.ts` (después de mandar) y la ruta
 * `app/api/atleta/conexiones/route.ts` (el «Ya lo he activado» del asistente
 * de la app del atleta). Siempre con el cliente del JWT del atleta: la RLS y
 * las RPCs (`icu_can_manage_athlete`) solo le dejan tocar lo suyo.
 *
 * Gasta UNA petición de su cuota; por eso nunca se llama al pintar nada.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { fetchIcuConnections } from "@/lib/intervals/connections";
import { resolveIcuCredential } from "@/lib/intervals/credentials";
import { fetchIcuLinkStatus, saveIcuPlatforms } from "@/lib/intervals/queries";
import { relojDelAtleta, type RelojDelAtleta } from "@/lib/intervals/platforms";
import { resultadoDeFalloIcu } from "@/lib/publish/mandar-a-mi-reloj-reglas";

export type RefrescoPlataformas =
  | { ok: true; reloj: RelojDelAtleta; checkedAt: string }
  | { ok: false; resultado: "sin-icu" | "no-aceptado" | "limitado" | "error"; reintentarEnS?: number };

export interface DependenciasRefresco {
  estadoDelEnlace?: typeof fetchIcuLinkStatus;
  credencial?: typeof resolveIcuCredential;
  leerConexiones?: typeof fetchIcuConnections;
  guardar?: typeof saveIcuPlatforms;
}

export async function refrescarPlataformas(
  supabase: SupabaseClient,
  athleteId: string,
  deps: DependenciasRefresco = {},
): Promise<RefrescoPlataformas> {
  const {
    estadoDelEnlace = fetchIcuLinkStatus,
    credencial = resolveIcuCredential,
    leerConexiones = fetchIcuConnections,
    guardar = saveIcuPlatforms,
  } = deps;

  const enlace = await estadoDelEnlace(athleteId, supabase);
  if (enlace.readError) return { ok: false, resultado: "error" };
  if (!enlace.icuAthleteId) return { ok: false, resultado: "sin-icu" };

  const { credential, source } = await credencial(athleteId, supabase);
  if (!credential || source === "none") return { ok: false, resultado: "sin-icu" };

  const r = await leerConexiones({ icuAthleteId: enlace.icuAthleteId, credential });
  if (!r.ok) {
    console.error("[refrescar-plataformas] leyendo", r.reason, r.status ?? "");
    const fallo = resultadoDeFalloIcu(
      {
        reason: r.reason === "rate-limited" ? "rate-limited" : "http-error",
        status: r.status,
        retryAfterSeconds: r.retryAfterSeconds,
      },
      source,
    );
    const resultado = fallo.resultado === "sin-icu" || fallo.resultado === "no-aceptado" || fallo.resultado === "limitado" ? fallo.resultado : "error";
    return { ok: false, resultado, ...(fallo.reintentarEnS ? { reintentarEnS: fallo.reintentarEnS } : {}) };
  }

  // Si no se puede guardar, la respuesta sigue siendo verdad: se contesta igual.
  const guardado = await guardar(athleteId, r.data.flags, supabase);
  if (!guardado.ok) console.error("[refrescar-plataformas] guardando");

  return { ok: true, reloj: relojDelAtleta(r.data.flags), checkedAt: r.data.checkedAt };
}
