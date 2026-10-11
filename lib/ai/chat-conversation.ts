/**
 * Lee el título de una conversación del chat general para la migaja de pan (`fetchChatConversationTitle`,
 * cacheada por petición) y define la etiqueta de respaldo cuando aún no tiene título.
 * Lo llama app/(app)/chat/[id]/layout.tsx.
 */
import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Fallback digno para una conversación que existe pero todavía no tiene
 * título (la IA lo genera tras el primer intercambio) — NUNCA el uuid crudo.
 * Mismo texto que ya usan `ChatSidebar` y `ChatHeader`
 * (`components/chat/chat-sidebar.tsx`, `components/chat/chat-header.tsx`):
 * una sola cadena, no tres copias divergentes.
 */
export const UNTITLED_CHAT_CONVERSATION_LABEL = "Conversación sin título";

/**
 * Título de una conversación (un SELECT de una sola columna) — para la
 * migaja de pan del segmento `[id]` desde `app/(app)/chat/[id]/layout.tsx`
 * SIN pagar la query completa de la page (mensajes + roster de atletas del
 * coach). Mismo patrón que `fetchPeriodizationName` en
 * `lib/periodization/queries.ts`.
 *
 * Sin filtro por `surface` a propósito: la propia page (`ChatConversationPage`)
 * tampoco lo aplica — solo filtra por `id`, con RLS acotando a las
 * conversaciones del usuario.
 *
 * Si la conversación no existe o no es visible (RLS), devuelve `null` — el
 * layout no registra ninguna etiqueta y la migaja cae al fallback `OPAQUE_ID`
 * de `components/layout/breadcrumbs.tsx`.
 */
export const fetchChatConversationTitle = cache(
  async function fetchChatConversationTitle(
    id: string,
  ): Promise<{ id: string; title: string | null } | null> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("ai_conversations")
      .select("id, title")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      console.error("[fetchChatConversationTitle]", error);
      return null;
    }
    return data;
  },
);
