/**
 * Cliente SSE genérico para `/api/chat`.
 *
 * Parsea el `UIMessageStream` (formato AI SDK v6) y produce eventos tipados
 * pensados para una UI que muestra progreso de herramientas + render final de
 * tool-outputs.
 *
 * Reutiliza el mismo formato que `components/chat/chat-thread.tsx` ya lee
 * (`text-start`, `text-delta`, `text-end`, `tool-input-start`,
 * `tool-input-available`, `tool-output-available`, `tool-output-error`,
 * `tool-input-error`, `error`), pero lo expone como un `AsyncGenerator` para
 * que cualquier consumidor (drawer inline, chat, etc.) pueda reaccionar sin
 * tener que conocer el reducer interno.
 */

import type { PlanningChatContext } from "@/lib/ai/planning-context";

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export type UIStreamEvent =
  | { type: "text-start"; id: string }
  | { type: "text-delta"; id: string; delta: string }
  | { type: "text-end"; id: string }
  | { type: "tool-start"; toolName: string; toolCallId: string }
  | { type: "tool-input-available"; toolName: string; toolCallId: string; input: unknown }
  | { type: "tool-output"; toolName: string; toolCallId: string; output: unknown }
  | { type: "tool-error"; toolName: string; toolCallId: string; error: string }
  | { type: "stream-error"; error: string }
  | { type: "finish" };

export interface UIRequestMessagePart {
  type: string;
  text?: string;
  toolCallId?: string;
  state?: string;
  input?: unknown;
  output?: unknown;
}

export interface UIRequestMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: UIRequestMessagePart[];
}

export interface StreamChatOptions {
  conversationId: string;
  /** Mensajes en formato UI (AI SDK v6). Debe incluir el último mensaje user. */
  messages: UIRequestMessage[];
  signal?: AbortSignal;
  /**
   * CONTEXTO DE PLANIFICACIÓN — el mismo que manda `/chat`. Sin él, la ruta
   * (`app/api/chat/route.ts`) cae en su último `else`: agente de planificación
   * con `buildPlanningAgentPrompt()` SIN metodología, sin atleta declarado y
   * sin la rama que desvía a natación (`planningContext != null &&
   * isSwimAgentIntent(...)`). Es lo que le pasaba al cajón de voz de
   * periodización en móvil: metía los ids como TEXTO dentro del mensaje —lo
   * que el modelo puede leer, pero el servidor no— y por eso el turno se
   * respondía a ciegas.
   */
  planningContext?: PlanningChatContext;
}

/* -------------------------------------------------------------------------- */
/* Parser de chunks crudos                                                     */
/* -------------------------------------------------------------------------- */

interface RawChunk {
  type: string;
  id?: string;
  delta?: string;
  toolCallId?: string;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  messageId?: string;
}

async function* readSseChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): AsyncGenerator<RawChunk, void, void> {
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const event = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);

      const dataLines = event
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart());

      if (dataLines.length === 0) continue;
      const dataStr = dataLines.join("\n");
      if (dataStr === "[DONE]") return;

      try {
        const parsed = JSON.parse(dataStr) as RawChunk;
        yield parsed;
      } catch {
        // ignore malformed events
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Adaptador a UIStreamEvent                                                   */
/* -------------------------------------------------------------------------- */

function adaptChunk(
  chunk: RawChunk,
  toolNames: Map<string, string>,
): UIStreamEvent | null {
  switch (chunk.type) {
    case "text-start":
      return { type: "text-start", id: chunk.id ?? "text" };
    case "text-delta":
      return {
        type: "text-delta",
        id: chunk.id ?? "text",
        delta: chunk.delta ?? "",
      };
    case "text-end":
      return { type: "text-end", id: chunk.id ?? "text" };
    case "tool-input-start": {
      if (!chunk.toolCallId) return null;
      const name = chunk.toolName ?? "tool";
      toolNames.set(chunk.toolCallId, name);
      return {
        type: "tool-start",
        toolName: name,
        toolCallId: chunk.toolCallId,
      };
    }
    case "tool-input-available": {
      if (!chunk.toolCallId) return null;
      const name =
        chunk.toolName ?? toolNames.get(chunk.toolCallId) ?? "tool";
      toolNames.set(chunk.toolCallId, name);
      return {
        type: "tool-input-available",
        toolName: name,
        toolCallId: chunk.toolCallId,
        input: chunk.input,
      };
    }
    case "tool-output-available": {
      if (!chunk.toolCallId) return null;
      const name =
        chunk.toolName ?? toolNames.get(chunk.toolCallId) ?? "tool";
      return {
        type: "tool-output",
        toolName: name,
        toolCallId: chunk.toolCallId,
        output: chunk.output,
      };
    }
    case "tool-output-error":
    case "tool-input-error": {
      if (!chunk.toolCallId) return null;
      const name =
        chunk.toolName ?? toolNames.get(chunk.toolCallId) ?? "tool";
      return {
        type: "tool-error",
        toolName: name,
        toolCallId: chunk.toolCallId,
        error: chunk.errorText ?? "Error ejecutando la tool.",
      };
    }
    case "error":
      return {
        type: "stream-error",
        error: chunk.errorText ?? "Error en el stream.",
      };
    case "finish":
    case "finish-message":
    case "finish-step":
      // El stream se cerrará por sí mismo; emitimos finish cuando termina la
      // lectura para no duplicarlo.
      return null;
    case "tool-input-delta":
      // No renderizamos input parcial.
      return null;
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* streamChat                                                                  */
/* -------------------------------------------------------------------------- */

export async function* streamChat(
  opts: StreamChatOptions,
): AsyncGenerator<UIStreamEvent, void, void> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      conversationId: opts.conversationId,
      messages: opts.messages,
      // Se omite cuando no hay: `undefined` no viaja en JSON, así que el cuerpo
      // queda IDÉNTICO al de antes para quien no mande contexto.
      planningContext: opts.planningContext,
    }),
    signal: opts.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    yield {
      type: "stream-error",
      error:
        errText.length > 0
          ? errText
          : `El servidor respondió ${response.status}.`,
    };
    yield { type: "finish" };
    return;
  }

  const reader = response.body.getReader();
  const toolNames = new Map<string, string>();

  try {
    for await (const chunk of readSseChunks(reader)) {
      const event = adaptChunk(chunk, toolNames);
      if (event) yield event;
    }
  } finally {
    yield { type: "finish" };
  }
}
