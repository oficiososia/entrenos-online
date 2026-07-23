/**
 * Resolución de workout_blocks para un nivel y semana concretos.
 *
 * Este módulo es PURO: no toca DB, no tiene server-only, puede importarse
 * tanto desde Server Components como desde el cliente.
 *
 * ### API principal — F2 (familia como motor de progresión)
 *
 * `resolveWithRule(structure, levelN, weekInMeso, rule)` — toma la regla como
 * argumento explícito (derivado de `workout_families.scaling_rule` o del default
 * determinista). Es la función que usa el motor de propagación de familia.
 *
 * ### API legada — backward-compat shim
 *
 * `resolveBlockFor(block, levelN, weekInMeso)` — lee la regla de
 * `block.progression_rules` y delega a `resolveWithRule`. Se conserva para no
 * romper callers existentes (`variation-cache.ts`, tests). No la uses en código
 * nuevo; la fuente canónica de la regla es ahora la familia.
 *
 * ### Estructura del JSON `ProgressionRules`
 * {
 *   weeks: number,             // total de semanas del mesociclo (normalmente 4)
 *   deload_week: number,       // semana de descarga (1-indexed, normalmente 4)
 *   deload_pct: number,        // factor de reducción en semana de descarga (ej. 0.6)
 *   dimension: "reps" | "duration_s" | "distance_m",
 *   by_level: {
 *     N1: { base: number, increment: number },
 *     ...
 *     N10: { base: number, increment: number },
 *   }
 * }
 */

import type { Json } from "@/lib/database.types"
import type { WorkoutStructure, Step } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export interface LevelRule {
  base: number
  increment: number
}

export interface ProgressionRules {
  weeks: number
  deload_week: number
  deload_pct: number
  dimension: "reps" | "duration_s" | "distance_m"
  by_level: Record<string, LevelRule>
}

export interface BlockToResolve {
  id: number
  /** La estructura del block (WorkoutStructure como Json). Puede ser null. */
  structure: Json | null
  /** Reglas de progresión. Si es null, se devuelve la estructura intacta. */
  progression_rules: ProgressionRules | null
}

export interface ResolvedBlock {
  /** Estructura de pasos con la dimensión progresada aplicada. */
  structure: Json | null
  /** Metros totales expandidos (solo si dimension = distance_m). */
  volume_meters?: number
  /** Segundos totales expandidos (solo si dimension = duration_s). */
  duration_seconds?: number
  /** ¿Es semana de descarga? */
  is_deload: boolean
  /**
   * Valor efectivo computado (nº reps, segundos o metros, según dimension).
   * 0 si no había progression_rules o el nivel no estaba definido.
   */
  computed_value: number
}

/* -------------------------------------------------------------------------- */
/* Función principal nueva — F2: regla como argumento explícito               */
/* -------------------------------------------------------------------------- */

/**
 * Resuelve la estructura concreta para un nivel y semana usando la regla
 * pasada como argumento.
 *
 * Esta es la función canónica para el motor de familia (F2+): la regla proviene
 * de `workout_families.scaling_rule ?? defaultScalingRule(...)`, no de
 * `workout_blocks.progression_rules`.
 *
 * @param structure   - La estructura canónica del N10 (o null).
 * @param levelN      - Nivel a calcular (1..10).
 * @param weekInMeso  - Semana dentro del mesociclo (1..N).
 * @param rule        - Regla de escalado (de la familia o el default determinista).
 *
 * Comportamiento:
 * - Si la regla no tiene `by_level[N${levelN}]` → devuelve estructura intacta,
 *   computed_value = 0.
 * - Si weekInMeso === rule.deload_week → aplica factor de descarga.
 * - En caso contrario → base + (week - 1) * increment.
 */
