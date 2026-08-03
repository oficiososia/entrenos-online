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
 *   mode?: "absolute" | "relative",   // ← ver abajo; por defecto "absolute"
 *   rest_progression?: { factor_per_week, min_s },
 *   by_level: {
 *     N1: { base: number, increment: number },
 *     ...
 *     N10: { base: number, increment: number },
 *   }
 * }
 *
 * ### `mode`: absoluto vs. RELATIVO A LA SEMILLA
 *
 * - **`"absolute"`** (por defecto, retrocompatible): `base`/`increment` son el
 *   VALOR final (nº de series, segundos o metros). Es lo que emiten las reglas
 *   calibradas que viven en `workout_families.scaling_rule`.
 *
 * - **`"relative"`**: `base`/`increment` son FACTORES adimensionales (N10 = 1.00)
 *   y el valor final se calcula **contra la estructura semilla**:
 *   `objetivo(nivel) = medidaDeLaSemilla × factor(nivel)`.
 *   Es el modo que emite `defaultScalingRule` desde el rediseño del motor.
 *
 * El bug que esto arregla: en modo absoluto una regla genérica (que no conoce la
 * estructura) emitía un número constante — `10` reps o `3600` s — y lo aplicaba
 * tal cual. Consecuencia medida: `8x100`, `4x1'` y `14x50` producían la MISMA
 * escalera; `10x200 Z2` salía como `10x3600` (36 km); `4x10'` de bici salía como
 * 4 h; un `90'` se encogía a `60'`. En modo relativo la semilla manda siempre.
 */

import type { Json } from "@/lib/database.types"
import {
  COACH_ROUNDING_MIN_SESSION_MINUTES,
  roundCoachSessionSeconds,
} from "@/lib/workouts/coach-duration"
import type { WorkoutStructure, Step } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export interface LevelRule {
  base: number
  increment: number
}

/** Dimensión sobre la que actúa la regla. */
export type ScalingDimension = "reps" | "duration_s" | "distance_m"

/**
 * Cómo hay que leer `base`/`increment`:
 * - `"absolute"` — son el valor final (series, segundos, metros). Por defecto.
 * - `"relative"` — son factores (N10 = 1.00) que multiplican la MEDIDA DE LA
 *   SEMILLA. La estructura entra en el cálculo: dos semillas distintas producen
 *   escaleras distintas.
 */
export type ScalingMode = "absolute" | "relative"

/**
 * Progresión de DENSIDAD (no de volumen): el descanso se acorta semana a semana
 * mientras el trabajo total se mantiene. Es la mecánica del trabajo
 * neuromuscular (Z7/Z8): "R' 5' → 3' → desaparece", con el trabajo fijo.
 *
 * - `factor_per_week` — factor compuesto por semana en (0, 1]: semana 1 = ×1,
 *   semana 2 = ×f, semana 3 = ×f². Un valor fuera de rango se ignora (no-op).
 * - `min_s` — suelo de seguridad del descanso resultante, en segundos.
 *
 * En la semana de descarga el descanso vuelve al de la semana 1 (descargar es
 * bajar la densidad, no subirla).
 */
export interface RestProgression {
  factor_per_week: number
  min_s: number
}

export interface ProgressionRules {
  weeks: number
  deload_week: number
  deload_pct: number
  dimension: ScalingDimension
  by_level: Record<string, LevelRule>
  /** Por defecto `"absolute"` (retrocompatible con las reglas ya persistidas). */
  mode?: ScalingMode
  /** Opcional: progresión de densidad (acorta el descanso, no toca el trabajo). */
  rest_progression?: RestProgression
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
 * - Si `rule.mode === "relative"`, ese número es un FACTOR que multiplica la
 *   medida de la semilla (`seedMeasureFor`). Si la semilla no se puede medir
 *   (estructura nula, sin intervalos, o solo `ramp`) NO se inventa un valor
 *   absoluto: se devuelve la estructura intacta con computed_value = 0.
 * - El valor final se cuantiza a una unidad legible (series enteras, múltiplos
 *   de 25 m, minutos/medios minutos) — ver `quantizeForDimension`. Si además es
 *   la duración de un CONTINUO a escala de sesión (el "N' continuo Zx" de
 *   bici/carrera), se redondea a VALORES DE ENTRENADOR (151'→150'; bandas en
 *   lib/workouts/coach-duration.ts) — ver `quantizeSessionAware`.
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

