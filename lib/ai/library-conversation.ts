import "server-only";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ChatStoredMessage } from "@/components/chat/types";

/**
 * Título canónico de la conversación del copiloto de biblioteca. Reutilizamos
 * una sola conversación por usuario para que el copiloto mantenga contexto
 * mientras el coach trabaja en el catálogo, sin ensuciar el historial con una
 * conversación nueva por visita.
 */
export const LIBRARY_COPILOT_TITLE = "Copiloto de biblioteca";

export interface LibraryConversation {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
}

/**
 * Devuelve la conversación del copiloto de biblioteca del usuario actual,
 * creándola si no existe. RLS limita las filas al propio usuario.
 */
export async function getOrCreateLibraryConversation(): Promise<LibraryConversation> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("ai_conversations")
    .select("id")
    .eq("user_id", user.id)
    .eq("title", LIBRARY_COPILOT_TITLE)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let conversationId: string;
  if (existing) {
    conversationId = existing.id;
  } else {
    const { data: created, error } = await supabase
      .from("ai_conversations")
      .insert({ user_id: user.id, title: LIBRARY_COPILOT_TITLE })
      .select("id")
      .single();
    if (error || !created) {
      throw new Error(
        `No se pudo crear la conversación del copiloto: ${error?.message ?? "desconocido"}`,
      );
    }
    conversationId = created.id;
  }

  const { data: messages } = await supabase
    .from("ai_messages")
    .select("id, role, content, tool_calls, created_at, agent_id, agent_name, citations")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  const initialMessages: ChatStoredMessage[] = (messages ?? []).map((m) => ({
    id: m.id,
    role: m.role as "user" | "assistant" | "tool",
    content: m.content,
    tool_calls: m.tool_calls,
    created_at: m.created_at,
    agent_id: m.agent_id,
    agent_name: m.agent_name,
    citations: m.citations,
  }));

  return { conversationId, initialMessages };
}
