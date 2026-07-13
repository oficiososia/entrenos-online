import * as React from "react";
import Link from "next/link";
import { AlertTriangle, MessagesSquare, Plus } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { ChatRetryButton } from "@/components/chat/chat-retry-button";
import { NewConversationButton } from "@/components/chat/new-conversation-button";

function formatRelative(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return "hace unos segundos";
  const min = Math.floor(sec / 60);
  if (min < 60) return `hace ${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `hace ${days} d`;
  return date.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default async function ChatIndexPage() {
  await requireUser();
  const supabase = await createClient();

  const { data: conversations, error: conversationsError } = await supabase
    .from("ai_conversations")
    .select("id, title, updated_at, created_at")
    .eq("surface", "chat")
    .order("updated_at", { ascending: false });

  if (conversationsError) {
    // Distingue "fallo al leer el historial" de "aún no hay conversaciones":
    // sin esto, un error puntual mostraría el empty-state con starters como si
    // el coach fuese nuevo — parece que se perdió todo el historial.
    console.error("[ChatIndexPage] conversations load", conversationsError);
  }

  const rows = conversations ?? [];

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Chat IA
          </h1>
          <p className="text-sm text-muted-foreground">
            Asistente para buscar entrenos y planificar microciclos.
          </p>
        </div>
        <NewConversationButton />
      </div>

      {conversationsError ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="rounded-full bg-destructive/10 p-3">
              <AlertTriangle className="size-6 text-destructive" aria-hidden />
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-base font-medium text-foreground">
                No pudimos cargar tus conversaciones.
              </p>
              <p className="text-sm text-muted-foreground">
                Ha ocurrido un error al leer el historial. No se ha perdido
                nada; vuelve a intentarlo en unos segundos.
              </p>
            </div>
            <ChatRetryButton />
          </CardContent>
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="rounded-full bg-muted p-3">
              <MessagesSquare
                className="size-6 text-muted-foreground"
                aria-hidden
              />
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-base font-medium text-foreground">
                Aún no has hablado con el asistente.
              </p>
              <p className="text-sm text-muted-foreground">
                Empieza una conversación para buscar workouts o planificar
                microciclos con ayuda.
              </p>
            </div>
            <NewConversationButton variant="default" size="default">
              <Plus className="size-4" aria-hidden />
              Empieza una conversación
            </NewConversationButton>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => (
            <li key={c.id}>
              <Link
                href={`/chat/${c.id}`}
                className="block rounded-md border border-border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start gap-3">
                  <MessagesSquare
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="line-clamp-2 text-sm font-medium text-foreground">
                      {c.title?.trim() || "Conversación sin título"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatRelative(c.updated_at)}
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {conversationsError ? null : (
        <Card>
          <CardContent className="flex flex-col gap-2 p-4 text-xs text-muted-foreground">
            <p>
              Sugerencias para empezar:
            </p>
            <ul className="list-inside list-disc space-y-1">
              <li>
                <span className="text-foreground">
                  Búscame workouts de natación Z4 nivel 5 con descansos cortos.
                </span>
              </li>
              <li>
                <span className="text-foreground">
                  Resúmeme la semana actual de [atleta] y dime qué falta.
                </span>
              </li>
              <li>
                <span className="text-foreground">
                  Propón un rodaje suave de carrera para el viernes de [atleta].
                </span>
              </li>
            </ul>
          </CardContent>
        </Card>
      )}

      <noscript>
        <p className="text-xs text-muted-foreground">
          Necesitas JavaScript activado para usar el chat.
        </p>
      </noscript>
    </div>
  );
}
