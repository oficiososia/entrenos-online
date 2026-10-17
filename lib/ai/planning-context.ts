/**
 * Contexto de planificación que el cliente envía en cada turno para que el
 * agente de planificación conozca el atleta y la fase activa sin tener que
 * invocar herramientas adicionales.
 */

import type { PlanTemporalStatus } from "@/lib/periodization/plan-temporal-state";

/** Atleta del roster del coach — solo lo justo para nombrarlo y pedir cuál es. */
export interface PlanningContextAthlete {
  id: string;
  name: string;
}

export interface PlanningChatContext {
  /**
   * Superficie desde la que se abre el hilo:
   * - `planning`: panel de un atleta concreto (hay atleta, plan y semana).
   * - `chat`: navegación primaria (`/chat`), SIN atleta fijado por la pantalla.
   *
   * Declararlo importa: es lo que permite decirle al agente "no hay atleta
   * seleccionado, pregunta cuál" en vez de dejarle razonar a ciegas. Ausente =
   * comportamiento idéntico al de antes (las superficies de planificación no
   * lo mandan).
   */
  surface?: "planning" | "chat";
  /**
   * Roster del coach cuando NO hay atleta fijado (`surface: "chat"`). Va capado
   * en el prompt; `totalAthletes` lleva el total real.
   */
  availableAthletes?: PlanningContextAthlete[];
  /** Total de atletas activos del coach (puede superar a `availableAthletes`). */
  totalAthletes?: number;
  /** UUID del atleta actualmente seleccionado, si lo hay. */
  athleteId?: string;
  /** Nombre legible del atleta (para que el agente lo cite sin otra llamada). */
  athleteName?: string;
  /**
   * GRUPO del turno, si el hilo es de un grupo (Swim Pro usa sus carencias de
   * técnica guardadas: `generate_swim_technique_block` con `group_id`).
   */
  groupId?: string;
  /** Nombre legible del grupo. */
  groupName?: string;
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

/** Tope de atletas listados en el prompt (el resto se pide con list_my_athletes). */
const MAX_ROSTER_IN_PROMPT = 25;

/**
 * Normaliza un valor del cliente para meterlo en una LÍNEA del prompt: quita
 * saltos de línea (no se puede inyectar una directiva nueva) y lo recorta.
 */
function sanitizeLine(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
  return clean.length > 0 ? clean : null;
}

/**
 * Bloque para el chat general (`/chat`): no hay atleta fijado por la pantalla.
 * Se lo decimos EXPLÍCITAMENTE, con el roster, para que PREGUNTE a cuál se
 * refiere en vez de razonar a ciegas o inventarse un atleta.
 */
function buildNoAthleteLines(context: PlanningChatContext): string[] {
  const roster = (
    Array.isArray(context.availableAthletes) ? context.availableAthletes : []
  )
    .map((a) => ({
      id: sanitizeLine((a as PlanningContextAthlete | null)?.id, 64),
      name: sanitizeLine((a as PlanningContextAthlete | null)?.name, 80),
    }))
    .filter((a): a is PlanningContextAthlete => a.id !== null && a.name !== null)
    .slice(0, MAX_ROSTER_IN_PROMPT);

  const total =
    typeof context.totalAthletes === "number" &&
    Number.isFinite(context.totalAthletes) &&
    context.totalAthletes >= roster.length
      ? Math.trunc(context.totalAthletes)
      : roster.length;

  const lines = [
    "- SIN ATLETA SELECCIONADO: este es el chat general; el hilo NO está anclado a ningún atleta, periodización ni semana.",
  ];

  if (roster.length === 0) {
    lines.push(
      "- El coach no tiene atletas activos visibles. Si te pide algo de planificación, dilo tal cual; no inventes atletas ni ids.",
    );
    return lines;
  }

  const listed = roster.map((a) => `${a.name} (id: ${a.id})`).join("; ");
  const rest =
    total > roster.length
      ? `; y ${total - roster.length} más (usa list_my_athletes para el resto)`
      : "";
  lines.push(`- Atletas activos del coach (${total}): ${listed}${rest}.`);

  if (total === 1) {
    lines.push(
      "Solo hay un atleta activo: puedes asumir que el coach se refiere a él, pero DILO explícitamente en tu respuesta antes de proponer nada.",
    );
  } else {
    lines.push(
      "Antes de proponer, resumir o ajustar NADA para \"un atleta\", PREGUNTA a cuál se refiere y espera su respuesta. " +
        "Cuando lo nombre, usa el id de esta lista. Nunca elijas tú el atleta ni des por hecho de quién habla.",
    );
  }

  return lines;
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
  } else if (context.surface === "chat") {
    // /chat: la pantalla no fija atleta. Que el copiloto LO SEPA y lo pida.
    lines.push(...buildNoAthleteLines(context));
  }

  const groupId = sanitizeLine(context.groupId, 64);
  const groupName = sanitizeLine(context.groupName, 80);
  if (groupId) {
    lines.push(`- Grupo: ${groupName ?? "sin nombre"} (id: ${groupId}). Para técnica de natación del grupo, pasa group_id.`);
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

  // El cierre "usa esto para pre-rellenar athlete_id" solo vale cuando HAY
  // atleta: en el chat general sería justo lo contrario de lo que queremos
  // (ahí la instrucción es preguntar, no dar por hecho).
  if (context.athleteId || context.athleteName) {
    lines.push(
      "Cuando el coach use frases como \"este atleta\", \"la semana que viene\", \"esta fase\" o \"para él\", " +
      "interpreta que se refiere a este contexto. Úsalo para pre-rellenar athlete_id y microcycle_id en las tools.",
    );
  }
  return lines.join("\n");
}
