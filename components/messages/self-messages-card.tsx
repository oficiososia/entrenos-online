"use client";

/**
 * self-messages-card.tsx — "Mensajes con tu entrenador" en `/perfil`.
 *
 * Consumidor-testigo del CONTRATO (spec §5.5): todo lo que hace pasa por la
 * policy `cam_athlete_read` (la lectura, en `fetch-self-messages.ts`) y por las
 * dos RPCs del atleta (`postSelfMessage` / `markSelfThreadRead`). Ni una sola
 * policy del coach. Si esta card funciona, la app hermana también podrá.
 *
 * No es un calendario (sobre-alcance descartado ya en la v1): lista los hilos
 * agrupados por sesión, con la conversación dentro. Abrir un hilo con
 * no-leídos lo marca leído — mismo criterio que el sheet del coach: sin clic
 * explícito.
 */

import * as React from "react";
import { MessageSquare } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CoachAthleteThread } from "@/components/messages/coach-athlete-thread";
import { formatLongDate } from "@/lib/periodization/utils";
import type { SelfMessageThread } from "@/app/(app)/perfil/fetch-self-messages";
import {
  markSelfThreadRead,
  postSelfMessage,
} from "@/app/(app)/perfil/messages-actions";

interface SelfMessagesCardProps {
  threads: SelfMessageThread[];
  unread: number;
}

function threadTitle(thread: SelfMessageThread): string {
  if (thread.assignmentId === null) return "Mensajes sueltos";
  if (thread.scheduledDate) {
    // `formatLongDate` puede recibir una fecha que no parsee (defensivo: la
    // fecha es el rótulo, no el dato — nunca debe tumbar la card).
    try {
      return `Sesión del ${formatLongDate(thread.scheduledDate)}`;
    } catch {
      return "Sesión";
    }
  }
  return "Sesión";
}

export function SelfMessagesCard({ threads, unread }: SelfMessagesCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Mensajes con tu entrenador
          {unread > 0 ? (
            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400">
              {unread === 1 ? "1 sin leer" : `${unread} sin leer`}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          La conversación de tus últimas sesiones. Lo que escribas aquí lo ve tu
          entrenador junto al entreno.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {threads.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border bg-card/30 p-6 text-center">
            <MessageSquare className="size-6 opacity-40" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              Todavía no hay conversación.
            </p>
            <p className="text-[11px] text-muted-foreground">
              Cuando comentes una sesión o tu entrenador te responda, aparecerá
              aquí.
            </p>
          </div>
        ) : (
          threads.map((thread) => (
            <SelfThreadGroup
              key={thread.assignmentId ?? "loose"}
              thread={thread}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}

function SelfThreadGroup({ thread }: { thread: SelfMessageThread }) {
  // El grupo con no-leídos nace ABIERTO: si el entrenador te ha contestado, no
  // hay que buscar dónde. Abrirlo es lo que lo marca leído.
  const [open, setOpen] = React.useState(thread.unread > 0);
  const markedRef = React.useRef(false);

  React.useEffect(() => {
    if (!open || markedRef.current || thread.unread === 0) return;
    markedRef.current = true;
    // Best-effort: si falla (o la migración no está), el hilo se sigue leyendo
    // — solo se queda el badge encendido.
    void markSelfThreadRead(thread.assignmentId);
  }, [open, thread.unread, thread.assignmentId]);

  async function handleSubmit(body: string): Promise<string | null> {
    const res = await postSelfMessage({
      assignmentId: thread.assignmentId,
      body,
    });
    return res.ok ? null : res.error;
  }

  return (
    <section className="rounded-md border border-border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/50"
      >
        <span className="text-sm font-medium text-foreground">
          {threadTitle(thread)}
        </span>
        {thread.unread > 0 ? (
          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400">
            {thread.unread === 1 ? "1 nueva" : `${thread.unread} nuevas`}
          </Badge>
        ) : null}
        <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground">
          {thread.messages.length}
        </span>
      </button>
      {open ? (
        <div className="border-t border-border p-3">
          <CoachAthleteThread
            messages={thread.messages}
            viewerRole="athlete"
            onSubmit={handleSubmit}
            placeholder="Escribe a tu entrenador…"
            emptyLabel="Todavía no hay mensajes en esta sesión."
          />
        </div>
      ) : null}
    </section>
  );
}