export function resolveWithRule(
  structure: Json | null,
  levelN: number,
  weekInMeso: number,
  rule: ProgressionRules,
): ResolvedBlock {
  const levelKey = `N${levelN}`
  const levelRule = rule.by_level[levelKey]

  // Nivel no definido en reglas: devolver intacto
  if (!levelRule) {
    return {
      structure,
      is_deload: false,
      computed_value: 0,
    }
  }

  // Calcular valor para esta semana
  const isDeload = weekInMeso === rule.deload_week
  let computed: number

  if (isDeload) {
    computed = Math.max(1, Math.round(levelRule.base * rule.deload_pct))
  } else {
    // week 1 → base, week 2 → base + increment, week 3 → base + 2*increment
    computed = levelRule.base + (weekInMeso - 1) * levelRule.increment
  }

  // DIMENSIÓN EFECTIVA: la natación se escala por METROS aunque la regla por
  // defecto de la zona diga duration_s/reps. Si la regla pide una dimensión de
  // MEDIDA (duration_s/distance_m) que la estructura NO tiene (p.ej. duration_s
  // sobre una serie de nado en metros), se corrige a la que la estructura
  // realmente lleva; así el escalado OCURRE en vez de devolver la estructura
  // intacta (bug de propagación: N1-9 quedaban = N10 en familias de nado Z3+).
  const dim = effectiveDimension(structure, rule.dimension)

  // Aplicar el valor a la estructura
  const resolvedStructure = structure
    ? applyValueToStructure(structure, dim, computed)
    : structure

  const result: ResolvedBlock = {
    structure: resolvedStructure,
    is_deload: isDeload,
    computed_value: computed,
  }

  // Adjuntar métricas según la dimensión EFECTIVA.
  if (resolvedStructure && typeof resolvedStructure === "object" && !Array.isArray(resolvedStructure)) {
    const ws = resolvedStructure as unknown as WorkoutStructure
    if (ws.version === 1 && Array.isArray(ws.steps)) {
      if (dim === "distance_m") {
        result.volume_meters = computeTotalDistance(ws.steps)
      } else if (dim === "duration_s") {
        result.duration_seconds = computeTotalDuration(ws.steps)
      }
    }
  }

  return result
}

/**
 * Dimensión de MEDIDA que la estructura realmente lleva: escanea los `interval`
 * (recursivo por los `repeat`) y devuelve "distance_m" si alguno tiene distancia,
 * si no "duration_s" si alguno tiene tiempo, si no null. La natación va en metros;
 * bici/carrera suelen ir en tiempo.
 */
function detectMeasureDimension(structure: Json | null): "duration_s" | "distance_m" | null {
  if (!structure || typeof structure !== "object" || Array.isArray(structure)) return null
  const ws = structure as { version?: unknown; steps?: unknown }
  if (ws.version !== 1 || !Array.isArray(ws.steps)) return null
  let hasDistance = false
  let hasDuration = false
  const visit = (steps: Step[]): void => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children)
      else if (s.type === "interval") {
        if (typeof s.distance_m === "number" && s.distance_m > 0) hasDistance = true
        if (typeof s.duration_s === "number" && s.duration_s > 0) hasDuration = true
      }
    }
  }
  visit(ws.steps as Step[])
  return hasDistance ? "distance_m" : hasDuration ? "duration_s" : null
}

/**
 * Dimensión EFECTIVA para escalar: "reps" se respeta (escala el nº de repes,
 * independiente de la medida); una dimensión de MEDIDA (duration_s/distance_m) se
 * CORRIGE a la que la estructura realmente tiene (natación en metros aunque la
 * regla diga duration_s), y solo se conserva la de la regla si la estructura no
 * declara ninguna medida.
 */
function effectiveDimension(
  structure: Json | null,
  ruleDimension: "reps" | "duration_s" | "distance_m",
): "reps" | "duration_s" | "distance_m" {
  if (ruleDimension === "reps") return "reps"
  return detectMeasureDimension(structure) ?? ruleDimension
}

/* -------------------------------------------------------------------------- */
/* Backward-compat shim — no usar en código nuevo                             */
/* -------------------------------------------------------------------------- */

/**
 * @deprecated Shim de retro-compatibilidad. Lee la regla de
 *   `block.progression_rules` y delega a `resolveWithRule`.
 *   No usar en código nuevo: la fuente canónica de la regla es la familia
 *   (`workout_families.scaling_rule ?? defaultScalingRule(...)`).
 */
export function resolveBlockFor(
  block: BlockToResolve,
  levelN: number,
  weekInMeso: number,
): ResolvedBlock {
  // Sin reglas: devolver intacto
  if (!block.progression_rules) {
    return {
      structure: block.structure,
      is_deload: false,
      computed_value: 0,
    }
  }

  return resolveWithRule(block.structure, levelN, weekInMeso, block.progression_rules)
}

/* -------------------------------------------------------------------------- */
/* applyValueToStructure                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Clona la estructura y aplica `value` a la dimensión indicada.
 *
 * Estrategia de aplicación:
 * - dimension = "reps"       → busca el primer paso `repeat` de primer nivel
 *                              y sobreescribe su `reps`.
 * - dimension = "duration_s" → busca todos los pasos `interval` dentro del
 *                              primer `repeat` y escala su `duration_s` de forma
 *                              proporcional para que la suma dé `value`.
 *                              Si no hay repeat, busca en primer nivel.
 * - dimension = "distance_m" → igual que duration_s pero para `distance_m`.
 *
 * Si la estructura no es una WorkoutStructure válida (v1), se devuelve sin tocar.
 */
