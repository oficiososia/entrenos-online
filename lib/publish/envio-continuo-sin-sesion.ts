import "server-only";

/**
 * envio-continuo-sin-sesion.ts — los puertos del cron del reloj
 * (`pasadaDelReloj`, `envio-continuo.ts`) sin sesión: la cola por las RPC con
 * secreto de `supabase/migrations/20261220170000_reloj_envio_continuo.sql`
 * (`reloj_cron_por_enviar`, `reloj_cron_enviados`) y la publicación con el
 * token de cada atleta (`publishWeekToIcu`, idempotente; `reloj_cron_token`,
 * migración 20261222100000). Como la traída de
 * intervals.icu: sin la clave de servicio.
 *
 * FAIL-SOFT: sin la migración (la función no existe: 42883/PGRST202) la
 * pasada no hace nada y lo dice (`sinMigracion`).
 *
 * Lo llama `app/api/cron/reloj/route.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { IcuCredential } from "@/lib/intervals/auth";
import type { CredencialPorAtleta } from "@/lib/intervals/token-sin-sesion";
import { publishWeekToIcu } from "@/lib/publish/icu-client";
import type { Preparado, PuertosDelCron } from "@/lib/publish/envio-continuo";

type ConRpc = Pick<SupabaseClient, "rpc">;

/** «La función no existe»: la migración aún no está aplicada. */
export function faltaLaMigracion(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === "42883" || error?.code === "PGRST202";
}

export class SinMigracionDelReloj extends Error {
  constructor() {
    super("Falta la migración del reloj (20261220170000_reloj_envio_continuo.sql).");
    this.name = "SinMigracionDelReloj";
  }
}

export function puertosDelCron(input: {
  supabase: ConRpc;
  secreto: string;
  /** La clave del entrenador: solo de respaldo mientras falte la migración del token. */
  credential: IcuCredential | null;
  /**
   * El token de cada atleta (`resolvedorSinSesion(…, "reloj_cron_token", …)`).
   * Con él, lo que mandó «Enviar ahora» con el token se ACTUALIZA en vez de
   * duplicarse: su upsert solo reconoce lo creado por la misma app.
   */
  credencialDe?: CredencialPorAtleta;
}): PuertosDelCron {
  const { supabase, secreto, credencialDe } = input;
  return {
    async porEnviar(hoy, limite) {
      const { data, error } = await supabase.rpc("reloj_cron_por_enviar" as never, {
        p_secret: secreto,
        p_hoy: hoy,
        p_limite: limite,
      } as never);
      if (error) {
        if (faltaLaMigracion(error)) throw new SinMigracionDelReloj();
        return { ok: false, message: error.message };
      }
      return { ok: true, filas: (data ?? []) as unknown as Preparado[] };
    },
    async publicar(icuAthleteId, events, athleteId) {
      const credential = credencialDe && athleteId ? await credencialDe(athleteId) : credencialDe ? null : input.credential;
      if (!credential) return { ok: false, message: "sin_token: el atleta no ha conectado su intervals.icu con Nexo" };
      const r = await publishWeekToIcu({ athleteId: icuAthleteId, events, credential });
      return r.ok ? { ok: true } : { ok: false, message: r.message };
    },
    async apuntarEnviados(periodizationId, externalIds, preparadoHasta) {
      const { error } = await supabase.rpc("reloj_cron_enviados" as never, {
        p_secret: secreto,
        p_periodization_id: periodizationId,
        p_external_ids: externalIds,
        p_preparado_hasta: preparadoHasta,
      } as never);
      // Sin apuntar, la siguiente pasada lo vuelve a mandar: idempotente, no se duplica.
      if (error) console.error("[cron.reloj] apuntar enviados", periodizationId, error.message);
    },
  };
}
