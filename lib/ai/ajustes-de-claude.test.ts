// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  AVISO_HERRAMIENTA_JSON,
  iraPorHerramientaJsonSinForzar,
  middlewareDeClaude,
  opcionesPorDefecto,
  type AjustesDeClaude,
} from "@/lib/ai/ajustes-de-claude";

type Mw = ReturnType<typeof middlewareDeClaude>;
type Params = Parameters<NonNullable<Mw["transformParams"]>>[0]["params"];

/** Pasa unos params por el middleware, sin red. */
async function transformar(a: AjustesDeClaude, params: Partial<Params>) {
  const mw = middlewareDeClaude(a);
  const base: Params = { prompt: [], ...params } as Params;
  return mw.transformParams!({ params: base, type: "generate", model: {} as never });
}

const SISTEMA = { role: "system" as const, content: "Eres el copiloto." };
const USUARIO = { role: "user" as const, content: [{ type: "text" as const, text: "hola" }] };

/** Un esquema recursivo (como el árbol de pasos): no cabe en la salida nativa. */
const ESQUEMA_RECURSIVO = {
  $schema: "http://json-schema.org/draft-07/schema#",
  definitions: {
    paso: {
      type: "object",
      properties: { hijos: { type: "array", items: { $ref: "#/definitions/paso" } } },
      required: ["hijos"],
      additionalProperties: false,
    },
  },
  $ref: "#/definitions/paso",
} as const;

const ESQUEMA_PLANO = {
  type: "object",
  properties: { agente: { type: "string", enum: ["natacion", "biblioteca"] } },
  required: ["agente"],
  additionalProperties: false,
} as const;

describe("opcionesPorDefecto", () => {
  it("Opus 5.5: esfuerzo, fallbacks del servidor y pensamiento preservado que tira el bloque", () => {
    expect(opcionesPorDefecto({ modelId: "claude-opus-5-5", esfuerzo: "low" })).toEqual({
      effort: "low",
      fallbacks: "default",
      thinking: { type: "adaptive", blockBinding: { prefixMismatchBehavior: "drop_block" } },
    });
  });

  it("Haiku 5.5: solo el esfuerzo (no tiene fallback de servidor)", () => {
    expect(opcionesPorDefecto({ modelId: "claude-haiku-5-5", esfuerzo: "low" })).toEqual({ effort: "low" });
  });

  it("la caché de conversación es `cacheControl` de petición", () => {
    expect(
      opcionesPorDefecto({ modelId: "claude-sonnet-5-5", esfuerzo: "medium", cachearConversacion: true }).cacheControl,
    ).toEqual({ type: "ephemeral" });
  });
});

describe("middlewareDeClaude", () => {
  it("el esfuerzo del call site gana al de la tarea; el resto se conserva", async () => {
    const r = await transformar(
      { modelId: "claude-opus-5-5", esfuerzo: "low" },
      { prompt: [SISTEMA, USUARIO], providerOptions: { anthropic: { effort: "high" } } },
    );
    expect(r.providerOptions?.anthropic).toMatchObject({ effort: "high", fallbacks: "default" });
  });

  it("el `thinking` del call site se mezcla con el de la tarea, no lo pisa", async () => {
    const r = await transformar(
      { modelId: "claude-opus-5-5", esfuerzo: "low" },
      { prompt: [USUARIO], providerOptions: { anthropic: { thinking: { type: "adaptive", display: "summarized" } } } },
    );
    expect(r.providerOptions?.anthropic?.thinking).toEqual({
      type: "adaptive",
      display: "summarized",
      blockBinding: { prefixMismatchBehavior: "drop_block" },
    });
  });

  it("nunca manda temperature ni top_p (400 en Claude 5.5)", async () => {
    const r = await transformar({ modelId: "claude-sonnet-5-5", esfuerzo: "medium" }, { prompt: [USUARIO] });
    expect(r.temperature).toBeUndefined();
    expect(r.topP).toBeUndefined();
  });

  it("con `cachearSistema` marca el ÚLTIMO mensaje de sistema, y sin él no toca nada", async () => {
    const otro = { role: "system" as const, content: "Contexto del atleta." };
    const con = await transformar(
      { modelId: "claude-opus-5-5", esfuerzo: "low", cachearSistema: true },
      { prompt: [SISTEMA, otro, USUARIO] },
    );
    expect(con.prompt[0]!.providerOptions).toBeUndefined();
    expect(con.prompt[1]!.providerOptions?.anthropic?.cacheControl).toEqual({ type: "ephemeral" });
    expect(con.prompt[2]).toBe(USUARIO);

    const sin = await transformar({ modelId: "claude-opus-5-5", esfuerzo: "low" }, { prompt: [SISTEMA, USUARIO] });
    expect(sin.prompt[0]).toBe(SISTEMA);
  });

  it("un `generateObject` con esquema recursivo en Opus añade el aviso de la herramienta `json`", async () => {
    const r = await transformar(
      { modelId: "claude-opus-5-5", esfuerzo: "low" },
      { prompt: [SISTEMA, USUARIO], responseFormat: { type: "json", schema: ESQUEMA_RECURSIVO as never } },
    );
    expect(r.prompt[0]!.content).toBe(`${SISTEMA.content}\n\n${AVISO_HERRAMIENTA_JSON}`);
  });

  it("sin sistema, el aviso va en uno nuevo al principio", async () => {
    const r = await transformar(
      { modelId: "claude-sonnet-5-5", esfuerzo: "medium" },
      { prompt: [USUARIO], responseFormat: { type: "json", schema: ESQUEMA_RECURSIVO as never } },
    );
    expect(r.prompt[0]).toEqual({ role: "system", content: AVISO_HERRAMIENTA_JSON });
  });
});

