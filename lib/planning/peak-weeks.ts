/**
 * Clasificación semana a semana de un mesociclo según su loading pattern.
 *
 * Modelo TrainingPeaks-ATP: cada mesociclo se descompone en ciclos de carga
 * (CARGA → IMPACTO → REC) cuya forma depende del nivel del atleta:
 *
 *   - 4+1 (principiante / base):   3 CARGA + 1 IMPACTO + 1 REC  (5 sem/ciclo)
 *   - 3+1 (intermedio / build):    2 CARGA + 1 IMPACTO + 1 REC  (4 sem/ciclo)
 *   - 2+1 (avanzado / peak):       1 CARGA + 1 IMPACTO + 1 REC  (3 sem/ciclo)
 *   - 1+1 (intensivo):             1 IMPACTO + 1 REC            (2 sem/ciclo)
 *   - custom:                      no determinable algorítmicamente
 *
 * Si `duration_weeks` no es múltiplo exacto del ciclo, las semanas sobrantes
 * se rellenan como CARGA al final (sin pico extra). Esto modela el caso típico
 * de un mesociclo de 12 sem con patrón 4+1: 2 ciclos completos + 2 sem extra.
 *
 * Si el mesociclo termina en mitad de un ciclo justo en la semana IMPACTO,
 * el pico ocurre sin la sem REC posterior (caso 4 sem con 4+1, p.ej.).
 *
 * Sin imports de servidor — reutilizable en cliente y servidor.
 */

export type LoadingPattern = "4+1" | "3+1" | "2+1" | "1+1" | "custom";

/** Coincide con `microcycle_type` en la base de datos. */
export type WeekType = "CARGA" | "IMPACTO" | "REC";

export type WeekSlot = {
  /** Número de semana dentro del mesociclo (1-indexed). */
  week_number: number;
  type: WeekType;
  /** true en la semana IMPACTO (último loading week del ciclo). */
  is_peak: boolean;
  /** true en la semana REC. */
  is_deload: boolean;
  /**
   * Multiplicador de intensidad:
   *   - 0.7  → primera CARGA del ciclo
   *   - 0.85 → CARGA intermedia del ciclo
   *   - 1.0  → IMPACTO (pico)
   *   - 0.5  → REC (deload)
   */
  intensity_multiplier: number;
  /** Índice del ciclo dentro del mesociclo (0-indexed). */
  ciclo_index: number;
  /** Posición dentro del ciclo (0-indexed). */
  position_in_ciclo: number;
};

export type ComputePeakWeeksInput = {
  /** Total de semanas del mesociclo (4 a 12 típicamente). */
  duration_weeks: number;
  loading_pattern: LoadingPattern;
};

/**
 * Plantilla de un ciclo según patrón. Cada entrada describe la semana
 * dentro del ciclo (posición 0..N).
 */
type CycleTemplate = {
  type: WeekType;
  intensity_multiplier: number;
}[];

const CYCLE_TEMPLATES: Record<Exclude<LoadingPattern, "custom">, CycleTemplate> = {
  "4+1": [
    { type: "CARGA", intensity_multiplier: 0.7 },
    { type: "CARGA", intensity_multiplier: 0.85 },
    { type: "CARGA", intensity_multiplier: 0.85 },
    { type: "IMPACTO", intensity_multiplier: 1.0 },
    { type: "REC", intensity_multiplier: 0.5 },
  ],
  "3+1": [
    { type: "CARGA", intensity_multiplier: 0.7 },
    { type: "CARGA", intensity_multiplier: 0.85 },
    { type: "IMPACTO", intensity_multiplier: 1.0 },
    { type: "REC", intensity_multiplier: 0.5 },
  ],
  "2+1": [
    { type: "CARGA", intensity_multiplier: 0.7 },
    { type: "IMPACTO", intensity_multiplier: 1.0 },
    { type: "REC", intensity_multiplier: 0.5 },
  ],
  "1+1": [
    { type: "IMPACTO", intensity_multiplier: 1.0 },
    { type: "REC", intensity_multiplier: 0.5 },
  ],
};

const VALID_PATTERNS: readonly LoadingPattern[] = [
  "4+1",
  "3+1",
  "2+1",
  "1+1",
  "custom",
];

/**
 * Devuelve la clasificación semana a semana del mesociclo.
 */
