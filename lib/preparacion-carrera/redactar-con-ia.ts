import "server-only";

// ESPEJO adaptado de entrenos-atleta/lib/preparacion-carrera/redactar-con-ia.ts:
// aquí con el modelo de `lib/ai/model-config.ts` (`race_report_prose`) y la
// tabla de precios del proyecto (`lib/ai/pricing.ts`). La llamada es la misma.

import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { clienteDeClaude, nombreDeClaude, porQueFallo, tokensDeClaude } from "@/lib/ai/claude";
import { claudeModelFor, type ClaudeModelId } from "@/lib/ai/model-config";
import { computeCost, MODEL_PRICING, type ModelKey } from "@/lib/ai/pricing";

import { ESQUEMA_DE_LA_PROSA, type Redactor, type UsoDeLaIa } from "./prosa";

/**
 * EL REDACTOR DEL CRON DE D-7 (la prosa del informe rehecho con la previsión):
 * tarea `race_report_prose` (Claude, `model-config.ts`) con el SDK oficial
 * (`lib/ai/claude.ts`), SALIDA ESTRUCTURADA por sección (`output_config.format`
 * con el esquema zod de `prosa.ts`), pensamiento adaptativo y
 * `effort: "medium"`. Sin `temperature` ni `top_p` (400 en estos modelos).
 *
 * Antes de leer el texto se mira `stop_reason`: solo `end_turn` trae la
 * prosa; `refusal`, `max_tokens` y el resto dejan `prosa: null` CON el uso.
 * Nunca lanza: si falla, `prosa: null` y el informe va por reglas; el
 * validador de `frases-prohibidas.ts` sigue mirando cada sección (`prosa.ts`).
 * `store: false` (CHECKLIST H-08) no existe en Anthropic: ver `lib/ai/claude.ts`.
 *
 * EL GASTO: el cron no tiene usuario, y `ai_usage` solo admite filas del
 * usuario con sesión (RLS), así que `recordAiUsage` no podría apuntarlo. El
 * coste queda EN EL INFORME (`informes_carrera.modelo` —el que contestó—,
 * `coste_usd`) y en la línea de registro `preparar_carrera.informe`
 * (`generar.ts`). Sin `ANTHROPIC_API_KEY`, no hay redactor.
 */

/** El esquema de la prosa como salida estructurada (el helper del SDK lo pasa a JSON Schema estricto). */
const FORMATO_DE_LA_PROSA = zodOutputFormat(ESQUEMA_DE_LA_PROSA);

/** Tope de la respuesta, pensamiento incluido: holgado a propósito (cortarla es tirarla); se paga lo que se genera. */
const MAX_TOKENS = 16_000;

export function redactorDelCron(opts: { cliente?: Anthropic; modelo?: ClaudeModelId; tiempoMs?: number } = {}): Redactor | null {
  const cliente = opts.cliente ?? clienteDeClaude();
  if (!cliente) return null;
  const modelo = opts.modelo ?? claudeModelFor("race_report_prose");
  return async ({ sistema, prompt }) => {
    let r: Anthropic.Message;
    try {
      r = await cliente.messages.create(
        {
          model: modelo,
          max_tokens: MAX_TOKENS,
          system: sistema,
          messages: [{ role: "user", content: prompt }],
          thinking: { type: "adaptive" },
          output_config: { effort: "medium", format: FORMATO_DE_LA_PROSA },
        },
        { signal: AbortSignal.timeout(opts.tiempoMs ?? 60_000), maxRetries: 1 },
      );
    } catch (e) {
      console.warn("[preparacion.prosa] la IA no pudo redactar:", porQueFallo(e));
      return { prosa: null, uso: null };
    }
    const uso: UsoDeLaIa = { modelo: nombreDeClaude(r), ...tokensDeClaude(r.usage) };
    if (r.stop_reason !== "end_turn") {
      console.warn("[preparacion.prosa] la IA no terminó la prosa:", r.stop_reason);
      return { prosa: null, uso };
    }
    return { prosa: prosaDelMensaje(r), uso };
  };
}

/** El JSON del bloque de texto, validado con el esquema; `null` si no lo cumple. */
function prosaDelMensaje(r: Anthropic.Message) {
  const texto = r.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
  if (!texto) return null;
  try {
    const leida = ESQUEMA_DE_LA_PROSA.safeParse(JSON.parse(texto));
    return leida.success ? leida.data : null;
  } catch {
    return null;
  }
}

/** El coste con la tabla del proyecto (`lib/ai/pricing.ts`); null si el modelo no está en ella. */
export function costeDeLaProsa(uso: UsoDeLaIa): number | null {
  if (!(uso.modelo in MODEL_PRICING)) return null;
  return Math.round(computeCost(uso.modelo as ModelKey, uso.entrada, uso.salida, uso.cache) * 1e6) / 1e6;
}
