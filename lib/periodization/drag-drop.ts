/**
 * Lógica pura del arrastrar y soltar del calendario de periodización: ids de arrastre, tipos de datos
 * y resolución del movimiento de una asignación a otro día (`resolveAssignmentMove`).
 * Lo llaman components/periodization/periodization-timeline.tsx y components/periodization/assignment-card.tsx.
 * Es módulo plano (sin use client ni server-only) para poder importarlo desde cliente y tests.
 */
import type { AssignmentRow, SuggestedWorkout } from "@/lib/periodization/queries";

/**
 * drag-drop.ts — lógica PURA del drag&drop del calendario de periodización
 * (Fase 0 de "autoría directa del entrenador",
 * docs/specs/autoria-directa-entrenador/diagnostico.md § 2C: mover una
 * asignación ya colocada no tenía ninguna UI, solo backend —
 * `moveAssignment`, `app/(app)/periodization/actions.ts:647-726`).
 *
 * Dos tipos de "arrastre" conviven en el mismo `<DndContext>`
 * (`components/periodization/periodization-timeline.tsx`):
 *  - **"workout"**: un item nuevo del catálogo arrastrado desde
 *    `WorkoutsSidePanel` (`workouts-side-panel.tsx`, `data: {workoutId, workout}`)
 *    → crea una asignación nueva (`assignWorkout`). Sin tocar.
 *  - **"assignment"**: una asignación YA COLOCADA arrastrada de un día a otro
 *    (`components/periodization/assignment-card.tsx`) → mueve la asignación
 *    existente (`moveAssignment`). Nuevo en esta fase.
 *
 * Este módulo NO lleva `"use client"` ni `"server-only"` — es plano,
 * importable tanto desde el Client Component que monta el `<DndContext>`
 * como desde sus tests (vitest, sin DOM/dnd-kit real). Mismo patrón que
 * `lib/periodization/validation-queue.ts` (ver ese fichero para el porqué de
 * mantener la lógica pura separada de `"use client"`/`"use server"` — un
 * módulo `"use client"` convierte TODOS sus exports en client references,
 * incluso funciones puras sin hooks/DOM).
 */

/**
 * Prefijo de id único para que dnd-kit no colisione con los draggables
 * `wk:<id>` del panel lateral (`workouts-side-panel.tsx`) dentro del mismo
 * `<DndContext>` — dnd-kit exige ids únicos entre TODOS los `useDraggable`
 * activos a la vez, sin importar de qué componente vengan.
 */
const ASSIGNMENT_DRAG_PREFIX = "assignment:";

/** Construye el id único de dnd-kit para arrastrar una asignación ya colocada. */
export function assignmentDragId(assignmentId: string): string {
  return `${ASSIGNMENT_DRAG_PREFIX}${assignmentId}`;
}

/**
 * `data` que `AssignmentCard` registra en `useDraggable` — se lee en
 * `handleDragStart`/`handleDragEnd` de `periodization-timeline.tsx`.
 */
export interface AssignmentDragData {
  assignmentId: string;
  /** Fecha actual de la asignación — permite detectar el no-op "soltar en el mismo día" sin volver a tocar la BD. */
  sourceDate: string;
  sourceMicrocycleId: string;
  /** Fila completa — solo hace falta para pintar el ghost compacto en `<DragOverlay>`. */
  assignment: AssignmentRow;
}

/**
 * `data` que `DraggableWorkoutItem` registra en `useDraggable`
 * (`workouts-side-panel.tsx:293-297`) — tipado aquí solo para el lado que
 * LEE `active.data.current` en `periodization-timeline.tsx`; ese fichero no
 * se toca en esta fase.
 */
export interface WorkoutDragData {
  workoutId: number;
  workout: SuggestedWorkout;
}

/**
 * Type guard: distingue un arrastre de "mover asignación" de uno de "asignar
 * workout nuevo" a partir de `active.data.current`. Comprobación estructural
 * (duck-typing) en vez de un campo `kind` explícito para no tener que tocar
 * el `data` que ya produce `DraggableWorkoutItem`.
 */
export function isAssignmentDragData(
  data: unknown,
): data is AssignmentDragData {
  return (
    !!data &&
    typeof data === "object" &&
    typeof (data as Record<string, unknown>).assignmentId === "string"
  );
}

/** Coordenada de un `DayCell` droppable — `data` que registra `useDroppable` en `day-cell.tsx:27-31`. */
export interface DayDropTarget {
  microcycleId: string;
  date: string;
}

/** Resultado de soltar una asignación arrastrada: qué persistir vía `moveAssignment`. */
export interface AssignmentMovePlan {
  assignmentId: string;
  newDate: string;
}

/**
 * Decide qué hacer al soltar una asignación arrastrada sobre un `DayCell`.
 * `null` = no-op silencioso: soltada fuera de cualquier día droppable (p.ej.
 * `over` es `null`, o cayó sobre un día deshabilitado fuera del rango de la
 * periodización), o soltada sobre su propio día actual ("Drop en el mismo
 * día = no-op silencioso", spec Fase 0).
 */
export function resolveAssignmentMove(
  drag: { assignmentId: string; sourceDate: string },
  dropTarget: DayDropTarget | undefined,
): AssignmentMovePlan | null {
  if (!dropTarget) return null;
  if (dropTarget.date === drag.sourceDate) return null;
  return { assignmentId: drag.assignmentId, newDate: dropTarget.date };
}
