import { describe, it, expect, vi, beforeEach } from "vitest";

// Mismo patrón que swim-generator.test.ts: aislamos el SDK para poder simular
// un modelo que "nunca responde" y verificar que el AbortController lo corta.
const generateObjectMock = vi.fn();
const generateTextMock = vi.fn();

vi.mock("ai", async (importOriginal) => ({
  // El error REAL del SDK: la guarda de salida vacía lanza ese mismo error.
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
  generateText: (...args: unknown[]) => generateTextMock(...args),
}));

import { NoObjectGeneratedError } from "ai";
import { z } from "zod";
import {
  generateObjectGuarded,
  generateTextGuarded,
  usoDeLlamadaFallida,
  DEFAULT_GUARDED_TIMEOUT_MS,
  DEFAULT_GUARDED_MAX_RETRIES,
} from "@/lib/ai/generate-object-guarded";
import { clasificarError } from "@/lib/errores";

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

  it("con effort, lo reenvía en providerOptions.anthropic.effort (Claude, desde el 14-dic)", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "x" }, usage: {} });

    await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { effort: "low" },
    );

    const arg = generateObjectMock.mock.calls[0]![0] as {
      providerOptions?: { anthropic?: { effort?: string }; openai?: unknown };
    };
    expect(arg.providerOptions?.anthropic?.effort).toBe("low");
    expect(arg.providerOptions?.openai).toBeUndefined();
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

describe("las guardas de dinero (resumen de temporada, 15-oct)", () => {
  const USO = { inputTokens: 12_000, outputTokens: 16_000 };

  it("sin pedirlas, NO manda maxOutputTokens y deja el reintento por defecto (no regresión)", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "x" }, usage: {} });

    await generateObjectGuarded({ model: {} as never, schema, system: "s", prompt: "p" });

    const arg = generateObjectMock.mock.calls[0]![0] as Record<string, unknown>;
    expect("maxOutputTokens" in arg).toBe(false);
    expect(arg.maxRetries).toBe(DEFAULT_GUARDED_MAX_RETRIES);
  });

  it("maxRetries: 0 llega TAL CUAL al SDK (sin reintento automático; 0 no es «sin valor»)", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "x" }, usage: {} });

    await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { maxRetries: 0 },
    );

    expect(generateObjectMock.mock.calls[0]![0].maxRetries).toBe(0);
  });

  it("maxOutputTokens llega al SDK en las dos llamadas (objeto y texto)", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "x" }, usage: {} });
    generateTextMock.mockResolvedValue({ text: "hola", usage: {} });

    await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { maxOutputTokens: 16_000 },
    );
    await generateTextGuarded(
      { model: {} as never, system: "s", prompt: "p" },
      { maxOutputTokens: 900 },
    );

    expect(generateObjectMock.mock.calls[0]![0].maxOutputTokens).toBe(16_000);
    expect(generateTextMock.mock.calls[0]![0].maxOutputTokens).toBe(900);
  });

  it("salida VACÍA → error con su uso (no un éxito vacío), y la puerta lo lee como «respuesta inservible»", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "" }, usage: USO, finishReason: "stop" });

    const fallo = await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { esVacia: (o) => o.foo === "" },
    ).catch((e: unknown) => e);

    expect(NoObjectGeneratedError.isInstance(fallo)).toBe(true);
    expect(usoDeLlamadaFallida(fallo)).toEqual(USO);
    expect(clasificarError(fallo)).toBe("ia-respuesta-inservible");
  });

  it("con esVacia que dice «no», devuelve el objeto; y sin esVacia un objeto vacío pasa como siempre", async () => {
    generateObjectMock.mockResolvedValue({ object: { foo: "" }, usage: USO });

    const sinGuarda = await generateObjectGuarded({ model: {} as never, schema, system: "s", prompt: "p" });
    const conGuarda = await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { esVacia: () => false },
    );

    expect(sinGuarda.object).toEqual({ foo: "" });
    expect(conGuarda.usage).toEqual(USO);
  });

  it("el uso de un fallo del SDK se recupera: el modelo contestó (y se pagó) pero no hubo objeto", async () => {
    generateObjectMock.mockRejectedValue(
      new NoObjectGeneratedError({
        message: "No object generated: could not parse the response.",
        text: "",
        response: { id: "r", timestamp: new Date(0), modelId: "gpt-5" },
        usage: USO as never,
        finishReason: "length",
      }),
    );

    const fallo = await generateObjectGuarded(
      { model: {} as never, schema, system: "s", prompt: "p" },
      { maxOutputTokens: 16_000, maxRetries: 0 },
    ).catch((e: unknown) => e);

    // El error se propaga TAL CUAL (los llamadores de siempre no notan nada)…
    expect(NoObjectGeneratedError.isInstance(fallo)).toBe(true);
    // …y el coste ya no se pierde.
    expect(usoDeLlamadaFallida(fallo)).toEqual(USO);
  });

  it("usoDeLlamadaFallida baja por lastError/cause, y dice «no se sabe» (undefined) cuando no hay uso", () => {
    expect(usoDeLlamadaFallida({ lastError: { usage: USO } })).toEqual(USO);
    expect(usoDeLlamadaFallida(Object.assign(new Error("x"), { cause: { usage: USO } }))).toEqual(USO);
    expect(usoDeLlamadaFallida(new Error("La llamada al modelo superó el presupuesto"))).toBeUndefined();
    expect(usoDeLlamadaFallida(null)).toBeUndefined();
    expect(usoDeLlamadaFallida({ usage: "no es un uso" })).toBeUndefined();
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
