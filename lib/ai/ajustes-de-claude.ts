/**
 * AJUSTES DE CLAUDE POR TAREA (migración OpenAI → Claude, 14-dic-2026).
 *
 * Un middleware del AI SDK (`wrapLanguageModel`) que `model-config.ts` pone
 * alrededor de cada modelo de Claude, para que los call sites sigan llamando a
 * `generateObject` / `generateText` / `streamText` con `modelFor(tarea)` sin
 * saber nada de Anthropic. Mete, POR DEBAJO de lo que mande el call site (si
 * el call site pasa `providerOptions.anthropic.effort`, gana el suyo):
 *
 *   · `effort`: el de la tarea (en Opus 5.5 el pensamiento no se apaga y el
 *     esfuerzo es el ÚNICO mando de latencia y coste; su defecto es `medium`,
 *     así que se fija siempre explícito).
 *   · `fallbacks: "default"` en Opus 5.5 y Sonnet 5.5: si el clasificador de
 *     seguridad rechaza (`stop_reason: "refusal"`), la API reintenta del lado
 *     del servidor en el modelo que recomienda Anthropic para esa categoría
 *     (la beta la añade el proveedor). Haiku 5.5 NO tiene fallback de servidor.
 *   · `thinking.blockBinding.prefixMismatchBehavior: "drop_block"` en Opus y
 *     Sonnet 5.5 («pensamiento preservado»): un bloque de pensamiento queda
 *     atado a lo que había antes (sistema, herramientas, mensajes). El chat
 *     cambia el sistema y las herramientas entre turnos y recorta el historial,
 *     y con el campo sin poner la API PUEDE devolver 400; así tira el bloque.
 *   · Caché de prompt en el sistema (`cachearSistema`): marca el ÚLTIMO
 *     mensaje de sistema con `cacheControl` (herramientas + sistema quedan en
 *     caché 5 min). Escribir en caché cuesta 1,25× la entrada y leer 0,05×
 *     (Opus): solo se pide donde el mismo sistema se repite (el copiloto, que
 *     reenvía todo en cada paso del bucle de herramientas, y los generadores).
 *     En el chat además `cacheControl` de petición, que cachea hasta el último
 *     mensaje: cada paso del mismo turno lee lo anterior de caché.
 *   · El AVISO de la herramienta `json`: Opus y Sonnet 5.5 rechazan
 *     `tool_choice` forzado (400), así que el `generateObject` del proveedor va
 *     por salida estructurada nativa (`output_config.format`). Pero un esquema
 *     RECURSIVO (el árbol de pasos de `lib/workouts/structure.ts`), con más de
 *     10 campos opcionales o con objetos abiertos (`z.record`) no cabe ahí, y el
 *     proveedor cae a una herramienta `json` con `tool_choice: auto`: el modelo
 *     PUEDE contestar en texto. Para esos casos se le dice en el sistema que
 *     llame a la herramienta.
 *
 * Sin `temperature`/`top_p`: dan 400 en estos modelos (el proveedor los quita
 * con un aviso; aquí nadie los manda). Puro: sin red. Lo llama
 * `lib/ai/model-config.ts` (`resolveModel`); test en `ajustes-de-claude.test.ts`.
 */

