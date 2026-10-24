/**
 * Recalcula el TSS de TODAS las actividades de un atleta tras cambiar uno de
 * sus umbrales (FTP, ritmo, CSS o FC umbral) y cuenta lo que pasó
 * (`TssRecalculo`, que el aviso de la ficha traduce con `mensajeUmbralGuardado`).
 *
 * Cada actividad con los umbrales de SU día (el historial de fotos,
 * `getUmbralesPorFecha` en `lib/actividades/metrics-sql.ts`): lo hecho antes del
 * cambio sale igual que antes.
 *
 * Un recálculo fallido NO tumba el guardado: el umbral ya está bien; se dice
 * («fallido») para que el entrenador pulse «Recalcular TSS». Todas las
 * fuentes y sin `soloFuente`: cambia el umbral, cambia la carga de todo.
 *
 * Lo llaman `upsertAthleteThreshold` y `discardThresholdProposal`
 * (`app/(app)/athletes/actions.ts`) y el guardado de la FC (`guardar-fc-core.ts`).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { backfillTssForAthlete } from "@/lib/actividades/metrics-backfill";
import type { TssRecalculo } from "./threshold-sync";

export async function recalcularTssDelAtleta(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  /** Quién lo pide, para el log (`"upsertAthleteThreshold"`). */
  quien: string,
): Promise<TssRecalculo> {
  try {
    const r = await backfillTssForAthlete(supabase, athleteId, { forceAll: true });
    return { estado: "recalculado", actualizadas: r.updated, sinBase: r.unscored, bloqueadas: r.blocked };
  } catch (e) {
    console.error(`[${quien}:tss]`, e);
    return { estado: "fallido", motivo: e instanceof Error ? e.message : "error desconocido" };
  }
}
