/**
 * ctl-objetivo.ts - Funciones puras para derivar el CTL objetivo / la rampa
 * de carga individual.
 *
 * Dos capas:
 *   - `defaultCtlObjetivo` (legado): tabla de ganancia por fase, usada en la
 *     cascada macro -> meso cuando el caller no especifica ctl_objetivo.
 *   - `computeRampRate` / `deriveCtlObjetivo` (D-B, Fase 2 del motor de
 *     individualizacion): sustituyen el `ctl_actual * 1.15` fijo por una
 *     rampa individual con cap HIBRIDO por disciplina. Ver
 *     docs/specs/copiloto-individualizacion/parametros-y-variables.md D-B.
 */

import {
  RAMPA_CAP_PCT,
  RAMPA_COMODA_CTL_SEM,
  RAMPA_TOPE_CTL_SEM,
} from "./doctrina-carga";

export type TrainingPhase =
  | "base"
  | "build"
  | "peak"
  | "race"
  | "transition"
  | string; // allow unknown phases — fall back to conservative default

/** Gain multipliers per phase (applied to current CTL). */
const PHASE_GAIN_FACTOR: Record<string, number> = {
  base: 1.20,       // +20% — aerobic base building
  build: 1.15,      // +15% — quality + volume
  peak: 1.05,       // +5%  — sharpen, slight taper ramp
  race: 0.95,       // -5%  — taper / race week
  transition: 0.90, // -10% — recovery / off-season
};

const DEFAULT_GAIN_FACTOR = 1.10; // conservative default for unknown phases

/**
 * Returns a default CTL objective derived from current CTL and training phase.
 *
 * The result is clamped to [0, 400] (same range as the Zod schema).
 */
export function defaultCtlObjetivo(
  currentCtl: number,
  phase: TrainingPhase,
): number {
  const factor = PHASE_GAIN_FACTOR[phase] ?? DEFAULT_GAIN_FACTOR;
  return Math.min(400, Math.max(0, Math.round(currentCtl * factor)));
}

// ---------------------------------------------------------------------------
// D-B - Rampa individual con cap hibrido (Fase 2, motor de individualizacion)
// ---------------------------------------------------------------------------

/**
 * Disciplina de referencia para el sub-cap de rampa. "running" es la unica
 * con sub-cap mas estricto (impacto mecanico); ciclismo/natacion/multideporte
 * usan el cap por defecto.
 */
export type RampDiscipline = "running" | "cycling" | "swimming" | "triathlon" | "duathlon";

/**
 * Cap por defecto (ciclismo / multideporte): 30% de CTL_actual, techo
 * `RAMPA_TOPE_CTL_SEM` CTL/sem.
 *
 * Los tres numeros salen de `doctrina-carga.ts` (FUENTE UNICA): el juez
 * (`plan-quality-score.ts`) y el calculo inverso (`tss-inverse.ts`) leen los
 * MISMOS. Antes cada fichero traia su copia y no coincidian — el motor topaba
 * en 8 y el juez penalizaba desde 7, asi que todo plan de un atleta con
 * CTL >= 25 nacia castigado.
 */
const RAMP_CAP_DEFAULT_PCT = RAMPA_CAP_PCT;
const RAMP_CAP_DEFAULT_ABS = RAMPA_TOPE_CTL_SEM;

/** Sub-cap para carga de impacto de CARRERA: mismo 30%, techo mas bajo. */
const RAMP_CAP_RUNNING_ABS = RAMPA_COMODA_CTL_SEM;

/** Fallback conservador (10%, no 15%) cuando no hay target_ctl configurado. */
export const FALLBACK_RAMP_GAIN = 1.10;

/**
 * Cap absoluto de rampa semanal (CTL/semana) segun disciplina.
 *
 * DECISION LOCKED D-B (`parametros-y-variables.md`): hibrido
 * `min(0.30 * current_ctl, 8)` para ciclismo/multideporte;
 * sub-cap `5` para la carga de impacto de CARRERA (mayor riesgo de lesion
 * mecanica por impacto - Nielsen 2014, doi:10.2519/jospt.2014.5164, es cap de
 * DISTANCIA de carrera +30%/2 semanas, no de CTL; el absoluto 5-8 es
 * heuristica de practitioner Coggan/Allen, `[heuristica]`, nunca `[evidencia]`
 * para el numero exacto).
 */
export function rampCapPerWeek(
  currentCtl: number,
  discipline: RampDiscipline = "triathlon",
): number {
  const pctCap = Math.max(0, currentCtl) * RAMP_CAP_DEFAULT_PCT;
  const absCap = discipline === "running" ? RAMP_CAP_RUNNING_ABS : RAMP_CAP_DEFAULT_ABS;
  return Math.min(pctCap, absCap);
}

/**
 * Rampa de carga individual: cuanto puede subir el CTL por semana entre
 * current_ctl y target_ctl, respetando el cap hibrido D-B.
 *
 * `raw` puede ser negativo (target_ctl < current_ctl, p.ej. temporada de
 * mantenimiento/detraining) - en ese caso no hay cap de seguridad que aplicar
 * (bajar CTL no tiene el mismo riesgo de lesion que subirlo), se devuelve
 * `raw` tal cual.
 *
 * [heuristica] Cap absoluto 5-8 CTL/sem: Nielsen 2014 da el 30%, no el
 * absoluto; el hibrido es juicio de ingenieria + practitioner (Coggan/Allen).
 */
export function computeRampRate(
  currentCtl: number,
  targetCtl: number,
  weeks: number,
  discipline: RampDiscipline = "triathlon",
): number {
  if (!Number.isFinite(weeks) || weeks <= 0) return 0;
  const raw = (targetCtl - currentCtl) / weeks;
  if (raw <= 0) return raw; // bajar o mantener CTL no requiere cap de seguridad
  const cap = rampCapPerWeek(currentCtl, discipline);
  return Math.min(raw, cap);
}

/**
 * Deriva el ctl_objetivo final de un plan a partir de current_ctl, weeks y
 * (opcionalmente) el target_ctl del coach (`athlete_goal_events.target_ctl`,
 * F1).
 *
 * - Con target_ctl explicito: aplica `computeRampRate` para clampear cuanto
 *   de ese objetivo es alcanzable de forma segura en `weeks` semanas; el
 *   resultado es `current_ctl + rampRate * weeks` (nunca excede target_ctl
 *   cuando este es alcanzable; si no lo es, se queda corto y el caller puede
 *   avisar comparando contra el target_ctl original).
 * - Sin target_ctl: fallback conservador `current_ctl * FALLBACK_RAMP_GAIN`
 *   (10%, no el 15% previo), tal como D-B especifica.
 *
 * El resultado se clampea a [0, 400] (mismo rango que el schema Zod).
 */
export function deriveCtlObjetivo(
  currentCtl: number,
  targetCtl: number | null | undefined,
  weeks: number,
  discipline: RampDiscipline = "triathlon",
): number {
  if (targetCtl == null || !Number.isFinite(targetCtl)) {
    return Math.min(400, Math.max(0, Math.round(currentCtl * FALLBACK_RAMP_GAIN)));
  }
  const rampRate = computeRampRate(currentCtl, targetCtl, weeks, discipline);
  const achievable = currentCtl + rampRate * weeks;
  // Nunca overshoot el target_ctl explicito del coach cuando la rampa es mayor
  // que la brecha real (weeks grande, brecha pequena): clamp al target.
  const clamped = rampRate >= 0 ? Math.min(achievable, Math.max(targetCtl, currentCtl)) : achievable;
  return Math.min(400, Math.max(0, Math.round(clamped)));
}
