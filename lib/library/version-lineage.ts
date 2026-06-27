/**
 * Linaje de versiones de una pieza (workout_block).
 *
 * Una pieza tiene varias variaciones (filas en `workouts`, una por
 * `variation_index`). Las generadas/aplicadas por IA o por voz llevan:
 * - `source`: de dónde viene esta variación ('coach' | 'llm_variation' | 'voice').
 *   NULL = workout histórico/catálogo (base), sin badge especial.
 * - `parent_workout_id`: el `workouts.id` del que deriva esta variación. NULL =
 *   no deriva de ninguna otra (es una raíz/base).
 *
 * Estas columnas SE ESCRIBEN (swim-catalog-actions, RPCs) pero hasta ahora no se
 * leían en ninguna UI. Este módulo es la lógica pura para hacer visible el
 * linaje: mapea `source` a un badge legible y resuelve el `variation_index` del
 * padre para mostrar "derivado de #N".
 *
 * Sin dependencias de React ni de Supabase — testeable en aislamiento.
 */

/** Orígenes conocidos de una variación. NULL/desconocido = base/catálogo. */
export type WorkoutSource = "coach" | "llm_variation" | "voice";

/** Variante visual del Badge del repo (components/ui/badge.tsx). */
export type LineageBadgeVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "ghost"
  | "link";

export interface LineageBadge {
  /** Texto corto del badge: "Coach" | "IA" | "Voz". */
  label: string;
  /** Variante del componente Badge a usar. */
  variant: LineageBadgeVariant;
  /** Descripción larga (tooltip / aria-label). */
  title: string;
}

/** Datos mínimos de un workout para calcular su linaje. */
export interface LineageInput {
  id: number;
  variation_index: number;
  parent_workout_id: number | null;
  source: string | null;
}

/** Linaje resuelto de una variación, listo para pintar. */
export interface ResolvedLineage {
  /** Badge de origen, o null cuando es base/catálogo (sin ruido). */
  badge: LineageBadge | null;
  /** `variation_index` del padre, si deriva de otra variación. */
  parentVariationIndex: number | null;
  /** `workouts.id` del padre, para anclar/enlazar. */
  parentWorkoutId: number | null;
}

/** Normaliza un valor crudo de `source` a un origen conocido, o null. */
export function asWorkoutSource(v: string | null | undefined): WorkoutSource | null {
  if (v === "coach" || v === "llm_variation" || v === "voice") return v;
  return null;
}

/** Mapea un `source` a su badge de origen. NULL = sin badge (base). */
export function badgeForSource(source: string | null | undefined): LineageBadge | null {
  switch (asWorkoutSource(source)) {
    case "coach":
      return {
        label: "Coach",
        variant: "secondary",
        title: "Variación creada por el entrenador",
      };
    case "llm_variation":
      return {
        label: "IA",
        variant: "default",
        title: "Variación generada por IA",
      };
    case "voice":
      return {
        label: "Voz",
        variant: "outline",
        title: "Variación creada por dictado de voz",
      };
    default:
      return null;
  }
}

/**
 * Calcula el linaje de cada variación a partir de la lista completa de
 * workouts de la pieza. Resuelve el `variation_index` del padre vía lookup por
 * `parent_workout_id`.
 */
export function resolveLineages(
  workouts: LineageInput[],
): Map<number, ResolvedLineage> {
  const indexById = new Map<number, number>();
  for (const w of workouts) indexById.set(w.id, w.variation_index);

  const out = new Map<number, ResolvedLineage>();
  for (const w of workouts) {
    const parentWorkoutId = w.parent_workout_id;
    const parentVariationIndex =
      parentWorkoutId != null ? indexById.get(parentWorkoutId) ?? null : null;
    out.set(w.id, {
      badge: badgeForSource(w.source),
      parentVariationIndex,
      parentWorkoutId,
    });
  }
  return out;
}

/**
 * True cuando la pieza tiene algún linaje "interesante" que mostrar: al menos
 * una variación con `source` no nulo o con padre. Si todo es base/catálogo, la
 * sección de versiones puede omitirse para no meter ruido.
 */
export function hasVersionLineage(workouts: LineageInput[]): boolean {
  return workouts.some(
    (w) => asWorkoutSource(w.source) !== null || w.parent_workout_id != null,
  );
}
