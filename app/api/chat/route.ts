import { NextResponse } from "next/server";
import {
  convertToModelMessages,
  streamText,
  stepCountIs,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";
import { openai } from "@ai-sdk/openai";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { chatTools } from "@/lib/ai/tools";
import { buildLibraryAgentPrompt } from "@/lib/ai/library-agent-prompt";
import { buildPlanningAgentPrompt } from "@/lib/ai/planning-agent-prompt";
import { buildSwimAgentPrompt } from "@/lib/ai/swim-agent-prompt";
import { buildLibraryContextSection } from "@/lib/ai/library-context";
import {
  type PlanningChatContext,
  buildPlanningContextSection,
} from "@/lib/ai/planning-context";
import { fetchMethodologyAiContextByPeriodizationId } from "@/lib/ai/methodology-context";
import { checkRateLimit } from "@/lib/rate-limit";
import { logEvent } from "@/lib/logger";
import {
  ACTIVE_MODEL,
  COMPARISON_MODEL,
  computeCost,
} from "@/lib/ai/pricing";
import {
  PLANNING_ONLY_TOOLS,
  LIBRARY_ONLY_TOOLS,
  MODIFICATION_TOOLS,
  SHARED_TOOLS,
  NATACION_TOOLS,
} from "@/lib/ai/agent-tools";
import { routeLibraryAgent, AGENT_META, type AgentMeta } from "@/lib/ai/agent-router";

interface ChatRequestBody {
  conversationId: string;
  messages: UIMessage[];
  /** Contexto opcional de la biblioteca (cuando el chat es el copiloto de biblioteca). */
  libraryContext?: unknown;
  /** Contexto opcional de planificación (cuando el chat es el copiloto de un atleta). */
  planningContext?: PlanningChatContext;
}

/* -------------------------------------------------------------------------- */
/* Tool filtering                                                              */
/* -------------------------------------------------------------------------- */

// Tool name sets imported from @/lib/ai/agent-tools (single source of truth).

type ChatToolsRecord = typeof chatTools;

function selectTools(
  agent: "library" | "planning" | "natacion",
): Partial<ChatToolsRecord> {
  let allowed: Set<string>;
  if (agent === "library") {
    allowed = new Set([...LIBRARY_ONLY_TOOLS, ...MODIFICATION_TOOLS, ...SHARED_TOOLS]);
  } else if (agent === "natacion") {
    allowed = new Set([...NATACION_TOOLS, ...MODIFICATION_TOOLS, ...SHARED_TOOLS]);
  } else {
    allowed = new Set([...PLANNING_ONLY_TOOLS, ...MODIFICATION_TOOLS, ...SHARED_TOOLS]);
  }

  return Object.fromEntries(
    Object.entries(chatTools).filter(([key]) => allowed.has(key)),
  ) as Partial<ChatToolsRecord>;
}

const CHAT_RATE_MAX = 20;
const CHAT_RATE_WINDOW_MS = 60_000;

function extractUserText(message: UIMessage): string {
  if (!message || message.role !== "user") return "";
  const parts = message.parts ?? [];
  return parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .filter(Boolean)
    .join("\n")
    .trim();
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const user = await requireUser();

  // Rate-limit per user: 20 mensajes/min.
  const rl = checkRateLimit(
    `${user.id}:chat`,
    CHAT_RATE_MAX,
    CHAT_RATE_WINDOW_MS,
  );
  if (!rl.ok) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((rl.retryAfterMs ?? 1000) / 1000),
    );
    logEvent({
      event: "chat.rate_limited",
      level: "warn",
      user_id: user.id,
      status: "rate_limited",
      duration_ms: Date.now() - startedAt,
    });
    return NextResponse.json(
      { error: "Demasiados mensajes, intenta en un momento." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
  }

  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json(
      { error: "JSON inválido." },
      { status: 400 },
    );
  }

  const { conversationId, messages, libraryContext, planningContext } = body;
  if (!conversationId || !Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json(
      { error: "Datos del chat incompletos." },
      { status: 400 },
    );
  }

  const supabase = await createClient();

  // Verify the conversation belongs to the user (RLS already enforces this,
  // but we want a clean 403 instead of an opaque insert error).
  const { data: conversation } = await supabase
    .from("ai_conversations")
    .select("id, user_id, title")
    .eq("id", conversationId)
    .maybeSingle();

  if (!conversation || conversation.user_id !== user.id) {
    return NextResponse.json(
      { error: "Conversación no encontrada." },
      { status: 404 },
    );
  }

  logEvent({
    event: "chat.request.start",
    user_id: user.id,
    conv_id: conversationId,
    status: "ok",
  });

  // Persist the latest user message before kicking off the stream so it
  // survives even if the stream is cancelled mid-flight.
  const lastMessage = messages[messages.length - 1];
  if (lastMessage?.role === "user") {
    const content = extractUserText(lastMessage);
    if (content.length > 0) {
      const { error: insertErr } = await supabase
        .from("ai_messages")
        .insert({
          conversation_id: conversationId,
          role: "user",
          content,
        });
      if (insertErr) {
        console.error("[/api/chat] user message insert error:", insertErr);
      }

      // If the conversation has no title yet, seed it from the first user msg.
      if (!conversation.title) {
        const title = content.slice(0, 80);
        await supabase
          .from("ai_conversations")
          .update({ title, updated_at: new Date().toISOString() })
          .eq("id", conversationId);
      } else {
        await supabase
          .from("ai_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);
      }
    }
  }

  const modelMessages = await convertToModelMessages(messages);

  // ------------------------------------------------------------------
  // Build system prompt + select tools based on active agent context.
  // ------------------------------------------------------------------
  let systemPrompt: string;
  let activeTools: Partial<typeof chatTools>;
  // Firma del agente que responde este turno (se emite al cliente y se persiste).
  let agentMeta: AgentMeta = AGENT_META.planificacion;

  if (libraryContext != null) {
    // Copiloto de Biblioteca = ORQUESTADOR: enruta el turno al especialista.
    const lastUserText = [...messages]
      .reverse()
      .map((m) => extractUserText(m))
      .find((t) => t.length > 0) ?? "";
    const discipline =
      typeof (libraryContext as { discipline?: unknown }).discipline === "string"
        ? ((libraryContext as { discipline: string }).discipline)
        : null;
    const agentId = await routeLibraryAgent({ userText: lastUserText, discipline });
    agentMeta = AGENT_META[agentId];

    if (agentId === "natacion") {
      // Subagente Natación (estilo OpenSwim).
      systemPrompt = buildSwimAgentPrompt();
      activeTools = selectTools("natacion");
    } else {
      // Agente Biblioteca (general): diseñar contenido reutilizable.
      systemPrompt =
        buildLibraryAgentPrompt() + buildLibraryContextSection(libraryContext);
      activeTools = selectTools("library");
    }
  } else if (planningContext != null) {
    // Planning agent: coach is planning workouts for an athlete.
    // Fetch methodology server-side so the METODOLOGÍA ACTIVA section is
    // populated without a round-trip tool call. Prefer the periodization the
    // coach is actually viewing (planningContext.periodizationId); fall back to
    // resolving the active periodization by athleteId.
    let methodologyCtx = null;
    try {
      let periodizationId = planningContext.periodizationId ?? null;
      if (!periodizationId && planningContext.athleteId) {
        const today = new Date().toISOString().slice(0, 10);
        const { data: periodization } = await supabase
          .from("periodizations")
          .select("id")
          .eq("athlete_id", planningContext.athleteId)
          .lte("start_date", today)
          .gte("end_date", today)
          .order("start_date", { ascending: false })
          .limit(1)
          .maybeSingle();
        periodizationId = periodization?.id ?? null;
      }
      if (periodizationId) {
        methodologyCtx = await fetchMethodologyAiContextByPeriodizationId(
          periodizationId,
        );
      }
    } catch (err) {
      // Non-fatal: if the fetch fails the agent still works via the tool.
      console.warn("[/api/chat] methodology prefetch failed:", err);
    }
    systemPrompt =
      buildPlanningAgentPrompt(methodologyCtx) +
      buildPlanningContextSection(planningContext);
    activeTools = selectTools("planning");
  } else {
    // Default: planning agent without athlete context.
    systemPrompt = buildPlanningAgentPrompt();
    activeTools = selectTools("planning");
  }

  const result = streamText({
    model: openai("gpt-5"),
    system: systemPrompt,
    messages: modelMessages,
    tools: activeTools,
    stopWhen: stepCountIs(8),
    providerOptions: {
      openai: {
        reasoningEffort: "minimal",
      },
    },
    onFinish: async ({ totalUsage }) => {
      try {
        const promptTokens = totalUsage.inputTokens ?? 0;
        const completionTokens = totalUsage.outputTokens ?? 0;
        const cachedInputTokens =
          totalUsage.inputTokenDetails?.cacheReadTokens ??
          totalUsage.cachedInputTokens ??
          0;
        const cost_usd = computeCost(
          ACTIVE_MODEL,
          promptTokens,
          completionTokens,
          cachedInputTokens,
        );
        const cost_sonnet_usd = computeCost(
          COMPARISON_MODEL,
          promptTokens,
          completionTokens,
          cachedInputTokens,
        );
        const { error: usageErr } = await supabase.from("ai_usage").insert({
          user_id: user.id,
          conversation_id: conversationId,
          kind: "chat",
          model: ACTIVE_MODEL,
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          cached_input_tokens: cachedInputTokens,
          cost_usd,
          cost_sonnet_usd,
          metadata: {
            duration_ms: Date.now() - startedAt,
          },
        });
        if (usageErr) {
          console.warn(
            "[/api/chat] ai_usage insert error:",
            usageErr.message,
          );
        }
      } catch (err) {
        console.warn(
          "[/api/chat] usage capture error:",
          err instanceof Error ? err.message : String(err),
        );
      }
    },
  });

  const uiStream = createUIMessageStream({
    originalMessages: messages,
    execute: ({ writer }) => {
      // Firma del agente que responde este turno (transient: señal en vivo para
      // que el cliente pinte el nombre; la persistencia va aparte en onFinish).
      writer.write({
        type: "data-agent",
        data: { id: agentMeta.id, name: agentMeta.name },
        transient: true,
      });
      writer.merge(result.toUIMessageStream());
    },
    onFinish: async ({ responseMessage }) => {
      try {
        const parts = responseMessage.parts ?? [];
        const text = parts
          .map((p) => (p.type === "text" ? p.text : ""))
          .filter(Boolean)
          .join("\n")
          .trim();

        // Collect tool invocations (UI tool parts have type "tool-<name>" or
        // type "dynamic-tool"). Store them as a structured JSON blob.
        const toolParts = parts.filter(
          (p) => typeof p.type === "string" && p.type.startsWith("tool-"),
        );

        // Log each tool invocation (metadatos, sin PII).
        for (const tp of toolParts) {
          const rawType = typeof tp.type === "string" ? tp.type : "";
          const toolName = rawType.startsWith("tool-")
            ? rawType.slice("tool-".length)
            : "unknown";
          const state =
            (tp as { state?: string }).state ?? "output-available";
          logEvent({
            event: "chat.tool_call",
            user_id: user.id,
            conv_id: conversationId,
            tool_name: toolName,
            status: state === "output-error" ? "error" : "ok",
          });
        }

        const { error: insertErr } = await supabase.from("ai_messages").insert({
          conversation_id: conversationId,
          role: "assistant",
          content: text,
          tool_calls: toolParts.length > 0 ? (toolParts as unknown as object) : null,
          agent_id: agentMeta.id,
          agent_name: agentMeta.name,
        });

        if (insertErr) {
          console.error("[/api/chat] assistant message insert error:", insertErr);
        }

        await supabase
          .from("ai_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);

        logEvent({
          event: "chat.request.end",
          user_id: user.id,
          conv_id: conversationId,
          duration_ms: Date.now() - startedAt,
          status: "ok",
          tool_count: toolParts.length,
          text_len: text.length,
        });
      } catch (err) {
        logEvent({
          event: "chat.request.end",
          level: "error",
          user_id: user.id,
          conv_id: conversationId,
          duration_ms: Date.now() - startedAt,
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        });
        console.error("[/api/chat] onFinish error:", err);
      }
    },
    onError: (error) => {
      logEvent({
        event: "chat.stream.error",
        level: "error",
        user_id: user.id,
        conv_id: conversationId,
        duration_ms: Date.now() - startedAt,
        status: "error",
        error: error instanceof Error ? error.message : String(error),
      });
      console.error("[/api/chat] stream error:", error);
      return "Ha ocurrido un error con el modelo. Inténtalo de nuevo.";
    },
  });

  return createUIMessageStreamResponse({ stream: uiStream });
}
