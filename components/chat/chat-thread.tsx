"use client";

import * as React from "react";
import { toast } from "sonner";

import { AgentSwitcher } from "@/components/chat/agent-switcher";
import { ChatComposer } from "@/components/chat/chat-composer";
import { ChatEmptyState } from "@/components/chat/empty-state";
import {
  ChatMessage,
  type MessagePart,
  type UiMessage,
} from "@/components/chat/chat-message";
import type { ChatStoredMessage } from "@/components/chat/types";
import {
  cerrarTurno,
  estadoAlRehidratar,
  motivoAlCerrarElStream,
  type MotivoDeCierre,
} from "@/lib/chat/cierre-del-turno";
import type { AgentId } from "@/lib/ai/agent-identity";
import type { Citation } from "@/lib/knowledge/citation";
import { mensajeParaElCoach } from "@/lib/errores";

export interface ChatThreadApi {
  /** Envía un mensaje al chat como si lo hubiera escrito el coach. */
  send: (text: string) => void;
}

interface ChatThreadProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  /**
   * Devuelve campos extra a fusionar en el body de cada POST a /api/chat
   * (p. ej. el contexto de la biblioteca que el coach está viendo). Se evalúa
   * en el momento del envío para capturar el estado más reciente.
   */
  getExtraBody?: () => Record<string, unknown>;
  /** Expone una API imperativa al montar (para enviar prompts desde fuera). */
  onApiReady?: (api: ChatThreadApi) => void;
  /**
   * Renderiza un empty state personalizado cuando no hay mensajes. Recibe
   * `onPick` para que los starters rellenen el composer. Si no se pasa, se
   * usa el `<ChatEmptyState>` genérico.
   */
  renderEmptyState?: (onPick: (text: string) => void) => React.ReactNode;
  /** Push-to-talk, ver ChatComposer. Reenviado tal cual. */
  voiceStartSignal?: number;
  voiceStopSignal?: number;
  /**
   * Barra de agente sobre el hilo (quién responde + cómo fijarlo). Se puede
   * apagar en superficies donde el chat es un accesorio muy estrecho.
   */
  showAgentBar?: boolean;
}

interface UIRequestMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: Array<
    | { type: "text"; text: string }
    | { type: string; [key: string]: unknown }
  >;
}

/* -------------------------------------------------------------------------- */
/* Hydration                                                                   */
/* -------------------------------------------------------------------------- */

/** Valida un valor suelto como Citation (los datos vienen de jsonb sin tipar). */
function isCitation(value: unknown): value is Citation {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.documentId === "string" &&
    typeof c.documentTitle === "string" &&
    (c.heading === null || typeof c.heading === "string") &&
    typeof c.quote === "string" &&
    typeof c.anchor === "string" &&
    typeof c.similarity === "number"
  );
}

/** Coerce el blob jsonb persistido (o el payload del stream) a Citation[]. */
function coerceCitations(value: unknown): Citation[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isCitation);
}

function hydrateInitialMessages(stored: ChatStoredMessage[]): UiMessage[] {
  const out: UiMessage[] = [];
  for (const m of stored) {
    if (m.role === "tool") continue; // not rendered directly

    if (m.role === "user") {
      out.push({
        id: m.id,
        role: "user",
        parts: [{ type: "text", text: m.content, state: "done" }],
      });
      continue;
    }

    // assistant
    const parts: MessagePart[] = [];
    if (m.content && m.content.trim().length > 0) {
      parts.push({ type: "text", text: m.content, state: "done" });
    }
    // tool_calls is a JSON array of UI tool parts (we stored them that way
    // server-side via onFinish). Best-effort render.
    if (Array.isArray(m.tool_calls)) {
      for (const raw of m.tool_calls as Array<Record<string, unknown>>) {
        const rawType = typeof raw.type === "string" ? raw.type : "";
        const toolName = rawType.startsWith("tool-")
          ? rawType.slice("tool-".length)
          : (raw.toolName as string | undefined) ?? "tool";
        // UN TURNO GUARDADO NO PUEDE TENER UNA TOOL CORRIENDO. Antes, una tool
        // persistida en `input-available` se rehidrataba TAL CUAL y volvía a
        // pintar el spinner —con el contador empezando otra vez desde cero—,
        // así que el chip eterno sobrevivía a recargar la página. Esa tool
        // terminó hace días: nadie le va a mandar ya su salida.
        const state = estadoAlRehidratar(
          raw.state as string | undefined,
        ) as Extract<MessagePart, { type: "tool" }>["state"];
        parts.push({
          type: "tool",
          toolName,
          toolCallId: String(raw.toolCallId ?? ""),
          state,
          input: raw.input,
          output: raw.output,
          errorText: raw.errorText as string | undefined,
        });
      }
    }
    const citations = coerceCitations(m.citations);
    out.push({
      id: m.id,
      role: "assistant",
      parts,
      agent: m.agent_name ? { id: m.agent_id ?? "", name: m.agent_name } : null,
      citations: citations.length > 0 ? citations : null,
    });
  }
  return out;
}

