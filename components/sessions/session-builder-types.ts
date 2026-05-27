/**
 * Tipos compartidos entre `SessionBuilder` y `SessionSlot` (cliente).
 *
 * Mantenemos este módulo "puro" (sin `"use client"` ni `"server-only"`) para
 * que pueda importarse desde cualquier componente cliente sin disparar otra
 * frontera de servidor.
 */

import type { SuggestedWorkout } from "@/lib/periodization/queries"

export type SessionSlotKind = "warmup" | "main" | "cooldown"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/**
 * Estado de un slot. `mode` determina qué render aplica:
 *  - `empty`: placeholder con plantilla / texto libre.
 *  - `workout`: se ha asignado un workout del catálogo.
 *  - `free`: bloque libre (texto editable).
 */
export interface SlotState {
  mode: "empty" | "workout" | "free"
  workout: SuggestedWorkout | null
  free_text: string
  /** Duración en segundos del segmento (override). */
  duration_seconds: number | null
  volume_meters: number | null
  notes: string | null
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
