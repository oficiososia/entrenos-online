/**
 * strength-volume.ts — Deterministic gym/fuerza session count per week.
 *
 * Doctrine: la fuerza pesada (>=80% 1RM) mejora la economia de carrera y el
 * rendimiento de resistencia sin acumular masa. Al acercarse a competicion NO
 * se baja la carga, se baja el VOLUMEN/FRECUENCIA (1 sesion pesada/semana
 * mantiene la ganancia). Fuentes: Llanos-Lagos 2024/2025, Vikmoen 2016,
 * Spiering 2021. Ver docs/specs/gym-fuerza/spec.md.
 *
 * La fuerza es TRANSVERSAL (no depende de la metodologia de zonas ni de la
 * distancia del evento). En v1 es un default determinista por meta-fase. No
 * hay dimension de HORAS en v1 (planned_duration_s = null); solo nº de
 * sesiones, que es lo que muestra la fila "GYM Nº ses" de la foto.
 *
 * Pure (no DB, no LLM, deterministic) — unit-tested directly.
 */

import type { MotorPhase } from "./phase-map";

/**
 * Sesiones de fuerza por defecto segun la meta-fase del motor.
 *
 * base     -> 3: Adaptacion Anatomica + Fuerza Maxima (mayor volumen).
 * build    -> 2: Conversion a potencia; mantiene estimulo pero cede tiempo
 *                al bloque de resistencia especifica.
 * peak     -> 1: Mantenimiento (carga alta, volumen minimo; Spiering 2021).
 * race     -> 1: Igual que peak — mantenimiento en semana de competicion.
 * taper    -> 1: Descarga de resistencia, pero la fuerza se mantiene con 1
 *                sesion para no perder ganancia neuro.
 * recovery -> 1: Fase de transicion post-temporada; regeneracion activa.
 *
 * Fallback ante fase desconocida: 1 (conservador).
 */
const GYM_SESSIONS_BY_PHASE: Record<MotorPhase, number> = {
  base:     3,
  build:    2,
  peak:     1,
  race:     1,
  taper:    1,
  recovery: 1,
};

/**
 * Tipos de microciclo que aplican reduccion de -1 sesion de gym.
 *
 * REC / RECU son semanas de descarga clasica (50-40% de carga). AJUSTE es una
 * semana de regulacion (80%). En todas ellas se reduce la frecuencia de gym
 * en 1 sesion para que la fatiga acumulada pueda disiparse sin que la fuerza
 * interfiera con la recuperacion del sistema neuromuscular.
 *
 * CARGA (factor 1.0) e IMPACTO (factor 1.1) no reducen: son semanas de carga
 * normal o elevada donde la sesion de fuerza es parte del estimulo buscado.
 */
const DISCHARGE_MICRO_TYPES = new Set(["REC", "RECU", "AJUSTE"]);

/**
 * Devuelve el numero de sesiones de fuerza por semana dado:
 *   - la meta-fase del motor (base / build / peak / race / taper / recovery)
 *   - el tipo de microciclo (REC / RECU / AJUSTE → -1 sesion; CARGA / IMPACTO
 *     → sin cambio). null/undefined = semana normal (sin modificador).
 *
 * Minimo siempre 0 (nunca devuelve negativo).
 *
 * @example
 * strengthSessionsForPhase("base")           // 3
 * strengthSessionsForPhase("build")          // 2
 * strengthSessionsForPhase("base", "REC")    // 2  (3 - 1)
 * strengthSessionsForPhase("build", "RECU")  // 1  (2 - 1)
 * strengthSessionsForPhase("peak", "REC")    // 0  (1 - 1, min 0)
 */
export function strengthSessionsForPhase(
  metaPhase: MotorPhase,
  microcycleType?: string | null,
): number {
  const base = GYM_SESSIONS_BY_PHASE[metaPhase] ?? 1;
  const reduction = microcycleType != null && DISCHARGE_MICRO_TYPES.has(microcycleType) ? 1 : 0;
  return Math.max(0, base - reduction);
}
