import * as React from "react";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  countCoachAthletes,
  fetchCoachAthleteOptions,
} from "@/lib/athletes/roster-queries";
import type { PlanningChatContext } from "@/lib/ai/planning-context";
import { Card, CardContent } from "@/components/ui/card";
import { ChatRetryButton } from "@/components/chat/chat-retry-button";
import { ChatSidebar } from "@/components/chat/chat-sidebar";
import { ChatCopilotThread } from "@/components/chat/chat-copilot-thread";
import { ChatHeader } from "@/components/chat/chat-header";
import type { ChatStoredMessage } from "@/components/chat/types";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

interface PageProps {
  params: Promise<{ id: string }>;
}

/**
 * Estado de error para fallos al leer la conversación o sus mensajes desde
 * Supabase. Se muestra en vez del hilo vacío para que un error puntual no
 * parezca "historial perdido" (empty-state con starters).
 */
function ChatLoadError({ description }: { description: string }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="rounded-full bg-destructive/10 p-3">
            <AlertTriangle className="size-6 text-destructive" aria-hidden />
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-base font-medium text-foreground">
              No pudimos cargar la conversación.
            </p>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          <ChatRetryButton />
        </CardContent>
      </Card>
    </div>
  );
}

export default async function ChatConversationPage({ params }: PageProps) {
  const { id } = await params;
  const user = await requireUser();
  const supabase = await createClient();

  const { data: conversation, error: conversationError } = await supabase
    .from("ai_conversations")
    .select("id, title, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  // Un error de Supabase NO es lo mismo que "no existe": solo llamamos a
  // notFound() cuando la consulta tuvo éxito y devolvió cero filas. Un fallo
  // puntual mostraría un 404 engañoso ("la conversación no existe").
  if (conversationError) {
    console.error("[ChatConversationPage] conversation load", conversationError);
    return (
      <div className="flex flex-1 overflow-hidden">
        <ChatLoadError description="Ha ocurrido un error al leer esta conversación. No se ha perdido nada; vuelve a intentarlo." />
      </div>
    );
  }

  if (!conversation) {
    notFound();
  }

  const [
    { data: conversations },
    { data: messages, error: messagesError },
    athletes,
    totalAthletes,
  ] = await Promise.all([
    supabase
      .from("ai_conversations")
      .select("id, title, updated_at")
      .eq("surface", "chat")
      .order("updated_at", { ascending: false }),
    supabase
      .from("ai_messages")
      .select("id, role, content, tool_calls, created_at, agent_id, agent_name, citations")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true }),
    // Contexto: /chat no fija atleta, pero SÍ sabe cuáles tiene el coach. Con
    // esto el copiloto pregunta a cuál se refiere en vez de razonar a ciegas.
    // El listado va capado (ROSTER_CAP); el conteo da el total REAL para que el
    // agente sepa que hay más y tire de list_my_athletes.
    fetchCoachAthleteOptions(supabase, user.id),
    countCoachAthletes(supabase, user.id),
  ]);

  if (messagesError) {
    console.error("[ChatConversationPage] messages load", messagesError);
  }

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

  // Este hilo NO está anclado a un atleta (es la navegación primaria). Lo
  // declaramos explícitamente para que /api/chat entre por la rama de
  // planificación CON contexto y el agente sepa que debe preguntar por el
  // atleta, en vez de caer en el default mudo (sin atleta ni metodología).
  const planningContext: PlanningChatContext = {
    surface: "chat",
    availableAthletes: athletes,
    totalAthletes: Math.max(totalAthletes, athletes.length),
  };

  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Migaja del header: título de la conversación en vez del uuid crudo
          (si aún no tiene título, no se registra nada y cae al fallback). */}
      <SetBreadcrumbLabel label={conversation.title} />

      <ChatSidebar
        conversations={conversations ?? []}
        activeId={conversation.id}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <ChatHeader
          conversationId={conversation.id}
          title={conversation.title ?? null}
        />
        {messagesError ? (
          <ChatLoadError description="Ha ocurrido un error al leer los mensajes de esta conversación. No se ha perdido nada; vuelve a intentarlo." />
        ) : (
          <ChatCopilotThread
            conversationId={conversation.id}
            initialMessages={initialMessages}
            planningContext={planningContext}
          />
        )}
      </div>
    </div>
  );
}
