"use client";

import * as React from "react";
import Link from "next/link";
import { MessagesSquare } from "lucide-react";

import { cn } from "@/lib/utils";
import { NewConversationButton } from "@/components/chat/new-conversation-button";

interface ChatSidebarProps {
  conversations: Array<{ id: string; title: string | null; updated_at: string }>;
  activeId: string;
}

export function ChatSidebar({ conversations, activeId }: ChatSidebarProps) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card md:flex">
      <div className="flex items-center justify-between border-b border-border px-3 py-3">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Conversaciones
        </span>
        <NewConversationButton variant="ghost" size="icon-sm">
          <span className="sr-only">Nueva conversación</span>
          <MessagesSquare className="size-3.5" aria-hidden />
        </NewConversationButton>
      </div>
      <nav className="flex-1 overflow-y-auto p-2">
        <ul className="flex flex-col gap-1">
          {conversations.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">
              Aún no hay conversaciones.
            </li>
          ) : (
            conversations.map((c) => {
              const isActive = c.id === activeId;
              return (
                <li key={c.id}>
                  <Link
                    href={`/chat/${c.id}`}
                    className={cn(
                      "block rounded-md px-3 py-2 text-sm transition-colors",
                      isActive
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                    )}
                  >
                    <span className="line-clamp-2 leading-snug">
                      {c.title?.trim() || "Conversación sin título"}
                    </span>
                  </Link>
                </li>
              );
            })
          )}
        </ul>
      </nav>
    </aside>
  );
}
