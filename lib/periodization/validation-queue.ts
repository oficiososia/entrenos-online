/**
 * Lógica pura de la cola de validación del entrenador (`isGeneratedPendingAssignment`, `countGeneratedPending`)
 * y detección de columna o relación ausente en errores de PostgREST.
 * Lo llaman app/(app)/periodization/actions.ts, app/(app)/periodization/clone-periodization-actions.ts
 * y app/(app)/library/gym-catalog-actions.ts.
 * Es módulo plano (sin use client) porque un Server Component llamaba a estas funciones desde un módulo de cliente y fallaba.
 */
import type { PostgrestError } from "@supabase/supabase-js";

import type { AssignmentRow, MesocycleRow } from "@/lib/periodization/queries";

/**
 * validation-queue.ts — lógica PURA de la cola de validación del coach
 * (Obj6, docs/specs/gaps-ui-objetivos.md · F3 de
 * docs/specs/planificacion-3-capas/arquitectura.md).
 *
 * P0 (commit 6c3e2a8): estas funciones vivían en
 * `components/periodization/validation-queue-panel.tsx`, un módulo con
 * `"use client"` en cabecera. Next.js trata TODOS los exports de un módulo
 * `"use client"` como client references (proxies), incluso funciones puras
 * sin hooks/DOM — así que `app/(app)/periodization/[id]/page.tsx` (Server
 * Component) llamando a `countGeneratedPending()` importada de ese módulo
 * crasheaba SIEMPRE en render de servidor ("Attempted to call
 * countGeneratedPending() from the server but countGeneratedPending is on
 * the client"), rompiendo /periodization/[id] para cualquier periodización.
 * `tsc --noEmit` no lo detecta (el import es válido de tipos); solo el
 * runtime. Este módulo NO lleva `"use client"` ni `"server-only"` — es
 * plano, importable tanto desde Server Components como desde Client
 * Components (y, vía `isMissingColumnError`, también desde
 * `lib/periodization/assign-catalog-workouts.ts`, que evita `server-only`
 * a propósito para poder correr desde `scripts/eval`).
 *
 * Detección del estado "generado, pendiente de validar" (Obj6 completo,
 * supabase/migrations/20260718090000_workout_assignments_generated_status.sql):
 * ahora existe la columna `workout_assignments.generated_status`
 * ('pending'|'accepted'|'rejected'|null), escrita por
 * `lib/periodization/assign-catalog-workouts.ts` al crear la asignación y
 * actualizada por las server actions `acceptGeneratedAssignment`/
 * `rejectGeneratedAssignment` (app/(app)/periodization/actions.ts). Antes de
 * esta columna, la ÚNICA señal era el marcador de texto que
 * `assign-catalog-workouts.ts` escribe en `custom_description` cuando
 * `resolveOrGenerate` (`resolve-catalog-workout.ts`) no encuentra un bloque
 * para la coordenada exacta y adapta el vecino de zona más cercano de la
 * MISMA disciplina — el `workout_id` asignado sigue siendo un workout REAL
 * del catálogo (el del vecino), reutilizado; "generado" es una propiedad de
 * esta OCURRENCIA (la asignación), no del workout en sí, que en su zona
 * propia no es generado. Ese marcador SIGUE siendo el fallback: una consulta
 * hecha contra una BD donde la migración de arriba no se ha aplicado todavía
 * no puede seleccionar `generated_status` (columna inexistente) y deja el
 * campo `undefined` en vez de `null` — ver `AssignmentRow.generated_status`
 * en `lib/periodization/queries.ts` para la distinción exacta entre "columna
 * ausente" (undefined) y "columna presente, fila normal" (null).
 */
const GENERATED_MARKER = "⚙ GENERADO:";

export function isGeneratedPendingAssignment(
  a: Pick<AssignmentRow, "custom_description" | "generated_status">,
): boolean {
  // Columna PRESENTE en esta fila (consulta post-deploy, tanto si viene con
  // valor real como si viene `null`): es la fuente de verdad — 'accepted'/
  // 'rejected' NO cuentan como pendientes aunque el texto conserve el
  // marcador histórico (custom_description no se reescribe al aceptar).
  if (a.generated_status !== undefined) {
    return a.generated_status === "pending";
  }
  // Columna AUSENTE (fila de una consulta pre-deploy, `undefined` explícito
  // — ver el contrato en el docblock de arriba): único caso que cae al
  // marcador de texto.
  return (
    typeof a.custom_description === "string" &&
    a.custom_description.startsWith(GENERATED_MARKER)
  );
}

