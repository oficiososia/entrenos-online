"use client";

import { GenerateWeekButton, FULL_WEEK_THRESHOLD } from "./generate-week-button";

interface AiPlanTriggerProps {
  microcycleId: string;
  /** methodology_id of the parent periodization (null → button disabled). */
  methodologyId: string | null;
  /** Number of assignments already present in the active microcycle. */
  assignmentsCount: number;
}

/**
 * Header entry point for "Generar semana con IA" (cabecera de la página,
 * junto a "Exportar"/"Editar").
 *
 * Fase 3 autoría directa — consolidación de los 3 botones "Generar semana
 * con IA" (docs/specs/autoria-directa-entrenador/diagnostico.md §2D/§3#3):
 * antes este trigger llamaba a POST /api/ai/orchestrate (mode="micro") y
 * abría su propio sheet (AiProposalReviewSheet, ya eliminado) — una
 * mecánica de revisión DISTINTA de la del botón por fila del microciclo.
 *
 * Ahora delega en GenerateWeekButton, el MISMO componente que usa la fila
 * del microciclo (microcycle-grid.tsx): mismo endpoint
 * (POST /api/ai/generate-week-v2), mismo lote persistido en
 * ai_workout_proposals, misma revisión en el panel "Propuestas de IA
 * pendientes" (periodization-proposals-panel.tsx). Ya no abre ningún sheet
 * propio — tras generar, el resultado aparece en ese panel al refrescar.
 *
 * El wizard "Plan IA — fases" (ai-phase-wizard.tsx, paso 3 "Microciclo") NO
 * se redirigió aquí a propósito: tiene un contrato distinto (fase-gateado
 * tras aceptar la propuesta de mesociclo, escribe en ai_plan_proposals como
 * una propuesta holística con score de calidad, y devuelve 409 si el
 * microciclo ya tiene asignaciones). Ver el informe de esta fase para el
 * detalle de por qué se dejó aparte.
 */
export function AiPlanTrigger({
  microcycleId,
  methodologyId,
  assignmentsCount,
}: AiPlanTriggerProps) {
  return (
    <GenerateWeekButton
      microcycleId={microcycleId}
      noMethodology={!methodologyId}
      alreadyFull={assignmentsCount >= FULL_WEEK_THRESHOLD}
      compact={false}
    />
  );
}
