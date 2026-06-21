/**
 * Tipos compartidos entre `SessionBuilder` y `SessionSegmentRow` (cliente).
 *
 * Mantenemos este módulo "puro" (sin `"use client"` ni `"server-only"`) para
 * que pueda importarse desde cualquier componente cliente sin disparar otra
 * frontera de servidor.
 */

import type { SuggestedWorkout } from "@/lib/periodization/queries"
import type { ParseResult } from "@/lib/workouts/parser"

/** @deprecated Usar `SegmentKind` (5 valores). Se mantiene por compatibilidad con código existente. */
export type SessionSlotKind = "warmup" | "main" | "cooldown"

/** Los 5 valores permitidos por la restricción CHECK de `session_segments.segment_kind`. */
export type SegmentKind = "warmup" | "main" | "cooldown" | "transition" | "free"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/**
 * Estado de contenido de un segmento. `mode` determina qué render aplica:
 *  - `empty`: placeholder con plantilla / texto libre.
 *  - `workout`: se ha asignado un workout del catálogo.
 *  - `free`: bloque libre (texto editable).
 */
export interface SlotState {
  mode: "empty" | "workout" | "free"
  workout: SuggestedWorkout | null
  free_text: string
  /** Override explícito del coach en segundos; null = heredar de workout.target_duration_seconds al visualizar (no persistir como override). */
  duration_seconds: number | null
  /** Override explícito del coach en metros; null = heredar de workout.target_volume_meters al visualizar (no persistir como override). */
  volume_meters: number | null
  notes: string | null
  /**
   * Resultado del último parseo del texto libre con `parseWorkoutDescription`.
   * Se calcula en el cliente en tiempo real; NO se persiste en DB (solo se usa
   * para mostrar la vista previa estructurada en el builder).
   */
  parse_result?: ParseResult | null
}

/**
 * Un ítem de la lista ordenada de segmentos en el builder.
 * `id` es un identificador local estable (no va a la DB) para dnd-kit.
 *
 * `level` es un nivel por segmento (N1-N10, opcional). Se usa como ayuda de
 * autoría: (a) prefill del nivel en "Guardar como bloque" para ese segmento,
 * y (b) filtro del panel lateral cuando se activa la disciplina de ese
 * segmento. No se persiste en DB (session_segments no tiene columna level).
 * Un nuevo segmento hereda el nivel global de sesión si está fijado.
 */
export interface SegmentItem {
  id: string
  kind: SegmentKind
  state: SlotState
  /** Nivel por segmento (N1-N10). null = sin nivel específico (hereda el global). */
  level: number | null
}

export function emptySlot(): SlotState {
  return {
    mode: "empty",
    workout: null,
    free_text: "",
    duration_seconds: null,
    volume_meters: null,
    notes: null,
  }
}

let _segmentCounter = 0
export function newSegmentItem(
  kind: SegmentKind = "main",
  level: number | null = null,
): SegmentItem {
  return {
    id: `seg-${++_segmentCounter}-${Date.now()}`,
    kind,
    state: emptySlot(),
    level,
  }
}
