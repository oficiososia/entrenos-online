/**
 * Regla de escalado determinista por (zona × metodología × fase).
 *
 * Este módulo es PURO: sin DB, sin server-only. Puede importarse desde
 * cualquier contexto (cliente o servidor).
 *
 * ## Doctrina del coach
 *
 * El escalado ancla→NL reduce magnitud al bajar de nivel. La "dirección de la
 * escalera" depende de:
 *
 * - **Zona**: las zonas de CALIDAD y ALTA (Z4–Z8) comprimen más entre niveles
 *   porque los principiantes no pueden sostener el volumen de los expertos en
 *   alta intensidad. Las AERÓBICAS (Z1–Z3) escalan de forma más suave. Pero la
 *   zona no solo cambia CUÁNTO se comprime: cambia QUÉ PALANCA se mueve (series
 *   vs. medida de la serie) y CÓMO progresa la semana — ver "las tres mecánicas".
 *
 * - **Metodología**: afecta cuánto varía el volumen por zona entre niveles.
 *   - "polarized": Z1/Z2 amplias, Z3 mínima → comprimir Z3–Z5 fuerte.
 *   - "threshold"/"sweet-spot": Z3–Z4 son el núcleo → comprimir Z5–Z8 fuerte.
 *   - "pyramidal": distribución intermedia.
 *   - Por defecto (sin metodología o desconocida): tablas medias.
 *
 * - **Fase**: determina el techo de volumen (N10 en fase pico > fase base),
 *   pero la **proporción** entre niveles es estable por zona. La fase puede
 *   afectar el `increment` semanal (fases de build tienen mayor rampa).
 *
 * ## La regla se emite en modo RELATIVO
 *
 * `base` e `increment` son **factores adimensionales** (el nivel ancla = 1.00),
 * no valores absolutos, y la regla lleva `mode: "relative"`. El valor final lo
 * calcula `resolveWithRule` contra la MEDIDA DE LA SEMILLA:
 * `objetivo(nivel) = medidaDeLaSemilla × factor(nivel)`.
 *
 * Antes se emitían absolutos con un `REFERENCE_VALUE` inventado (10 reps / 3600 s)
 * porque este módulo no conoce la estructura. Consecuencia medida: `8x100`,
 * `4x1'` y `14x50` colapsaban a la MISMA escalera; `10x200 Z2` salía `10x3600`
 * (36 km); un `4x10'` de bici salía 4 h. En modo relativo la semilla manda.
 *
 * ## Tablas de escalado — MEDIDAS vs. HEURÍSTICAS
 *
 * Las dos tablas de intensidad alta están **medidas** sobre 2.466 entrenos
 * reales del entrenador. Las aeróbicas NO: no hay datos suficientes y se
 * conservan las heurísticas anteriores, marcadas como tales en el código para
 * que nadie las confunda con lo medido.
 *
 * | Zona    | tier           | N1/N10 | Origen                                   |
 * |---------|----------------|--------|------------------------------------------|
 * | Z1–Z2   | aerobic        | 0.50   | heurística NO validada (sin datos)       |
 * | Z3      | threshold      | 0.45   | heurística NO validada (sin datos)       |
 * | Z4–Z5   | quality        | 0.364  | MEDIDO — n=50 grupos / 5 familias        |
 * | Z6      | highzone       | 0.40   | MEDIDO — n=148 / 16 familias / 3 disc.   |
 * | Z7–Z8   | neuromuscular  | 0.40   | MEDIDO (misma muestra alta) + densidad   |
 *
 * ## Las tres mecánicas (una por familia de zonas)
 *
 * 1. **Aeróbico (Z1/Z2)** — escala por NIVEL pero **no progresa por semana**
 *    (`increment = 0`). Doctrina P13: en base, zona + duración ya son la
 *    prescripción completa; el volumen lo mueve el plan, no el bloque.
 * 2. **Calidad (Z4/Z5)** — la palanca es la **MEDIDA de la serie**
 *    (`duration_s`/`distance_m`), NO el nº de repeticiones. Medido: el ratio de
 *    repeticiones apenas se mueve (N1 = 0.80) mientras el volumen cae a 0.36 —
 *    el entrenador mantiene el nº de series y cambia cuánto dura cada una.
 * 3. **Neuromuscular (Z7/Z8)** — el trabajo total **no crece** entre semanas
 *    (`increment = 0`); lo que progresa es la **densidad**: `rest_progression`
 *    acorta el descanso semana a semana con el trabajo fijo.
 *
 * ## Dimensión emitida
 *
 * `"duration_s"` significa aquí "la MEDIDA de la serie": `resolveWithRule` la
 * corrige a `distance_m` cuando la estructura va en metros (natación). Solo las
 * zonas cuya palanca es el nº de series (Z6–Z8) emiten `"reps"`.
 */

