import { describe, it, expect } from "vitest";
import {
  computeCost,
  computeWhisperCost,
  MODEL_PRICING,
  WHISPER_PRICE_PER_MINUTE,
  ACTIVE_MODEL,
  COMPARISON_MODEL,
  MODEL_KEY_FOR_TASK,
} from "@/lib/ai/pricing";

describe("computeCost", () => {
  it("GPT-5: calcula input + output sin cache", () => {
    // 1M input → $1.25, 1M output → $10.00
    const cost = computeCost("openai/gpt-5", 1_000_000, 1_000_000, 0);
    expect(cost).toBeCloseTo(1.25 + 10.0, 6);
  });

  it("GPT-5: aplica descuento de prompt cache", () => {
    // 500k input regulares + 500k cached, 0 output
    // cost = (500k * 1.25 + 500k * 0.125) / 1M = 0.625 + 0.0625 = 0.6875
    const cost = computeCost("openai/gpt-5", 1_000_000, 0, 500_000);
    expect(cost).toBeCloseTo(0.6875, 6);
  });

  it("Sonnet 4.7: tarifa estándar input/output", () => {
    // 1M input → $3, 1M output → $15
    const cost = computeCost(
      "anthropic/claude-sonnet-4-7",
      1_000_000,
      1_000_000,
      0,
    );
    expect(cost).toBeCloseTo(3 + 15, 6);
  });

  it("cachedInputTokens > promptTokens no devuelve negativo (clamp)", () => {
    // billable prompt = max(0, 100 - 1_000_000) = 0; sólo cuenta cached
    const cost = computeCost("openai/gpt-5", 100, 0, 1_000_000);
    // 0 * 1.25 + 1_000_000 * 0.125 = 0.125
    expect(cost).toBeCloseTo(0.125, 6);
  });

  it("0 tokens en todos los campos → 0 coste", () => {
    expect(computeCost("openai/gpt-5", 0, 0, 0)).toBe(0);
  });

  it("modelo desconocido → 0 (defensivo, sin crash)", () => {
    // @ts-expect-error — testeando branch defensivo runtime
    expect(computeCost("openai/no-such-model", 1000, 1000, 0)).toBe(0);
  });

  it("GPT-5-mini es ~5x más barato que GPT-5 en input", () => {
    const gpt5 = computeCost("openai/gpt-5", 1_000_000, 0, 0);
    const mini = computeCost("openai/gpt-5-mini", 1_000_000, 0, 0);
    expect(gpt5 / mini).toBeCloseTo(5, 1);
  });
});

describe("computeWhisperCost", () => {
  it("calcula coste por minuto exacto", () => {
    expect(computeWhisperCost(60_000)).toBeCloseTo(WHISPER_PRICE_PER_MINUTE, 6);
  });

  it("escala linealmente con la duración", () => {
    const oneMin = computeWhisperCost(60_000);
    const tenMin = computeWhisperCost(600_000);
    expect(tenMin).toBeCloseTo(oneMin * 10, 6);
  });

  it("audio de 30 segundos = mitad del precio/min", () => {
    expect(computeWhisperCost(30_000)).toBeCloseTo(
      WHISPER_PRICE_PER_MINUTE / 2,
      6,
    );
  });

  it("duración 0 → 0", () => {
    expect(computeWhisperCost(0)).toBe(0);
  });
});

describe("MODEL_PRICING constantes", () => {
  it("incluye los modelos esperados", () => {
    expect(MODEL_PRICING).toHaveProperty("openai/gpt-5");
    expect(MODEL_PRICING).toHaveProperty("openai/gpt-5-mini");
    expect(MODEL_PRICING).toHaveProperty("openai/gpt-5-nano");
    expect(MODEL_PRICING).toHaveProperty("openai/text-embedding-3-small");
    expect(MODEL_PRICING).toHaveProperty("anthropic/claude-sonnet-4-7");
    expect(MODEL_PRICING).toHaveProperty("anthropic/claude-sonnet-4-6");
    expect(MODEL_PRICING).toHaveProperty("anthropic/claude-haiku-4-5");
  });

  it("TODA tarea de model-config tiene precio (si no, su coste se registra como 0)", () => {
    for (const [task, key] of Object.entries(MODEL_KEY_FOR_TASK)) {
      expect(MODEL_PRICING[key], `sin precio para la tarea ${task}`).toBeDefined();
    }
  });

  it("ACTIVE_MODEL y COMPARISON_MODEL existen en MODEL_PRICING", () => {
    expect(MODEL_PRICING[ACTIVE_MODEL]).toBeDefined();
    expect(MODEL_PRICING[COMPARISON_MODEL]).toBeDefined();
  });

  // Los modelos de embeddings no tienen caché de prompt: su tarifa cacheada es
  // la misma que la normal. Por eso el invariante es "nunca MÁS cara", no
  // "siempre más barata".
  it("cached_input_per_m nunca es mayor que input_per_m", () => {
    for (const key of Object.keys(MODEL_PRICING)) {
      const p = MODEL_PRICING[key as keyof typeof MODEL_PRICING];
      expect(p.cached_input_per_m).toBeLessThanOrEqual(p.input_per_m);
    }
  });

  it("los modelos generativos sí tienen descuento real de caché", () => {
    for (const key of Object.keys(MODEL_PRICING)) {
      if (key.includes("embedding")) continue;
      const p = MODEL_PRICING[key as keyof typeof MODEL_PRICING];
      expect(p.cached_input_per_m, key).toBeLessThan(p.input_per_m);
    }
  });
});