/**
 * true si el error de Postgres/PostgREST significa "columna inexistente"
 * (SQLSTATE 42703 `undefined_column`) O "columna ausente del caché de esquema
 * de PostgREST" (`PGRST204` — mismo efecto práctico: el INSERT/UPDATE que
 * menciona esa columna falla entero, aunque la columna SÍ exista ya en
 * Postgres y solo falte que PostgREST recargue su caché tras un `ALTER
 * TABLE`). Patrón copiado de `isMissingColumnError` en
 * `lib/athletes/roster-queries.ts` (añadido para `athletes.is_test`,
 * supabase/migrations/20260717120000_athletes_is_test.sql) — se centraliza
 * aquí (en vez de triplicarse) porque los puntos que lo necesitan para
 * `generated_status`/`is_manual_override` (el SELECT de
 * `lib/periodization/queries.ts`, el UPDATE de las server actions en
 * `app/(app)/periodization/actions.ts`, y el INSERT de
 * `lib/periodization/assign-catalog-workouts.ts`) pueden importar este
 * módulo sin problema: no tiene `"use client"` ni `"server-only"`, y su único
 * import (`AssignmentRow`/`MesocycleRow`) es `import type`, borrado en
 * compilación — no arrastra el runtime de `queries.ts` (que sí lleva
 * `server-only`) a `assign-catalog-workouts.ts` (que debe seguir corriendo
 * fuera de Next, desde `scripts/eval`).
 *
 * PGRST204 añadido junto con `workout_assignments.is_manual_override`
 * (supabase/migrations/20260810142526_workout_assignments_manual_override.sql):
 * es el código que en la práctica devuelve PostgREST justo después de aplicar
 * una migración, mientras su caché de esquema no se ha recargado todavía —
 * ver el mismo razonamiento, ya aplicado, en `isMissingManualOverrideColumn`
 * (lib/periodization/foto-fill-core.ts, para
 * `microcycle_zone_distribution.is_manual_override`). Ampliar aquí beneficia
 * de golpe a todos los callers existentes (antes solo cazaban 42703).
 */
export function isMissingColumnError(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /column .*does not exist/i.test(error.message ?? "");
}

/**
 * true si el error significa "la TABLA/vista no existe" (SQLSTATE 42P01
 * `undefined_table`; PostgREST además responde PGRST205 "Could not find the
 * table … in the schema cache" cuando el esquema aún no se ha recargado).
 *
 * HERMANA de `isMissingColumnError`, NO una ampliación de ella: 42703 y 42P01
 * son errores distintos y quien reintenta "sin la columna" NO puede reintentar
 * "sin la tabla". Mezclarlos haría que un fallback de columna se tragara en
 * silencio una tabla ausente.
 *
 * Motivo de existir (fase2-disciplinas-y-fuerza.md §7, fila "Migración sin
 * aplicar"): `mesocycle_discipline_intent` es una TABLA nueva. Entre el deploy
 * del código y la aplicación de
 * `20260722120000_mesocycle_discipline_intent.sql`, cualquier SELECT contra
 * ella devuelve 42P01 — y el paso /objetivos reventaría entero. Con este guard,
 * `fetchBlockDisciplineIntents` devuelve `[]` y la pantalla sigue funcionando
 * exactamente como en Fase 1 (modo + limitador + frase de bloque).
 */
export function isMissingRelationError(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  return /relation .* does not exist|could not find the table/i.test(error.message ?? "");
}

/**
 * Cuenta total de asignaciones generadas-pendientes en toda la periodización.
 * Exportada para que `page.tsx` (Server Component) pueda mostrar el badge de
 * conteo en la pestaña sin duplicar el filtro (única fuente de verdad),
 * compartida con `ValidationQueuePanel` (Client Component).
 */
export function countGeneratedPending(mesocycles: MesocycleRow[]): number {
  let count = 0;
  for (const meso of mesocycles) {
    for (const mc of meso.microcycles) {
      for (const a of mc.assignments) {
        if (isGeneratedPendingAssignment(a)) count += 1;
      }
    }
  }
  return count;
}