export function computePeakWeeks(
  input: ComputePeakWeeksInput,
): WeekSlot[] {
  const { duration_weeks, loading_pattern } = input;

  if (!VALID_PATTERNS.includes(loading_pattern)) {
    throw new Error(
      `Loading pattern inválido: "${String(loading_pattern)}". Valores válidos: 4+1, 3+1, 2+1, 1+1, custom.`,
    );
  }

  if (loading_pattern === "custom") {
    throw new Error(
      "Loading pattern 'custom' no es determinable algorítmicamente. Configure las semanas manualmente.",
    );
  }

  if (!Number.isFinite(duration_weeks)) {
    throw new Error("duration_weeks debe ser un número finito.");
  }

  if (duration_weeks < 0) {
    throw new Error(
      `duration_weeks no puede ser negativo (recibido: ${duration_weeks}).`,
    );
  }

  if (duration_weeks === 0) {
    return [];
  }

  const template = CYCLE_TEMPLATES[loading_pattern];
  const cycleLength = template.length;
  const totalWeeks = Math.floor(duration_weeks);

  const slots: WeekSlot[] = [];

  for (let i = 0; i < totalWeeks; i++) {
    const cicloIndex = Math.floor(i / cycleLength);
    const positionInCiclo = i % cycleLength;

    let type: WeekType;
    let intensityMultiplier: number;

    if (positionInCiclo < template.length) {
      const slot = template[positionInCiclo]!;
      type = slot.type;
      intensityMultiplier = slot.intensity_multiplier;
    } else {
      // Defensivo: nunca debería ocurrir porque positionInCiclo < cycleLength.
      type = "CARGA";
      intensityMultiplier = 0.7;
    }

    slots.push({
      week_number: i + 1,
      type,
      is_peak: type === "IMPACTO",
      is_deload: type === "REC",
      intensity_multiplier: intensityMultiplier,
      ciclo_index: cicloIndex,
      position_in_ciclo: positionInCiclo,
    });
  }

  return slots;
}

/* -------------------------------------------------------------------------- */
/* assignMicrocycleTypes — secuencia de tipos de microciclo para un mesociclo */
/* -------------------------------------------------------------------------- */

/**
 * Tipos de microciclo (`microcycles.microcycle_type`). `assignMicrocycleTypes`
 * solo devuelve los cinco del motor; `ENTRADA` (17-oct-2026) solo lo pone el
 * entrenador a mano desde la fila «Tipo» del mapa de temporada: la primera
 * semana del ciclo siguiente, CARGA SUAVE (no descarga). Ver
 * `lib/periodization/microcycle-type-factors.ts` (`FACTOR_SEMANA_DE_ENTRADA`).
 */
export type MicrocycleType = "CARGA" | "IMPACTO" | "REC" | "RECU" | "AJUSTE" | "ENTRADA";

/**
 * Devuelve la secuencia de tipos de microciclo para un mesociclo.
 *
 * Wrapper puro sobre `computePeakWeeks` que extrae solo el campo `type`
 * de cada semana. Reutiliza `CYCLE_TEMPLATES` via `computePeakWeeks`; no
 * duplica logica.
 *
 * `loadingPattern` acepta los mismos valores que `LoadingPattern`:
 *   "4+1" | "3+1" | "2+1" | "1+1"
 *
 * Si `loadingPattern` es `null`, `undefined` o `"custom"`, se usa "3+1"
 * como patron por defecto (intermedio, el mas comun en tri/run amateurs).
 *
 * Ejemplos:
 *   assignMicrocycleTypes(4, "3+1")  → ["CARGA","CARGA","IMPACTO","REC"]
 *   assignMicrocycleTypes(4, "2+1")  → ["CARGA","IMPACTO","REC","CARGA"]
 *   assignMicrocycleTypes(0, "3+1")  → []
 *
 * @param numWeeks       Numero de semanas del mesociclo (>= 0).
 * @param loadingPattern Patron de carga. null/undefined/"custom" → default "3+1".
 * @returns Array de MicrocycleType con un elemento por semana.
 */
export function assignMicrocycleTypes(
  numWeeks: number,
  loadingPattern: string | null | undefined,
): MicrocycleType[] {
  const resolvedPattern: Exclude<LoadingPattern, "custom"> =
    loadingPattern == null ||
    loadingPattern === "custom" ||
    !(VALID_PATTERNS as readonly string[]).includes(loadingPattern)
      ? "3+1"
      : (loadingPattern as Exclude<LoadingPattern, "custom">);

  const slots = computePeakWeeks({
    duration_weeks: numWeeks,
    loading_pattern: resolvedPattern,
  });

  return slots.map((s) => s.type as MicrocycleType);
}
