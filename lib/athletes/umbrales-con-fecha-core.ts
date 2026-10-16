/**
 * «VIGENTE DESDE» un día pasado: mueve el valor recién guardado de unas
 * columnas de `athlete_physiology` a todas las fotos del historial desde ese
 * día (`athlete_physiology_fechar`, migración 20261016150000). La foto de hoy
 * ya la hizo el disparador al guardar; esto solo la adelanta, y solo en esas
 * columnas. Después, el recálculo del TSS (`recalcularTssDelAtleta`) pone cada
 * actividad con los umbrales de su día.
 *
 * Sin la migración (la función no existe) no hace nada y no es un fallo: sin
 * historial, el TSS usa el umbral actual para todo, como siempre.
 *
 * Recibe el cliente. Lo llaman `upsertAthleteThreshold` y
 * `discardThresholdProposal` (`app/(app)/athletes/actions.ts`) y `guardarFc`
 * (`guardar-fc-core.ts`).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { esFaltaDeEsquema } from "@/lib/actividades/leer";
import { hayQueFechar, hoyUtc, type ColumnaDelTss } from "./umbrales-con-fecha";

export type ResultadoFechar =
  /** `aplicado: false` = no hacía falta (hoy) o no hay historial (sin migración). */
  | { ok: true; aplicado: boolean }
  | { ok: false; error: string };

export async function fecharUmbral(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  desde: string | null | undefined,
  columnas: readonly ColumnaDelTss[],
): Promise<ResultadoFechar> {
  if (!hayQueFechar(desde, hoyUtc()) || columnas.length === 0) {
    return { ok: true, aplicado: false };
  }
  const { error } = await supabase.rpc("athlete_physiology_fechar", {
    p_athlete_id: athleteId,
    p_desde: desde,
    p_columnas: [...columnas],
  });
  if (error) {
    // PGRST202: la función no existe (migración sin aplicar).
    if (error.code === "PGRST202" || esFaltaDeEsquema(error)) {
      return { ok: true, aplicado: false };
    }
    console.error("[fecharUmbral]", error);
    return { ok: false, error: error.message };
  }
  return { ok: true, aplicado: true };
}