describe("iraPorHerramientaJsonSinForzar", () => {
  it("solo con esquemas que no caben en la salida nativa, y solo en Opus/Sonnet", () => {
    const recursivo = { responseFormat: { type: "json" as const, schema: ESQUEMA_RECURSIVO as never } };
    const plano = { responseFormat: { type: "json" as const, schema: ESQUEMA_PLANO as never } };
    expect(iraPorHerramientaJsonSinForzar("claude-opus-5-5", recursivo)).toBe(true);
    expect(iraPorHerramientaJsonSinForzar("claude-sonnet-5-5", recursivo)).toBe(true);
    // Haiku 5.5 sí acepta `tool_choice` forzado: el `json` va forzado.
    expect(iraPorHerramientaJsonSinForzar("claude-haiku-5-5", recursivo)).toBe(false);
    expect(iraPorHerramientaJsonSinForzar("claude-opus-5-5", plano)).toBe(false);
    expect(iraPorHerramientaJsonSinForzar("claude-opus-5-5", { responseFormat: { type: "text" } })).toBe(false);
  });
});

describe("la petición que sale por el cable (proveedor real, `fetch` falso: cero red)", () => {
  /** Un proveedor de Anthropic de verdad con un `fetch` que guarda el cuerpo y contesta `respuesta`. */
  async function llamar(a: AjustesDeClaude, schema: z.ZodType, respuesta: unknown) {
    const { createAnthropic } = await import("@ai-sdk/anthropic");
    const { generateObject, wrapLanguageModel } = await import("ai");
    const cuerpos: Array<Record<string, unknown>> = [];
    const proveedor = createAnthropic({
      apiKey: "clave-de-mentira",
      fetch: async (_url, init) => {
        cuerpos.push(JSON.parse(String(init?.body ?? "{}")));
        return new Response(JSON.stringify(respuesta), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    const model = wrapLanguageModel({ model: proveedor(a.modelId), middleware: middlewareDeClaude(a) });
    const r = await generateObject({ model, schema, system: "Eres el router.", prompt: "una de crol", maxRetries: 0 });
    return { r, cuerpo: cuerpos[0]! };
  }

  const mensaje = (content: unknown[], stop_reason = "end_turn") => ({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content,
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  });

  it("Opus 5.5 + esquema plano: salida nativa (`output_config.format`), sin `tool_choice` forzado, con esfuerzo, fallbacks y caché", async () => {
    const { r, cuerpo } = await llamar(
      { modelId: "claude-opus-5-5", esfuerzo: "low", cachearSistema: true },
      z.object({ agente: z.enum(["natacion", "biblioteca"]) }),
      mensaje([
        { type: "thinking", thinking: "", signature: "firma" },
        { type: "text", text: '{"agente":"natacion"}' },
      ]),
    );
    expect(r.object).toEqual({ agente: "natacion" });
    expect(cuerpo.model).toBe("claude-opus-5-5");
    expect(cuerpo.output_config).toMatchObject({ effort: "low", format: { type: "json_schema" } });
    expect(cuerpo.fallbacks).toBe("default");
    expect(cuerpo.tool_choice).toBeUndefined();
    expect(cuerpo.temperature).toBeUndefined();
    expect(cuerpo.top_p).toBeUndefined();
    expect(cuerpo.thinking).toMatchObject({ type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } });
    expect(cuerpo.system).toEqual([{ type: "text", text: "Eres el router.", cache_control: { type: "ephemeral" } }]);
  });

  it("Opus 5.5 + esquema recursivo: herramienta `json` con `tool_choice: auto` (nunca forzado) y el aviso en el sistema", async () => {
    interface Paso { nombre: string; hijos: Paso[] }
    const paso: z.ZodType<Paso> = z.lazy(() => z.object({ nombre: z.string(), hijos: z.array(paso) }));
    const { r, cuerpo } = await llamar(
      { modelId: "claude-opus-5-5", esfuerzo: "low" },
      paso,
      mensaje([{ type: "tool_use", id: "toolu_1", name: "json", input: { nombre: "a", hijos: [] } }], "tool_use"),
    );
    expect(r.object).toEqual({ nombre: "a", hijos: [] });
    expect((cuerpo.tool_choice as { type: string }).type).toBe("auto");
    expect(JSON.stringify(cuerpo.system)).toContain("herramienta `json`");
  });
});