function toRequestMessages(messages: UiMessage[]): UIRequestMessage[] {
  return messages.map((m) => {
    const parts: UIRequestMessage["parts"] = [];
    for (const p of m.parts) {
      if (p.type === "text") {
        parts.push({ type: "text", text: p.text });
        continue;
      }
      if (p.type === "tool" && p.state === "output-available") {
        parts.push({
          type: `tool-${p.toolName}`,
          toolCallId: p.toolCallId,
          state: "output-available",
          input: p.input,
          output: p.output,
        });
      }
    }
    return { id: m.id, role: m.role, parts };
  });
}

/* -------------------------------------------------------------------------- */
/* SSE parsing helpers                                                         */
/* -------------------------------------------------------------------------- */

type UIChunk = {
  type: string;
  id?: string;
  delta?: string;
  toolCallId?: string;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  messageId?: string;
  /** Payload de las data parts custom (p.ej. type "data-agent"). */
  data?: unknown;
};

async function* readSseChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): AsyncGenerator<UIChunk, void, void> {
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // SSE events separated by blank lines (\n\n). Each event may have one or
    // more `data: <json>` lines that should be concatenated.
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
        const parsed = JSON.parse(dataStr) as UIChunk;
        yield parsed;
      } catch (err) {
        // Un evento que no parsea se SALTA —seguir leyendo el stream es lo
        // correcto, un byte roto no tiene por qué tumbar el turno entero—,
        // pero no en silencio: antes aquí no quedaba ni rastro, así que un
        // stream que llegara corrupto se veía exactamente igual que uno que
        // no dijo nada. Si pasa, el cierre del turno ya avisa en pantalla
        // (`cerrarEnPantalla`); esto deja la causa en la consola para poder
        // distinguir «no contestó» de «contestó algo ilegible».
        console.error("[chat] evento SSE ilegible, se salta:", dataStr.slice(0, 200), err);
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Reducer to apply chunks to the streaming assistant message                  */
/* -------------------------------------------------------------------------- */

function isAgentData(value: unknown): value is { id: string; name: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { name?: unknown }).name === "string"
  );
}