function applyValueToStructure(
  structure: Json,
  dimension: "reps" | "duration_s" | "distance_m",
  value: number,
): Json {
  // Clonar profundo para inmutabilidad
  const cloned: Json = JSON.parse(JSON.stringify(structure))

  if (
    typeof cloned !== "object" ||
    cloned === null ||
    Array.isArray(cloned)
  ) {
    return cloned
  }

  const ws = cloned as { version?: unknown; steps?: unknown }

  if (ws.version !== 1 || !Array.isArray(ws.steps)) {
    return cloned
  }

  const steps = ws.steps as Step[]

  if (dimension === "reps") {
    applyRepsToSteps(steps, value)
  } else if (dimension === "duration_s") {
    applyDurationToSteps(steps, value)
  } else if (dimension === "distance_m") {
    applyDistanceToSteps(steps, value)
  }

  return cloned
}

/* -------------------------------------------------------------------------- */
/* Helpers de aplicación (in-place sobre el clon)                             */
/* -------------------------------------------------------------------------- */

/**
 * Aplica `value` como nº de repeticiones al primer paso `repeat` de primer nivel.
 * Si no hay ninguno, no modifica nada.
 */
function applyRepsToSteps(steps: Step[], value: number): void {
  for (const step of steps) {
    if (step.type === "repeat") {
      // Series ENTERAS: el nº de repeticiones (series) es siempre un entero ≥ 1.
      // La doctrina del coach al bajar de nivel es "quitar UNA serie", no dejar
      // fracciones de serie. Si la regla produce un valor fraccionario (p.ej. una
      // `scaling_rule` de familia con `base` decimal), se redondea al entero más
      // cercano. `Math.max(1, …)` garantiza que nunca queda en 0 series cuando el
      // original tenía ≥ 1.
      step.reps = Math.max(1, Math.round(value))
      return // solo el primero
    }
  }
}

/**
 * Aplica `value` como duración total a los `interval` dentro del primer `repeat`.
 * Si hay múltiples intervals en el repeat, escala cada uno proporcionalmente.
 * Si no hay repeat, opera sobre intervals de primer nivel.
 */
function applyDurationToSteps(steps: Step[], value: number): void {
  const repeatStep = steps.find((s) => s.type === "repeat")
  const targetSteps = repeatStep?.children ?? steps

  const intervals = targetSteps.filter(
    (s) => s.type === "interval" && s.duration_s !== undefined,
  )

  if (intervals.length === 0) return

  if (intervals.length === 1) {
    // Un solo interval: set directo
    intervals[0].duration_s = Math.max(1, value)
  } else {
    // Múltiples: distribuir proporcionalmente
    const totalOriginal = intervals.reduce(
      (sum, s) => sum + (s.duration_s ?? 0),
      0,
    )
    if (totalOriginal === 0) return
    const factor = value / totalOriginal
    for (const s of intervals) {
      s.duration_s = Math.max(1, Math.round((s.duration_s ?? 0) * factor))
    }
  }
}

/**
 * Aplica `value` como distancia total a los `interval` dentro del primer `repeat`.
 * Redondea al múltiplo de 25 más cercano (unidad mínima de natación / running).
 */
function applyDistanceToSteps(steps: Step[], value: number): void {
  const repeatStep = steps.find((s) => s.type === "repeat")
  const targetSteps = repeatStep?.children ?? steps

  const intervals = targetSteps.filter(
    (s) => s.type === "interval" && s.distance_m !== undefined,
  )

  if (intervals.length === 0) return

  if (intervals.length === 1) {
    intervals[0].distance_m = Math.max(25, roundTo25(value))
  } else {
    const totalOriginal = intervals.reduce(
      (sum, s) => sum + (s.distance_m ?? 0),
      0,
    )
    if (totalOriginal === 0) return
    const factor = value / totalOriginal
    for (const s of intervals) {
      s.distance_m = Math.max(25, roundTo25((s.distance_m ?? 0) * factor))
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers de métricas                                                         */
/* -------------------------------------------------------------------------- */

function roundTo25(n: number): number {
  return Math.round(n / 25) * 25
}

function computeTotalDistance(steps: Step[], multiplier = 1): number {
  let total = 0
  for (const step of steps) {
    if (step.type === "repeat" && step.children) {
      total += computeTotalDistance(step.children, multiplier * (step.reps ?? 1))
    } else if (
      (step.type === "interval" || step.type === "rest") &&
      step.distance_m !== undefined
    ) {
      total += step.distance_m * multiplier
    }
  }
  return total
}

function computeTotalDuration(steps: Step[], multiplier = 1): number {
  let total = 0
  for (const step of steps) {
    if (step.type === "repeat" && step.children) {
      total += computeTotalDuration(step.children, multiplier * (step.reps ?? 1))
    } else if (
      (step.type === "interval" || step.type === "rest") &&
      step.duration_s !== undefined
    ) {
      total += step.duration_s * multiplier
    }
  }
  return total
}
