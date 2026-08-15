import { describe, it, expect, vi, beforeEach } from "vitest";

// Mismo patrón que swim-generator.test.ts: aislamos el SDK para poder simular
// un modelo que "nunca responde" y verificar que el AbortController lo corta.
const generateObjectMock = vi.fn();
const generateTextMock = vi.fn();

vi.mock("ai", () => ({
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
  generateText: (...args: unknown[]) => generateTextMock(...args),
}));

import { z } from "zod";
import {
  generateObjectGuarded,
  generateTextGuarded,
  DEFAULT_GUARDED_TIMEOUT_MS,
  DEFAULT_GUARDED_MAX_RETRIES,
} from "@/lib/ai/generate-object-guarded";

const schema = z.object({ foo: z.string() });

beforeEach(() => {
  generateObjectMock.mockReset();
  generateTextMock.mockReset();
});

describe("generateObjectGuarded", () => {
  it("resuelve normalmente y propaga object/usage cuando el modelo responde a tiempo", async () => {
    generateObjectMock.mockResolvedValue({
      object: { foo: "bar" },
      usage: { inputTokens: 10, outputTokens: 5 },
    });

    const result = await generateObjectGuarded({
      model: {} as never,
      schema,
      system: "sys",
      prompt: "prompt",
    });

    expect(result.object).toEqual({ foo: "bar" });
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
  });

  it("por defecto pasa abortSignal + maxRetries=DEFAULT_GUARDED_MAX_RETRIES y NO toca providerOptions", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "x" }, usage: {} });

    await generateObjectGuarded({ model: {} as never, schema, system: "s", prompt: "p" });

    expect(generateObjectMock).toHaveBeenCalledTimes(1);
    const arg = generateObjectMock.mock.calls[0]![0] as {
      abortSignal?: AbortSignal;
      maxRetries?: number;
      providerOptions?: unknown;
    };
    expect(arg.abortSignal).toBeInstanceOf(AbortSignal);
    expect(arg.maxRetries).toBe(DEFAULT_GUARDED_MAX_RETRIES);
    expect(arg.providerOptions).toBeUndefined();
  });

  it("con reasoningEffort, lo reenvía en providerOptions.openai.reasoningEffort", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "x" }, usage: {} });

    await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { reasoningEffort: "low" },
    );

    const arg = generateObjectMock.mock.calls[0]![0] as {
      providerOptions?: { openai?: { reasoningEffort?: string } };
    };
    expect(arg.providerOptions?.openai?.reasoningEffort).toBe("low");
  });

  it("respeta timeoutMs/maxRetries explícitos en vez de los defaults", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "x" }, usage: {} });

    await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { timeoutMs: 5_000, maxRetries: 3 },
    );

    const arg = generateObjectMock.mock.calls[0]![0] as { maxRetries?: number };
    expect(arg.maxRetries).toBe(3);
  });

  it("en TIMEOUT aborta y lanza un error CLARO en vez de colgarse indefinidamente", async () => {
    // El modelo nunca responde; solo se resuelve cuando el AbortController
    // dispara — simula un modelo "pensando" más allá del presupuesto.
    generateObjectMock.mockImplementation(
      (args: { abortSignal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          const signal = args.abortSignal;
          if (!signal) return;
          signal.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
    );

    await expect(
      generateObjectGuarded(
        { model: {} as never, schema, system: "s", prompt: "p" },
        { timeoutMs: 1 },
      ),
    ).rejects.toThrow(/presupuesto de .* s y se abortó/i);
  });

  it("un error normal (no abort) se propaga tal cual, sin mensaje de timeout", async () => {
    generateObjectMock.mockRejectedValue(new Error("boom: schema inválido"));

    await expect(
      generateObjectGuarded({ model: {} as never, schema, system: "s", prompt: "p" }),
    ).rejects.toThrow("boom: schema inválido");
  });
});

describe("generateTextGuarded", () => {
  it("resuelve normalmente y propaga text/usage", async () => {
    generateTextMock.mockResolvedValue({ text: "hola", usage: { inputTokens: 1, outputTokens: 1 } });

    const result = await generateTextGuarded({ model: {} as never, system: "s", prompt: "p" });

    expect(result.text).toBe("hola");
    expect(generateTextMock.mock.calls[0]![0].maxRetries).toBe(DEFAULT_GUARDED_MAX_RETRIES);
  });

  it("en TIMEOUT aborta y lanza un error CLARO", async () => {
    generateTextMock.mockImplementation(
      (args: { abortSignal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          const signal = args.abortSignal;
          if (!signal) return;
          signal.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
    );

    await expect(
      generateTextGuarded({ model: {} as never, system: "s", prompt: "p" }, { timeoutMs: 1 }),
    ).rejects.toThrow(/presupuesto de .* s y se abortó/i);
  });
});

describe("defaults", () => {
  it("DEFAULT_GUARDED_TIMEOUT_MS y DEFAULT_GUARDED_MAX_RETRIES son constantes documentadas, no números mágicos", () => {
    expect(DEFAULT_GUARDED_TIMEOUT_MS).toBeGreaterThan(0);
    expect(DEFAULT_GUARDED_MAX_RETRIES).toBeGreaterThanOrEqual(0);
  });
});
