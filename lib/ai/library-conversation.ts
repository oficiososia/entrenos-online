/**
 * Hilos del copiloto de biblioteca: lista, crea y carga conversaciones de `ai_conversations` acotadas por la
 * columna `surface` (`LIBRARY_SURFACE`) y arma los datos del espacio de trabajo (`getLibraryWorkspaceData`).
 * Lo llaman app/(app)/library/layout.tsx, app/(app)/library/copilot-thread-actions.ts y components/library/library-workspace.tsx.
 */
import "server-only";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { Json } from "@/lib/database.types";

/**
 * Superficie de las conversaciones del copiloto de biblioteca. El scope de los
 * hilos se distingue por la columna `ai_conversations.surface` (migración
 * 20260627120000), NO por un título fijo. Así el coach puede tener varios hilos
 * de biblioteca y cada uno se auto-titula desde su primer mensaje (igual que el
 * chat general).
 */
export const LIBRARY_SURFACE = "library";

/** Resumen de un hilo para el selector (sin cargar sus mensajes). */
export interface LibraryThreadSummary {
  id: string;
  title: string | null;
  updated_at: string;
}

export interface LibraryConversation {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
}

/** Estado inicial del workspace: lista de hilos + hilo activo con sus mensajes. */
export interface LibraryWorkspaceData extends LibraryConversation {
  threads: LibraryThreadSummary[];
}

/** Mapea filas de `ai_messages` al shape que consume el cliente del chat. */
function mapStoredMessages(
  rows: ReadonlyArray<{
    id: string;
    role: string;
    content: string;
    tool_calls: Json | null;
    created_at: string;
    agent_id: string | null;
    agent_name: string | null;
    citations: Json | null;
  }> | null,
): ChatStoredMessage[] {
  return (rows ?? []).map((m) => ({
    id: m.id,
    role: m.role as "user" | "assistant" | "tool",
    content: m.content,
    tool_calls: m.tool_calls,
    created_at: m.created_at,
    agent_id: m.agent_id,
    agent_name: m.agent_name,
    citations: m.citations,
  }));
}

const MESSAGE_COLUMNS =
  "id, role, content, tool_calls, created_at, agent_id, agent_name, citations";

/**
 * Lista los hilos de biblioteca del usuario actual (más reciente primero). RLS
 * limita las filas al propio usuario; además filtramos por superficie para no
 * mezclar con los hilos de chat general ni de planificación.
 */
export async function listLibraryThreads(): Promise<LibraryThreadSummary[]> {
  const user = await requireCoach();
  const supabase = await createClient();

  const { data } = await supabase
    .from("ai_conversations")
    .select("id, title, updated_at")
    .eq("user_id", user.id)
    .eq("surface", LIBRARY_SURFACE)
    .order("updated_at", { ascending: false });

  return data ?? [];
}

/** Crea un nuevo hilo de biblioteca vacío y devuelve su id. */
export async function createLibraryThread(): Promise<string> {
  const user = await requireCoach();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_conversations")
    .insert({
      user_id: user.id,
      surface: LIBRARY_SURFACE,
      title: null,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo crear el hilo de biblioteca: ${error?.message ?? "desconocido"}`,
    );
  }
  return data.id;
}

/**
 * Carga los mensajes de un hilo de biblioteca concreto del usuario. Valida que
 * el hilo pertenezca al usuario y a la superficie de biblioteca; si no, devuelve
 * null para que el llamante decida (p.ej. caer al hilo activo por defecto).
 */
export async function loadLibraryThread(
  conversationId: string,
): Promise<LibraryConversation | null> {
  const user = await requireCoach();
  const supabase = await createClient();

  const { data: conv } = await supabase
    .from("ai_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", user.id)
    .eq("surface", LIBRARY_SURFACE)
    .maybeSingle();

  if (!conv) return null;

  const { data: messages } = await supabase
    .from("ai_messages")
    .select(MESSAGE_COLUMNS)
    .eq("conversation_id", conv.id)
    .order("created_at", { ascending: true });

  return {
    conversationId: conv.id,
    initialMessages: mapStoredMessages(messages),
  };
}

/**
 * Estado inicial del workspace de biblioteca: la lista de hilos del usuario y el
 * hilo activo por defecto (el más reciente, o uno nuevo si no hay ninguno) con
 * sus mensajes ya cargados. Sustituye al antiguo getOrCreateLibraryConversation
 * (una sola conversación canónica por título fijo).
 */
export async function getLibraryWorkspaceData(): Promise<LibraryWorkspaceData> {
  const threads = await listLibraryThreads();

  if (threads.length === 0) {
    const conversationId = await createLibraryThread();
    return {
      conversationId,
      initialMessages: [],
      threads: [
        {
          id: conversationId,
          title: null,
          updated_at: new Date().toISOString(),
        },
      ],
    };
  }

  const active = threads[0];
  const loaded = await loadLibraryThread(active.id);

  return {
    conversationId: active.id,
    initialMessages: loaded?.initialMessages ?? [],
    threads,
  };
}
