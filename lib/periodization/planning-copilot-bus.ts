"use client";

/**
 * Bus de eventos ligero para la superficie única del copiloto de
 * planificación (Fase 4, plan-implementacion.md §3.2).
 *
 * Por qué un CustomEvent y no Context: `PeriodizationVoiceFab` y
 * `PlanningPageShell` son ramas hermanas del árbol (ver
 * app/(app)/periodization/[id]/page.tsx — el FAB vive dentro de los children
 * de PlanningPageShell, el panel es un prop hermano). Pasar un callback
 * requeriría subir el estado varios niveles o un Context Provider nuevo
 * envolviendo toda la página. El mismo patrón ya existe en
 * components/layout/command-palette.tsx (COMMAND_PALETTE_OPEN_EVENT) — lo
 * reusamos para mantener consistencia.
 */

export const OPEN_PLANNING_COPILOT_EVENT = "entrenos:planning-copilot:open";

export interface OpenPlanningCopilotDetail {
  /** Si true, arranca el dictado (push-to-talk) nada más abrir el panel. */
  startDictation?: boolean;
  /** Texto a precargar en el composer (p.ej. dictado ya transcrito por el FAB legado). */
  prefillText?: string;
}

/**
 * Abre (o desincola) el panel del copiloto unificado. Usado por
 * `PeriodizationVoiceFab` (alias del panel, D5 de diseno.md) y por cualquier
 * otro punto de entrada de voz.
 */
export function openPlanningCopilot(detail?: OpenPlanningCopilotDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<OpenPlanningCopilotDetail>(OPEN_PLANNING_COPILOT_EVENT, {
      detail: detail ?? {},
    }),
  );
}

/**
 * Evento complementario: la tabla-foto (Client Component, IntersectionObserver
 * en las columnas de microciclo) avisa de cuál es la semana visible. La página
 * `/periodization/[id]` es un Server Component y no puede pasar una función
 * cliente a `PeriodizationFotoView`, así que ambos lados usan este mismo bus
 * en vez de prop drilling a través del límite server/client.
 */
export const ACTIVE_MICROCYCLE_CHANGE_EVENT =
  "entrenos:planning-copilot:active-microcycle";

export function reportActiveMicrocycle(microcycleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<string>(ACTIVE_MICROCYCLE_CHANGE_EVENT, {
      detail: microcycleId,
    }),
  );
}
