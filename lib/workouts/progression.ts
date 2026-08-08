/**
 * Funciones PURAS de progresión sobre la estructura de un entreno
 * (`WorkoutStructure`). Aplican sobrecarga progresiva de forma inmutable:
 * "+1 repetición la semana que viene", subir zona, alargar duración, escalar
 * distancia, reducir recuperación...
 *
 * Este módulo NO tiene "server-only": es lib pura reutilizable por server
 * actions (E5), motor de sugerencias (E7) y UI. NO toca DB ni red.
 *
 * Invariantes:
 * - Inmutabilidad total: nunca mutan el input; devuelven una estructura nueva
 *   clonada en profundidad.
 * - Recursividad: atraviesan los `children` de los `repeat`.
 * - La salida se valida con `isValidStructure`; si quedara inválida se lanza
 *   un error claro (no debería ocurrir con inputs válidos).
 *
 * Fase E4. Depende solo de E1 (`structure.ts`); NO del parser (E2).
 */

import {
  isValidStructure,
  type Step,
  type Target,
  type WorkoutStructure,
} from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Helpers internos (clon profundo + validación de salida)                    */
/* -------------------------------------------------------------------------- */

/** Clon profundo simple (la estructura es JSON-serializable). */
function deepClone(s: WorkoutStructure): WorkoutStructure {
  return JSON.parse(JSON.stringify(s)) as WorkoutStructure
}

/**
 * Valida la estructura resultante y la devuelve tipada. Lanza un error claro
 * (con el nombre de la operación) si quedó inválida — útil para detectar bugs
 * de progresión cuanto antes.
 */
function ensureValid(s: WorkoutStructure, op: string): WorkoutStructure {
  if (!isValidStructure(s)) {
    throw new Error(
      `progression.${op}: la estructura resultante es inválida (no cumple WorkoutStructure)`,
    )
  }
  return s
}

/** Recorre el árbol aplicando `fn` a cada `Step` in-place (sobre el clon). */
function walk(steps: Step[], fn: (step: Step) => void): void {
  for (const step of steps) {
    fn(step)
    if (step.children) walk(step.children, fn)
  }
}

/* -------------------------------------------------------------------------- */
/* addReps                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Suma `delta` repeticiones a los `repeat`.
 * - `target = "outermost"` (por defecto): solo los `repeat` de primer nivel.
 * - `target = "all"`: todos los `repeat` del árbol (recursivo).
 *
 * Con clamp a `reps >= 1` (no puede bajar de 1, ni un repeat tendría sentido).
 */
export function addReps(
  s: WorkoutStructure,
  delta: number,
  target: "outermost" | "all" = "outermost",
): WorkoutStructure {
  const next = deepClone(s)

  const bump = (step: Step) => {
    if (step.type === "repeat" && step.reps !== undefined) {
      step.reps = Math.max(1, Math.round(step.reps + delta))
    }
  }

  if (target === "all") {
    walk(next.steps, bump)
  } else {
    // outermost: solo el primer nivel, sin descender a children.
    for (const step of next.steps) bump(step)
  }

  return ensureValid(next, "addReps")
}

/* -------------------------------------------------------------------------- */
/* scaleDuration                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Escala todas las duraciones (`duration_s`) del árbol por `factor`
 * (1.1 = +10%). Redondea a segundos enteros. También escala `send_off_s`
 * (salida cada, natación) para mantener la coherencia del bloque.
 *
 * Clamp: `duration_s` y `send_off_s` resultantes >= 1 (el schema exige
 * positivos), así que un factor que los dejara en 0 se ajusta a 1.
 */
export function scaleDuration(
  s: WorkoutStructure,
  factor: number,
): WorkoutStructure {
  const next = deepClone(s)

  walk(next.steps, (step) => {
    if (step.duration_s !== undefined) {
      step.duration_s = Math.max(1, Math.round(step.duration_s * factor))
    }
    if (step.send_off_s !== undefined) {
      step.send_off_s = Math.max(1, Math.round(step.send_off_s * factor))
    }
  })

  return ensureValid(next, "scaleDuration")
}

/* -------------------------------------------------------------------------- */
/* scaleDistance                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Escala todas las distancias (`distance_m`) del árbol por `factor` y redondea
 * al múltiplo `roundTo` más cercano (por defecto 25 m — sensato en natación;
 * usa 100 para carrera/ciclismo).
 *
 * Clamp: distancia resultante >= `roundTo` (nunca 0; el schema exige positivo).
 */
export function scaleDistance(
  s: WorkoutStructure,
  factor: number,
  roundTo = 25,
): WorkoutStructure {
  if (roundTo <= 0) {
    throw new Error("progression.scaleDistance: roundTo debe ser > 0")
  }
  const next = deepClone(s)

  walk(next.steps, (step) => {
    if (step.distance_m !== undefined) {
      const scaled = step.distance_m * factor
      const rounded = Math.round(scaled / roundTo) * roundTo
      step.distance_m = Math.max(roundTo, rounded)
    }
  })

  return ensureValid(next, "scaleDistance")
}

/* -------------------------------------------------------------------------- */
/* shiftZone                                                                  */
/* -------------------------------------------------------------------------- */

const ZONE_MIN = 1
const ZONE_MAX = 8

/** "Z4" → 4. Devuelve null si no es un código de zona "ZN" reconocible. */
function parseZone(zone: string | undefined): number | null {
  if (!zone) return null
  const m = /^Z(\d+)$/.exec(zone.trim())
  if (!m) return null
  return Number.parseInt(m[1], 10)
}

