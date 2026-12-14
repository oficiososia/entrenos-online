/**
 * generate-object-guarded.ts — Envoltorio GENÉRICO anti-cuelgue para llamadas
 * a modelos IA (generateObject/generateText del AI SDK) fuera del generador
 * de natación.
 *
 * Origen (audit motores-duplicados, 2026-08-11): `generateSwimObject`
 * (lib/ai/swim-generator.ts) ya resolvía este problema para natación —
 * AbortController con timeout duro, tope de reintentos del SDK (el default
 * del SDK es 2 reintentos ⇒ 3 intentos CON backoff que respeta `retry-after`
 * hasta 60 s/reintento: en un 429 eso apila minutos de espera muerta bajo el
 * MISMO AbortController) y, opcionalmente, esfuerzo de razonamiento acotado —
 * pero vivía privada a ese fichero. El resto del proyecto tenía 9 llamadas a
 * generateObject/generateText SIN NINGUNA guarda (incluida
 * `lib/ai/tools.ts` — dos de ellas, dentro del MISMO bucle de tool-calling
 * del chat donde una llamada de natación se colgó ">7 min" antes de que
 * `generateSwimObject` tuviera timeout) y otras ~9 con ALGÚN timeout pero sin
 * tope de reintentos ni de razonamiento, con valores 30s/60s/90s inventados
 * cada una por su lado.
 *
 * Este módulo generaliza el MECANISMO (no la política de natación: aquí no
 * hay default de esfuerzo — manda el de la tarea en `lib/ai/model-config.ts`
 * y cada call site puede pisarlo con `effort` si su latencia lo justifica) para que cualquier llamada del proyecto pueda adoptarlo sin
 * reimplementar el try/catch de abort. Deliberadamente NO se hizo que
 * `generateSwimObject` delegue en este módulo en este mismo cambio: ya está
 * verificado/en uso, y tocarlo de nuevo aquí sería riesgo sin necesidad
 * (nadie pidió refactorizarlo). Candidato a unificar más adelante.
 *
 * Uso mínimo (preserva el comportamiento de hoy, solo añade el techo):
 *   generateObjectGuarded({ model, schema, system, prompt })
 *
 * Uso con guardas explícitas (recomendado si la tarea es de razonamiento
 * pesado / mismo síntoma que natación):
 *   generateObjectGuarded({ model, schema, system, prompt }, {
 *     timeoutMs: 75_000,
 *     effort: "low",
 *   })
 *
 * Las guardas de DINERO (15-oct, resumen de temporada: `lib/ai/resumen-
 * temporada-historica.ts`), las tres opcionales y sin cambiar el
 * comportamiento de quien no las pida:
 *   - `maxOutputTokens`: lo peor que puede costar la llamada, escrito antes.
 *   - `maxRetries: 0`: sin reintento automático (un reintento es pagar dos
 *     veces la misma respuesta inservible).
 *   - `esVacia`: un objeto vacío es un FALLO, no un éxito.
 * Y el coste de un fallo ya no se pierde: `usoDeLlamadaFallida(err)` saca el
 * `usage` que el SDK mete en el error, para registrarlo igual que un éxito.
 */

import { NoObjectGeneratedError, generateObject, generateText } from "ai";
import type { z } from "zod";

import type { EsfuerzoClaude } from "@/lib/ai/model-config";

/** Tipo del argumento `model` de generateObject/generateText (LanguageModel del SDK). */
type LanguageModelArg = Parameters<typeof generateObject>[0]["model"];
/** Tipo de `usage` que devuelve generateObject (para pasarlo a recordAiUsage). */
type GenerateObjectUsage = Awaited<ReturnType<typeof generateObject>>["usage"];
/** Tipo de `usage` que devuelve generateText. */
type GenerateTextUsage = Awaited<ReturnType<typeof generateText>>["usage"];
/** El uso de una llamada, exista o no su resultado (lo que pide `recordAiUsage`). */
export type UsoDeLlamada = GenerateObjectUsage;

