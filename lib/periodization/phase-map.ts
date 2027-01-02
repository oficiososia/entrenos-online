/**
 * FUENTE UNICA del mapeo espanol -> ingles de las fases de entrenamiento.
 *
 * Contexto: la columna training_phases.code guarda los codigos en ESPANOL
 * (base, especifico, pico, descarga, transicion, mantenimiento). Los motores
 * razonan sobre meta-fases en INGLES. Sin este mapeo, un whitelist ingenuo
 * colapsaba TODAS las fases salvo "base" al fallback "base", de forma que el
 * motor planificaba siempre como fase base aunque el microciclo estuviera en
 * construccion o pico.
 *
 * REGLA: este fichero es el UNICO sitio donde vive el diccionario
 * espanol->ingles. Cualquier consumidor que necesite traducir un
 * training_phases.code DEBE llamar aqui — no reescribir el diccionario.
 * (lib/methodologies/phase-mapping.ts delega en estas funciones; solo conserva
 * la tolerancia a codigos legacy/texto libre que no son training_phases.code.)
 *
 * Mapeo EXACTO decidido por el entrenador:
 *   base          -> base
 *   especifico    -> build
 *   pico          -> peak
 *   descarga      -> taper
 *   transicion    -> recovery
 *   mantenimiento -> base      (bloque de sostenimiento: patron base con carga ligera)
 *
 * Cualquier codigo desconocido (o null/undefined) cae a "base" como fallback
 * seguro.
 */

/** Meta-fase de 6 valores que entienden los motores de seleccion/planificacion. */
export type MotorPhase = "base" | "build" | "peak" | "race" | "taper" | "recovery";

/**
 * Meta-fase de 4 valores. La usan los modelos que no distinguen taper/recovery:
 * las plantillas de zonas por metodologia y la foto de la temporada.
 */
export type FourPhase = "base" | "build" | "peak" | "race";

/**
 * Codigos reales de training_phases.code (ver
 * supabase/migrations/20260524190000_periodization_schema.sql y
 * 20260617155322_add_mantenimiento_transicion_phases.sql).
 */
const DB_CODE_TO_MOTOR_PHASE: Record<TrainingPhaseCode, MotorPhase> = {
  base: "base",
  especifico: "build",
  pico: "peak",
  descarga: "taper",
  transicion: "recovery",
  mantenimiento: "base",
};

/**
 * El vocabulario CERRADO de `training_phases.code`: los SEIS códigos canónicos
 * (NUCLEO-PERIODIZACION §1.2). Vive aquí, junto al diccionario, para que
 * ningún consumidor nuevo lo reescriba: `PhaseCode` (utils.ts) y
 * `MacroPhaseCode` (abajo) son subconjuntos de 5 —les falta
 * `mantenimiento`— y siguen ahí por sus consumidores de antes.
 */
export const TRAINING_PHASE_CODES = [
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
  "mantenimiento",
] as const;

export type TrainingPhaseCode = (typeof TRAINING_PHASE_CODES)[number];

/**
 * Etiqueta legible de cada `training_phases.code` — la misma que
 * `training_phases.name` en BD, para el código puro que no la lee (los avisos
 * de lib/coaching/principles.ts y la casilla del mapa de temporada).
 */
export const TRAINING_PHASE_LABELS: Record<TrainingPhaseCode, string> = {
  base: "Base",
  especifico: "Específico",
  pico: "Pico",
  descarga: "Descarga",
  transicion: "Transición",
  mantenimiento: "Mantenimiento",
};

/** Los códigos de fase que tienen frase sugerida en `NOTE_BY_PHASE`. */
export type MacroPhaseCode =
  | "base"
  | "especifico"
  | "pico"
  | "descarga"
  | "transicion";

/**
 * La SUGERENCIA de arranque del «Objetivo del bloque», por fase: la pinta en
 * gris `components/periodization/mesocycle-mode-panel.tsx` mientras
 * `mesocycles.coach_block_objective` está vacío. No se guarda nunca sola. Se
 * indexa por el `code` REAL de `training_phases` del mesociclo: un mismo
 * código sugiere siempre la MISMA frase.
 */
export const NOTE_BY_PHASE: Record<MacroPhaseCode, string> = {
  base: "Base aeróbica con volumen progresivo",
  especifico: "Trabajo específico de la prueba",
  pico: "Pico de carga específica",
  descarga: "Afinamiento (taper) hasta el día del evento",
  transicion: "Transición post-competición (fin de temporada)",
};

export function isTrainingPhaseCode(v: unknown): v is TrainingPhaseCode {
  return typeof v === "string" && (TRAINING_PHASE_CODES as readonly string[]).includes(v);
}

/**
 * Mapea el codigo real de fase (training_phases.code) a la meta-fase del motor,
 * o null si el codigo NO es un training_phases.code conocido.
 *
 * Usa esta variante cuando necesites distinguir "codigo desconocido" de
 * "codigo que mapea a base" (p.ej. para encadenar un fallback legacy).
 */
export function motorPhaseFromTrainingPhaseCodeOrNull(
  phaseCode: string | null | undefined,
): MotorPhase | null {
  if (phaseCode == null) return null;
  const code = phaseCode.toLowerCase();
  return isTrainingPhaseCode(code) ? DB_CODE_TO_MOTOR_PHASE[code] : null;
}

/**
 * Mapea el codigo real de fase (training_phases.code) a la meta-fase del motor.
 * Codigo desconocido, null o undefined -> "base".
 */
export function motorPhaseFromTrainingPhaseCode(
  phaseCode: string | null | undefined,
): MotorPhase {
  return motorPhaseFromTrainingPhaseCodeOrNull(phaseCode) ?? "base";
}

/**
 * Colapsa las 6 meta-fases del motor a las 4 que usan las plantillas de zonas
 * por metodologia y la foto de la temporada.
 *
 * taper -> race: doctrina del taper [evidencia] Bosquet 2007 / Mujika — se
 *   recorta el VOLUMEN 41-60% MANTENIENDO la intensidad. El recorte de volumen
 *   lo ejecutan PHASE_VOLUME_FACTOR.taper + taperWeekPlan; la DISTRIBUCION de
 *   intensidad debe ser la de competicion, no la aerobica facil de base.
 * recovery -> base: bloque de transicion post-competicion, carga baja.
 *
 * OJO: esta NO es la unica colapsacion valida. El motor de estructura semanal
 * (lib/planning/workout-selector.ts::mapToWeekPlannerPhase) colapsa taper->peak
 * porque razona sobre el PATRON de la semana (semana reducida de pico), no
 * sobre el reparto de zonas. Son dos doctrinas distintas a proposito.
 */
const MOTOR_TO_FOUR_PHASE: Record<MotorPhase, FourPhase> = {
  base: "base",
  build: "build",
  peak: "peak",
  race: "race",
  taper: "race",
  recovery: "base",
};

/** Colapsa una meta-fase de 6 valores a la de 4 (zonas por metodologia / foto). */
export function fourPhaseFromMotorPhase(phase: MotorPhase): FourPhase {
  return MOTOR_TO_FOUR_PHASE[phase];
}
