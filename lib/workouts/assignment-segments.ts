/**
 * Puente PURO entre un `AssignmentRow` del dominio de periodización y la fuente
 * única `lib/workouts/effective-segments.ts`.
 *
 * Todo el que quiera saber "¿qué va a hacer REALMENTE el atleta en esta
 * asignación?" tiene que pasar por aquí en vez de leer `assignment.session
 * .segments` en crudo: si el coach sustituyó el calentamiento y/o la vuelta a
 * la calma (`override_warmup_session_id` / `override_cooldown_session_id`), los
 * segmentos de la sesión de catálogo YA NO son el plan. El override SUSTITUYE,
 * nunca añade (ver el contrato en `effective-segments.ts`).
 *
 * Cuidado (mismo gotcha que `zwo-assignment.ts`): este módulo NO lleva
 * `"use client"` / `"use server"`. De `@/lib/periodization/queries` (que es
 * `server-only`) toma SOLO tipos con `import type`, que el compilador borra —
 * así lo pueden usar por igual las páginas de servidor y los componentes de
 * cliente (tarjeta del calendario, sheet de detalle) sin arrastrar nada de
 * servidor al bundle.
 *
 * Los datos ya llegan: `fetchPeriodizationById` resuelve
 * `override_warmup_session` / `override_cooldown_session` con sus
 * `session_segments`; no hace falta tocar ninguna consulta.
 */

import { effectiveSegments } from "@/lib/workouts/effective-segments";
import type {
  AssignmentRow,
  SessionSegmentSummary,
} from "@/lib/periodization/queries";

/**
 * Lo mínimo que necesitamos de una asignación para resolver sus segmentos: la
 * sesión y las dos piezas de override. Un `Pick` (y no `AssignmentRow` entero)
 * para que valga igual con la fila completa que con una vista parcial.
 */
export type AssignmentWithSegments = Pick<
  AssignmentRow,
  "session" | "override_warmup_session" | "override_cooldown_session"
>;

/**
 * Segmentos EFECTIVOS de la asignación, en orden y con `position` renumerada.
 *
 * - Sin sesión (workout suelto o entrenamiento libre) → `[]`, para que el
 *   llamante pueda iterar sin ramificar.
 * - Sin overrides → los segmentos de la sesión ordenados por `position`
 *   (mismos objetos: regresión garantizada).
 * - Con override → el calentamiento / la vuelta a la calma del coach en lugar
 *   de los de catálogo.
 */
export function assignmentEffectiveSegments(
  assignment: AssignmentWithSegments,
): SessionSegmentSummary[] {
  const session = assignment.session;
  if (!session) return [];
  return effectiveSegments({
    base: session.segments,
    overrideWarmup: assignment.override_warmup_session?.segments ?? null,
    overrideCooldown: assignment.override_cooldown_session?.segments ?? null,
  });
}
