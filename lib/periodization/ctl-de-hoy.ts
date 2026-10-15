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
 * Ahora sale de la serie de `getAthletePmcCompleto` (`lib/strava/metrics-sql.ts`,
 * el mismo fichero en las dos apps; la misma que da `getCtlDeHoy`) y pasa por
 * la misma compuerta de siempre,
 * `resolveStartCtl`, CON su respaldo (días con carga): devuelve el CTL si
 * sostiene una proyección y `null` si no —sin datos, un hilo de una sesión, o
 * la lectura falló—, que es exactamente la invariante que tenía la columna
 * («o NULL, o un ancla respaldada»). Por eso los consumidores no cambian.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { ctlDeHoyDeLaSerie, type AnclaDeForma } from "@/lib/strava/metrics";
import { getAthletePmcCompleto } from "@/lib/strava/metrics-sql";
import { resolveStartCtl } from "./coach-metrics";

// Se acepta el cliente sin tipar de los motores (`SupabaseLike`).
type ClienteDelMotor = SupabaseClient<Database> | { from: (t: string) => unknown };

/**
 * EL ANCLA DE LA FORMA PREVISTA de un atleta, hoy: el último punto de su serie
 * real (CTL y ATL del MISMO día, `ctlDeHoyDeLaSerie`) y, si se pide
 * (`opts.pasadoDesde`), la serie real de antes desde ese día: lo que un plan
 * ya empezado pinta en sus semanas pasadas. Pasa por la compuerta de siempre
 * (`resolveStartCtl` con su respaldo): `null` = no hay ancla —sin datos, un
 * hilo de una sesión, o la lectura falló—. Nunca lanza.
 *
 * Es lo que leen la Foto, el mapa de temporada y las señales de riesgo para
 * `formaPrevista` (lib/strava/metrics.ts).
 */
export async function formaDeHoy(
  supabase: ClienteDelMotor,
  athleteId: string,
  opts: { pasadoDesde?: string | null } = {},
): Promise<AnclaDeForma | null> {
  try {
    const pmc = await getAthletePmcCompleto(supabase as SupabaseClient<Database>, athleteId);
    if (!pmc) return null;
    const hoy = ctlDeHoyDeLaSerie(pmc.global);
    if (!hoy) return null;
    const ancla = resolveStartCtl(hoy.ctl, { diasConCarga: hoy.diasConCarga });
    if (!ancla.known) return null;
    const desde = opts.pasadoDesde ?? null;
    return {
      fecha: hoy.fecha,
      ctl: hoy.ctl,
      atl: hoy.atl,
      ...(desde != null
        ? {
            pasado: pmc.global
              .filter((p) => p.date >= desde && p.date < hoy.fecha)
              .map((p) => ({ fecha: p.date, ctl: p.ctl, atl: p.atl })),
          }
        : {}),
    };
  } catch (e) {
    console.error(`[formaDeHoy] atleta ${athleteId}`, e);
    return null;
  }
}

/**
 * El CTL de partida para un atleta, hoy: el CTL del ancla de `formaDeHoy`
 * (la misma compuerta). `null` = no hay ancla (se avisa como «CTL de partida
 * desconocido»). Nunca lanza.
 */
export async function ctlAnclaDeHoy(supabase: ClienteDelMotor, athleteId: string): Promise<number | null> {
  return (await formaDeHoy(supabase, athleteId))?.ctl ?? null;
}
