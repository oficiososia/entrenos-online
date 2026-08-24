/**
 * ALTERNATIVAS COLGADAS — el modelo puro de "abrir el número".
 *
 * Contexto (migración 20260804202544_alternativas_colgadas.sql): los 10
 * peldaños del coach son la ESPINA intocable de cada celda
 * (`workouts.variation_index` 1..10). Lo que genera la IA no ocupa índice:
 * CUELGA de su peldaño semilla con `variation_index NULL` +
 * `parent_workout_id = semilla` + `source='llm_variation'`, siempre MEDIDO
 * antes de guardarse. La rejilla no cambia; el popover de la celda enseña
 * "+N alternativas" bajo cada peldaño con [Promocionar] y [Descartar].
 *
 * Este módulo es la lógica PURA de ese modelo (sin Supabase, sin LLM, sin
 * React — lo importan tanto server actions como componentes cliente):
 *
 *  1. `splitSpineAndHanging` — parte los workouts de un bloque en ESPINA
 *     (variation_index no nulo, ordenada) y COLGADAS. Es el corte que usa la
 *     hoja del catálogo para que una colgada jamás se cuele como peldaño.
 *  2. `findSiblingLevelByVolume` — una colgada de MÁS volumen que cuadra
 *     (±5%) con la celda hermana de otro nivel de la misma familia "es Nx":
 *     esta función encuentra ese nivel para poder avisarlo y ofrecer el viaje.
 *  3. `planPromotion` — promocionar una colgada a un índice de la espina:
 *     a hueco libre, o con INTERCAMBIO (el desplazado pasa a colgada del
 *     promovido). Devuelve los UPDATEs en el ORDEN que exige el
 *     UNIQUE(block_id, variation_index) — el desplazado suelta su índice
 *     ANTES de que el promovido lo tome.
 *  4. `isHangingModelUnavailableError` — detector del "la migración aún no
 *     está aplicada" (patrón 42703 de lib/ai/usage-recorder.ts, ampliado a
 *     los SQLSTATE que produce intentar colgar sin la migración: 23502
 *     not_null_violation sobre variation_index y 23514 check_violation).
 *
 * Spec: docs/specs/autoria-directa-entrenador/doctrina-escalera.md (§1: los
 * dos ejes del peldaño; la espina es del coach). Mock aprobado por el coach:
 * scratchpad mock-alternativas.html ("tu celda no cambia, solo avisa").
 */

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/** Lo mínimo que hace falta saber de un workout para partirlo espina/colgada. */
export interface SpineOrHangingRow {
  id: number;
  variation_index: number | null;
  parent_workout_id?: number | null;
}

export interface SpineSplit<T extends SpineOrHangingRow> {
  /** Peldaños del coach (variation_index 1..10), ordenados por índice. */
  spine: T[];
  /** Colgadas (variation_index NULL con semilla), en el orden recibido. */
  hanging: T[];
}

/** Celda hermana candidata (misma familia, otro nivel). */
export interface SiblingCellVolume {
  block_id: number;
  level_n: number;
  zone_volume_seconds: number | null;
  zone_volume_meters: number | null;
}

/** Volumen medido de una colgada, en su unidad dominante. */
export interface MeasuredVolume {
  amount: number;
  unit: "s" | "m";
}

export interface SiblingLevelMatch {
  block_id: number;
  level_n: number;
  /** Volumen canónico de la celda destino, en la misma unidad que la colgada. */
  cell_volume: number;
  /** |colgada − celda| / celda — para poder enseñar cuánto cuadra. */
  relative_diff: number;
}

/* -------------------------------------------------------------------------- */
/* 1. Partición espina / colgadas                                              */
/* -------------------------------------------------------------------------- */

/**
 * Parte los workouts de un bloque en espina y colgadas.
 *
 * Regla dura: la ESPINA son exactamente las filas con `variation_index` no
 * nulo (el CHECK 1..10 de BD garantiza el rango). Una fila con índice nulo y
 * SIN semilla no puede existir con la migración aplicada (CHECK
 * `workouts_variation_or_parent_check`); si llegara una (datos rotos), se
 * DESCARTA en silencio antes que inventarle un sitio — ni espina ni colgada.
 */