/**
 * Tope de reintentos del SDK por defecto: tolera UN fallo transitorio sin
 * dejar que el backoff de un 429 devore el presupuesto de tiempo bajo el
 * mismo AbortController. Mismo valor que `SWIM_MODEL_MAX_RETRIES`
 * (swim-generator.ts) — incidencia y remedio idénticos, fuera de natación.
 */
export const DEFAULT_GUARDED_MAX_RETRIES = 1;

/**
 * Presupuesto de tiempo (ms) por defecto para una llamada SIN uno explícito.
 * Deliberadamente moderado: la mayoría de estos call sites son structured
 * output con schema pequeño/acotado (gpt-5-mini/nano), no el schema grande de
 * natación (que necesita 75 s, ver SWIM_MODEL_TIMEOUT_MS). Cada call site
 * puede pasar `timeoutMs` propio si su tarea lo justifica (p.ej. gpt-5 con
 * razonamiento profundo — ver structureFromModel en lib/ai/tools.ts, que usa
 * el mismo presupuesto que natación por tener el mismo perfil de riesgo).
 */
export const DEFAULT_GUARDED_TIMEOUT_MS = 60_000;

export interface GuardedCallOptions {
  /** Presupuesto de tiempo (ms) para ESTA llamada. Default `DEFAULT_GUARDED_TIMEOUT_MS`. */
  timeoutMs?: number;
  /** Tope de reintentos del SDK. Default `DEFAULT_GUARDED_MAX_RETRIES`. */
  maxRetries?: number;
  /**
   * Esfuerzo de Claude (`providerOptions.anthropic.effort`) para ESTA llamada.
   * Sin valor = el de la tarea (`esfuerzo` en `lib/ai/model-config.ts`, que
   * mete `lib/ai/ajustes-de-claude.ts`). Hasta el 14-dic era el
   * `reasoningEffort` de OpenAI.
   */
  effort?: EsfuerzoClaude;
  /**
   * Tope de tokens de SALIDA de la llamada (en Claude el pensamiento cuenta
   * DENTRO de este tope, aunque su texto no vuelva). Sin valor = no se manda y manda el default del
   * proveedor: el comportamiento de siempre.
   *
   * Es la guarda de dinero, no de tiempo: dos llamadas que devolvieron CERO
   * caracteres se comieron la mayor parte del gasto de la app (engram
   * «Consumo IA por tarea»). Con tope, lo peor que puede costar una llamada
   * está escrito antes de hacerla. Si el razonamiento agota el tope, el SDK
   * lanza `NoObjectGeneratedError` (con `finishReason: "length"`) y su `usage`
   * se recupera con `usoDeLlamadaFallida`.
   */
  maxOutputTokens?: number;
}

/** Opciones de `generateObjectGuarded`: las comunes + cortar la salida vacía. */
export interface GuardedObjectOptions<T> extends GuardedCallOptions {
  /**
   * Corta la salida VACÍA. Si devuelve `true`, la llamada se trata como
   * fallida: se lanza `NoObjectGeneratedError` (el mismo error del SDK cuando
   * no hay objeto, que `lib/errores.ts` ya reconoce como «respuesta
   * inservible») CON su `usage`, en vez de devolver un objeto que no sirve
   * como si fuera un éxito. Sin valor = no se mira: el comportamiento de
   * siempre.
   */
  esVacia?: (object: T) => boolean;
}

/** El esfuerzo y el tope de salida, solo si se pidieron. */
function ajustesOpcionales(opts: GuardedCallOptions) {
  return {
    ...(opts.maxOutputTokens != null ? { maxOutputTokens: opts.maxOutputTokens } : {}),
    ...(opts.effort ? { providerOptions: { anthropic: { effort: opts.effort } } } : {}),
  };
}

/**
 * El `usage` de una llamada que FALLÓ, si el proveedor llegó a darlo.
 *
 * Hasta el 15-oct una llamada que lanzaba perdía su coste: `generateObject`
 * mete el `usage` en el error (`NoObjectGeneratedError.usage`: el modelo
 * contestó, pagamos los tokens, pero no se pudo leer un objeto) y nadie lo
 * miraba, así que el gasto de los fallos —justo el que más duele— no llegaba
 * a `ai_usage`. Se busca en el error y en lo que envuelve (`cause`, y
 * `lastError` de `RetryError`). `undefined` = no se sabe (un timeout abortado
 * o un fallo de red no traen uso): «no se sabe» no es «costó 0».
 *
 * Duck typing a propósito, igual que `lib/errores.ts`: el error puede haber
 * cruzado capas que no conservan la clase.
 */
