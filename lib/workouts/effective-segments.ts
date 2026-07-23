/**
 * Fuente ÚNICA de los "segmentos efectivos" de una asignación.
 *
 * El coach puede sustituir el calentamiento y/o la vuelta a la calma de una
 * sesión asignada mediante `workout_assignments.override_warmup_session_id` /
 * `override_cooldown_session_id` (cada uno apunta a otra `workout_sessions` con
 * `piece_kind` = warmup|cooldown y sus propios `session_segments`). Aplicar el
 * override = SUSTITUIR los segmentos del `segment_kind` correspondiente por los
 * del override, NUNCA añadirlos (si no, acabaríamos con DOS calentamientos —
 * p.ej. el generador de natación mete el suyo como segmento interno).
 *
 * Esta función es PURA y GENÉRICA sobre la forma del segmento (le basta con
 * `segment_kind` + `position`), para que la usen por igual:
 *   - el render del detalle de la sesión (SessionBody),
 *   - el export a TrainingPeaks (texto/CSV, cliente y servidor),
 *   - el export `.zwo`.
 * Módulo plano: sin `"use client"` / `"server-only"`. No importa nada de
 * runtime — solo tipos borrados por el compilador.
 */

/** Lo mínimo que la fuente única necesita de un segmento. */
export interface EffectiveSegmentLike {
  /** "warmup" | "main" | "cooldown" | "transition" | "free". */
  segment_kind: string;
  /** Orden dentro de la sesión (ascendente). */
  position: number;
}

const WARMUP = "warmup";
const COOLDOWN = "cooldown";

/** Copia superficial re-etiquetando `segment_kind` (spread genérico → cast estrecho). */
function retag<Seg extends EffectiveSegmentLike>(seg: Seg, kind: string): Seg {
  return { ...seg, segment_kind: kind } as Seg;
}

export interface EffectiveSegmentsInput<Seg extends EffectiveSegmentLike> {
  /** Segmentos originales de la sesión asignada. */
  base: readonly Seg[];
  /**
   * Segmentos del calentamiento del override (los `session_segments` de la
   * sesión `override_warmup_session_id`), o `null` si no hay override de
   * calentamiento. Un array vacío también cuenta como override (calentamiento
   * "vaciado" a propósito) y elimina el del base.
   */
  overrideWarmup: readonly Seg[] | null;
  /** Ídem para la vuelta a la calma (`override_cooldown_session_id`). */
  overrideCooldown: readonly Seg[] | null;
}

/**
 * Devuelve los segmentos efectivos: el calentamiento y/o la vuelta a la calma
 * sustituidos por el override cuando lo haya, en orden global
 * `calentamiento → (principal/otros) → vuelta a la calma` y con `position`
 * renumerada de forma monótona (0..n-1) para que quien vuelva a ordenar por
 * `position` conserve ese orden.
 *
 * Contrato:
 *  - SIN overrides → mismos segmentos que hoy, ordenados por `position` (los
 *    objetos base se devuelven intactos: regresión garantizada).
 *  - CON override de warmup → el warmup efectivo es el del override (re-etiquetado
 *    a `warmup`), y el warmup del base desaparece (exactamente UN calentamiento).
 *  - Ídem cooldown. Los dos son independientes.
 */
export function effectiveSegments<Seg extends EffectiveSegmentLike>({
  base,
  overrideWarmup,
  overrideCooldown,
}: EffectiveSegmentsInput<Seg>): Seg[] {
  const ordered = [...base].sort((a, b) => a.position - b.position);

  // Camino rápido: sin ningún override, comportamiento idéntico a hoy.
  if (overrideWarmup == null && overrideCooldown == null) {
    return ordered;
  }

  const warmup: Seg[] =
    overrideWarmup != null
      ? overrideWarmup.map((s) => retag(s, WARMUP))
      : ordered.filter((s) => s.segment_kind === WARMUP);

  const cooldown: Seg[] =
    overrideCooldown != null
      ? overrideCooldown.map((s) => retag(s, COOLDOWN))
      : ordered.filter((s) => s.segment_kind === COOLDOWN);

  // El "medio" (principal, transición, libre…) siempre sale del base.
  const middle = ordered.filter(
    (s) => s.segment_kind !== WARMUP && s.segment_kind !== COOLDOWN,
  );

  // Renumerar `position` para fijar el orden global tras la sustitución (los
  // segmentos del override traen posiciones de OTRA sesión y colisionarían).
  return [...warmup, ...middle, ...cooldown].map(
    (s, i) => ({ ...s, position: i }) as Seg,
  );
}
