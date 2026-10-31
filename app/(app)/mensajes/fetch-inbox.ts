import "server-only";

/**
 * fetch-inbox.ts — composición de la BANDEJA del coach.
 *
 * Separado de `page.tsx` y de `actions.ts` porque lo usan LOS DOS: la carga
 * inicial (server component) y el refresco tras un evento de tiempo real
 * (server action). Un solo sitio donde se decide qué es la bandeja.
 *
 * Son tres lecturas y ninguna depende de otra, así que van en paralelo:
 *   1. el ROSTER — quién existe (manda sobre quién aparece),
 *   2. el RESUMEN del canal — quién ha hablado, cuándo y cuánto queda sin leer,
 *   3. qué atletas tienen CUENTA — para no fingir que un mensaje se entregó.
 *
 * El cruce es puro (`buildInbox`) y está testeado aparte.
 */

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchCoachAthleteOptions } from "@/lib/athletes/roster-queries";
import {
  fetchAthletesWithAccount,
  fetchInboxSummary,
} from "@/lib/messages/queries";
import { buildInbox, type InboxEntry } from "@/lib/messages/types";

export interface InboxResult {
  entries: InboxEntry[];
  /**
   * `true` = `fetchInboxSummary` falló por un motivo REAL (no "RPC/tabla
   * aún no desplegada") — ver `InboxSummaryResult` en lib/messages/queries.ts.
   * El roster SIGUE viniendo de una lectura aparte (`fetchCoachAthleteOptions`)
   * y se pinta igual: lo que puede faltar es "quién ha hablado y cuánto queda
   * sin leer", no la lista de atletas.
   */
  summaryReadError: boolean;
}

export async function fetchInbox(): Promise<InboxResult> {
  const user = await requireCoach();
  const supabase = await createClient();

  // El roster va primero y solo: `fetchAthletesWithAccount` necesita sus ids.
  // El resumen NO depende de él, así que se lanza en paralelo con la segunda.
  const rosterPromise = fetchCoachAthleteOptions(supabase, user.id);
  const summaryPromise = fetchInboxSummary(supabase);

  const roster = await rosterPromise;
  const [summary, withAccount] = await Promise.all([
    summaryPromise,
    fetchAthletesWithAccount(
      supabase,
      roster.map((a) => a.id),
    ),
  ]);

  const entries = buildInbox(
    summary.rows,
    roster.map((a) => ({
      id: a.id,
      name: a.name,
      hasAccount: withAccount.has(a.id),
    })),
  );
  return { entries, summaryReadError: summary.readError };
}