export function usoDeLlamadaFallida(err: unknown, profundidad = 0): UsoDeLlamada | undefined {
  if (err == null || typeof err !== "object" || profundidad > 5) return undefined;
  const e = err as { usage?: unknown; cause?: unknown; lastError?: unknown };
  const u = e.usage as { inputTokens?: unknown; outputTokens?: unknown } | undefined;
  if (u && typeof u === "object" && ("inputTokens" in u || "outputTokens" in u)) {
    return u as UsoDeLlamada;
  }
  return (
    usoDeLlamadaFallida(e.lastError, profundidad + 1) ??
    usoDeLlamadaFallida(e.cause, profundidad + 1)
  );
}

/** Mensaje de error uniforme cuando el presupuesto de tiempo se agota. */
function timeoutMessage(timeoutMs: number): string {
  return `La llamada al modelo superó el presupuesto de ${Math.round(
    timeoutMs / 1000,
  )} s y se abortó (evita colgar el flujo). Reintenta o simplifica la petición.`;
}

/**
 * Envoltorio genérico de `generateObject`: AbortController + timeout duro +
 * tope de reintentos + (opcional) esfuerzo de razonamiento acotado. En
 * timeout lanza un Error CLARO y rápido en vez de dejar la promesa colgada o
 * propagar el abort crudo del SDK.
 */
export async function generateObjectGuarded<S extends z.ZodType>(
  args: {
    model: LanguageModelArg;
    schema: S;
    system: string;
    prompt: string;
    schemaName?: string;
    schemaDescription?: string;
  },
  opts: GuardedObjectOptions<z.infer<S>> = {},
): Promise<{ object: z.infer<S>; usage: GenerateObjectUsage }> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_GUARDED_TIMEOUT_MS;
  const maxRetries = opts.maxRetries ?? DEFAULT_GUARDED_MAX_RETRIES;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const { object, usage, finishReason, response } = await generateObject({
      model: args.model,
      schema: args.schema,
      system: args.system,
      prompt: args.prompt,
      schemaName: args.schemaName,
      schemaDescription: args.schemaDescription,
      abortSignal: controller.signal,
      maxRetries,
      ...ajustesOpcionales(opts),
    });
    if (opts.esVacia?.(object as z.infer<S>)) {
      throw new NoObjectGeneratedError({
        message: "No object generated: el modelo devolvió un objeto vacío.",
        text: JSON.stringify(object),
        response,
        usage,
        finishReason,
      });
    }
    return { object: object as z.infer<S>, usage };
  } catch (err) {
    if (timedOut || controller.signal.aborted) {
      throw new Error(timeoutMessage(timeoutMs));
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Igual que `generateObjectGuarded` pero para `generateText` (borradores de
 * mensaje libre, sin schema estructurado).
 */
export async function generateTextGuarded(
  args: {
    model: LanguageModelArg;
    /** Ausente = sin mensaje de sistema (el prompt lo dice todo, como el de la progresión de la semana). */
    system?: string;
    prompt: string;
  },
  opts: GuardedCallOptions = {},
): Promise<{ text: string; usage: GenerateTextUsage }> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_GUARDED_TIMEOUT_MS;
  const maxRetries = opts.maxRetries ?? DEFAULT_GUARDED_MAX_RETRIES;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const { text, usage } = await generateText({
      model: args.model,
      ...(args.system != null ? { system: args.system } : {}),
      prompt: args.prompt,
      abortSignal: controller.signal,
      maxRetries,
      ...ajustesOpcionales(opts),
    });
    return { text, usage };
  } catch (err) {
    if (timedOut || controller.signal.aborted) {
      throw new Error(timeoutMessage(timeoutMs));
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
