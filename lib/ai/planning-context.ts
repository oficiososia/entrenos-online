/**
 * Contexto de planificación que el cliente envía en cada turno para que el
 * agente de planificación conozca el atleta y la fase activa sin tener que
 * invocar herramientas adicionales.
 */

import type { PlanTemporalStatus } from "@/lib/periodization/plan-temporal-state";

export interface PlanningChatContext {
  /** UUID del atleta actualmente seleccionado, si lo hay. */
  athleteId?: string;
  /** Nombre legible del atleta (para que el agente lo cite sin otra llamada). */
  athleteName?: string;
  /** UUID de la periodización activa. */
  periodizationId?: string;
  /** UUID del microciclo activo (semana en curso o seleccionada). */
  microcycleId?: string;
  /** Código de la fase actual del mesociclo (p.ej. "base", "especifico", "pico"). */
  currentPhase?: string;
  /**
   * Estado temporal del plan que el coach está viendo (Hallazgo #6, Review
   * 2.0): 'not_started' | 'active' | 'finished'. Con esto el agente sabe
   * ANTES de llamar a ninguna tool que un plan terminado no tiene semana
   * activa — y responde con la verdad en vez de pedirle fechas al coach.
   */
  planStatus?: PlanTemporalStatus;
  /** Fecha de inicio del plan, legible (p.ej. "2 feb 2026"). */
  planStartDate?: string;
  /** Fecha de fin del plan, legible (p.ej. "12 abr 2026"). */
  planEndDate?: string;
}

function isPlanningChatContext(value: unknown): value is PlanningChatContext {
  // El contexto es válido si es un objeto (todos los campos son opcionales).
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Whitelist del estado temporal — la entrada viene del cliente (defensivo). */
const VALID_PLAN_STATUSES: ReadonlySet<string> = new Set([
  "not_started",
  "active",
  "finished",
]);

/**
 * Construye una sección de prompt con el contexto de planificación. Devuelve
 * cadena vacía si el contexto es nulo/inválido (defensivo: la entrada viene del
 * cliente).
 */
export function buildPlanningContextSection(context: unknown): string {
  if (!isPlanningChatContext(context)) return "";

  const lines: string[] = [
    "",
    "---",
    "CONTEXTO DE PLANIFICACIÓN (lo que el coach está viendo ahora):",
  ];

  if (context.athleteName) {
    lines.push(`- Atleta: ${context.athleteName}${context.athleteId ? ` (id: ${context.athleteId})` : ""}.`);
  } else if (context.athleteId) {
    lines.push(`- Atleta id: ${context.athleteId}.`);
  }

  if (context.currentPhase) {
    lines.push(`- Fase activa del mesociclo: ${context.currentPhase}.`);
  }

  if (context.microcycleId) {
    lines.push(`- Microciclo activo id: ${context.microcycleId}.`);
  }

  if (context.periodizationId) {
    lines.push(`- Periodización activa id: ${context.periodizationId}.`);
  }

  // Hallazgo #6: estado temporal del plan, explícito y con instrucción de
  // comportamiento — el caso roto era un plan TERMINADO donde el agente pedía
  // "el rango de fechas" en vez de decir que el plan acabó.
  if (
    typeof context.planStatus === "string" &&
    VALID_PLAN_STATUSES.has(context.planStatus)
  ) {
    const range =
      context.planStartDate && context.planEndDate
        ? ` (${context.planStartDate} — ${context.planEndDate})`
        : "";
    if (context.planStatus === "finished") {
      lines.push(
        `- ESTADO DEL PLAN: TERMINADO${range}. No hay semana activa NI microciclo en curso. ` +
          "Si el coach pregunta por \"la semana\" o \"cómo va\", dile que el plan terminó" +
          (context.planEndDate ? ` el ${context.planEndDate}` : "") +
          " y ofrécele: resumen de la última semana, resumen del plan completo, o comparar planificado vs completado. NUNCA le pidas un rango de fechas.",
      );
    } else if (context.planStatus === "not_started") {
      lines.push(
        `- ESTADO DEL PLAN: AÚN NO EMPEZADO${range}. No hay semana activa todavía. ` +
          "Si el coach pregunta por \"la semana\", interpreta la PRIMERA semana del plan" +
          (context.planStartDate ? ` (empieza el ${context.planStartDate})` : "") +
          " y dile explícitamente que el plan no ha empezado. NUNCA le pidas un rango de fechas.",
      );
    } else {
      lines.push(`- ESTADO DEL PLAN: ACTIVO${range}.`);
    }
  }

  // Si no hay ningún dato útil, devuelve sección vacía para no inflar el prompt.
  if (lines.length === 3) return "";

  lines.push(
    "Cuando el coach use frases como \"este atleta\", \"la semana que viene\", \"esta fase\" o \"para él\", " +
    "interpreta que se refiere a este contexto. Úsalo para pre-rellenar athlete_id y microcycle_id en las tools.",
  );
  return lines.join("\n");
}
