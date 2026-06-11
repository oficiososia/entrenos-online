/**
 * cost.ts — Estimación de coste IA por llamada.
 *
 * Función pura: sin efectos secundarios, sin DB, sin red.
 * Precios documentados: https://openai.com/api/pricing (junio 2026)
 *
 * Modelos reconocidos:
 *   gpt-5        — $15 / 1M input,  $60 / 1M output
 *   gpt-5-mini   — $0.40 / 1M input, $1.60 / 1M output
 *   gpt-5-nano   — $0.10 / 1M input, $0.40 / 1M output
 *
 * Cualquier modelo no reconocido devuelve 0 con un console.warn.
 */

// ---------------------------------------------------------------------------
// Precios por 1M tokens (USD)
// ---------------------------------------------------------------------------

interface ModelPricing {
  input_per_1m: number;
  output_per_1m: number;
}

const PRICING: Record<string, ModelPricing> = {
  "gpt-5": { input_per_1m: 15.0, output_per_1m: 60.0 },
  "gpt-5-mini": { input_per_1m: 0.4, output_per_1m: 1.6 },
  "gpt-5-nano": { input_per_1m: 0.1, output_per_1m: 0.4 },
};

// ---------------------------------------------------------------------------
// estimateCostUsd
// ---------------------------------------------------------------------------

/**
 * Estima el coste en USD de una llamada al LLM.
 *
 * @param model           - ID del modelo (ej: "gpt-5-mini")
 * @param promptTokens    - tokens del prompt (input)
 * @param completionTokens - tokens de la respuesta (output)
 * @returns coste estimado en USD, redondeado a 8 decimales.
 *          Devuelve 0 si el modelo no está en la tabla de precios.
 */
export function estimateCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const pricing = PRICING[model];

  if (!pricing) {
    console.warn(
      `[orchestrator/cost] Modelo desconocido: "${model}". No se puede estimar el coste.`,
    );
    return 0;
  }

  const inputCost = (promptTokens / 1_000_000) * pricing.input_per_1m;
  const outputCost = (completionTokens / 1_000_000) * pricing.output_per_1m;
  const total = inputCost + outputCost;

  // Round to 8 decimal places to avoid floating-point noise in DB
  return Math.round(total * 1e8) / 1e8;
}