import type { AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { supportsNativeStructuredOutputSchema } from "@ai-sdk/anthropic/internal";
import type { JSONValue, LanguageModelMiddleware } from "ai";

/** Los niveles de esfuerzo de los modelos de Claude 5.5. */
export type EsfuerzoClaude = "low" | "medium" | "high" | "xhigh" | "max";

/** Los modelos de Claude que la app sabe pagar (`MODEL_PRICING`). */
export type ClaudeModelId = "claude-opus-5-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";

export interface AjustesDeClaude {
  modelId: ClaudeModelId;
  esfuerzo: EsfuerzoClaude;
  /** Marcar el sistema (y en el chat, la conversación) para la caché de prompt. */
  cachearSistema?: boolean;
  /** Además del sistema, `cacheControl` de petición (hasta el último mensaje): bucles de herramientas. */
  cachearConversacion?: boolean;
}

type Params = Parameters<NonNullable<LanguageModelMiddleware["transformParams"]>>[0]["params"];
type Prompt = Params["prompt"];

const CACHE_5_MIN = { type: "ephemeral" } as const;

/** Opus y Sonnet 5.5 rechazan `tool_choice` forzado y tienen pensamiento preservado y fallback de servidor. */
export function esOpusOSonnet(modelId: ClaudeModelId): boolean {
  return modelId === "claude-opus-5-5" || modelId === "claude-sonnet-5-5";
}

/** Las opciones de Anthropic que la tarea pone por defecto (el call site manda sobre ellas). */
export function opcionesPorDefecto(a: AjustesDeClaude): AnthropicLanguageModelOptions {
  return {
    effort: a.esfuerzo,
    ...(esOpusOSonnet(a.modelId)
      ? {
          fallbacks: "default" as const,
          thinking: { type: "adaptive" as const, blockBinding: { prefixMismatchBehavior: "drop_block" as const } },
        }
      : {}),
    ...(a.cachearConversacion ? { cacheControl: CACHE_5_MIN } : {}),
  };
}

/** Frase que se añade al sistema cuando el `generateObject` caerá a la herramienta `json` sin forzar. */
export const AVISO_HERRAMIENTA_JSON =
  "Entrega la respuesta llamando a la herramienta `json` con el objeto completo; no la escribas como texto.";

/** ¿Este `generateObject` irá por la herramienta `json` con `tool_choice: auto` (no por salida nativa)? */
export function iraPorHerramientaJsonSinForzar(modelId: ClaudeModelId, params: Pick<Params, "responseFormat">): boolean {
  const formato = params.responseFormat;
  if (!esOpusOSonnet(modelId) || formato?.type !== "json" || formato.schema == null) return false;
  return !supportsNativeStructuredOutputSchema(formato.schema);
}

/** Copia del prompt con el último mensaje de sistema marcado para caché y, si toca, con el aviso del `json`. */
function ajustarSistema(prompt: Prompt, opts: { cachear: boolean; aviso: boolean }): Prompt {
  if (!opts.cachear && !opts.aviso) return prompt;
  let ultimoSistema = -1;
  for (let i = 0; i < prompt.length && prompt[i]!.role === "system"; i++) ultimoSistema = i;
  if (ultimoSistema === -1) {
    // Sin sistema: el aviso va en uno nuevo (no hay nada que cachear).
    return opts.aviso ? [{ role: "system", content: AVISO_HERRAMIENTA_JSON }, ...prompt] : prompt;
  }
  return prompt.map((m, i) => {
    if (i !== ultimoSistema || m.role !== "system") return m;
    const content = opts.aviso ? `${m.content}\n\n${AVISO_HERRAMIENTA_JSON}` : m.content;
    if (!opts.cachear) return { ...m, content };
    const anthropic = { ...(m.providerOptions?.anthropic ?? {}), cacheControl: CACHE_5_MIN };
    return { ...m, content, providerOptions: { ...m.providerOptions, anthropic } };
  });
}

/** El middleware de una tarea: opciones por defecto + caché del sistema + aviso del `json`. */
export function middlewareDeClaude(a: AjustesDeClaude): LanguageModelMiddleware {
  return {
    specificationVersion: "v3",
    transformParams: async ({ params }) => {
      const delCallSite = (params.providerOptions?.anthropic ?? {}) as Record<string, unknown>;
      const porDefecto = opcionesPorDefecto(a) as Record<string, unknown>;
      // El `thinking` del call site se mezcla con el de la tarea (no lo pisa entero).
      const thinking =
        porDefecto.thinking || delCallSite.thinking
          ? { ...(porDefecto.thinking as object | undefined), ...(delCallSite.thinking as object | undefined) }
          : undefined;
      const anthropic = { ...porDefecto, ...delCallSite, ...(thinking ? { thinking } : {}) };
      return {
        ...params,
        prompt: ajustarSistema(params.prompt, {
          cachear: a.cachearSistema === true,
          aviso: iraPorHerramientaJsonSinForzar(a.modelId, params),
        }),
        providerOptions: { ...params.providerOptions, anthropic: anthropic as Record<string, JSONValue> },
      };
    },
  };
}
