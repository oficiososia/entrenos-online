/**
 * Contexto de planificación que el cliente envía en cada turno para que el
 * agente de planificación conozca el atleta y la fase activa sin tener que
 * invocar herramientas adicionales.
 */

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
}

function isPlanningChatContext(value: unknown): value is PlanningChatContext {
  // El contexto es válido si es un objeto (todos los campos son opcionales).
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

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

  // Si no hay ningún dato útil, devuelve sección vacía para no inflar el prompt.
  if (lines.length === 3) return "";

  lines.push(
    "Cuando el coach use frases como \"este atleta\", \"la semana que viene\", \"esta fase\" o \"para él\", " +
    "interpreta que se refiere a este contexto. Úsalo para pre-rellenar athlete_id y microcycle_id en las tools.",
  );
  return lines.join("\n");
}
