/**
 * Obtiene o crea la conversación única del copiloto de planificación de una periodización
 * (`getOrCreatePlanningConversation`, clave por título con `PLANNING_COPILOT_TITLE_PREFIX`).
 * Lo llama app/(app)/periodization/[id]/page.tsx.
 */
import "server-only";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ChatStoredMessage } from "@/components/chat/types";

/**
 * Prefijo del título canónico de la conversación del copiloto de planificación.
 * El título completo es `"Copiloto · {periodizationId}"`, lo que garantiza una
 * conversación distinta por periodización y por usuario (RLS).
 *
 * OJO — biblioteca YA NO hace esto. Su copiloto pasó a acotar los hilos por la
 * columna `ai_conversations.surface` (migración 20260627120000, ver
 * `LIBRARY_SURFACE` en `lib/ai/library-conversation.ts`), lo que le permite
 * VARIOS hilos por superficie, cada uno auto-titulado. Aquí el título sigue
 * siendo la clave de búsqueda —un solo hilo por periodización— aunque la fila
 * se cree ya con `surface: "planning"`. Son dos mecanismos distintos a
 * propósito; migrar este a `surface` cambiaría el scope (dejaría de haber UNA
 * conversación por plan) y huerfanaría los hilos ya creados.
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
 * La BÚSQUEDA es por `title`; la fila se crea además con `surface: "planning"`
 * para que el desglose por superficie la cuente. `getOrCreateLibraryConversation`,
 * que es a quien citaba antes este comentario, ya no existe: biblioteca se
 * partió en `listLibraryThreads` / `createLibraryThread` / `loadLibraryThread`
 * al pasar a multi-hilo.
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