export function splitSpineAndHanging<T extends SpineOrHangingRow>(
  rows: readonly T[],
): SpineSplit<T> {
  const spine = rows
    .filter((r) => r.variation_index != null)
    .sort((a, b) => a.variation_index! - b.variation_index! || a.id - b.id);
  const hanging = rows.filter(
    (r) => r.variation_index == null && r.parent_workout_id != null,
  );
  return { spine, hanging };
}

/** Colgadas agrupadas por su peldaño semilla (`parent_workout_id`). Genérico
 *  mínimo a propósito: `CatalogColgada` (la forma de la hoja) no lleva
 *  `variation_index` — ya nació siendo colgada. */
export function groupHangingByParent<T extends { parent_workout_id?: number | null }>(
  hanging: readonly T[],
): Map<number, T[]> {
  const byParent = new Map<number, T[]>();
  for (const h of hanging) {
    if (h.parent_workout_id == null) continue;
    const list = byParent.get(h.parent_workout_id);
    if (list) list.push(h);
    else byParent.set(h.parent_workout_id, [h]);
  }
  return byParent;
}

/* -------------------------------------------------------------------------- */
/* 2. "Esto es Nx" — cuadre de volumen con la celda hermana                    */
/* -------------------------------------------------------------------------- */

/**
 * Tolerancia relativa con la que un volumen "cuadra" con la celda de otro
 * nivel (±5%). El mismo criterio de redondeo que
 * `DEFAULT_VOLUME_TOLERANCE_RATIO` en lib/ai/rung-generator.ts — duplicado
 * aquí a propósito: este módulo lo importan componentes cliente y arrastrar
 * rung-generator metería el AI SDK en el bundle del navegador.
 */
export const SIBLING_VOLUME_TOLERANCE_RATIO = 0.05;

/**
 * ¿El volumen medido de una colgada cuadra (±tolerancia) con la celda hermana
 * de OTRO nivel de la misma familia? Devuelve el nivel que mejor cuadra (menor
 * desvío relativo) o null si ninguno entra en tolerancia.
 *
 * La unidad manda: una colgada medida en metros solo se compara con
 * `zone_volume_meters`; en segundos, con `zone_volume_seconds`. Celdas sin el
 * volumen canónico backfileado en esa unidad no participan (no se puede saber
 * si cuadra con lo que no está medido).
 */
export function findSiblingLevelByVolume(
  measured: MeasuredVolume,
  siblings: readonly SiblingCellVolume[],
  currentLevelN: number,
  toleranceRatio: number = SIBLING_VOLUME_TOLERANCE_RATIO,
): SiblingLevelMatch | null {
  if (!(measured.amount > 0)) return null;

  let best: SiblingLevelMatch | null = null;
  for (const s of siblings) {
    if (s.level_n === currentLevelN) continue;
    const cellVolume =
      measured.unit === "s" ? s.zone_volume_seconds : s.zone_volume_meters;
    if (cellVolume == null || !(cellVolume > 0)) continue;
    const relativeDiff = Math.abs(measured.amount - cellVolume) / cellVolume;
    if (relativeDiff > toleranceRatio) continue;
    if (!best || relativeDiff < best.relative_diff) {
      best = {
        block_id: s.block_id,
        level_n: s.level_n,
        cell_volume: cellVolume,
        relative_diff: relativeDiff,
      };
    }
  }
  return best;
}

/* -------------------------------------------------------------------------- */
/* 3. Promoción (hueco libre o intercambio)                                    */
/* -------------------------------------------------------------------------- */

/** Un UPDATE a ejecutar sobre `workouts`, en orden. */
export interface PromotionStep {
  workout_id: number;
  set: {
    variation_index: number | null;
    /** Solo presente cuando el paso re-cuelga al desplazado del promovido. */
    parent_workout_id?: number;
  };
}

