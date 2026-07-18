/**
 * recent-workouts.ts — lógica PURA de la sección "Recientes" del quick-add
 * (Fase 2 de "autoría directa del entrenador",
 * docs/specs/autoria-directa-entrenador/diagnostico.md, fricción #5: añadir
 * SIEMPRE abría el Sheet completo con fetch asíncrono — un quick-add con
 * "recientes" evita rebuscar un workout que el coach ya asignó hace poco en
 * este mismo plan).
 *
 * Mismo patrón que lib/periodization/drag-drop.ts y duplicate-week.ts: módulo
 * PLANO (sin "use client"/"server-only"), importable tanto desde el test
 * (vitest, sin Supabase) como desde la query real —
 * lib/periodization/queries.ts:fetchRecentAssignedWorkouts — que trae las
 * filas crudas de `workout_assignments` y le pasa el trabajo de deduplicar a
 * esta función.
 */

export interface RecentAssignmentIdRow {
  workout_id: number | null;
  created_at: string;
}

/**
 * De una lista de asignaciones, extrae los IDs de workout DISTINTOS más
 * recientes (por `created_at` descendente), preservando ese orden y sin
 * superar `limit`. Ignora filas sin `workout_id` (sesiones completas o
 * descripciones libres no tienen ficha de catálogo que reabrir desde
 * "Recientes").
 *
 * Pura y defensiva: reordena explícitamente por `created_at` en vez de
 * asumir que `rows` ya llega ordenado — así un cambio futuro en el `.order()`
 * de la query (o un caller nuevo que no lo aplique) no puede colar
 * "recientes" que en realidad no lo son.
 */
export function selectRecentDistinctWorkoutIds(
  rows: readonly RecentAssignmentIdRow[],
  limit = 6,
): number[] {
  const sorted = [...rows].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );

  const seen = new Set<number>();
  const result: number[] = [];
  for (const row of sorted) {
    if (row.workout_id == null) continue;
    if (seen.has(row.workout_id)) continue;
    seen.add(row.workout_id);
    result.push(row.workout_id);
    if (result.length >= limit) break;
  }
  return result;
}