/** Aplica `delta` a una zona con clamp [1,8]; deja el target intacto si no hay zona "ZN". */
function shiftTargetZone(target: Target | undefined, delta: number): void {
  if (!target) return
  const level = parseZone(target.zone)
  if (level === null) return
  const next = Math.min(ZONE_MAX, Math.max(ZONE_MIN, level + delta))
  target.zone = `Z${next}`
}

/**
 * Sube/baja todas las zonas del árbol `delta` niveles (Z4 +1 → Z5), con clamp
 * en [Z1, Z8]. Afecta a `target`, `ramp_from` y `ramp_to`. Si un target no
 * tiene zona en formato "ZN" (p.ej. solo `modifier`), se deja igual.
 */
export function shiftZone(s: WorkoutStructure, delta: number): WorkoutStructure {
  const next = deepClone(s)

  walk(next.steps, (step) => {
    shiftTargetZone(step.target, delta)
    shiftTargetZone(step.ramp_from, delta)
    shiftTargetZone(step.ramp_to, delta)
  })

  return ensureValid(next, "shiftZone")
}

/* -------------------------------------------------------------------------- */
/* reduceRest                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Reduce la recuperación (pasos `rest`) por un factor multiplicativo y/o
 * restando segundos fijos, con un mínimo de seguridad.
 *
 * - `factor`  — multiplica la duración del rest (0.9 = -10%). Se aplica antes
 *               de `minus_s`.
 * - `minus_s` — segundos a restar tras el factor.
 * - `min_s`   — mínimo de `duration_s` resultante (por defecto 5 s, nunca < 1
 *               para respetar el schema). Solo aplica a rests basados en tiempo.
 *
 * Los `rest` basados en distancia (`distance_m`) NO se tocan: reducir una
 * recuperación medida en metros no es equivalente y requiere otra decisión.
 */
export function reduceRest(
  s: WorkoutStructure,
  opts: { factor?: number; minus_s?: number; min_s?: number },
): WorkoutStructure {
  const { factor, minus_s, min_s } = opts
  const floor = Math.max(1, Math.round(min_s ?? 5))
  const next = deepClone(s)

  walk(next.steps, (step) => {
    if (step.type !== "rest" || step.duration_s === undefined) return
    let value = step.duration_s
    if (factor !== undefined) value *= factor
    if (minus_s !== undefined) value -= minus_s
    step.duration_s = Math.max(floor, Math.round(value))
  })

  return ensureValid(next, "reduceRest")
}

/* -------------------------------------------------------------------------- */
/* summarizeWorkload                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Resumen de carga total de un entreno, expandiendo los `repeat`
 * (reps × suma de children). Útil para comparar progresión semana a semana
 * (E7) y para sanity-checks.
 *
 * - `total_distance_m` — suma de toda la distancia efectiva (intervals + rests).
 * - `total_duration_s` — suma de toda la duración efectiva (intervals + rests).
 * - `total_reps`       — nº de "esfuerzos" efectivos: cuenta cada paso `interval`
 *                        expandido por las repeticiones de sus repeats padres.
 *                        (Los `rest` y `ramp` no cuentan como reps de trabajo.)
 */
export interface WorkloadSummary {
  total_distance_m: number
  total_duration_s: number
  total_reps: number
}

export function summarizeWorkload(s: WorkoutStructure): WorkloadSummary {
  const acc: WorkloadSummary = {
    total_distance_m: 0,
    total_duration_s: 0,
    total_reps: 0,
  }

  const visit = (steps: Step[], multiplier: number) => {
    for (const step of steps) {
      switch (step.type) {
        case "repeat": {
          const reps = step.reps ?? 1
          if (step.children) visit(step.children, multiplier * reps)
          break
        }
        case "interval": {
          if (step.distance_m !== undefined) {
            acc.total_distance_m += step.distance_m * multiplier
          }
          if (step.duration_s !== undefined) {
            acc.total_duration_s += step.duration_s * multiplier
          }
          acc.total_reps += multiplier
          break
        }
        case "rest": {
          if (step.distance_m !== undefined) {
            acc.total_distance_m += step.distance_m * multiplier
          }
          if (step.duration_s !== undefined) {
            acc.total_duration_s += step.duration_s * multiplier
          }
          break
        }
        case "ramp": {
          // CONVENCIÓN DE DOSIS DE RAMPA (ver `RAMP_SPLIT_FRACTION` /
          // `sessionZoneSplit` en `lib/workouts/session-zone-split.ts`): una
          // rampa `ramp_from → ramp_to` SÍ es tiempo/distancia que el atleta
          // hace, así que su magnitud (`duration_s`/`distance_m`, que el parser
          // rellena) cuenta hacia el volumen total del entreno — antes valía 0
          // y la rampa desaparecía de la carga. El REPARTO de esa dosis entre
          // las dos zonas de la rampa (mitad a cada extremo) lo hace
          // `sessionZoneSplit`; aquí solo suma el volumen agregado. No cuenta
          // como "rep" de trabajo (`total_reps`), igual que un `rest`.
          if (step.distance_m !== undefined) {
            acc.total_distance_m += step.distance_m * multiplier
          }
          if (step.duration_s !== undefined) {
            acc.total_duration_s += step.duration_s * multiplier
          }
          break
        }
      }
    }
  }

  visit(s.steps, 1)
  return acc
}