  // Valor (modo absoluto) o FACTOR (modo relativo) para esta semana.
  const isDeload = weekInMeso === rule.deload_week
  const weekValue = isDeload
    ? levelRule.base * rule.deload_pct
    // week 1 → base, week 2 → base + increment, week 3 → base + 2*increment
    : levelRule.base + (weekInMeso - 1) * levelRule.increment

  const mode: ScalingMode = rule.mode === "relative" ? "relative" : "absolute"

  // DIMENSIÓN EFECTIVA: la natación se escala por METROS aunque la regla por
  // defecto de la zona diga duration_s/reps. Si la regla pide una dimensión de
  // MEDIDA (duration_s/distance_m) que la estructura NO tiene (p.ej. duration_s
  // sobre una serie de nado en metros), se corrige a la que la estructura
  // realmente lleva; así el escalado OCURRE en vez de devolver la estructura
  // intacta (bug de propagación: N1-9 quedaban = N10 en familias de nado Z3+).
  const dim = effectiveDimension(structure, rule.dimension, mode)

  // MODO RELATIVO: la semilla manda. Sin semilla medible no hay objetivo posible
  // — devolver intacto es lo honesto (antes se aplicaba una constante).
  let computed: number
  if (mode === "relative") {
    const seed = seedMeasureFor(structure, dim)
    if (seed === null) {
      return { structure, is_deload: isDeload, computed_value: 0 }
    }
    // `seed × factor` es el objetivo TOTAL de la semilla en esa dimensión.
    // `applyValueToStructure` escribe el valor POR REPETICIÓN cuando la dimensión
    // es de MEDIDA (contrato histórico: la serie mide X, el repeat la repite N
    // veces), y el nº de series se CONSERVA en ese caso — así que hay que
    // repartir el objetivo total entre las series antes de cuantizar. Con
    // dimension = "reps" el valor ya ES el nº de series: no se divide.
    const series = dim === "reps" ? 1 : seedSeriesCount(structure)
    computed = quantizeSessionAware(dim, (seed * weekValue) / series, structure, seed / series)
  } else {
    computed = quantizeForDimension(dim, weekValue)
  }

  // Aplicar el valor a la estructura
  let resolvedStructure = structure
    ? applyValueToStructure(structure, dim, computed)
    : structure

