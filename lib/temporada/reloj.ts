/**
 * reloj.ts — EL ENVÍO CONTINUO AL RELOJ, la parte pura (fase 9, decisión 20 de
 * docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md). Sin red, sin BD, sin
 * reloj propio: `hoy` se inyecta.
 *
 *  · Qué semanas entran en el horizonte del reloj: las MISMAS que el horizonte
 *    de materialización (`estaDentroDelHorizonte`: la semana en curso y las
 *    N−1 siguientes). Un reloj que pidiera semanas que el calendario aún no
 *    tiene escritas mandaría vacío; uno más corto dejaría escrito sin mandar.
 *  · Qué queda por mandar: lo nuestro que en intervals.icu falta («pendiente»)
 *    o ya no es lo que hay allí («cambiada»), con la comparación de siempre
 *    (`lib/publish/estado-en-icu.ts`). Nunca nada de antes de hoy.
 *  · La frase de la cabecera: «En el reloj hasta el 3 ene», «Sin enviar»,
 *    «Nada que enviar» o «Sin intervals.icu conectado».
 *
 * Lo llaman `lib/publish/envio-continuo.ts` (al abrir la Temporada y el cron
 * `app/api/cron/reloj/route.ts`), `app/(app)/temporada/reloj-actions.ts` y
 * `components/temporada/estado-del-reloj.tsx`.
 */

import { HORIZONTE_SEMANAS_POR_DEFECTO } from "@/lib/periodization/doctrina-horizonte";
import { estaDentroDelHorizonte } from "@/lib/periodization/horizonte-materializacion";
import { estadosDeLaSemana, type EventoDeIcu } from "@/lib/publish/estado-en-icu";
import type { IcuEvent } from "@/lib/publish/icu-payload";
import { getISOWeekStart, formatDate, parseDate, shiftIso } from "@/lib/periodization/utils";

/** Límites del ajuste «Semanas por delante» (los del CHECK de `periodizations.horizonte_semanas`). */
export const SEMANAS_MIN = 1;
export const SEMANAS_MAX = 8;

/** `periodizations.horizonte_semanas` → semanas efectivas. null, basura o fuera de 1–8 = 2. */
export function semanasPorDelante(v: number | null | undefined): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < SEMANAS_MIN || v > SEMANAS_MAX) {
    return HORIZONTE_SEMANAS_POR_DEFECTO;
  }
  return v;
}

/** Lo que pide el ajuste de la pantalla: un entero 1–8 o nada. */
export function semanasValidas(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= SEMANAS_MIN && v <= SEMANAS_MAX;
}

/** Los días que cubre el reloj: de hoy al domingo de la última semana del horizonte (ambos incluidos). */
export interface VentanaDelReloj {
  desde: string;
  hasta: string;
}

/** Hoy → domingo de la semana `semanas − 1` (la en curso cuenta como la primera). */
export function ventanaDelReloj(hoy: string, semanas: number): VentanaDelReloj {
  const lunes = formatDate(getISOWeekStart(parseDate(hoy)));
  return { desde: hoy, hasta: shiftIso(lunes, 7 * semanasPorDelante(semanas) - 1) };
}

/** Las semanas del plan que entran en el horizonte del reloj, en su orden. */
export function semanasDelReloj<S extends { week_start: string }>(
  semanas: readonly S[],
  hoy: string,
  n: number,
): S[] {
  const N = semanasPorDelante(n);
  return semanas.filter((s) => estaDentroDelHorizonte(s.week_start, N, hoy));
}

/** El día (`YYYY-MM-DD`) de un evento nuestro. */
export function diaDelEvento(e: Pick<IcuEvent, "start_date_local">): string {
  return e.start_date_local.slice(0, 10);
}

/** Solo lo que cae dentro de la ventana: nada de antes de hoy, nada más allá del horizonte. */
export function eventosEnLaVentana<E extends Pick<IcuEvent, "start_date_local">>(
  eventos: readonly E[],
  v: VentanaDelReloj,
): E[] {
  return eventos.filter((e) => {
    const d = diaDelEvento(e);
    return d >= v.desde && d <= v.hasta;
  });
}

/** Lo nuestro que falta allí o ha cambiado: lo que hay que mandar. Las de `error` (el reloj las rechazó) no se reintentan solas. */
export function porEnviar(nuestros: readonly IcuEvent[], suyos: readonly EventoDeIcu[]): IcuEvent[] {
  const estados = estadosDeLaSemana(nuestros, suyos);
  return nuestros.filter((n) => {
    const e = estados.get(n.external_id)?.estado;
    return e === "pendiente" || e === "cambiada";
  });
}

/** Lo que dice la cabecera, antes de ponerlo en palabras. */
export type EstadoDelReloj =
  | { tipo: "sin_conexion" }
  | { tipo: "nada" }
  | { tipo: "sin_enviar" }
  | { tipo: "hasta"; fecha: string };

/**
 * Hasta qué día está todo en el reloj, sin huecos desde hoy. Lo que haya
 * mandado más allá de la primera sesión que falta no cuenta: el atleta no
 * tiene «hasta el 3 ene» si le falta la del martes.
 *
 * @param nuestros  Los eventos de la ventana (ya filtrados).
 * @param faltan    Los `external_id` que faltan o cambiaron (y los que no se pudieron componer).
 */
export function estadoDelReloj(
  nuestros: readonly Pick<IcuEvent, "external_id" | "start_date_local">[],
  faltan: ReadonlySet<string>,
  v: VentanaDelReloj,
): EstadoDelReloj {
  if (nuestros.length === 0) return { tipo: "nada" };
  const primeraQueFalta = nuestros
    .filter((e) => faltan.has(e.external_id))
    .map(diaDelEvento)
    .sort()[0];
  if (!primeraQueFalta) return { tipo: "hasta", fecha: v.hasta };
  if (primeraQueFalta <= v.desde) return { tipo: "sin_enviar" };
  return { tipo: "hasta", fecha: shiftIso(primeraQueFalta, -1) };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «3 ene». */
export function diaCorto(iso: string): string {
  const [, m, d] = iso.split("-").map((n) => Number.parseInt(n, 10));
  return `${d} ${MESES[m - 1]}`;
}

/** La frase de la cabecera. */
export function fraseDelReloj(e: EstadoDelReloj): string {
  switch (e.tipo) {
    case "sin_conexion":
      return "Sin intervals.icu conectado";
    case "nada":
      return "Nada que enviar";
    case "sin_enviar":
      return "Sin enviar";
    case "hasta":
      return `En el reloj hasta el ${diaCorto(e.fecha)}`;
  }
}
