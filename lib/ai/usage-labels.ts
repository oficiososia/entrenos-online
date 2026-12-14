/**
 * Nombres legibles (en español, de coach) de cada cosa en la que se gasta IA.
 *
 * Existe aparte de `model-config.ts` porque lo consume la UI de /usage: es un
 * módulo PURO (sin `server-only`, sin imports de runtime — solo `import type`)
 * para que pueda entrar tanto en un Server Component como en uno de cliente.
 *
 * `AiUsageTask` = las `AiTask` que pasan por `modelFor` + las dos cosas que
 * cuestan dinero pero NO son una tarea de generación:
 *   - `embedding`: vectorización del RAG (`lib/knowledge/embedder.ts`).
 *   - `voice_transcription`: Whisper (`app/api/voice/transcribe/route.ts`).
 */

import type { AiTask } from "@/lib/ai/model-config";

export type AiUsageTask = AiTask | "embedding" | "voice_transcription";

interface TaskMeta {
  /** Nombre corto para tablas y badges. */
  label: string;
  /**
   * Familia para agrupar visualmente. No se persiste: se deriva al pintar.
   */
  group: "copiloto" | "natacion" | "planificacion" | "biblioteca" | "soporte";
}

/**
 * Etiqueta de las filas históricas: todo lo escrito ANTES de la migración
 * `20260804120000_ai_usage_task_tool.sql` no lleva `task`, y mentir sobre su
 * origen sería peor que admitir que no se sabe.
 */
export const UNCLASSIFIED_TASK_LABEL = "Sin desglose (histórico)";

export const TASK_META: Record<AiUsageTask, TaskMeta> = {
  // ── Copiloto ────────────────────────────────────────────────────────────
  chat: {
    label: "Chat del copiloto",
    group: "copiloto",
  },
  workout_explain: {
    label: "Explicar / revisar entreno",
    group: "copiloto",
  },
  workout_parse: {
    label: "Interpretar texto pegado",
    group: "copiloto",
  },
  message_draft: {
    label: "Borrador de mensaje",
    group: "copiloto",
  },

  // ── Natación ────────────────────────────────────────────────────────────
  swim_session: {
    label: "Generar sesión de natación",
    group: "natacion",
  },

  // ── Biblioteca / catálogo ───────────────────────────────────────────────
  workout_variation: {
    label: "Variaciones de catálogo",
    group: "biblioteca",
  },
  workout_modify: {
    label: "Modificar entreno",
    group: "biblioteca",
  },
  workout_request: {
    label: "Pide un entreno",
    group: "biblioteca",
  },
  workout_ladder: {
    label: "Escaleras de niveles",
    group: "biblioteca",
  },

  // ── Planificación ───────────────────────────────────────────────────────
  race_report_prose: {
    label: "Informe de carrera (D-7)",
    group: "planificacion",
  },
  week_progression_review: {
    label: "Revisar progresión con IA",
    group: "planificacion",
  },
  week_generation: {
    label: "Generar semana",
    group: "planificacion",
  },
  mesocycle_refinement: {
    label: "Refinar mesociclos",
    group: "planificacion",
  },
  methodology_suggestion: {
    label: "Sugerir metodología",
    group: "planificacion",
  },
  conversational_draft_extraction: {
    label: "Alta conversacional",
    group: "planificacion",
  },
  period_objective_interpretation: {
    label: "Objetivo de periodo",
    group: "planificacion",
  },
  season_brief_interpretation: {
    label: "Cuéntame la temporada",
    group: "planificacion",
  },
  season_history_summary: {
    label: "Resumen de temporada pasada",
    group: "planificacion",
  },

  // ── Soporte (no son generación) ─────────────────────────────────────────
  embedding: {
    label: "Indexar la base de conocimiento",
    group: "soporte",
  },
  voice_transcription: {
    label: "Dictado por voz",
    group: "soporte",
  },
};

const KNOWN_TASKS = new Set<string>(Object.keys(TASK_META));

/** True si el string persistido corresponde a una tarea que sabemos nombrar. */
export function isKnownTask(value: string | null | undefined): value is AiUsageTask {
  return typeof value === "string" && KNOWN_TASKS.has(value);
}

/**
 * Nombre legible de una tarea persistida. Las filas sin `task` (históricas) o
 * con una tarea que ya no existe en el código caen a la etiqueta de histórico.
 */
export function taskLabel(value: string | null | undefined): string {
  if (isKnownTask(value)) return TASK_META[value].label;
  return UNCLASSIFIED_TASK_LABEL;
}


/** Nombre legible de un modelo. Fuente única para /usage. */
export function modelLabel(key: string): string {
  switch (key) {
    case "openai/gpt-5":
      return "GPT-5";
    case "openai/gpt-5-mini":
      return "GPT-5 mini";
    case "openai/gpt-5-nano":
      return "GPT-5 nano";
    case "openai/gpt-5.6-sol":
      return "GPT-5.6 Sol";
    // Sin esta entrada la tabla de /usage pintaba el identificador crudo
    // `openai/gpt-5.6-terra` en la columna «Modelo» (visto en pantalla el
    // 2026-08-29). Mismo formato que su hermano de arriba.
    case "openai/gpt-5.6-terra":
      return "GPT-5.6 Terra";
    case "openai/text-embedding-3-small":
      return "Embeddings (small)";
    case "anthropic/claude-opus-5-5":
      return "Claude Opus 5.5";
    case "anthropic/claude-sonnet-5-5":
      return "Claude Sonnet 5.5";
    case "anthropic/claude-haiku-5-5":
      return "Claude Haiku 5.5";
    case "openai/gpt-4.1-mini":
      return "GPT-4.1 mini";
    case "anthropic/claude-sonnet-4-6":
      return "Claude Sonnet 4.6";
    case "anthropic/claude-sonnet-4-7":
      return "Claude Sonnet 4.7";
    case "anthropic/claude-haiku-4-5":
      return "Claude Haiku 4.5";
    case "whisper-1":
      return "Whisper";
    default:
      return key;
  }
}

/**
 * Nombre legible de una tool del copiloto. Sin entrada => se muestra el
 * identificador crudo (mejor que ocultarlo: sigue siendo informativo).
 */
const TOOL_LABELS: Record<string, string> = {
  generate_variation: "Generar variación",
  modify_workout: "Modificar entreno",
  set_period_objective: "Fijar objetivo de periodo",
  generate_swim_session: "Sesión de natación",
  vary_swim_session: "Variar sesión de natación",
  generate_swim_block: "Bloque de natación",
  vary_swim_block: "Variar bloque de natación",
  generate_swim_ladder: "Escalera de natación",
  transform_swim_workout: "Transformar entreno pegado",
  propose_swim_warmups: "Calentamientos asociados",
  alternativas_del_hueco: "Alternativas de un nado del grupo",
  search_knowledge: "Buscar en conocimiento",
};

export function toolLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return TOOL_LABELS[value] ?? value;
}
