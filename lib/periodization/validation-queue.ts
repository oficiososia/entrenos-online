import type { AssignmentRow, MesocycleRow } from "@/lib/periodization/queries";

/**
 * validation-queue.ts — lógica PURA de la cola de validación del coach
 * (Obj6, docs/specs/gaps-ui-objetivos.md · F3 de
 * docs/specs/planificacion-3-capas/arquitectura.md).
 *
 * P0 (commit de este fix): estas funciones vivían en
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
 * Components.
 *
 * Detección del estado "generado, pendiente de validar": HOY no existe
 * ninguna columna estructurada para ello — `validation_status`/`is_generated`
 * solo existen como PROPUESTA en el propio doc de arquitectura (§ "Modelo de
 * datos propuesto"), nunca migrados (confirmado por grep en todo el repo). La
 * ÚNICA señal persistida hoy es este marcador de texto que
 * `lib/periodization/assign-catalog-workouts.ts` escribe en
 * `custom_description` cuando `resolveOrGenerate` (`resolve-catalog-workout.ts`)
 * no encuentra un bloque para la coordenada exacta y adapta el vecino de zona
 * más cercano de la MISMA disciplina — el `workout_id` asignado sigue siendo
 * un workout REAL del catálogo (el del vecino), reutilizado; "generado" es
 * una propiedad de esta OCURRENCIA (la asignación), no del workout en sí, que
 * en su zona propia no es generado.
 *
 * Ver el informe de la tarea Obj6 (commit f435731) para la columna que haría
 * falta para una "Aceptar" real (promoción a biblioteca).
 */
const GENERATED_MARKER = "⚙ GENERADO:";

export function isGeneratedPendingAssignment(
  a: Pick<AssignmentRow, "custom_description">,
): boolean {
  return (
    typeof a.custom_description === "string" &&
    a.custom_description.startsWith(GENERATED_MARKER)
  );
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
