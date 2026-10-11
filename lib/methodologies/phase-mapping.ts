/**
 * Traduce un código de fase de entrenamiento (training_phases.code o texto libre heredado) a la fase de 4 valores
 * de las plantillas de zona de metodología (`toMethodologyPhaseCode`), delegando en lib/periodization/phase-map.ts.
 * Lo llaman app/api/ai/generate-week-v2/route.ts, app/(app)/metodologias/methodology-rules-actions.ts,
 * lib/methodologies/seed-zone-targets.ts y lib/periodization/coach-dial-recompute.ts.
 */
import {
  fourPhaseFromMotorPhase,
  motorPhaseFromTrainingPhaseCodeOrNull,
  type FourPhase,
} from "@/lib/periodization/phase-map";

/**
 * Maps a training_phases.code string (from the DB catalogue) to the
 * methodology zone-template phase_code ('base' | 'build' | 'peak' | 'race').
 *
 * FUENTE DEL DICCIONARIO: lib/periodization/phase-map.ts. Este modulo NO
 * duplica el mapeo espanol->ingles — delega en
 * motorPhaseFromTrainingPhaseCodeOrNull + fourPhaseFromMotorPhase. Lo unico
 * propio de aqui es la tolerancia a codigos LEGACY / texto libre que nunca
 * fueron un training_phases.code (preparatorio_especial, afilamiento,
 * competicion, ...), que se resuelven por coincidencia parcial.
 *
 * Canonical training_phases.code values (from migrations):
 *   base, especifico, pico, descarga, transicion, mantenimiento
 *
 * Resultado para los codigos canonicos (via phase-map.ts):
 *   - especifico    → build  (specific preparation, equivalent to build distribution)
 *   - pico          → peak   (race sharpening)
 *   - descarga      → race   (taper: el motor lo llama "taper" y la colapsacion
 *                             a 4 fases lo lleva a "race" — volumen recortado
 *                             MANTENIENDO la intensidad, Bosquet 2007/Mujika)
 *   - transicion    → base   (via "recovery": low-intensity, base es el patron
 *                             de carga baja mas seguro)
 *   - mantenimiento → base   (holding block; base pattern with light load)
 *
 * Pure function — no I/O, fully testable.
 * Defaults to 'base' for any unrecognised code.
 */
export function toMethodologyPhaseCode(phaseCode: string): FourPhase {
  const lower = phaseCode.toLowerCase();

  // 1) Codigos reales de training_phases.code → diccionario unico.
  const motor = motorPhaseFromTrainingPhaseCodeOrNull(lower);
  if (motor !== null) return fourPhaseFromMotorPhase(motor);

  // 2) Legacy / alternative codes (no son training_phases.code).
  if (
    lower.includes("build") ||
    lower.includes("preparatorio_especial") ||
    lower.includes("specific")
  ) {
    return "build";
  }
  if (
    lower.includes("peak") ||
    lower.includes("pico") ||
    lower.includes("afilamiento") ||
    lower.includes("pre_competi")
  ) {
    return "peak";
  }
  if (
    lower.includes("race") ||
    lower.includes("competi")
  ) {
    return "race";
  }
  // base / preparatorio_general / prep → 'base'
  return "base";
}
