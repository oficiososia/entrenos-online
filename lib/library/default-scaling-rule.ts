/**
 * Regla de escalado determinista por (zona × metodología × fase).
 *
 * Este módulo es PURO: sin DB, sin server-only. Puede importarse desde
 * cualquier contexto (cliente o servidor).
 *
 * ## Doctrina del coach
 *
 * El escalado N10→NL reduce magnitud al bajar de nivel. La "dirección de la
 * escalera" depende de:
 *
 * - **Zona**: las zonas de CALIDAD (Z4–Z8) comprimen más entre niveles porque
 *   los principiantes no pueden sostener el volumen de los expertos en alta
 *   intensidad. Las zonas AERÓBICAS (Z1–Z3) escalan de forma más suave.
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
 * ## Tablas de escalado
 *
 * `base` = valor (reps/s/m) para N10, semana 1 del mesociclo.
 * `increment` = crecimiento por semana (4 semanas, semana 4 = deload).
 *
 * Los factores por nivel (NL / N10) producen las siguiente reducciones:
 *
 * | Zona    | N1/N10 | N5/N10 | Dirección |
 * |---------|--------|--------|-----------|
 * | Z1–Z2   | 0.50   | 0.75   | suave     |
 * | Z3      | 0.45   | 0.70   | media     |
 * | Z4–Z5   | 0.40   | 0.65   | fuerte    |
 * | Z6–Z8   | 0.35   | 0.60   | muy fuerte|
 *
 * **Nota de implementación**: la dimensión por defecto es `"reps"` para zonas
 * de calidad (repeticiones de intervalos) y `"duration_s"` para zonas aeróbicas
 * (volumen en tiempo). `distance_m` se activa solo cuando la estructura base
 * tenga distancias; como `defaultScalingRule` no conoce la estructura, se
 * mantiene la dimensión configurada o se usa `"reps"` como fallback seguro.
 * El motor de propagación puede sobrescribir la dimensión si detecta que la
 * estructura canónica mide distancia.
 */

import type { ProgressionRules } from "@/lib/library/block-resolver"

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
 * Factor nivel → fracción del valor N10.
 * Indexado por nivel (1..10); N10 = 1.0 (canónico).
 *
 * Cada entrada es [N1, N2, …, N10] con valores en (0, 1].
 */
const LEVEL_FACTORS_AEROBIC: readonly number[] = [
  0.50, 0.56, 0.62, 0.67, 0.72, 0.77, 0.83, 0.89, 0.94, 1.00,
] as const

const LEVEL_FACTORS_THRESHOLD: readonly number[] = [
  0.45, 0.51, 0.57, 0.62, 0.68, 0.74, 0.80, 0.86, 0.93, 1.00,
] as const

const LEVEL_FACTORS_QUALITY: readonly number[] = [
  0.40, 0.47, 0.53, 0.58, 0.64, 0.70, 0.77, 0.84, 0.92, 1.00,
] as const

const LEVEL_FACTORS_HIGHZONE: readonly number[] = [
  0.35, 0.42, 0.49, 0.55, 0.61, 0.68, 0.75, 0.83, 0.91, 1.00,
] as const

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

function getZoneTier(zoneCode: string): "aerobic" | "threshold" | "quality" | "highzone" {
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
    case "Z7":
    case "Z8":
      return "highzone"
    default:
      return "quality" // fallback seguro
  }
}

function getLevelFactors(
  tier: "aerobic" | "threshold" | "quality" | "highzone",
  methodology: MethodologyCode,
): readonly number[] {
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
      return LEVEL_FACTORS_HIGHZONE
  }
}

function getDimensionForZone(tier: "aerobic" | "threshold" | "quality" | "highzone"): ProgressionRules["dimension"] {
  // Zonas aeróbicas → escalar en tiempo
  if (tier === "aerobic" || tier === "threshold") return "duration_s"
  // Zonas de calidad → escalar en repeticiones (número de series)
  return "reps"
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
 * El valor `base` de cada nivel es la fracción correspondiente del N10.
 * Como `defaultScalingRule` no conoce el valor absoluto de N10 (eso está en la
 * estructura), asumimos un valor de referencia de **10 unidades** (reps) o
 * **3600 segundos** (1h, para duration_s). El motor de propagación computa el
 * valor real desde la estructura del N10 y aplica el factor de nivel
 * directamente sobre la estructura (vía `applyValueToStructure`), así que el
 * `base` aquí es el **multiplicador relativo × 10** — un número sin dimensión
 * que el motor normaliza.
 *
 * **Uso concreto**: en `propagateFamily`, la regla default se usa como fuente de
 * factores de nivel (NL/N10). El motor de propagación escala la estructura
 * canónica proporcionalmente usando esos factores, no los valores absolutos
 * de `base`.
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

  // Construcción del by_level: base = factorNormalizado × REFERENCE_VALUE
  // increment = base × 0.1 × incrMult (10% del base por semana, ajustado por fase)
  const REFERENCE_VALUE = dimension === "duration_s" ? 3600 : 10

  // Renormalización por nivel ANCLA: dividir cada factor por el del ancla, de modo
  // que factor[anchorLevel] → 1.0 y la estructura semilla represente ESE nivel.
  // Con anchorLevel = 10 el divisor es 1.0 → by_level idéntico al histórico.
  const anchorDivisor = anchorFactor(factors, anchorLevel)

  const by_level: Record<string, { base: number; increment: number }> = {}
  for (let n = 1; n <= 10; n++) {
    const factor = factors[n - 1] / anchorDivisor  // n-1 porque el array es 0-indexed
    const base = Math.max(1, Math.round(REFERENCE_VALUE * factor))
    const increment = Math.max(0, Math.round(base * 0.10 * incrMult))
    by_level[`N${n}`] = { base, increment }
  }

  return {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension,
    by_level,
  }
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
