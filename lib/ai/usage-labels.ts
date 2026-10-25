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
  /** Una línea de "qué es esto" para el coach. */
  hint: string;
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
    hint: "Cada turno de conversación con el copiloto, con sus herramientas.",
    group: "copiloto",
  },
  workout_explain: {
    label: "Explicar / revisar entreno",
    hint: "Explicar una sesión al atleta y la revisión del crítico experto.",
    group: "copiloto",
  },
  workout_parse: {
    label: "Interpretar texto pegado",
    hint: "Convertir texto libre o dictado del coach en estructura de entreno.",
    group: "copiloto",
  },
  message_draft: {
    label: "Borrador de mensaje",
    hint: "Redactar una respuesta al atleta desde su hilo, su sesión y su carga.",
    group: "copiloto",
  },

  // ── Natación ────────────────────────────────────────────────────────────
  swim_session: {
    label: "Generar sesión de natación",
    hint: "Sesiones, bloques, escaleras y transformaciones de natación.",
    group: "natacion",
  },

  // ── Biblioteca / catálogo ───────────────────────────────────────────────
  workout_variation: {
    label: "Variaciones de catálogo",
    hint: "Variar o adaptar un entreno del catálogo a otra columna o nivel.",
    group: "biblioteca",
  },
  workout_modify: {
    label: "Modificar entreno",
    hint: "Aplicar una instrucción libre del coach sobre un entreno existente.",
    group: "biblioteca",
  },
  workout_request: {
    label: "Pide un entreno",
    hint: "Proponer una sesión (y su escalera del bloque) cuando la biblioteca no tiene nada que encaje.",
    group: "biblioteca",
  },
  workout_ladder: {
    label: "Escaleras de niveles",
    hint: "Generar los peldaños N1–N10 de una celda del catálogo.",
    group: "biblioteca",
  },

  // ── Planificación ───────────────────────────────────────────────────────
  week_generation: {
    label: "Generar semana",
    hint: "Diseñar los entrenos de un microciclo completo.",
    group: "planificacion",
  },
  mesocycle_refinement: {
    label: "Refinar mesociclos",
    hint: "Ajustar la propuesta determinista de bloques de la temporada.",
    group: "planificacion",
  },
  methodology_suggestion: {
    label: "Sugerir metodología",
    hint: "Proponer la metodología de partida para un atleta.",
    group: "planificacion",
  },
  conversational_draft_extraction: {
    label: "Alta conversacional",
    hint: "Extraer datos del alta de atleta contada en lenguaje natural.",
    group: "planificacion",
  },
  period_objective_interpretation: {
    label: "Objetivo de periodo",
    hint: "Traducir el objetivo escrito a mano en ajustes de zona.",
    group: "planificacion",
  },
  season_brief_interpretation: {
    label: "Cuéntame la temporada",
    hint: "Convertir el relato de la temporada en bloques estructurados.",
    group: "planificacion",
  },
  season_history_summary: {
    label: "Resumen de temporada pasada",
    hint: "Leer una temporada de TrainingPeaks y resumir sus bloques, cada uno con sus semanas.",
    group: "planificacion",
  },

  // ── Soporte (no son generación) ─────────────────────────────────────────
  embedding: {
    label: "Embeddings RAG",
    hint: "Vectorizar búsquedas y documentos de la base de conocimiento.",
    group: "soporte",
  },
  voice_transcription: {
    label: "Dictado por voz",
    hint: "Transcripción con Whisper. Se factura por minuto de audio.",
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

/** Pista de una línea sobre la tarea. Vacía para las filas sin desglose. */
export function taskHint(value: string | null | undefined): string | null {
  return isKnownTask(value) ? TASK_META[value].hint : null;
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