function applyChunk(message: UiMessage, chunk: UIChunk): UiMessage {
  const parts = [...message.parts];
  let agent = message.agent ?? null;
  let citations = message.citations ?? null;

  // Firma de agente emitida por el orquestador (data part custom "data-agent").
  if (chunk.type === "data-agent" && isAgentData(chunk.data)) {
    agent = { id: String((chunk.data as { id?: unknown }).id ?? ""), name: chunk.data.name };
  }

  // Citas RAG emitidas tras ejecutar las tools (data part custom "data-citations").
  if (chunk.type === "data-citations") {
    const next = coerceCitations(chunk.data);
    if (next.length > 0) citations = next;
  }

  const upsertTextPart = (id: string, mutate: (p: MessagePart) => MessagePart) => {
    const idx = parts.findIndex((p) => p.type === "text" && p.id === id);
    if (idx === -1) {
      parts.push(mutate({ type: "text", id, text: "", state: "streaming" }));
    } else {
      parts[idx] = mutate(parts[idx]);
    }
  };

  const upsertToolPart = (
    toolCallId: string,
    mutate: (p: Extract<MessagePart, { type: "tool" }>) => Extract<
      MessagePart,
      { type: "tool" }
    >,
  ) => {
    const idx = parts.findIndex(
      (p) => p.type === "tool" && p.toolCallId === toolCallId,
    );
    if (idx === -1) {
      parts.push(
        mutate({
          type: "tool",
          toolName: "",
          toolCallId,
          state: "input-streaming",
        }),
      );
    } else {
      parts[idx] = mutate(
        parts[idx] as Extract<MessagePart, { type: "tool" }>,
      );
    }
  };

  switch (chunk.type) {
    case "text-start": {
      const id = chunk.id ?? "text";
      upsertTextPart(id, (p) => ({
        type: "text",
        id,
        text: p.type === "text" ? p.text : "",
        state: "streaming",
      }));
      break;
    }
    case "text-delta": {
      const id = chunk.id ?? "text";
      const delta = chunk.delta ?? "";
      upsertTextPart(id, (p) => ({
        type: "text",
        id,
        text: (p.type === "text" ? p.text : "") + delta,
        state: "streaming",
      }));
      break;
    }
    case "text-end": {
      const id = chunk.id ?? "text";
      upsertTextPart(id, (p) => ({
        type: "text",
        id,
        text: p.type === "text" ? p.text : "",
        state: "done",
      }));
      break;
    }
    case "tool-input-start": {
      if (!chunk.toolCallId) break;
      upsertToolPart(chunk.toolCallId, (p) => ({
        ...p,
        toolName: chunk.toolName ?? p.toolName,
        state: "input-streaming",
      }));
      break;
    }
    case "tool-input-delta": {
      // We don't render partial input — ignore.
      break;
    }
    case "tool-input-available": {
      if (!chunk.toolCallId) break;
      upsertToolPart(chunk.toolCallId, (p) => ({
        ...p,
        toolName: chunk.toolName ?? p.toolName,
        state: "input-available",
        input: chunk.input,
      }));
      break;
    }
    case "tool-output-available": {
      if (!chunk.toolCallId) break;
      upsertToolPart(chunk.toolCallId, (p) => ({
        ...p,
        state: "output-available",
        output: chunk.output,
      }));
      break;
    }
    case "tool-output-error":
    case "tool-input-error": {
      if (!chunk.toolCallId) break;
      upsertToolPart(chunk.toolCallId, (p) => ({
        ...p,
        state: "output-error",
        // Segundo cinturón: el servidor ya traduce (ver el `onError` de
        // `toUIMessageStream` en app/api/chat/route.ts), pero este texto llega
        // por la red y no se puede dar por bueno — y «tool» no es una palabra
        // que el entrenador tenga por qué conocer. La puerta es idempotente:
        // un texto ya traducido cae en "desconocido" y se queda como está.
        errorText: chunk.errorText
          ? mensajeParaElCoach(chunk.errorText)
          : "No he podido completar ese paso. Vuelve a pedírmelo.",
      }));
      break;
    }
    case "error": {
      // Se pinta como texto del turno en vez de tragarlo: un error que no se
      // ve es peor que un error feo.
      parts.push({
        type: "text",
        text: chunk.errorText
          ? mensajeParaElCoach(chunk.errorText)
          : "No he podido responderte: algo ha fallado a mitad. Vuelve a pedírmelo.",
        state: "done",
      });
      break;
    }
    default:
      break;
  }

  return { ...message, parts, agent, citations };
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

export function ChatThread({
  conversationId,
  initialMessages,
  getExtraBody,
  onApiReady,
  renderEmptyState,
  voiceStartSignal,
  voiceStopSignal,
  showAgentBar = true,
}: ChatThreadProps) {
  const [messages, setMessages] = React.useState<UiMessage[]>(() =>
    hydrateInitialMessages(initialMessages),
  );
  const [streaming, setStreaming] = React.useState(false);
  const [composerPrefill, setComposerPrefill] = React.useState<string>("");
  // Agente fijado a mano. `null` = automático (el orquestador enruta el turno).
  const [pinnedAgentId, setPinnedAgentId] = React.useState<AgentId | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const scrollerRef = React.useRef<HTMLDivElement | null>(null);
  /**
   * QUIÉN abortó. Hasta ahora «Detener» y desmontar el panel llamaban los dos
   * a `abortRef.current.abort()`, el `catch` se los tragaba con un
   * «Expected on unmount» y el coach no podía distinguir «lo paré yo» de «se
   * colgó». Son dos cosas distintas: parar deja marca, desmontar no —no queda
   * nadie mirando a quien enseñársela.
   */
  const paradaDelCoachRef = React.useRef(false);

  // Índice del mensaje que se está generando: SIEMPRE el último, y solo
  // mientras dure el stream. El "Pensando…" cuelga de él (antes era una fila
  // suelta al final de la lista, sin nombre y desligada de la burbuja).
  const streamingIndex = streaming ? messages.length - 1 : -1;

  /**
   * Quién respondió el último turno. Es la mejor pista de quién responderá el
   * siguiente cuando el enrutado es automático, y durante el stream es el
   * agente que está escribiendo (el orquestador emite `data-agent` de primero).
   */
  const activeAgentId = React.useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m?.role === "assistant" && m.agent?.id) return m.agent.id;
    }
    return null;
  }, [messages]);

  const handleStarterPick = React.useCallback((prompt: string) => {
    // Append a unique suffix to ensure useEffect in composer fires even if
    // the same prompt is clicked twice in a row.
    setComposerPrefill(prompt);
  }, []);

  // Auto-scroll on new content.
  React.useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  /**
   * CIERRA EL TURNO EN PANTALLA. Se llama SIEMPRE que acaba el stream, salga
   * como salga.
   *
   * Es la pieza que faltaba el 2026-08-27: el `for await` terminaba y nadie
   * tocaba las partes que se habían quedado a medias, así que la tool seguía
   * en `input-available` —y `renderToolPart` pinta spinner para cualquier
   * estado no resuelto— hasta que el coach cerraba la pestaña. La decisión de
   * qué estado y qué texto vive en `lib/chat/cierre-del-turno.ts`, que es puro
   * y está probado con dobles; aquí solo se aplica.
   */
  const cerrarEnPantalla = React.useCallback(
    (assistantId: string, motivo: MotivoDeCierre | "auto") => {
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === assistantId);
        if (idx === -1) return prev;
        const mensaje = prev[idx];
        // "auto": el stream acabó sin aviso previo y hay que deducir si se
        // cortó o terminó entero mirando lo que quedó en pantalla.
        const real =
          motivo === "auto" ? motivoAlCerrarElStream(mensaje.parts) : motivo;
        const { estadosNuevos, aviso } = cerrarTurno(mensaje.parts, real);
        if (estadosNuevos.size === 0 && aviso === null) return prev;

        const partes: MessagePart[] = mensaje.parts.map((parte, i) => {
          const nuevo = estadosNuevos.get(i);
          if (nuevo === undefined) return parte;
          return { ...parte, state: nuevo } as MessagePart;
        });
        if (aviso) {
          partes.push({ type: "text", text: aviso, state: "done" });
        }

        const copia = [...prev];
        copia[idx] = { ...mensaje, parts: partes };
        return copia;
      });
    },
    [],
  );

  const handleSend = React.useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (trimmed.length === 0 || streaming) return;

      const userMessage: UiMessage = {
        id: `local-${Date.now()}`,
        role: "user",
        parts: [{ type: "text", text: trimmed, state: "done" }],
      };

      const assistantId = `assistant-${Date.now()}`;
      const assistantMessage: UiMessage = {
        id: assistantId,
        role: "assistant",
        parts: [],
        // Con agente fijado ya sabemos quién va a responder ANTES de que llegue
        // el primer byte: la burbuja nace con su cara puesta. En automático se
        // queda en null hasta que el orquestador emita `data-agent`.
        agent: pinnedAgentId ? { id: pinnedAgentId, name: pinnedAgentId } : null,
      };

      const nextHistory = [...messages, userMessage];
      setMessages([...nextHistory, assistantMessage]);
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      paradaDelCoachRef.current = false;

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            conversationId,
            messages: toRequestMessages(nextHistory),
            ...(getExtraBody?.() ?? {}),
            // Se manda DESPUÉS del extra body a propósito: la elección explícita
            // del coach no la puede pisar el contexto de la pantalla.
            ...(pinnedAgentId ? { forcedAgentId: pinnedAgentId } : {}),
          }),
          signal: controller.signal,
        });

        // P0-5: si la sesión caducó, requireUser() hace redirect("/login") (200
        // HTML) y el fetch lo sigue → response.ok=true pero NO hay stream SSE, y la
        // burbuja quedaba vacía para siempre en silencio. Detecta la redirección a
        // /login y trátala como sesión expirada con navegación dura.
        if (response.redirected || response.url.includes("/login")) {
          window.location.href = "/login";
          return;
        }

        if (!response.ok || !response.body) {
          // El cuerpo crudo NO se lanza tal cual: cuando la ruta revienta
          // antes de abrir el stream, lo que hay aquí es el 500 de Next
          // («Internal Server Error») o el JSON del proveedor. Se traduce, y
          // el crudo se queda en la consola para diagnosticar.
          const errText = await response.text().catch(() => "");
          console.error("[chat] respuesta no-ok", response.status, errText);
          throw new Error(
            mensajeParaElCoach(errText.length > 0 ? errText : { status: response.status }),
          );
        }

        const reader = response.body.getReader();

        for await (const chunk of readSseChunks(reader)) {
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === assistantId);
            if (idx === -1) return prev;
            const updated = applyChunk(prev[idx], chunk);
            const copy = [...prev];
            copy[idx] = updated;
            return copy;
          });
        }

        // El bucle ha terminado. El motivo lo decide el ESTADO de las partes
        // (ver `motivoAlCerrarElStream`), no un evento: una tool viva o una
        // burbuja vacía significan que el stream se cortó —la función muerta
        // por su `maxDuration`, la red, el proceso—, y ese es justo el caso
        // que en producción no deja ni una fila en `ai_usage`.
        cerrarEnPantalla(assistantId, "auto");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          // Abortado. Si lo pulsó el coach, deja marca; si es el desmontaje
          // del panel, no hay a quién enseñársela y tocar el estado aquí solo
          // avisaría a React de una actualización sobre un árbol que se va.
          if (paradaDelCoachRef.current) {
            cerrarEnPantalla(assistantId, "cancelado");
          }
        } else {
          // Los errores que ya pasaron por la puerta (el `throw` de arriba)
          // salen intactos; los que no —una excepción de red del navegador,
          // un `TypeError`— se traducen aquí.
          const message = mensajeParaElCoach(err);
          // El toast se lo pierde quien no está mirando; la marca en el hilo
          // sigue ahí mañana. Van los dos.
          toast.error(message);
          cerrarEnPantalla(assistantId, "error");
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
        paradaDelCoachRef.current = false;
      }
    },
    [
      conversationId,
      messages,
      streaming,
      getExtraBody,
      pinnedAgentId,
      cerrarEnPantalla,
    ],
  );

  // Expone la API imperativa (send) al contenedor.
  React.useEffect(() => {
    onApiReady?.({ send: handleSend });
  }, [onApiReady, handleSend]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showAgentBar ? (
        <AgentSwitcher
          activeAgentId={activeAgentId}
          pinnedAgentId={pinnedAgentId}
          onPinnedChange={setPinnedAgentId}
          streaming={streaming}
        />
      ) : null}
      <div
        ref={scrollerRef}
        className="flex-1 overflow-y-auto"
        role="log"
        aria-live="polite"
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
          {messages.length === 0 ? (
            renderEmptyState
              ? renderEmptyState(handleStarterPick)
              : <ChatEmptyState onPick={handleStarterPick} />
          ) : (
            messages.map((m, i) => {
              // La firma se repite solo cuando CAMBIA de emisor. Dos respuestas
              // seguidas del mismo agente no necesitan volver a decir quién es
              // (el avatar sigue ahí); un relevo Biblioteca → Swim Pro sí, y
              // así el cambio de agente se ve como lo que es: un cambio.
              const prev = i > 0 ? messages[i - 1] : undefined;
              const changedAgent =
                prev?.role !== "assistant" ||
                (prev?.agent?.id ?? null) !== (m.agent?.id ?? null);
              return (
                <ChatMessage
                  key={m.id}
                  message={m}
                  showAgentHeader={changedAgent}
                  thinking={i === streamingIndex}
                />
              );
            })
          )}
        </div>
      </div>
      <ChatComposer
        conversationId={conversationId}
        disabled={streaming}
        onSubmit={handleSend}
        onStop={() => {
          // Se marca ANTES de abortar: el `catch` lee este ref para saber que
          // la parada es suya y no el desmontaje del panel.
          paradaDelCoachRef.current = true;
          abortRef.current?.abort();
        }}
        streaming={streaming}
        prefill={composerPrefill}
        voiceStartSignal={voiceStartSignal}
        voiceStopSignal={voiceStopSignal}
      />
    </div>
  );
}
