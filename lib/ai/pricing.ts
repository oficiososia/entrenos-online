/**
 * Precios oficiales por 1M tokens, mayo 2026. Fuente: OpenAI/Anthropic.
 * Usados para el visor de coste interno de IA. Sin imports server — son
 * constantes puras y funciones puras que pueden importarse desde server o
 * cliente.
 */

export const MODEL_PRICING = {
  "openai/gpt-5": { input_per_m: 1.25, output_per_m: 10.0, cached_input_per_m: 0.125 },
  "openai/gpt-5-mini": { input_per_m: 0.25, output_per_m: 2.0, cached_input_per_m: 0.025 },
  "anthropic/claude-sonnet-4-7": { input_per_m: 3.0, output_per_m: 15.0, cached_input_per_m: 0.30 },
  "anthropic/claude-sonnet-4-6": { input_per_m: 3.0, output_per_m: 15.0, cached_input_per_m: 0.30 },
  "anthropic/claude-haiku-4-5": { input_per_m: 1.0, output_per_m: 5.0, cached_input_per_m: 0.10 },
} as const;

export const WHISPER_PRICE_PER_MINUTE = 0.006;

export type ModelKey = keyof typeof MODEL_PRICING;

/** Modelo activo en producción (chat + planner). */
export const ACTIVE_MODEL: ModelKey = "openai/gpt-5";

/** Modelo de comparación hipotética para validar el ahorro. */
export const COMPARISON_MODEL: ModelKey = "anthropic/claude-sonnet-4-6";

/**
 * Calcula el coste en USD de una llamada al modelo dado el uso de tokens.
 * - El descuento de prompt cache se aplica restando los `cachedInputTokens`
 *   del total de prompt y cobrándolos a la tarifa reducida.
 */
export function computeCost(
  model: ModelKey,
  promptTokens: number,
  completionTokens: number,
  cachedInputTokens = 0,
): number {
  const p = MODEL_PRICING[model];
  if (!p) return 0;
  const billablePrompt = Math.max(0, promptTokens - cachedInputTokens);
  return (
    (billablePrompt * p.input_per_m +
      cachedInputTokens * p.cached_input_per_m +
      completionTokens * p.output_per_m) /
    1_000_000
  );
}

/** Coste de transcripción Whisper basado en duración del audio. */
export function computeWhisperCost(durationMs: number): number {
  return (durationMs / 60_000) * WHISPER_PRICE_PER_MINUTE;
}
