/**
 * Mapeo del codigo real de fase de entrenamiento (training_phases.code, en
 * espanol) a la meta-fase del motor de seleccion de workouts
 * (WorkoutSelectorInput["phase"]).
 *
 * Contexto: la columna training_phases.code guarda los codigos en espanol
 * (base, especifico, pico, descarga, transicion). El motor de seleccion
 * (lib/planning/workout-selector.ts) razona sobre una meta-fase en ingles
 * (base, build, peak, race, taper, recovery). Sin este mapeo, un whitelist
 * ingenuo colapsaba TODAS las fases salvo "base" al fallback "base", de forma
 * que el motor planificaba siempre como fase base aunque el microciclo
 * estuviera en construccion o pico.
 *
 * Mapeo EXACTO decidido por el entrenador:
 *   base        -> base
 *   especifico  -> build
 *   pico        -> peak
 *   descarga    -> taper
 *   transicion  -> recovery
 *
 * Cualquier codigo desconocido (o null/undefined) cae a "base" como fallback
 * seguro.
 */

/** Meta-fase que entiende el motor de seleccion de workouts. */
export type MotorPhase = "base" | "build" | "peak" | "race" | "taper" | "recovery";

const DB_CODE_TO_MOTOR_PHASE: Record<string, MotorPhase> = {
  base: "base",
  especifico: "build",
  pico: "peak",
  descarga: "taper",
  transicion: "recovery",
};

/**
 * Mapea el codigo real de fase (training_phases.code) a la meta-fase del motor.
 * Codigo desconocido, null o undefined -> "base".
 */
export function motorPhaseFromTrainingPhaseCode(
  phaseCode: string | null | undefined,
): MotorPhase {
  if (phaseCode == null) return "base";
  return DB_CODE_TO_MOTOR_PHASE[phaseCode] ?? "base";
}
