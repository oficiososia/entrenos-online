import "server-only";

/**
 * Estado del enlace del atleta con intervals.icu, leído de NUESTRA base de
 * datos (no de su API).
 *
 * La separación importa: pintar la ficha del atleta no puede depender de una
 * llamada a un servicio de terceros. Lo que se enseña es la última foto que
 * guardamos, con su fecha; refrescarla es una acción explícita del entrenador.
 * Así la ficha carga igual de rápido esté intervals.icu arriba o abajo, y no
 * gastamos peticiones de su cuota (100 por usuario y día en OAuth) en cada
 * visita a una pantalla.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import {
  flagsFromStored,
  resumirCadena,
  type EstadoCadena,
  type IcuPlatformFlags,
} from "@/lib/intervals/platforms";

export interface IcuLinkStatus {
  /** Id en intervals.icu (de la ficha). `null` = no está enlazado. */
  icuAthleteId: string | null;
  /** ¿Nos ha dado permiso por OAuth? Si no, se publica con la clave del coach. */
  hasToken: boolean;
  scope: string | null;
  connectedAt: string | null;
  /** Última foto de sus plataformas. `null` = nunca se ha mirado. */
  flags: IcuPlatformFlags | null;
  estado: EstadoCadena | null;
  platformsCheckedAt: string | null;
  /**
   * `true` cuando la consulta falló de verdad (no cuando no hay datos). Sin
   * esto, un error de base de datos se enseña como "no tiene nada conectado",
   * que es mentira — el fallo que ya se corrigió una vez en este repo.
   */
  readError: boolean;
}

const VACIO: IcuLinkStatus = {
  icuAthleteId: null,
  hasToken: false,
  scope: null,
  connectedAt: null,
  flags: null,
  estado: null,
  platformsCheckedAt: null,
  readError: false,
};

/** Estado completo del enlace de un atleta. Nunca lanza. */
export async function fetchIcuLinkStatus(
  athleteId: string,
  /** Con qué sesión se lee; por defecto la de cookies. «Mandar a mi reloj» pasa la del atleta. */
  cliente?: SupabaseClient,
): Promise<IcuLinkStatus> {
  const supabase = cliente ?? (await createClient());

  const [athleteResult, statusResult] = await Promise.all([
    supabase
      .from("athletes")
      .select("intervals_icu_athlete_id")
      .eq("id", athleteId)
      .maybeSingle(),
    supabase.rpc("icu_status", { p_athlete_id: athleteId }),
  ]);

  if (athleteResult.error) {
    console.error("[fetchIcuLinkStatus] athletes", athleteResult.error);
    return { ...VACIO, readError: true };
  }

  const icuAthleteId =
    athleteResult.data?.intervals_icu_athlete_id?.trim() || null;

  if (statusResult.error) {
    console.error("[fetchIcuLinkStatus] icu_status", statusResult.error);
    // El id sí lo sabemos: se enseña lo que hay y se avisa del fallo.
    return { ...VACIO, icuAthleteId, readError: true };
  }

  const row = Array.isArray(statusResult.data) ? statusResult.data[0] : null;
  if (!row) return { ...VACIO, icuAthleteId };

  // Ojo: lo guardado ya viene normalizado (`coros`, no `coros_connected`), así
  // que aquí NO vale el parser de su API. Ver `flagsFromStored`.
  const flags = row.platforms ? flagsFromStored(row.platforms) : null;

  return {
    icuAthleteId,
    hasToken: row.has_token === true,
    scope: row.scope ?? null,
    connectedAt: row.connected_at ?? null,
    flags,
    estado: flags ? resumirCadena(flags) : null,
    platformsCheckedAt: row.platforms_checked_at ?? null,
    readError: false,
  };
}

/** Guarda la foto de plataformas recién leída de su API. */
export async function saveIcuPlatforms(
  athleteId: string,
  flags: IcuPlatformFlags,
  /** Con qué sesión se guarda; por defecto la de cookies. La app del atleta pasa la suya (`refrescar-plataformas.ts`). */
  cliente?: SupabaseClient,
): Promise<{ ok: boolean; message?: string }> {
  const supabase = cliente ?? (await createClient());
  const { error } = await supabase.rpc("icu_save_platforms", {
    p_athlete_id: athleteId,
    p_platforms: flags as unknown as Record<string, boolean>,
  });
  if (error) {
    console.error("[saveIcuPlatforms]", error);
    return { ok: false, message: "No se pudo guardar el estado de las conexiones." };
  }
  return { ok: true };
}

/** Borra el permiso OAuth. El id de la ficha se queda: publicar con la clave del coach sigue valiendo. */
export async function disconnectIcu(
  athleteId: string,
): Promise<{ ok: boolean; message?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("icu_disconnect", { p_athlete_id: athleteId });
  if (error) {
    console.error("[disconnectIcu]", error);
    return { ok: false, message: "No se pudo desconectar." };
  }
  return { ok: true };
}
