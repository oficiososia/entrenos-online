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

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
            <span className="text-sm font-medium text-amber-700 dark:text-amber-400">
              {unread === 1 ? "1 sin leer" : `${unread} sin leer`}
            </span>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {threads.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Todavía no hay conversación.
          </p>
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
    <section className="rounded-[10px] border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left"
      >
        <span className="text-sm font-medium text-foreground">
          {threadTitle(thread)}
        </span>
        {thread.unread > 0 ? (
          <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
            {thread.unread === 1 ? "1 nueva" : `${thread.unread} nuevas`}
          </span>
        ) : null}
        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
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