import type { ProgressionRules, RestProgression } from "@/lib/library/block-resolver"

/* -------------------------------------------------------------------------- */
/* Tipos de entrada                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Códigos de zona soportados (Z1–Z8).
 * Mapeado desde `zones.code` en la DB.
 */
export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8"

/**
 * Códigos de metodología de entrenamiento conocidos.
 * Null/undefined = sin metodología → usar tablas medias.
 */
export type MethodologyCode =
  | "polarized"
  | "threshold"
  | "sweet_spot"
  | "pyramidal"
  | "block"
  | "linear"
  | string    // otros códigos no conocidos → fallback a defaults medios
  | null
  | undefined

/**
 * Fases de periodización conocidas (real + legacy).
 * Null/undefined → usar factores medios de fase.
 */
export type PhaseCode =
  | "base"
  | "especifico"
  | "pico"
  | "descarga"
  | "transicion"
  | "mantenimiento"
  // legacy
  | "build"
  | "peak"
  | "race"
  | string
  | null
  | undefined

/* -------------------------------------------------------------------------- */
/* Constantes internas                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Factor nivel → fracción del volumen del nivel ancla (N10 por defecto).
 * Indexado por nivel (1..10); la última entrada es 1.00 por construcción.
 *
 * Cada entrada es [N1, N2, …, N10] con valores en (0, 1].
 */

/**
 * **[heurística NO validada — sin datos del coach]**
 *
 * Z1–Z2. No hay muestra suficiente de series aeróbicas agrupadas por familia
 * para medir la escalera, así que se conserva la curva anterior tal cual. NO
 * confundir con las tablas medidas de abajo.
 */
const LEVEL_FACTORS_AEROBIC: readonly number[] = [
  0.50, 0.56, 0.62, 0.67, 0.72, 0.77, 0.83, 0.89, 0.94, 1.00,
] as const

/**
 * **[heurística NO validada — sin datos del coach]**
 *
 * Z3. Mismo caso que la aeróbica: sin datos, curva heredada.
 */
const LEVEL_FACTORS_THRESHOLD: readonly number[] = [
  0.45, 0.51, 0.57, 0.62, 0.68, 0.74, 0.80, 0.86, 0.93, 1.00,
] as const

/**
 * **MEDIDO** sobre los entrenos reales del entrenador — zona CALIDAD (Z4–Z5).
 * n = 50 grupos / 5 familias.
 *
 * Curva CONTINUA (no escalonada): a diferencia de la zona alta, aquí cada nivel
 * tiene su propio volumen. El volumen cae hasta 0.364 en N1 mientras el nº de
 * repeticiones apenas baja (0.80) — por eso la palanca de esta zona es la
 * MEDIDA de la serie, no las series (ver `getDimensionForZone`).
 */
const LEVEL_FACTORS_QUALITY: readonly number[] = [
  0.364, 0.364, 0.436, 0.458, 0.553, 0.661, 0.727, 0.806, 0.909, 1.00,
] as const

/**
 * **MEDIDO** sobre los entrenos reales del entrenador — zona ALTA (Z6–Z8).
 * n = 148 grupos / 16 familias / 3 disciplinas. Es la tabla más fiable.
 *
 * Curva ESCALONADA POR PARES: el entrenador no distingue N1 de N2, ni N3 de N4…
 * Trabaja con 5 peldaños reales (0.40 / 0.50 / 0.60 / 0.80 / 1.00) y asigna dos
 * niveles a cada uno. Reproducirlo es reproducir su método, no suavizarlo.
 */
const LEVEL_FACTORS_HIGHZONE: readonly number[] = [
  0.40, 0.40, 0.50, 0.50, 0.60, 0.60, 0.80, 0.80, 1.00, 1.00,
] as const

/**
 * **[heurística NO validada — sin datos del coach]**
 *
 * Progresión de DENSIDAD del trabajo neuromuscular (Z7/Z8): el descanso se
 * acorta un 25 % compuesto por semana (sem1 ×1, sem2 ×0.75, sem3 ×0.5625) con
 * suelo de 30 s, y el trabajo se queda fijo. La forma de la mecánica sí viene
 * del entrenador ("R' 5' → 3' → …"); los números concretos NO están medidos.
 */
const NEUROMUSCULAR_REST_PROGRESSION: RestProgression = {
  factor_per_week: 0.75,
  min_s: 30,
}

/** Multiplicador de incremento semanal por fase. 1.0 = normal. */
const PHASE_INCREMENT_MULT: Record<string, number> = {
  base: 0.8,
  especifico: 1.0,
  pico: 1.2,
  descarga: 0.5,
  transicion: 0.5,
  mantenimiento: 0.6,
  // legacy
  build: 1.0,
  peak: 1.2,
  race: 0.5,
}