export type PromotionPlan =
  | {
      ok: true;
      /**
       * UPDATEs en ORDEN OBLIGATORIO: si hay intercambio, el desplazado
       * suelta su `variation_index` (pasa a colgada del promovido) ANTES de
       * que el promovido lo tome — al revés, el UNIQUE(block_id,
       * variation_index) rechaza el segundo UPDATE.
       */
      steps: PromotionStep[];
      /** id del peldaño desplazado, o null si el hueco estaba libre. */
      displaced_workout_id: number | null;
    }
  | { ok: false; error: string };

/**
 * Planifica la promoción de una colgada al índice `targetIndex` de la espina.
 *
 * - Hueco libre → un solo UPDATE (la colgada toma el índice).
 * - Ocupado → INTERCAMBIO: el ocupante pasa a colgada DEL PROMOVIDO (su
 *   `parent_workout_id` apunta al que le quitó el sitio — así el linaje cuenta
 *   la historia y el CHECK de BD queda satisfecho) y la colgada toma el índice.
 *
 * La promovida conserva su `parent_workout_id` (linaje de dónde nació) y su
 * `source`: promocionar la mete en la espina, no la disfraza de otra cosa.
 *
 * Puro: no ejecuta nada. El caller (server action) ejecuta los pasos en orden
 * y revierte el primero si el segundo falla.
 */
export function planPromotion(args: {
  hangingWorkoutId: number;
  targetIndex: number;
  spine: ReadonlyArray<{ id: number; variation_index: number | null }>;
}): PromotionPlan {
  const { hangingWorkoutId, targetIndex, spine } = args;

  if (!Number.isInteger(targetIndex) || targetIndex < 1 || targetIndex > 10) {
    return { ok: false, error: "El peldaño destino debe ser un entero entre 1 y 10." };
  }
  if (spine.some((r) => r.id === hangingWorkoutId)) {
    return {
      ok: false,
      error: "Ese entreno ya es un peldaño de la espina — no hay nada que promocionar.",
    };
  }

  const occupant = spine.find((r) => r.variation_index === targetIndex);
  if (!occupant) {
    return {
      ok: true,
      steps: [{ workout_id: hangingWorkoutId, set: { variation_index: targetIndex } }],
      displaced_workout_id: null,
    };
  }

  return {
    ok: true,
    steps: [
      // 1º: el desplazado suelta el índice y queda colgado del promovido.
      {
        workout_id: occupant.id,
        set: { variation_index: null, parent_workout_id: hangingWorkoutId },
      },
      // 2º: la colgada toma el índice liberado.
      { workout_id: hangingWorkoutId, set: { variation_index: targetIndex } },
    ],
    displaced_workout_id: occupant.id,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Detector "la migración de colgadas no está aplicada"                     */
/* -------------------------------------------------------------------------- */

/**
 * True si el error de PostgREST/Postgres significa que el modelo de colgadas
 * AÚN no está desplegado y el INSERT/UPDATE debe degradar a "propuesta sin
 * guardar" (el patrón de `isMissingColumnError` en lib/ai/usage-recorder.ts,
 * ampliado a los SQLSTATE de este caso):
 *
 * - `23502` not_null_violation sobre `variation_index`: la columna sigue
 *   siendo NOT NULL → la migración que suelta el candado no se ha aplicado.
 * - `23514` check_violation con un CHECK sobre variation_index: alguna
 *   versión intermedia del esquema rechaza el índice nulo.
 * - `42703` undefined_column / `42P01` undefined_table: defensivo estándar.
 *
 * Un `23505` (unique_violation) NO es "sin migración": es un conflicto real
 * de índice y debe tratarse como tal.
 */
export function isHangingModelUnavailableError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  const message = error.message ?? "";
  if (error.code === "23502") return /variation_index/i.test(message);
  if (error.code === "23514") return /variation/i.test(message);
  if (error.code === "42703" || error.code === "42P01") return true;
  return /null value in column "variation_index"/i.test(message);
}
