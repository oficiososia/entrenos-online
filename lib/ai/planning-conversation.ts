import "server-only";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ChatStoredMessage } from "@/components/chat/types";

/**
 * Prefijo del título canónico de la conversación del copiloto de planificación.
 * El título completo es `"Copiloto · {periodizationId}"`, lo que garantiza una
 * conversación distinta por periodización y por usuario (RLS).
 *
 * Patrón análogo a LIBRARY_COPILOT_TITLE de lib/ai/library-conversation.ts.
 */
export const PLANNING_COPILOT_TITLE_PREFIX = "Copiloto · ";

export interface PlanningConversation {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
}

/**
 * Devuelve la conversación del copiloto de planificación para la periodización
 * indicada, creándola si no existe. Scope: (user_id, title) donde
 * title = "Copiloto · {periodizationId}".
 *
 * No requiere migración de esquema — reutiliza el campo `title` de
 * ai_conversations, mismo patrón que getOrCreateLibraryConversation.
 */
export async function getOrCreatePlanningConversation(
  periodizationId: string,
): Promise<PlanningConversation> {
  const user = await requireUser();
  const supabase = await createClient();
  const title = `${PLANNING_COPILOT_TITLE_PREFIX}${periodizationId}`;

  const { data: existing } = await supabase
    .from("ai_conversations")
    .select("id")
    .eq("user_id", user.id)
    .eq("title", title)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let conversationId: string;
  if (existing) {
    conversationId = existing.id;
  } else {
    const { data: created, error } = await supabase
      .from("ai_conversations")
      .insert({ user_id: user.id, title, surface: "planning" })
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
