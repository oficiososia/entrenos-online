/**
 * coach-duration.ts — REDONDEO DE ENTRENADOR para duraciones de SESIÓN
 * generadas (bici/carrera).
 *
 * Origen (petición del coach, 2026-08-03, cola "Por validar"): las sesiones
 * GENERADAS/ADAPTADAS salían con minutos crudos — "151' continuo Z2" (2h 31')
 * — y un entrenador no prescribe 151': prescribe 150' (2h 30 de bici). Cita
 * textual: "eso de 151 minutos no me gusta hay que usar valores más enteros
 * como 150 que en realidad son dos horas y media de bici". El 151 nacía del
 * escalado proporcional (170' del N10 × factor de nivel 0,89 = 151,3') y del
 * dimensionado del largo por distancia (pico × fracción de fase), que
 * redondeaban al minuto entero pero no a un valor que un coach escribiría.
 *
 * POLÍTICA (VALOR DE DOCTRINA CONFIGURABLE — regla del proyecto: los valores
 * de doctrina son variables visibles con nombre, no números mágicos
 * enterrados): redondeo al múltiplo MÁS CERCANO, con el múltiplo según la
 * escala de la duración:
 *
 *   ≤ 60'        → múltiplos de 5'    (47'  → 45')
 *   60' – 120'   → múltiplos de 10'   (117' → 120')
 *   > 120'       → múltiplos de 15'   (151' → 150' · 172' → 165, el más cercano)
 *
 * ÁMBITO: SOLO duraciones a escala de SESIÓN (el rodaje / la salida larga / el
 * continuo entero) de bici/carrera:
 *  - NO es para las piezas de un fraccionado: un 12' dentro de un 3x12' Z4 es
 *    un valor de entrenador legítimo; redondearlo a 10' distorsionaría la dosis.
 *    Los callers que mezclan escalas usan COACH_ROUNDING_MIN_SESSION_MINUTES
 *    como puerta.
 *  - NO es para natación: su redondeo propio es a PISCINA (múltiplos de 25 m,
 *    lib/ai/swim-generator.ts, commit 022bcad) y no se toca desde aquí.
 *
 * PURO: sin DB, sin "use client" ni "server-only" — importable desde cualquier
 * contexto (motor, scripts/eval, componentes).
 */

/* -------------------------------------------------------------------------- */
/* Constantes de doctrina (configurables)                                      */
/* -------------------------------------------------------------------------- */

/** Una banda de redondeo: hasta `hastaMinutos` (inclusive) se redondea a `multiploMinutos`. */
export interface CoachDurationBand {
  /** Techo (inclusive) de la banda, en minutos. La última banda usa Infinity. */
  hastaMinutos: number;
  /** Múltiplo al que se redondea dentro de la banda, en minutos. */
  multiploMinutos: number;
}

/**
 * Bandas de redondeo de entrenador, en orden ascendente de `hastaMinutos`.
 * [doctrina] Son el criterio del coach (2026-08-03), no una constante física:
 * si el coach cambia de criterio, se cambia AQUÍ y toda la generación lo hereda.
 */
export const COACH_DURATION_ROUNDING_BANDS: readonly CoachDurationBand[] = [
  { hastaMinutos: 60, multiploMinutos: 5 },
  { hastaMinutos: 120, multiploMinutos: 10 },
  { hastaMinutos: Number.POSITIVE_INFINITY, multiploMinutos: 15 },
] as const;

/**
 * Suelo del resultado para entradas positivas: una duración de sesión generada
 * nunca baja del primer múltiplo (5'). Entradas ≤ 0 o no finitas devuelven 0
 * ("sin sesión"), nunca un negativo. [doctrina]
 */
export const COACH_DURATION_MIN_MINUTES = 5;

/**
 * Puerta para callers que cuantizan valores de ESCALA MIXTA (p. ej. el
 * escalado por niveles de block-resolver, que ve tanto continuos de 150' como
 * piezas de 90"): el redondeo de entrenador solo se aplica a partir de esta
 * duración — por debajo es una pieza corta de calidad, no una sesión, y
 * conserva su precisión fina (minuto / medio minuto / 5"). [doctrina]
 */
export const COACH_ROUNDING_MIN_SESSION_MINUTES = 20;

/* -------------------------------------------------------------------------- */
/* API                                                                         */
/* -------------------------------------------------------------------------- */

/** Banda aplicable a una duración dada (las bandas cubren todo (0, ∞)). */
function bandFor(minutes: number): CoachDurationBand {
  for (const band of COACH_DURATION_ROUNDING_BANDS) {
    if (minutes <= band.hastaMinutos) return band;
  }
  // Inalcanzable mientras la última banda tenga hastaMinutos = Infinity.
  return COACH_DURATION_ROUNDING_BANDS[COACH_DURATION_ROUNDING_BANDS.length - 1]!;
}

/**
 * Redondea una duración de SESIÓN (minutos) al múltiplo de entrenador MÁS
 * CERCANO según su banda: 151 → 150 · 172 → 165 · 47 → 45 · 90 → 90.
 *
 * - Entradas no finitas o ≤ 0 → 0 (nunca inventa una sesión ni devuelve
 *   negativos).
 * - Entradas positivas por debajo del suelo suben a COACH_DURATION_MIN_MINUTES
 *   (media sesión de 2' no existe; el caller que maneja piezas cortas debe
 *   filtrar con COACH_ROUNDING_MIN_SESSION_MINUTES antes de llamar).
 * - Es monótona no decreciente: nunca invierte un orden de duraciones.
 */
export function roundCoachSessionMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  const band = bandFor(minutes);
  const rounded = Math.round(minutes / band.multiploMinutos) * band.multiploMinutos;
  return Math.max(COACH_DURATION_MIN_MINUTES, rounded);
}

/** Variante en SEGUNDOS (la unidad de `planned_duration_s` y las estructuras). */
export function roundCoachSessionSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return roundCoachSessionMinutes(seconds / 60) * 60;
}

/**
 * Variante HACIA ABAJO: el mayor múltiplo de entrenador ≤ `minutes`. La usa el
 * dimensionado del largo cuando el redondeo al más cercano subiría por encima
 * de un TECHO duro (el cap de presupuesto semanal): antes de reventar el
 * presupuesto, se cae al múltiplo redondo por debajo del techo. Puede devolver
 * 0 si el techo es más bajo que el primer múltiplo (presupuesto degenerado →
 * "sin sesión larga", que es lo honesto).
 */
export function floorCoachSessionMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  const band = bandFor(minutes);
  return Math.max(0, Math.floor(minutes / band.multiploMinutos) * band.multiploMinutos);
}
