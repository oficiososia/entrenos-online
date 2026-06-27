import "server-only";

import { generateObject } from "ai";
import { z } from "zod";

import { modelFor } from "@/lib/ai/model-config";

/**
 * Orquestador del copiloto: decide qué AGENTE especialista responde cada turno
 * dentro de un MISMO hilo. Por ahora enruta, dentro del copiloto de Biblioteca,
 * entre el agente general y el especialista de natación. Ampliable a más
 * especialistas (ciclismo, carrera) añadiéndolos al registro.
 *
 * Estrategia (decisión del coach): heurística barata primero; solo cuando el
 * turno es ambiguo se cae a una clasificación rápida con gpt-5-nano.
 */

export type AgentId = "biblioteca" | "natacion" | "planificacion";

export interface AgentMeta {
  id: AgentId;
  name: string;
}

export const AGENT_META: Record<AgentId, AgentMeta> = {
  biblioteca: { id: "biblioteca", name: "Agente Biblioteca" },
  natacion: { id: "natacion", name: "Agente Natación" },
  planificacion: { id: "planificacion", name: "Agente Planificación" },
};

/** Intención de CREAR o VARIAR un entreno (verbos típicos del coach). */
const CREATE_INTENT_RE =
  /(gen[eé]r|crea|cre[aá]|dame|prepara|monta|dise[nñ]a|hazme|haz un|propon|prop[oó]n|invent|nuev|otra distinta|otro distinto|var[ií]a|variaci|variad|versi[oó]n|trabaj|enfoca|adapta|corrig|mejora)/i;

/** Señales léxicas de natación (estilos, material, técnica, notación). */
const SWIM_RE =
  /\b(nataci[oó]n|nad(?:ar|o|amos)|piscina|crol|espalda|braza|mariposa|estilos|pull[- ]?buoy|palas|aletas|tabla|snorkel|patada|brazada|viraje|respiraci[oó]n|deslizamiento|rolido|calle\s*\d|c\/\d)/i;

/**
 * Señales de que el coach pide UNA PIEZA suelta (bloque), no una sesión:
 * calentamiento, técnica/drill, serie principal, pull, kick, vuelta a la calma.
 * Estos términos también son de natación, así que enrutan al agente natación
 * aunque no se mencione "natación" explícitamente.
 */
const SWIM_BLOCK_RE =
  /\b(calentamiento|vuelta a la calma|enfriamiento|cooldown|pre[- ]?serie|serie principal|serie de t[eé]cnica|t[eé]cnica|drill|bloque|pieza|kick|pull)\b/i;

/** El coach pide explícitamente una SESIÓN/entreno completo (no una pieza). */
const SWIM_SESSION_RE = /\b(sesi[oó]n|entreno|entrenamiento)\s+(completa?|entera?|de nataci[oó]n)?/i;

/**
 * ¿El turno pide una PIEZA suelta (bloque) en vez de una sesión completa? Lo usa
 * el agente natación para elegir entre generate_swim_block y
 * generate_swim_session. Si menciona "sesión/entreno completo" → NO es bloque.
 */
export function wantsSwimBlock(userText: string): boolean {
  const text = (userText ?? "").trim();
  if (text.length === 0) return false;
  if (SWIM_SESSION_RE.test(text)) return false;
  return SWIM_BLOCK_RE.test(text);
}

/**
 * Enruta un turno del copiloto de Biblioteca a un agente. Devuelve el id del
 * agente que debe responder.
 */
export async function routeLibraryAgent(opts: {
  userText: string;
  discipline?: string | null;
}): Promise<AgentId> {
  const text = (opts.userText ?? "").trim();
  if (text.length === 0) return "biblioteca";

  const wantsCreate = CREATE_INTENT_RE.test(text);
  const mentionsSwim = SWIM_RE.test(text);
  const mentionsOtherSport = /\b(ciclismo|bici|rodillo|carrera|correr|running|run|trote)\b/i.test(text);
  // Pedir una PIEZA suelta de natación (calentamiento, drill, kick...) también
  // es natación, aunque no se diga "natación". No cuenta si es de otra disciplina.
  const mentionsSwimPiece = SWIM_BLOCK_RE.test(text) && !mentionsOtherSport;

  // Heurísticas de alta confianza → sin llamada al LLM.
  if (mentionsSwim && wantsCreate) return "natacion";
  if (mentionsSwimPiece && wantsCreate) return "natacion";
  if (opts.discipline === "natacion" && wantsCreate && !mentionsOtherSport) {
    return "natacion";
  }
  // Intención de crear pero NO de natación (otra disciplina o contenido genérico
  // de biblioteca) → agente general.
  if (wantsCreate && !mentionsSwim) return "biblioteca";
  // Ni natación ni intención de crear → agente general.
  if (!mentionsSwim) return "biblioteca";

  // Único caso ambiguo: menciona natación sin verbo claro de crear
  // ("una de natación", "algo de crol"). Clasificación rápida con gpt-5-nano.
  try {
    const { object } = await generateObject({
      model: modelFor("workout_parse"), // gpt-5-nano
      schema: z.object({ agent: z.enum(["natacion", "biblioteca"]) }),
      system:
        "Eres un router. Decides qué agente responde al entrenador. 'natacion' si quiere CREAR/generar un entreno o serie de NATACIÓN nueva. 'biblioteca' en cualquier otro caso (buscar, editar, dudas, otras disciplinas, contenido reutilizable).",
      prompt: `Disciplina activa: ${opts.discipline ?? "(desconocida)"}\nMensaje del entrenador: "${text}"\nResponde solo el agente.`,
    });
    return object.agent;
  } catch {
    // Fallback determinista si el LLM falla.
    return opts.discipline === "natacion" && wantsCreate ? "natacion" : "biblioteca";
  }
}
