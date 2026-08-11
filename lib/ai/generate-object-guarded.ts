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
 * hay default de `reasoningEffort` — cada call site decide si su latencia lo
 * justifica) para que cualquier llamada del proyecto pueda adoptarlo sin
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
 *     reasoningEffort: "low",
 *   })
 */

import { generateObject, generateText } from "ai";
import type { z } from "zod";

/** Tipo del argumento `model` de generateObject/generateText (LanguageModel del SDK). */
type LanguageModelArg = Parameters<typeof generateObject>[0]["model"];
/** Tipo de `usage` que devuelve generateObject (para pasarlo a recordAiUsage). */
type GenerateObjectUsage = Awaited<ReturnType<typeof generateObject>>["usage"];
/** Tipo de `usage` que devuelve generateText. */
type GenerateTextUsage = Awaited<ReturnType<typeof generateText>>["usage"];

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
   * Esfuerzo de razonamiento de gpt-5 (OpenAI). Sin valor = no se toca
   * `providerOptions` (se respeta el default del proveedor) — a diferencia de
   * `generateSwimObject`, aquí NO se fuerza "low" por defecto: cada tarea
   * decide si su latencia lo justifica.
   */
  reasoningEffort?: "low" | "medium" | "high";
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
  opts: GuardedCallOptions = {},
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
    const { object, usage } = await generateObject({
      model: args.model,
      schema: args.schema,
      system: args.system,
      prompt: args.prompt,
      schemaName: args.schemaName,
      schemaDescription: args.schemaDescription,
      abortSignal: controller.signal,
      maxRetries,
      ...(opts.reasoningEffort
        ? { providerOptions: { openai: { reasoningEffort: opts.reasoningEffort } } }
        : {}),
    });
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
    system: string;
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
      system: args.system,
      prompt: args.prompt,
      abortSignal: controller.signal,
      maxRetries,
      ...(opts.reasoningEffort
        ? { providerOptions: { openai: { reasoningEffort: opts.reasoningEffort } } }
        : {}),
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
