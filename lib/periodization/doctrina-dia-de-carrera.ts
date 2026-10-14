/**
 * doctrina-dia-de-carrera.ts — PARÁMETROS DE DOCTRINA de la reserva del día de
 * carrera y del blindaje de su víspera (J1, veredicto del juez P0-1:
 * docs/specs/nucleo-rediseno/veredicto-juez.md).
 *
 * ── QUÉ ARREGLA ─────────────────────────────────────────────────────────────
 * En 9 de los 12 planes con evento de la batería v2 el motor escribía un
 * entreno ENCIMA del día de la carrera (`26x500Z3` el día del 10k) y una
 * paliza la víspera (`194' continuo Z2` antes de un duatlón sprint). La causa:
 * ni el scheduler ni la asignación conocían `athlete_goal_events.event_date`.
 *
 * ── LA REGLA (innegociable del juez) ────────────────────────────────────────
 *   · El día del evento OBJETIVO del plan queda RESERVADO: la carrera ES la
 *     sesión. Ese día no entra nunca como hueco asignable — ni endurance ni
 *     fuerza (`reserva-dia-de-carrera.ts` lo quita de los días de la semana
 *     ANTES de que el scheduler los vea).
 *   · La víspera (D−1) del evento OBJETIVO se BLINDA: nada duro (Z3+) ni
 *     largo. Solo cabe UNA activación corta en Z1/Z2 con tope de minutos — o
 *     nada, si no hay pieza suave que quepa.
 *   · Los demás eventos del atleta (B/C intermedios) dentro de la ventana del
 *     plan también reservan su día (la carrera sustituye al entreno), pero su
 *     víspera NO se bloquea: un B se corre a menudo como entreno. Se AVISA
 *     (`vispera_evento_intermedio`, plan-warnings.ts) en vez de vetar.
 *
 * ── LOS PARÁMETROS SON DE DOCTRINA, NO CONSTANTES ───────────────────────────
 * Mismo patrón que `doctrina-horizonte.ts`: valores del entrenador con origen
 * visible, nunca recalibrados sin él. Los de abajo son la PROPUESTA inicial
 * (2026-08-21, derivada del propio veredicto: «soltar 20-30' con 3-4
 * aceleraciones, o descanso») — **a calibrar por el coach**.
 */

import { zoneNumber } from "@/lib/zones";

/**
 * PARÁMETRO DE DOCTRINA · zona MÁXIMA de la activación de la víspera del
 * evento objetivo. **Valor inicial 2 (= Z1/Z2), del veredicto del juez
 * («soltar», nunca calidad); a recalibrar solo por el coach.** Todo lo que
 * apunte por encima (Z3+) no puede caer en el día blindado.
 */
export const VISPERA_ZONA_MAX = 2;

/**
 * PARÁMETRO DE DOCTRINA · sesiones MÁXIMAS en el día blindado. **Valor inicial
 * 1: la víspera es UNA activación o descanso — nunca un doble.**
 */
export const VISPERA_MAX_SESIONES = 1;

/**
 * PARÁMETRO DE DOCTRINA · tope de MINUTOS de la activación de la víspera.
 * **Valor inicial 30 (banda propuesta 20-30'; se elige el techo para no
 * amputar de más una pieza de catálogo) — a calibrar por el coach.** Se
 * escribe como `planned_duration_s` de la sesión que caiga en el día blindado,
 * recortando el default del catálogo.
 */
export const VISPERA_ACTIVACION_TOPE_MIN = 30;

/**
 * PARÁMETRO DE DOCTRINA · ¿los eventos NO objetivo (B/C intermedios) dentro de
 * la ventana del plan reservan su día? **Valor inicial true: el atleta está
 * corriendo, no puede además entrenar.** Con false, solo el evento objetivo
 * reserva.
 */
export const RESERVAR_DIA_EVENTOS_INTERMEDIOS = true;

/**
 * PARÁMETRO DE DOCTRINA · ¿se blinda también la víspera de los eventos B/C?
 * **Valor inicial false (decisión del juez: el blindaje duro es SOLO del
 * evento objetivo; para B/C, aviso en vez de bloqueo — un B se corre a menudo
 * como entreno).** Con true, sus vísperas se blindan igual que la del objetivo.
 */
export const BLINDAR_VISPERA_EVENTOS_INTERMEDIOS = false;

/**
 * PARÁMETRO DEL ENTRENADOR · zona MÁXIMA en los días de TRANSICIÓN de una
 * carrera cuyo `tipo_transicion` es «volumen_e_intensidad». **Valor 2, sus
 * palabras del 14-oct-2026: «baja volumen e intensidad (nada por encima de
 * Z2)».** La decisión de QUÉ carreras lo llevan es suya, carrera a carrera
 * (y por participante), en el Calendario de carreras; el defecto (null) es
 * «solo volumen» y entonces nada de esto aplica
 * (lib/carreras/ventana-de-carrera.ts).
 *
 * A diferencia de la víspera, el día de transición suave NO limita el número
 * de sesiones ni veta la larga: solo la intensidad. El volumen ya lo baja el
 * recorte de horas de la semana (`efectoDeCarrerasEnLaSemana`).
 */
export const TRANSICION_ZONA_MAX = 2;

/**
 * ¿Esta sesión puede caer en un día de TRANSICIÓN SUAVE? Solo si su zona no
 * pasa de `TRANSICION_ZONA_MAX`. Una zona ilegible (null, "-" de la fuerza…)
 * NO cabe — ante la duda, fuera (mismo criterio conservador que la víspera).
 */
export function cabeEnDiaDeTransicionSuave(zone: string | null | undefined): boolean {
  const n = zoneNumber(zone);
  return n != null && n <= TRANSICION_ZONA_MAX;
}

/**
 * ¿Esta sesión puede caer en un día BLINDADO (la víspera del evento objetivo)?
 * Solo la activación: suave (≤ `VISPERA_ZONA_MAX`) y NO larga. Una zona
 * ilegible (null, "-" de la fuerza…) NO es activación — ante la duda, fuera
 * del día blindado (conservador: el coste de equivocarse es la carrera).
 */
export function esActivacionDeVispera(
  zone: string | null | undefined,
  isLong: boolean,
): boolean {
  if (isLong) return false;
  const n = zoneNumber(zone);
  return n != null && n <= VISPERA_ZONA_MAX;
}