  // Progresión de DENSIDAD (opcional): acorta el descanso semana a semana sin
  // tocar el trabajo. Es la mecánica del neuromuscular (Z7/Z8).
  if (resolvedStructure && rule.rest_progression) {
    resolvedStructure = applyRestProgression(
      resolvedStructure,
      rule.rest_progression,
      weekInMeso,
      isDeload,
    )
  }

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
 *
 * El `mode` solo cambia el trato de "reps":
 * - `"absolute"` — se respeta SIEMPRE (retrocompat exacta con las reglas ya
 *   persistidas: una regla de reps sobre un continuo simplemente no muerde).
 * - `"relative"` — si la estructura no tiene ningún `repeat` de primer nivel no
 *   hay nº de series que escalar, y respetar "reps" dejaría los 10 niveles
 *   IDÉNTICOS (justo el bug que el modo relativo arregla). En ese caso se cae a
 *   la medida que la estructura sí lleva: un `45'` continuo escala en tiempo.
 */
function effectiveDimension(
  structure: Json | null,
  ruleDimension: ScalingDimension,
  mode: ScalingMode,
): ScalingDimension {
  if (ruleDimension === "reps") {
    if (mode === "absolute") return "reps"
    if (hasTopLevelRepeat(structure)) return "reps"
    return detectMeasureDimension(structure) ?? "reps"
  }
  return detectMeasureDimension(structure) ?? ruleDimension
}

/* -------------------------------------------------------------------------- */
/* Medida de la SEMILLA (modo relativo)                                        */
/* -------------------------------------------------------------------------- */

/**
 * Pasos de primer nivel de la estructura, o null si no es una `WorkoutStructure`
 * v1 válida (estructura nula, versión distinta, `steps` no-array).
 */
function topLevelSteps(structure: Json | null): Step[] | null {
  if (!structure || typeof structure !== "object" || Array.isArray(structure)) return null
  const ws = structure as { version?: unknown; steps?: unknown }
  if (ws.version !== 1 || !Array.isArray(ws.steps)) return null
  return ws.steps as Step[]
}

/** ¿Hay un `repeat` de primer nivel? (el que `applyRepsToSteps` sobreescribe). */
function hasTopLevelRepeat(structure: Json | null): boolean {
  return topLevelSteps(structure)?.some((s) => s.type === "repeat") ?? false
}

/**
 * Nº de series de la semilla: `reps` del primer `repeat` de primer nivel, o 1 si
 * la estructura no tiene ninguno (un continuo es "una serie").
 */
function seedSeriesCount(structure: Json | null): number {
  const steps = topLevelSteps(structure)
  const repeatStep = steps?.find((s) => s.type === "repeat")
  const reps = repeatStep?.reps
  return typeof reps === "number" && reps >= 1 ? reps : 1
}

/**
 * MEDIDA DE LA SEMILLA en una dimensión — el número contra el que multiplica el
 * factor en modo `"relative"`. Devuelve `null` cuando la semilla no se puede
 * medir; el caller devuelve entonces la estructura INTACTA (nunca inventa un
 * valor absoluto).
 *
 * - `"reps"`        → nº de series del primer `repeat` de primer nivel.
 *                     Sin `repeat` → null.
 * - `"duration_s"` / `"distance_m"` → total EXPANDIDO de la serie principal:
 *                     `reps × Σ(medida de los interval hijos)`. Sin `repeat`, la
 *                     serie principal son los `interval` de primer nivel (reps=1).
 *
 * ### Qué se mide y por qué (tiene que casar con lo que se ESCRIBE)
 *
 * Se miden exactamente los pasos que `applyValueToStructure` reescribe: los
 * `interval` de la serie principal. Por eso quedan FUERA:
 *
 * - **`rest`** — el descanso no es trabajo y no se escala aquí; su progresión es
 *   otra mecánica (`applyRestProgression`).
 * - **`ramp`** — LIMITACIÓN CONOCIDA, heredada de `summarizeWorkload`
 *   (`lib/workouts/progression.ts:286-289`), que también ignora las rampas. Una
 *   rampa no se puede escalar sin decidir si se estira el tiempo o se mueven las
 *   zonas, así que ni se mide ni se toca. Consecuencia real y visible: los ~49
 *   entrenos de bici Z6 que son SOLO rampa devuelven `null` aquí y salen
 *   IDÉNTICOS en los 10 niveles. Es deliberado: preferimos un escalado que no
 *   ocurre (y se ve) a uno inventado que sobreescribe el entreno del entrenador.
 * - **`repeat` anidados dentro de la serie principal** — `applyValueToStructure`
 *   tampoco baja a ellos; si la serie principal solo contiene repeats anidados,
 *   la medida es 0 → `null` → estructura intacta.
 */
function seedMeasureFor(
  structure: Json | null,
  dimension: ScalingDimension,
): number | null {
  const steps = topLevelSteps(structure)
  if (!steps) return null

  const repeatStep = steps.find((s) => s.type === "repeat")

  if (dimension === "reps") {
    const reps = repeatStep?.reps
    return typeof reps === "number" && reps >= 1 ? reps : null
  }

  const targetSteps = repeatStep?.children ?? steps
  const reps = repeatStep ? (repeatStep.reps ?? 1) : 1

  let perRep = 0
  for (const s of targetSteps) {
    if (s.type !== "interval") continue
    const v = dimension === "distance_m" ? s.distance_m : s.duration_s
    if (typeof v === "number" && v > 0) perRep += v
  }

  if (perRep <= 0) return null
  return perRep * reps
}

/* -------------------------------------------------------------------------- */
/* Cuantización a UNIDAD LEGIBLE                                               */
/* -------------------------------------------------------------------------- */

/**
 * Redondea el valor computado a una unidad que un entrenador escribiría.
 *
 * Sin esto el escalado relativo produce basura ilegible: un 45' × 0.827 sale
 * `37'12"` y un × 0.747 sale `33'36"`. Nadie prescribe eso.
 *
 * Criterio (documentado a propósito, es una decisión de producto):
 * - **`reps`** → entero ≥ 1. Media serie no existe; y si la regla computa 0
 *   series se deja 1 (una serie menos, nunca "ninguna serie").
 * - **`distance_m`** → múltiplo de 25, mínimo 25. Es el largo de piscina; en
 *   carrera 25 m también es el escalón natural. La piscina MANDA: en series
 *   cortas el redondeo puede alejar el resultado del factor teórico (100 m ×
 *   0.364 = 36.4 → 25), y es lo correcto — 36 m no se pueden nadar.
 * - **`duration_s`** → tres bandas, porque la unidad legible depende de la
 *   escala del esfuerzo:
 *   - `≥ 3'` → minuto entero (mata los `37'12"`).
 *   - `30" – 3'` → medio minuto (`1'30"`, `2'`, `2'30"`).
 *   - `< 30"` → múltiplo de 5 s, mínimo 5 s. Un sprint neuromuscular de 15" NO
 *     puede redondearse a 30": duplicaría el esfuerzo.
 */
function quantizeForDimension(dimension: ScalingDimension, rawValue: number): number {
  if (!Number.isFinite(rawValue)) return dimension === "distance_m" ? 25 : 1

  // Limpiar ruido de coma flotante ANTES de cuantizar: `800 × 0.6` es
  // 480.00000000000006, y al dividir entre 25 da 19.2000000000000004 → redondea
  // a 19 → 475 en vez de 480. Un descanso de 5 m por un épsilon.
  const value = Math.round(rawValue * 1e6) / 1e6

  if (dimension === "reps") {
    return Math.max(1, Math.round(value))
  }

  if (dimension === "distance_m") {
    return Math.max(25, roundTo25(value))
  }

  // duration_s
  if (value >= 180) return Math.max(60, Math.round(value / 60) * 60)
  if (value >= 30) return Math.max(30, Math.round(value / 30) * 30)
  return Math.max(5, Math.round(value / 5) * 5)
}

/**
 * ¿La serie principal es UN único `interval` de tiempo ejecutado UNA sola vez?
 * Es la forma del "N' continuo Zx" de bici/carrera (con o sin el `1x` que
 * emiten los generadores): el valor cuantizado ES la duración de la sesión
 * entera, no una pieza. Espeja exactamente el caso "un solo interval → set
 * directo" de `applyDurationToSteps`: solo cuando esa rama va a escribir el
 * valor tal cual tiene sentido tratarlo como duración de sesión.
 */
function isSingleContinuousInterval(structure: Json | null): boolean {
  const steps = topLevelSteps(structure)
  if (!steps) return false
  const repeatStep = steps.find((s) => s.type === "repeat")
  if (repeatStep && (repeatStep.reps ?? 1) > 1) return false
  const targetSteps = repeatStep?.children ?? steps
  const intervals = targetSteps.filter((s) => s.type === "interval" && s.duration_s !== undefined)
  return intervals.length === 1
}

/**
 * Cuantización con CONSCIENCIA DE SESIÓN (petición del coach, 2026-08-03): si
 * el valor escalado es la duración de un CONTINUO de bici/carrera (un único
 * interval de tiempo, una sola vez), se redondea a VALORES DE ENTRENADOR —
 * bandas ≤60'→5' · 60-120'→10' · >120'→15', ver lib/workouts/coach-duration.ts
 * — porque ese número se lee tal cual como "la sesión": un 170' continuo Z2
 * escalado a N8 (×0,89) salía `151' continuo Z2` y debe salir `150'`. En
 * cualquier otro caso delega en la cuantización fina de `quantizeForDimension`.
 *
 * Guardas deliberadas (todas decisiones de doctrina, no optimizaciones):
 * - SOLO `duration_s`: la natación va en metros y su redondeo propio es la
 *   piscina (`roundTo25` / commit 022bcad) — no se toca.
 * - Series fraccionadas NO: un 12' dentro de un 3x12' es un valor de
 *   entrenador legítimo; el redondeo de sesión lo distorsionaría.
 * - SOLO a partir de COACH_ROUNDING_MIN_SESSION_MINUTES: un continuo corto de
 *   calidad (p.ej. 15' Z4) es una pieza, no una sesión — conserva el minuto.
 * - SOLO si el valor CAMBIA respecto a la semilla: en el nivel ancla (factor
 *   1,00) y en semanas sin progresión el número es el que escribió el coach, y
 *   el redondeo de entrenador es para dosis GENERADAS, nunca para reescribir
 *   la mano del coach ("el coach edita una isla").
 */
function quantizeSessionAware(
  dimension: ScalingDimension,
  rawValue: number,
  structure: Json | null,
  seedPerSeries: number,
): number {
  if (
    dimension === "duration_s" &&
    Number.isFinite(rawValue) &&
    rawValue >= COACH_ROUNDING_MIN_SESSION_MINUTES * 60 &&
    Math.abs(rawValue - seedPerSeries) > 1e-6 &&
    isSingleContinuousInterval(structure)
  ) {
    return roundCoachSessionSeconds(rawValue)
  }
  return quantizeForDimension(dimension, rawValue)
}

/* -------------------------------------------------------------------------- */
/* Progresión de DENSIDAD (el descanso se acorta, el trabajo no se toca)       */
/* -------------------------------------------------------------------------- */

/**
 * Acorta los descansos semana a semana sin tocar el trabajo.
 *
 * Es la mecánica del trabajo neuromuscular (Z7/Z8): las mismas series, los
 * mismos metros, pero cada semana con menos recuperación — "R' 5' → 3' →
 * desaparece". Lo que progresa es la DENSIDAD, no el volumen.
 *
 * - `descanso(semana) = descanso_semilla × factor_per_week^(semana - 1)`,
 *   con suelo `min_s`.
 * - En la semana de DESCARGA se vuelve al descanso de la semana 1: descargar es
 *   bajar la densidad, no subirla.
 * - `factor_per_week` fuera de (0, 1] → no-op (la estructura sale igual).
 *
 * Solo toca los pasos `rest` con `duration_s` (el descanso en metros —"50 suave"—
 * y el `send_off_s` de natación se dejan como están: cambiarlos reescribiría el
 * trabajo). Recorre los `repeat` recursivamente.
 */
function applyRestProgression(
  structure: Json,
  rest: RestProgression,
  weekInMeso: number,
  isDeload: boolean,
): Json {
  const factor = rest.factor_per_week
  if (!Number.isFinite(factor) || factor <= 0 || factor > 1) return structure

  // Descarga → descanso de la semana 1. Semanas < 1 se tratan como la 1.
  const week = isDeload ? 1 : Math.max(1, weekInMeso)
  const multiplier = Math.pow(factor, week - 1)
  if (multiplier === 1) return structure

  // Suelo mínimo 1 s: un `rest` con duration_s = 0 no valida contra el esquema
  // (`z.number().positive()`), así que el descanso puede encogerse mucho pero no
  // desaparecer. Quitarlo del todo es un cambio ESTRUCTURAL, no de densidad.
  const floor = Number.isFinite(rest.min_s) && rest.min_s > 1 ? rest.min_s : 1

  const cloned: Json = JSON.parse(JSON.stringify(structure))
  const steps = topLevelSteps(cloned)
  if (!steps) return cloned

  const visit = (list: Step[]): void => {
    for (const step of list) {
      if (step.type === "repeat" && step.children) {
        visit(step.children)
      } else if (step.type === "rest" && typeof step.duration_s === "number" && step.duration_s > 0) {
        const original = step.duration_s
        // Múltiplos de 5 s: un descanso de `1'41"` no lo escribe nadie; `1'40"` sí.
        // Acotado entre el suelo y el descanso de la semilla — acortar, nunca alargar.
        const shortened = Math.round((original * multiplier) / 5) * 5
        step.duration_s = Math.min(original, Math.max(floor, shortened))
      }
    }
  }
  visit(steps)

  return cloned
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
