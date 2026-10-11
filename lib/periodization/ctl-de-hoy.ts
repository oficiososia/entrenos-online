/**
 * EL CTL DE HOY del motor, calculado al vuelo — lo que antes se leía de
 * `athletes.current_ctl`.
 *
 * Ese número lo escribían `recomputePmc` (cuando alguien pulsaba «Recalcular
 * PMC») y `resolveAthleteCtl` (si estaba vacío). La última escritura fue el
 * 2026-08-29: seis semanas después la Foto, sus avisos, la proyección del ATP,
 * el roster y la IA seguían tratándolo como «el CTL de hoy» (15,8 en f9c8…),
 * mientras la app del atleta calculaba otro al vuelo. Un DERIVADO guardado sin
 * nadie que lo refresque es un dato falso con fecha escondida.
 *
 * Ahora sale de `getCtlDeHoy` (`lib/strava/metrics-sql.ts`, el mismo fichero
 * en las dos apps) y pasa por la misma compuerta de siempre,
 * `resolveStartCtl`, CON su respaldo (días con carga): devuelve el CTL si
 * sostiene una proyección y `null` si no —sin datos, un hilo de una sesión, o
 * la lectura falló—, que es exactamente la invariante que tenía la columna
 * («o NULL, o un ancla respaldada»). Por eso los consumidores no cambian.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { getCtlDeHoy } from "@/lib/strava/metrics-sql";
import { resolveStartCtl } from "./coach-metrics";

/**
 * El ancla de la proyección para un atleta, hoy. `null` = no hay ancla (se
 * avisa como «CTL de partida desconocido»). Nunca lanza: un fallo de lectura
 * queda en el log y es, para el motor, «no lo sé».
 */
export async function ctlAnclaDeHoy(
  // Se acepta el cliente sin tipar de los motores (`SupabaseLike`).
  supabase: SupabaseClient<Database> | { from: (t: string) => unknown },
  athleteId: string,
): Promise<number | null> {
  try {
    const hoy = await getCtlDeHoy(
      supabase as SupabaseClient<Database>,
      athleteId,
    );
    if (!hoy) return null;
    const ancla = resolveStartCtl(hoy.ctl, { diasConCarga: hoy.diasConCarga });
    return ancla.known ? ancla.ctl : null;
  } catch (e) {
    console.error(`[ctlAnclaDeHoy] atleta ${athleteId}`, e);
    return null;
  }
}
