/**
 * Precios oficiales por 1M tokens. Fuente: OpenAI/Anthropic. Desde el
 * 14-dic-2026 la app del entrenador va con Claude (`lib/ai/model-config.ts`);
 * las filas de OpenAI se quedan para los embeddings, para volver una tarea y
 * para pintar las filas viejas de `ai_usage`.
 * Usados para el visor de coste interno de IA. Sin imports server — son
 * constantes puras y funciones puras que pueden importarse desde server o
 * cliente.
 */

import { MODEL_KEY_FOR_TASK as MODEL_KEY_FOR_TASK_FROM_CONFIG, type AiTask } from "@/lib/ai/model-config";

export const MODEL_PRICING = {
  "openai/gpt-5": { input_per_m: 1.25, output_per_m: 10.0, cached_input_per_m: 0.125 },
  "openai/gpt-5-mini": { input_per_m: 0.25, output_per_m: 2.0, cached_input_per_m: 0.025 },
  "openai/gpt-4.1-mini": { input_per_m: 0.4, output_per_m: 1.6, cached_input_per_m: 0.1 },
  // gpt-5-nano ($0.05/$0.40 por M, cached = 10% del input). FALTABA en esta
  // tabla: `workout_parse` (agent-router, dictado, pegado de natación) resuelve
  // a este modelo y `computeCost` devolvía 0 para todas sus llamadas — coste
  // invisible, no coste cero.
  "openai/gpt-5-nano": { input_per_m: 0.05, output_per_m: 0.4, cached_input_per_m: 0.005 },
  // Flagship GPT-5.6 (jul 2026): $5/$30 por M. cached = 10% del input (misma
  // convención que el resto de entradas OpenAI de esta tabla).
  "openai/gpt-5.6-sol": { input_per_m: 5.0, output_per_m: 30.0, cached_input_per_m: 0.5 },
  // Nivel intermedio GPT-5.6 (jul 2026): $2/$12 por M en contexto corto.
  // FALTABA en esta tabla y el generador del catálogo lo usa: sin entrada,
  // `computeCost` devuelve 0 y el gasto sale INVISIBLE, no nulo — el mismo
  // fallo que tuvo `gpt-5-nano`. Tarifa de contexto LARGO ($4/$18) no
  // modelada: los prompts del catálogo (~5k tokens) no la alcanzan.
  "openai/gpt-5.6-terra": { input_per_m: 2.0, output_per_m: 12.0, cached_input_per_m: 0.2 },
  // Gama pequeña GPT-6 (oct 2026): $0,10/$0,50 por M (precio de
  // entrenos-atleta/lib/ai/modelos.ts); cached = 10 % del input, como el resto.
  // La usa la prosa del informe «Preparar carrera» (`race_report_prose`).
  "openai/gpt-6-luna": { input_per_m: 0.1, output_per_m: 0.5, cached_input_per_m: 0.01 },
  // Embeddings del RAG ($0.02 por M de input; no hay tokens de salida ni
  // descuento de caché). Barato por llamada pero constante: cada búsqueda de
  // conocimiento y cada ingesta de documento pasa por aquí.
  "openai/text-embedding-3-small": {
    input_per_m: 0.02,
    output_per_m: 0,
    cached_input_per_m: 0.02,
  },
  // Claude 5.5 (precios de la API de Anthropic): TODA la IA de la app del
  // entrenador desde el 14-dic-2026 (por el AI SDK) y «Preparar carrera» (por
  // el SDK oficial, `lib/ai/claude.ts`; misma tabla en
  // `entrenos-atleta/lib/ai/modelos.ts`).
  // Lectura de caché: 0,20 $ en Opus 5.5 y 0,10 $ en Sonnet 5.5 (los de
  // Anthropic); en Haiku 5.5, 0,1× la entrada. ESCRITURA en caché (5 min):
  // 1,25× la entrada (Opus 5 $, Sonnet 2,50 $, Haiku 0,125 $); sin
  // `cache_write_per_m` (OpenAI) la escritura se cobra como entrada normal.
  // Haiku 5.5: su precio vale hasta 100 K tokens de entrada (0,50/2,50 $
  // por encima; aquí no se llega). Si responde un modelo de `fallbacks`
  // (rechazo del clasificador), se apunta a precio de la tarea: no se modela.
  "anthropic/claude-opus-5-5": { input_per_m: 4.0, output_per_m: 20.0, cached_input_per_m: 0.2, cache_write_per_m: 5.0 },
  "anthropic/claude-sonnet-5-5": { input_per_m: 2.0, output_per_m: 10.0, cached_input_per_m: 0.1, cache_write_per_m: 2.5 },
  "anthropic/claude-haiku-5-5": { input_per_m: 0.1, output_per_m: 0.5, cached_input_per_m: 0.01, cache_write_per_m: 0.125 },
  "anthropic/claude-sonnet-4-7": { input_per_m: 3.0, output_per_m: 15.0, cached_input_per_m: 0.30 },
  "anthropic/claude-sonnet-4-6": { input_per_m: 3.0, output_per_m: 15.0, cached_input_per_m: 0.30 },
  "anthropic/claude-haiku-4-5": { input_per_m: 1.0, output_per_m: 5.0, cached_input_per_m: 0.10 },
} as const;

