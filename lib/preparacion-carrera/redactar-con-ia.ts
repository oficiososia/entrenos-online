import "server-only";

// Solo vive aquí: el redactor de Nexo se retiró con el motor único (28-nov; en
// Nexo ya no se genera nada). Modelo de `lib/ai/model-config.ts`
// (`race_report_prose`) y precios de `lib/ai/pricing.ts`. Lo que sale por el
// cable lo vigila `minimizacion-ia.test.ts` (auditoría legal 29-nov).

import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { clienteDeClaude, nombreDeClaude, porQueFallo, tokensDeClaude } from "@/lib/ai/claude";
import { claudeEsfuerzoFor, claudeModelFor, type ClaudeModelId } from "@/lib/ai/model-config";
import { computeCost, MODEL_PRICING, type ModelKey } from "@/lib/ai/pricing";

import type { EsquemaDeLaRedaccion, Redactor, UsoDeLaIa } from "./motor/redaccion";

/**
 * EL REDACTOR DEL CRON DE D-7 (la prosa del informe rehecho con la previsión):
 * tarea `race_report_prose` (Claude, `model-config.ts`) con el SDK oficial
 * (`lib/ai/claude.ts`), SALIDA ESTRUCTURADA por sección (`output_config.format`
 * con el esquema zod de la petición, `motor/redaccion.ts`), pensamiento adaptativo y
 * el `effort` de la tarea (`medium`, en `model-config.ts`). Sin `temperature` ni `top_p` (400 en estos modelos).
 *
 * Antes de leer el texto se mira `stop_reason`: solo `end_turn` trae los
 * textos; `refusal`, `max_tokens` y el resto dejan `textos: null` CON el uso.
 * Nunca lanza: si falla, `textos: null` y el informe va por reglas; el
 * validador de `frases-prohibidas.ts` sigue mirando cada sección (`motor/redaccion.ts`).
 * `store: false` (CHECKLIST H-08) no existe en Anthropic: ver `lib/ai/claude.ts`.
 *
 * EL GASTO: el cron no tiene usuario, y `ai_usage` solo admite filas del
 * usuario con sesión (RLS), así que `recordAiUsage` no podría apuntarlo. El
 * coste queda EN EL INFORME (`informes_carrera.modelo` —el que contestó—,
 * `coste_usd`) y en la línea de registro `preparar_carrera.d7`
 * (`regenerar-d7.ts`). Sin `ANTHROPIC_API_KEY`, no hay redactor.
 */

/** Tope de la respuesta, pensamiento incluido: holgado a propósito (cortarla es tirarla); se paga lo que se genera. */
const MAX_TOKENS = 16_000;

export function redactorDelCron(opts: { cliente?: Anthropic; modelo?: ClaudeModelId; tiempoMs?: number } = {}): Redactor | null {
  const cliente = opts.cliente ?? clienteDeClaude();
  if (!cliente) return null;
  const modelo = opts.modelo ?? claudeModelFor("race_report_prose");
  return async ({ sistema, prompt, esquema }) => {
    let r: Anthropic.Message;
    try {
      r = await cliente.messages.create(
        {
          model: modelo,
          max_tokens: MAX_TOKENS,
          system: sistema,
          messages: [{ role: "user", content: prompt }],
          thinking: { type: "adaptive" },
          // El esquema de la petición como salida estructurada (el helper del SDK lo pasa a JSON Schema estricto).
          output_config: { effort: claudeEsfuerzoFor("race_report_prose"), format: zodOutputFormat(esquema) },
        },
        { signal: AbortSignal.timeout(opts.tiempoMs ?? 60_000), maxRetries: 1 },
      );
    } catch (e) {
      console.warn("[preparacion.prosa] la IA no pudo redactar:", porQueFallo(e));
      return { textos: null, uso: null };
    }
    const uso: UsoDeLaIa = { modelo: nombreDeClaude(r), ...tokensDeClaude(r.usage) };
    if (r.stop_reason !== "end_turn") {
      console.warn("[preparacion.prosa] la IA no terminó la prosa:", r.stop_reason);
      return { textos: null, uso };
    }
    return { textos: textosDelMensaje(r, esquema), uso };
  };
}

/** El JSON del bloque de texto, validado con el esquema; `null` si no lo cumple. */
function textosDelMensaje(r: Anthropic.Message, esquema: EsquemaDeLaRedaccion) {
  const texto = r.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
  if (!texto) return null;
  try {
    const leida = esquema.safeParse(JSON.parse(texto));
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
