/**
 * Traduce las métricas de `measureHardness` (lib/workouts/hardness.ts) al
 * PATCH de columnas derivadas que se persiste en `workouts` y `workout_blocks`
 * (migración supabase/migrations/20260802121122_workout_hardness_metrics.sql).
 *
 * Dos cálculos puros, sin I/O — el fichero no importa supabase ni "use server":
 *
 *   1. `computeWorkoutHardnessPatch(structure)` — structure de UN workout →
 *      patch de sus 9 columnas de dureza. SIEMPRE fija `metrics_computed_at`
 *      (incluso cuando no es medible) para poder distinguir "lo calculamos y
 *      no es medible" de "todavía no se ha calculado" — ver el comentario de
 *      la migración; el resto de columnas en NULL es información honesta, no
 *      un cero falso.
 *
 *   2. `classifyProgressionMechanic` / `computeLadderMechanic` — la mecánica
 *      dominante de una escalera (recorrido de densidad vs. continuidad).
 *      `classifyProgressionMechanic` es la regla EXTRAÍDA literalmente de
 *      scripts/eval/hardness-validate.ts (antes vivía solo ahí, duplicándose
 *      si alguien la necesitaba en otro sitio); ese script ahora importa esta
 *      función en vez de reimplementar el branching, así que no hay dos
 *      copias que puedan divergir.
 *
 * Quién llama a esto con acceso a Supabase vive en
 * lib/library/block-hardness-sync.ts (workout_blocks) y en cada sitio de
 * escritura de `workouts` (lib/library/catalog-cell-core.ts,
 * lib/library/propagate-family.ts, server actions de app/(app)/library y
 * app/(app)/chat) — ver el informe de la tarea D4.3 para la lista completa.
 */

import { measureHardness, type HardnessMetrics, type HardnessWeights } from "@/lib/workouts/hardness";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Patch de workouts                                                           */
/* -------------------------------------------------------------------------- */

/** Patch de las 9 columnas derivadas de `workouts` (ver la migración). */
export interface WorkoutHardnessPatch {
  measure_unit: "s" | "m" | null;
  zone_amount: number | null;
  recovery_amount: number | null;
  longest_bout: number | null;
  pieces: number | null;
  density: number | null;
  continuity: number | null;
  hardness: number | null;
  /** Timestamp del cálculo. SIEMPRE se fija — ver la nota de cabecera. */
  metrics_computed_at: string;
}

/**
 * Dado el `structure` de un workout, calcula el patch completo de columnas
 * derivadas para escribir junto al INSERT/UPDATE que toca `structure`.
 *
 * `opts.cellZone` — la zona de la CELDA (`workout_blocks.zone`). Los caminos
 * de persistencia del catálogo DEBEN pasarla: sin ella, los pasos de trabajo
 * sin etiqueta de zona no heredan la zona de la celda (decisión del coach
 * 2026-08-05, P0-5) y la fila puede quedar sin medir o medida corta — y el
 * guard de scripts/verify-hardness-metrics.ts (que sí la pasa) la reportará
 * desincronizada en la siguiente pasada. Ver measureHardness/canInheritZone.
 *
 * `measurable=false` (estructura vacía, sin zona objetivo, series por
 * distancia sin ritmo del atleta…) se traduce en columnas NULL, pero
 * `metrics_computed_at` se fija de todas formas: distingue "lo intentamos y
 * no se puede medir" (fijado, resto NULL) de "todavía no se ha calculado"
 * (NULL, fila anterior a esta migración/al backfill).
 */
export function computeWorkoutHardnessPatch(
  structure: WorkoutStructure | null | undefined,
  opts?: {
    targetZone?: string;
    cellZone?: string;
    weights?: HardnessWeights;
    /**
     * Duración DERIVADA de un descanso sin medida (`r’:bajada`), en la unidad
     * del entreno. Se pasa TAL CUAL a `measureHardness` — ver allí, y ver
     * `lib/workouts/descanso-derivado.ts` para de dónde sale.
     *
     * OJO: hoy NINGUNA columna del catálogo guarda la `PlannedDuration` de
     * TrainingPeaks, así que ningún camino de persistencia puede rellenar
     * esto. Existe para el camino de IMPORTACIÓN, que sí la tiene delante. Sin
     * ella, el descanso abierto sigue cortando la racha (la forma sale bien) y
     * la densidad se declara no fiable — que es lo honesto.
     */
    descansoAbiertoS?: number;
  },
): WorkoutHardnessPatch {
  const m = measureHardness(structure, opts);
  const metrics_computed_at = new Date().toISOString();

  if (!m.measurable) {
    return {
      measure_unit: null,
      zone_amount: null,
      recovery_amount: null,
      longest_bout: null,
      pieces: null,
      density: null,
      continuity: null,
      hardness: null,
      metrics_computed_at,
    };
  }

  return {
    measure_unit: m.unit,
    zone_amount: m.zoneSeconds,
    recovery_amount: m.recoverySeconds,
    longest_bout: m.longestBoutSeconds,
    pieces: m.pieces,
    density: m.density,
    continuity: m.continuity,
    hardness: m.hardness,
    metrics_computed_at,
  };
}

/* -------------------------------------------------------------------------- */
/* Mecánica dominante de una escalera (workout_blocks)                        */
/* -------------------------------------------------------------------------- */

/** Valores válidos de `workout_blocks.progression_mechanic` (CHECK en la migración). */
export const PROGRESSION_MECHANICS = ["densidad", "consolidacion", "mixta", "plana"] as const;