export const WHISPER_PRICE_PER_MINUTE = 0.006;

export type ModelKey = keyof typeof MODEL_PRICING;

/**
 * `MODEL_KEY_FOR_TASK` de `model-config.ts`, tal cual (misma fuente de
 * verdad que `MODEL_FOR_TASK`). Se re-exporta desde aquí porque es el
 * mapping que consume el visor de coste; mantenerlo derivado evita que
 * `pricing.ts` y `model-config.ts` diverjan al cambiar de proveedor/modelo.
 */
export const MODEL_KEY_FOR_TASK: Record<AiTask, ModelKey> =
  MODEL_KEY_FOR_TASK_FROM_CONFIG as Record<AiTask, ModelKey>;

/** Modelo activo en producción (chat + planner). */
export const ACTIVE_MODEL: ModelKey = MODEL_KEY_FOR_TASK.chat;

/**
 * Modelo de embeddings del RAG (`lib/knowledge/embedder.ts`). No es una
 * `AiTask` — no pasa por `modelFor` — pero sí cuesta dinero y por eso vive en
 * la tabla de precios y se registra en `ai_usage`.
 */
export const EMBEDDING_MODEL: ModelKey = "openai/text-embedding-3-small";

/** Modelo de transcripción de voz. Se factura por minuto, no por token. */
export const WHISPER_MODEL = "whisper-1";

/** Modelo de comparación hipotética para validar el ahorro (refrescado). */
export const COMPARISON_MODEL: ModelKey = "anthropic/claude-sonnet-4-7";

/**
 * Calcula el coste en USD de una llamada al modelo dado el uso de tokens.
 * `promptTokens` es la entrada ENTERA (la normal, la leída de caché y la
 * escrita en caché).
 * - El descuento de prompt cache se aplica restando los `cachedInputTokens`
 *   (lectura) del total de prompt y cobrándolos a la tarifa reducida.
 * - La ESCRITURA en caché (`cacheWriteTokens`, solo Anthropic) se cobra a
 *   `cache_write_per_m` si el modelo la tiene; si no, como entrada normal.
 */
export function computeCost(
  model: ModelKey,
  promptTokens: number,
  completionTokens: number,
  cachedInputTokens = 0,
  cacheWriteTokens = 0,
): number {
  const p: { input_per_m: number; output_per_m: number; cached_input_per_m: number; cache_write_per_m?: number } | undefined =
    MODEL_PRICING[model];
  if (!p) return 0;
  const escritura = Math.min(cacheWriteTokens, Math.max(0, promptTokens - cachedInputTokens));
  const billablePrompt = Math.max(0, promptTokens - cachedInputTokens - escritura);
  return (
    (billablePrompt * p.input_per_m +
      cachedInputTokens * p.cached_input_per_m +
      escritura * (p.cache_write_per_m ?? p.input_per_m) +
      completionTokens * p.output_per_m) /
    1_000_000
  );
}

/** Coste de transcripción Whisper basado en duración del audio. */
export function computeWhisperCost(durationMs: number): number {
  return (durationMs / 60_000) * WHISPER_PRICE_PER_MINUTE;
}