/* -------------------------------------------------------------------------- */
/* Helpers internos                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Familia de zonas con mecánica de escalado propia.
 *
 * `neuromuscular` (Z7/Z8) se separó de `highzone` (Z6): comparten la escalera
 * MEDIDA por niveles, pero su progresión semanal es distinta — el trabajo se
 * queda fijo y lo que progresa es la densidad (ver `NEUROMUSCULAR_REST_PROGRESSION`).
 */
type ZoneTier = "aerobic" | "threshold" | "quality" | "highzone" | "neuromuscular"

function getZoneTier(zoneCode: string): ZoneTier {
  switch (zoneCode) {
    case "Z1":
    case "Z2":
      return "aerobic"
    case "Z3":
      return "threshold"
    case "Z4":
    case "Z5":
      return "quality"
    case "Z6":
      return "highzone"
    case "Z7":
    case "Z8":
      return "neuromuscular"
    default:
      return "quality" // fallback seguro
  }
}

function getLevelFactors(
  tier: ZoneTier,
  methodology: MethodologyCode,
): readonly number[] {
  // NOTA: el re-ruteo por metodología es anterior a las tablas medidas y NO está
  // validado; sustituye una tabla MEDIDA (quality/highzone) por otra heurística.
  // Se conserva por compatibilidad, pero es candidato a revisión con datos.

  // Metodología polarizada: Z3 prácticamente vacía → comprimirla más (quality tier)
  if (methodology === "polarized") {
    if (tier === "threshold") return LEVEL_FACTORS_QUALITY
    if (tier === "aerobic") return LEVEL_FACTORS_AEROBIC
    return LEVEL_FACTORS_HIGHZONE
  }

  // Threshold / sweet-spot: Z3–Z4 son el núcleo → escalan suave; Z5–Z8 fuerte
  if (methodology === "threshold" || methodology === "sweet_spot") {
    if (tier === "aerobic") return LEVEL_FACTORS_AEROBIC
    if (tier === "threshold") return LEVEL_FACTORS_AEROBIC
    if (tier === "quality") return LEVEL_FACTORS_THRESHOLD
    return LEVEL_FACTORS_QUALITY
  }

  // Todos los demás (pyramidal, block, linear, desconocidos): tablas medias
  switch (tier) {
    case "aerobic":
      return LEVEL_FACTORS_AEROBIC
    case "threshold":
      return LEVEL_FACTORS_THRESHOLD
    case "quality":
      return LEVEL_FACTORS_QUALITY
    case "highzone":
    case "neuromuscular":
      return LEVEL_FACTORS_HIGHZONE
  }
}

/**
 * Palanca de escalado por familia de zonas.
 *
 * - Aeróbico / umbral / **calidad** → `"duration_s"`, que aquí significa "la
 *   MEDIDA de la serie": `resolveWithRule` la corrige a `distance_m` si la
 *   estructura va en metros. En calidad esto es un CAMBIO deliberado: antes
 *   emitía `"reps"` y quitaba series, pero lo medido dice que el entrenador
 *   conserva el nº de series (ratio 0.80 en N1) y cambia su duración/distancia
 *   (ratio de volumen 0.364).
 * - Z6–Z8 → `"reps"`: en la zona alta la palanca SÍ es el nº de series (la
 *   duración de un sprint no se negocia; se hacen más o menos).
 */
function getDimensionForZone(tier: ZoneTier): ProgressionRules["dimension"] {
  if (tier === "highzone" || tier === "neuromuscular") return "reps"
  return "duration_s"
}

/**
 * ¿Progresa el volumen semana a semana en esta familia de zonas?
 *
 * - Aeróbico (Z1/Z2) → NO. Doctrina P13: zona + duración es la prescripción
 *   completa; el bloque no crece solo dentro del mesociclo.
 * - Neuromuscular (Z7/Z8) → NO en volumen; progresa la DENSIDAD vía
 *   `rest_progression` (el descanso se acorta con el trabajo fijo).
 */
function progressesWeekly(tier: ZoneTier): boolean {
  return tier !== "aerobic" && tier !== "neuromuscular"
}

function getIncrementMult(phase: PhaseCode): number {
  if (!phase) return 1.0
  return PHASE_INCREMENT_MULT[phase as string] ?? 1.0
}

/**
 * Factor del nivel ANCLA — el divisor de renormalización.
 *
 * La semilla (la estructura que crea el autor) representa el nivel `anchorLevel`.
 * Dividir cada factor por el del ancla hace que
 * `factor[anchorLevel] / anchorFactor = 1.0`, de modo que el ancla conserva su
 * volumen y el resto de niveles escalan relativos a él (por encima > ancla, por
 * debajo < ancla).
 *
 * Fuera de rango → 1.0. Con `anchorLevel = 10`, `factors[9]` ya vale 1.0 en todas
 * las tablas, así que el divisor es 1.0 y el resultado es idéntico al histórico
 * (retrocompatible: N10 = techo canónico).
 */
