import * as React from "react";
import { notFound } from "next/navigation";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ChatSidebar } from "@/components/chat/chat-sidebar";
import { ChatThread } from "@/components/chat/chat-thread";
import { ChatHeader } from "@/components/chat/chat-header";
import type { ChatStoredMessage } from "@/components/chat/types";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function ChatConversationPage({ params }: PageProps) {
  const { id } = await params;
  await requireUser();
  const supabase = await createClient();

  const { data: conversation } = await supabase
    .from("ai_conversations")
    .select("id, title, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (!conversation) {
    notFound();
  }

  const [{ data: conversations }, { data: messages }] = await Promise.all([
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
  ]);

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

  return (
    <div className="flex flex-1 overflow-hidden">
      <ChatSidebar
        conversations={conversations ?? []}
        activeId={conversation.id}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <ChatHeader
          conversationId={conversation.id}
          title={conversation.title ?? null}
        />
        <ChatThread
          conversationId={conversation.id}
          initialMessages={initialMessages}
        />
      </div>
    </div>
  );
}