export type ProgressionMechanic = (typeof PROGRESSION_MECHANICS)[number];

/**
 * La regla de mecánica dominante de una escalera — EXTRAÍDA literalmente de
 * scripts/eval/hardness-validate.ts (ese script ahora IMPORTA esta función en
 * vez de tener su propia copia del branching, para que no puedan divergir).
 *
 * Recorrido (max-min) de cada dimensión sobre los arrays dados: si ninguna se
 * mueve, la escalera está "plana"; si una domina claramente sobre la otra
 * (1.5×), esa es su mecánica; si se mueven parecido, es "mixta". El caller
 * decide qué entra en los arrays — ver `computeLadderMechanic` para el uso
 * con `HardnessMetrics[]` filtrados a medibles.
 */
export function classifyProgressionMechanic(
  densities: readonly number[],
  continuities: readonly number[],
): ProgressionMechanic {
  const range = (a: readonly number[]) => (a.length === 0 ? 0 : Math.max(...a) - Math.min(...a));
  const rd = range(densities);
  const rc = range(continuities);
  if (rd < 0.02 && rc < 0.02) return "plana";
  if (rd > rc * 1.5) return "densidad";
  if (rc > rd * 1.5) return "consolidacion";
  return "mixta";
}

export interface LadderMechanicResult {
  mechanic: ProgressionMechanic;
  /**
   * `hardness` del ÚLTIMO peldaño medible menos el del PRIMERO, en el orden
   * dado (se asume `variation_index` ascendente — el caller es quien ordena).
   * Con signo, a propósito: cerca de 0 (o negativo) delata una escalera que
   * NO progresa de verdad — incluida la que pica a mitad y descarga hasta
   * volver al punto de partida (doctrina-escalera.md §2.6: el 82% de las
   * escaleras reales terminan con freno). No es el mismo recorrido (max-min)
   * que usa `classifyProgressionMechanic` para la MECÁNICA: esa es insensible
   * al orden a propósito, porque picar y descargar no deja de ser "densidad"
   * o "consolidación" en su recorrido aunque el span de dureza sea ~0.
   */
  hardnessSpan: number;
}

/**
 * Mecánica dominante + recorrido de dureza de UNA escalera: los peldaños de
 * UN `workout_blocks`, en orden de `variation_index`.
 *
 * `null` si hay menos de 2 peldaños MEDIBLES — 0 o 1 punto no tiene recorrido
 * que describir, y no es una escalera. Filtra a medibles ANTES de medir el
 * recorrido: a diferencia de scripts/eval/hardness-validate.ts (que ya sabe,
 * por su propio gate de `MIN_RUNGS`, que como mínimo 8 de los peldaños son
 * medibles y mide sobre el array completo), aquí una fila `measurable:false`
 * NUNCA debe colar un 0 falso que ensanche el recorrido artificialmente.
 */
export function computeLadderMechanic(
  orderedMetrics: readonly HardnessMetrics[],
): LadderMechanicResult | null {
  const measurable = orderedMetrics.filter((m) => m.measurable);
  if (measurable.length < 2) return null;

  const mechanic = classifyProgressionMechanic(
    measurable.map((m) => m.density),
    measurable.map((m) => m.continuity),
  );
  const first = measurable[0]!;
  const last = measurable[measurable.length - 1]!;

  return { mechanic, hardnessSpan: last.hardness - first.hardness };
}

/* -------------------------------------------------------------------------- */
/* Comparación tolerante (backfill idempotente + guard anti-obsolescencia)     */
/* -------------------------------------------------------------------------- */

/**
 * ¿Son estos dos patches "el mismo cálculo"? Compara las 8 columnas de
 * métrica — NO `metrics_computed_at`, que es un timestamp de CUÁNDO se
 * calculó, no de QUÉ se calculó — con una tolerancia de punto flotante que
 * evita falsos positivos de "desincronía" por el redondeo de ida y vuelta a
 * `numeric` de Postgres (un JS float que pasa por columna `numeric` y vuelve
 * puede diferir en el último bit sin que el número sea realmente distinto).
 *
 * Usado por scripts/backfill-hardness-metrics.ts (para no reescribir lo que
 * ya está al día) y scripts/verify-hardness-metrics.ts (el guardia
 * anti-obsolescencia que compara lo persistido contra un recálculo fresco).
 */
export function workoutHardnessPatchesEqual(
  a: Omit<WorkoutHardnessPatch, "metrics_computed_at">,
  b: Omit<WorkoutHardnessPatch, "metrics_computed_at">,
  epsilon = 1e-9,
): boolean {
  const numEq = (x: number | null, y: number | null) =>
    x === null || y === null ? x === y : Math.abs(x - y) <= epsilon;
  return (
    a.measure_unit === b.measure_unit &&
    numEq(a.zone_amount, b.zone_amount) &&
    numEq(a.recovery_amount, b.recovery_amount) &&
    numEq(a.longest_bout, b.longest_bout) &&
    numEq(a.pieces, b.pieces) &&
    numEq(a.density, b.density) &&
    numEq(a.continuity, b.continuity) &&
    numEq(a.hardness, b.hardness)
  );
}

/** Misma idea que `workoutHardnessPatchesEqual`, para el resultado de `computeLadderMechanic`. */
export function ladderMechanicResultsEqual(
  a: LadderMechanicResult | null,
  b: LadderMechanicResult | null,
  epsilon = 1e-9,
): boolean {
  if (a === null || b === null) return a === b;
  return a.mechanic === b.mechanic && Math.abs(a.hardnessSpan - b.hardnessSpan) <= epsilon;
}
