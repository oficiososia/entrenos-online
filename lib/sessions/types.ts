/**
 * Tipos puros para sesiones compuestas (sin server-only).
 *
 * Derivados de `Database` (lib/database.types.ts). Estos tipos pueden importarse
 * tanto desde código de servidor como de cliente — NO añadir aquí imports a
 * `server-only`, ni a clientes Supabase concretos.
 *
 * Las plantillas del sistema se identifican con:
 *   `kind = 'template' AND owner_user_id IS NULL`
 * Las sesiones reales del coach:
 *   `kind = 'session' AND owner_user_id = auth.uid()`
 */

import type { Database } from "@/lib/database.types"

export type WorkoutSessionRow =
  Database["public"]["Tables"]["workout_sessions"]["Row"]

export type SessionSegmentRow =
  Database["public"]["Tables"]["session_segments"]["Row"]

export type SessionSegmentInsert =
  Database["public"]["Tables"]["session_segments"]["Insert"]

/**
 * Valores válidos de `session_segments.segment_kind`.
 * - `warmup`   — calentamiento
 * - `main`     — bloque principal (usualmente referencia un `workout_id`)
 * - `cooldown` — vuelta a la calma
 * - `transition` — transición (tri / multideporte)
 * - `free`     — segmento libre (texto suelto)
 */
export type SegmentKind =
  | "warmup"
  | "main"
  | "cooldown"
  | "transition"
  | "free"
