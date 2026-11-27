import "server-only";

// ESPEJO adaptado de entrenos-atleta/lib/preparacion-carrera/redactar-con-ia.ts:
// aquí con el AI SDK 6 (`generateObject`) y el modelo de `lib/ai/model-config.ts`.

import { generateObject, type LanguageModel } from "ai";

import { modelFor, MODEL_KEY_FOR_TASK } from "@/lib/ai/model-config";
import { computeCost, MODEL_PRICING, type ModelKey } from "@/lib/ai/pricing";

import { ESQUEMA_DE_LA_PROSA, type Redactor, type UsoDeLaIa } from "./prosa";

/**
 * EL REDACTOR DEL CRON DE D-7 (la prosa del informe rehecho con la previsión):
 * tarea `race_report_prose` (gpt-6-luna, `model-config.ts`), salida
 * estructurada por sección, `store: false` (CHECKLIST H-08) y razonamiento
 * bajo. Nunca lanza: si falla, `prosa: null` y el informe va por reglas.
 *
 * EL GASTO: el cron no tiene usuario, y `ai_usage` solo admite filas del
 * usuario con sesión (RLS), así que `recordAiUsage` no podría apuntarlo. El
 * coste queda EN EL INFORME (`informes_carrera.modelo`, `coste_usd`) y en la
 * línea de registro `preparar_carrera.informe` (`generar.ts`). Sin
 * `OPENAI_API_KEY`, no hay redactor.
 */

export function redactorDelCron(opts: { modelo?: LanguageModel; tiempoMs?: number } = {}): Redactor | null {
  if (!opts.modelo && !process.env.OPENAI_API_KEY) return null;
  const modelo = opts.modelo ?? modelFor("race_report_prose");
  const nombre = MODEL_KEY_FOR_TASK.race_report_prose;
  return async ({ sistema, prompt }) => {
    const controlador = new AbortController();
    const reloj = setTimeout(() => controlador.abort(), opts.tiempoMs ?? 45_000);
    try {
      const r = await generateObject({
        model: modelo,
        schema: ESQUEMA_DE_LA_PROSA,
        system: sistema,
        prompt,
        maxRetries: 1,
        maxOutputTokens: 3_000,
        abortSignal: controlador.signal,
        providerOptions: { openai: { store: false, reasoningEffort: "low" } },
      });
      const uso: UsoDeLaIa = {
        modelo: nombre,
        entrada: r.usage.inputTokens ?? 0,
        salida: r.usage.outputTokens ?? 0,
        cache: r.usage.cachedInputTokens ?? 0,
      };
      return { prosa: r.object, uso };
    } catch (e) {
      console.warn("[preparacion.prosa] la IA no pudo redactar:", e instanceof Error ? e.name : "error");
      return { prosa: null, uso: null };
    } finally {
      clearTimeout(reloj);
    }
  };
}

/** El coste con la tabla del proyecto (`lib/ai/pricing.ts`); null si el modelo no está en ella. */
export function costeDeLaProsa(uso: UsoDeLaIa): number | null {
  if (!(uso.modelo in MODEL_PRICING)) return null;
  return Math.round(computeCost(uso.modelo as ModelKey, uso.entrada, uso.salida, uso.cache) * 1e6) / 1e6;
}