function anchorFactor(factors: readonly number[], anchorLevel: number): number {
  if (!Number.isFinite(anchorLevel) || anchorLevel < 1 || anchorLevel > 10) return 1.0
  return factors[anchorLevel - 1]
}

/* -------------------------------------------------------------------------- */
/* Función principal exportada                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Produce la regla de escalado determinista por defecto para una familia.
 *
 * Se usa cuando `workout_families.scaling_rule` es NULL. El resultado es
 * compatible con `ProgressionRules` y se puede pasar directamente a
 * `resolveWithRule(structure, levelN, weekInMeso, rule)`.
 *
 * La regla se emite en **modo `"relative"`**: `base` e `increment` son FACTORES
 * adimensionales (el nivel ancla vale 1.00), no valores absolutos.
 * `resolveWithRule` los multiplica por la MEDIDA DE LA SEMILLA, así que dos
 * estructuras distintas producen escaleras distintas. Este módulo no conoce la
 * estructura y por eso NO puede (ni debe) emitir absolutos.
 *
 * @param zoneCode    - Código de zona (Z1–Z8). Determina la curva de escalado.
 * @param methodology - Código de metodología (o null para defaults medios).
 * @param phase       - Fase del macro (o null para incremento neutro).
 * @param anchorLevel - Nivel que representa la estructura semilla (default 10).
 *                      Renormaliza `by_level` para que `base[anchorLevel]` sea el
 *                      valor de referencia y el resto escale a ambos lados. Con 10
 *                      es idéntico al histórico (retrocompatible).
 * @returns           ProgressionRules lista para `resolveWithRule`.
 */
export function defaultScalingRule(
  zoneCode: ZoneCode | string,
  methodology: MethodologyCode = null,
  phase: PhaseCode = null,
  anchorLevel = 10,
): ProgressionRules {
  const tier = getZoneTier(zoneCode)
  const factors = getLevelFactors(tier, methodology)
  const dimension = getDimensionForZone(tier)
  const incrMult = getIncrementMult(phase)

  // Renormalización por nivel ANCLA: dividir cada factor por el del ancla, de modo
  // que factor[anchorLevel] → 1.0 y la estructura semilla represente ESE nivel.
  // Con anchorLevel = 10 el divisor es 1.0 (última entrada de todas las tablas).
  const anchorDivisor = anchorFactor(factors, anchorLevel)

  // Sobrecarga progresiva semanal: +10 % del base por semana, modulado por fase.
  // En aeróbico y neuromuscular es 0 (ver `progressesWeekly`).
  const weeklyGrowth = progressesWeekly(tier) ? 0.10 * incrMult : 0

  const by_level: Record<string, { base: number; increment: number }> = {}
  for (let n = 1; n <= 10; n++) {
    // base/increment son FACTORES, no valores: nada de REFERENCE_VALUE ni de
    // `Math.max(1, …)` (un suelo de 1 sobre un factor lo destruiría). Se redondean
    // a 4 decimales para que la regla persistida en JSON sea estable y legible.
    const base = round4(factors[n - 1] / anchorDivisor) // n-1: el array es 0-indexed
    const increment = round4(base * weeklyGrowth)
    by_level[`N${n}`] = { base, increment }
  }

  return {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension,
    mode: "relative",
    by_level,
    // Z7/Z8: el trabajo no crece, crece la densidad.
    ...(tier === "neuromuscular"
      ? { rest_progression: NEUROMUSCULAR_REST_PROGRESSION }
      : {}),
  }
}

/** Redondeo a 4 decimales: estabiliza los factores persistidos en JSON. */
function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/**
 * Devuelve el factor de escalado NL/N(ancla) para una zona y metodología dadas.
 * Utilidad para tests y para el motor de propagación cuando quiere aplicar
 * el factor directamente sobre la estructura (en lugar de a través de by_level).
 *
 * @param levelN      - Nivel objetivo (1..10).
 * @param zoneCode    - Código de zona (Z1–Z8).
 * @param methodology - Código de metodología (o null para defaults medios).
 * @param anchorLevel - Nivel ancla (default 10). El factor del ancla es 1.0.
 */
export function levelFactor(
  levelN: number,
  zoneCode: ZoneCode | string,
  methodology: MethodologyCode = null,
  anchorLevel = 10,
): number {
  const tier = getZoneTier(zoneCode)
  const factors = getLevelFactors(tier, methodology)
  if (levelN < 1 || levelN > 10) return 1.0
  return factors[levelN - 1] / anchorFactor(factors, anchorLevel)
}
