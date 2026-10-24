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
 * Ahora sale de la serie de `getAthletePmcCompleto` (`lib/actividades/metrics-sql.ts`,
 * el mismo fichero en las dos apps; la misma que da `getCtlDeHoy`) y pasa por
 * la compuerta de siempre, `resolveStartCtl`, CON su respaldo (días con carga).
 *
 * TRES estados, nunca dos (`FormaDeHoy`): `ok` (hay ancla), `desconocido`
 * (sin datos, o un hilo de una sesión: la compuerta no la acepta) y `error`
 * (la lectura de la carga FALLÓ). Antes los dos últimos eran el mismo `null`
 * y una caída de la consulta se pintaba como «CTL de partida desconocido».
 *
 * `formaDeHoyDeLaSerie` es la parte PURA, para quien ya tiene la serie (el
 * roster la tiene de su lote; el análisis la calcula una vez por página): no
 * se vuelve a leer ni a calcular el PMC.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { ctlDeHoyDeLaSerie, type AnclaDeForma, type PmcPoint } from "@/lib/actividades/metrics";
import { getAthletePmcCompleto } from "@/lib/actividades/metrics-sql";
import { resolveStartCtl, type StartCtlUnknownReason } from "./coach-metrics";

// Se acepta el cliente sin tipar de los motores (`SupabaseLike`).
type ClienteDelMotor = SupabaseClient<Database> | { from: (t: string) => unknown };

/** El ancla de la forma de un atleta hoy, con el fallo dicho. */
export type FormaDeHoy =
  | { estado: "ok"; ancla: AnclaDeForma }
  /** No hay ancla: la compuerta (`resolveStartCtl`) no acepta lo que hay. */
  | { estado: "desconocido"; razon: StartCtlUnknownReason }
  /** La lectura de la carga falló: NO es «sin datos». */
  | { estado: "error"; mensaje: string };

/** Lo que `formaDeHoyDeLaSerie` necesita de un PMC: su serie global (`PmcCompleto` vale). */
export interface SerieGlobal {
  global: ReadonlyArray<PmcPoint>;
}

const MENSAJE_SIN_CARGA = "No se pudo leer la carga del atleta.";

/**
 * EL ANCLA a partir de una serie ya calculada. `pmc = null` es una lectura
 * fallida (`getAthletePmcCompleto` → null): `error`. Con `pasadoDesde`, la
 * serie real de antes desde ese día (lo que un plan empezado pinta en sus
 * semanas pasadas). PURA.
 */
export function formaDeHoyDeLaSerie(
  pmc: SerieGlobal | null,
  opts: { pasadoDesde?: string | null } = {},
): FormaDeHoy {
  if (!pmc) return { estado: "error", mensaje: MENSAJE_SIN_CARGA };
  const hoy = ctlDeHoyDeLaSerie(pmc.global);
  if (!hoy) return { estado: "desconocido", razon: "sin_dato" };
  const ancla = resolveStartCtl(hoy.ctl, { diasConCarga: hoy.diasConCarga });
  if (!ancla.known) return { estado: "desconocido", razon: ancla.reason };
  const desde = opts.pasadoDesde ?? null;
  return {
    estado: "ok",
    ancla: {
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
    },
  };
}

/**
 * EL ANCLA DE LA FORMA PREVISTA de un atleta, hoy: el último punto de su serie
 * real (CTL y ATL del MISMO día) tras la compuerta. Con `opts.pmc` no lee nada
 * (`null` ahí = la lectura ya falló). Nunca lanza: una excepción es `error`.
 *
 * Es lo que leen la Foto, el mapa de temporada (el del atleta y el del grupo),
 * las señales de riesgo y el análisis para `formaPrevista` (lib/actividades/metrics.ts).
 */
export async function formaDeHoy(
  supabase: ClienteDelMotor,
  athleteId: string,
  opts: { pasadoDesde?: string | null; pmc?: SerieGlobal | null } = {},
): Promise<FormaDeHoy> {
  try {
    const pmc =
      opts.pmc !== undefined ? opts.pmc : await getAthletePmcCompleto(supabase as SupabaseClient<Database>, athleteId);
    const forma = formaDeHoyDeLaSerie(pmc, opts);
    if (forma.estado === "error") console.error(`[formaDeHoy] atleta ${athleteId}: ${forma.mensaje}`);
    return forma;
  } catch (e) {
    console.error(`[formaDeHoy] atleta ${athleteId}`, e);
    return { estado: "error", mensaje: e instanceof Error ? e.message : MENSAJE_SIN_CARGA };
  }
}

/** El ancla si la hay; `null` si no (desconocida o lectura fallida). */
export function anclaDe(forma: FormaDeHoy): AnclaDeForma | null {
  return forma.estado === "ok" ? forma.ancla : null;
}

/**
 * El CTL de partida para un atleta, hoy: el CTL del ancla de `formaDeHoy`
 * (la misma compuerta). `null` = no hay ancla (se avisa como «CTL de partida
 * desconocido»). Nunca lanza. Quien tenga que distinguir una lectura fallida
 * de un CTL desconocido usa `formaDeHoy`.
 */
export async function ctlAnclaDeHoy(supabase: ClienteDelMotor, athleteId: string): Promise<number | null> {
  return anclaDe(await formaDeHoy(supabase, athleteId))?.ctl ?? null;
}
