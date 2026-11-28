/**
 * SOLO DE TESTS: un cliente de Claude DE MENTIRA. Es el SDK oficial de verdad
 * (`new Anthropic(...)`) con un `fetch` falso que nunca sale a la red (orden
 * del dueño: ni una llamada en vivo a Anthropic ni a OpenAI). Así se prueba lo
 * que hace el código con el SDK —lo que manda, cómo lee `stop_reason`, el
 * `usage` y los errores tipados— sin simular el SDK a mano.
 *
 * Cada petición se guarda (el cuerpo JSON) y contesta la siguiente respuesta
 * de la lista (la última se repite). Una respuesta con `estado` devuelve ese
 * error HTTP con el formato de error de la API.
 *
 * En un test con jsdom (el de la app del entrenador por defecto), el fichero
 * necesita `// @vitest-environment node`: el SDK no crea clientes «en un navegador».
 *
 * NACE AQUÍ y se copia idéntico a Nexo (`entrenos-atleta/lib/ai/claude-de-mentira.ts`).
 */

import Anthropic from "@anthropic-ai/sdk";

export interface RespuestaDeMentira {
  content: unknown[];
  stop_reason: Anthropic.StopReason;
  /** Por defecto, el modelo pedido. */
  model?: string;
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
}

export interface ErrorDeMentira {
  estado: number;
  tipo?: string;
}

export function claudeDeMentira(respuestas: ReadonlyArray<RespuestaDeMentira | ErrorDeMentira>) {
  const peticiones: Array<Record<string, unknown>> = [];
  const fetchFalso = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const cuerpo = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    peticiones.push(cuerpo);
    const r = respuestas[Math.min(peticiones.length - 1, respuestas.length - 1)]!;
    const cabeceras = { "content-type": "application/json", "request-id": `req_${peticiones.length}` };
    if ("estado" in r) {
      const error = { type: "error", error: { type: r.tipo ?? "invalid_request_error", message: "de mentira" } };
      return new Response(JSON.stringify(error), { status: r.estado, headers: cabeceras });
    }
    const mensaje = {
      id: `msg_${peticiones.length}`,
      type: "message",
      role: "assistant",
      model: r.model ?? cuerpo.model,
      content: r.content,
      stop_reason: r.stop_reason,
      stop_sequence: null,
      stop_details: null,
      usage: {
        input_tokens: r.usage?.input_tokens ?? 0,
        output_tokens: r.usage?.output_tokens ?? 0,
        cache_read_input_tokens: r.usage?.cache_read_input_tokens ?? 0,
        cache_creation_input_tokens: r.usage?.cache_creation_input_tokens ?? 0,
      },
    };
    return new Response(JSON.stringify(mensaje), { status: 200, headers: cabeceras });
  };
  const cliente = new Anthropic({ apiKey: "clave-de-mentira", fetch: fetchFalso, maxRetries: 0 });
  return { cliente, peticiones };
}

/** Un bloque de texto, como lo devuelve la API. */
export const textoDeMentira = (text: string) => ({ type: "text", text, citations: null });

/** Una llamada a herramienta, como la devuelve la API. */
export const herramientaDeMentira = (name: string, input: unknown, id = "toolu_1") => ({ type: "tool_use", id, name, input });

/** El pensamiento que devuelve Opus 5.5 por defecto (texto vacío y firma): hay que devolverlo tal cual. */
export const pensamientoDeMentira = (signature = "firma") => ({ type: "thinking", thinking: "", signature });
