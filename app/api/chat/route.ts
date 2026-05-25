import { NextResponse } from "next/server";
import {
  convertToModelMessages,
  streamText,
  stepCountIs,
  type UIMessage,
} from "ai";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { chatTools } from "@/lib/ai/tools";
import { SYSTEM_PROMPT } from "@/lib/ai/system-prompt";

interface ChatRequestBody {
  conversationId: string;
  messages: UIMessage[];
}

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
  const user = await requireUser();

  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json(
      { error: "JSON inválido." },
      { status: 400 },
    );
  }

  const { conversationId, messages } = body;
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

  const result = streamText({
    model: "anthropic/claude-sonnet-4-7",
    system: SYSTEM_PROMPT,
    messages: modelMessages,
    tools: chatTools,
    stopWhen: stepCountIs(8),
  });

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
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

        const { error: insertErr } = await supabase.from("ai_messages").insert({
          conversation_id: conversationId,
          role: "assistant",
          content: text,
          tool_calls: toolParts.length > 0 ? (toolParts as unknown as object) : null,
        });

        if (insertErr) {
          console.error("[/api/chat] assistant message insert error:", insertErr);
        }

        await supabase
          .from("ai_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);
      } catch (err) {
        console.error("[/api/chat] onFinish error:", err);
      }
    },
    onError: (error) => {
      console.error("[/api/chat] stream error:", error);
      return "Ha ocurrido un error con el modelo. Inténtalo de nuevo.";
    },
  });
}
