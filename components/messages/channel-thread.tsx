"use client";

/**
 * channel-thread.tsx — el canal COMPLETO de un atleta, en una línea de tiempo.
 *
 * Se diferencia de `coach-athlete-thread.tsx` (el hilo de UNA sesión dentro del
 * sheet del plan) en que aquí conviven mensajes anclados y sueltos. Por eso el
 * ancla no se puede dar por supuesta y se PINTA: sin la tarjeta de la sesión,
 * "eso te lo dije por lo del martes" quedaría flotando sin referente.
 *
 * LA CITA ES EL ANCLA, no una columna aparte. Un mensaje anclado a una sesión ya
 * dice de qué habla; lo único que faltaba era resolver ese uuid a algo legible
 * (`lib/messages/assignment-context.ts`). Cero esquema nuevo para una de las
 * piezas más visibles.
 */

import * as React from "react";
import { Megaphone } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  describeCitedAssignment,
  type CitedAssignment,
} from "@/lib/messages/citation";
import {
  authorLabel,
  sortThread,
  type CoachAthleteMessage,
  type MessageSenderRole,
} from "@/lib/messages/types";
import { formatAthleteFeeling, formatAthleteRpe } from "@/lib/periodization/utils";

interface ChannelThreadProps {
  messages: readonly CoachAthleteMessage[];
  cited: Record<string, CitedAssignment>;
  viewerRole: MessageSenderRole;
  className?: string;
}

/** Etiqueta del separador de día: "Hoy" / "Ayer" / "martes, 5 de agosto". */
function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return "Hoy";
  if (d.toDateString() === yesterday.toDateString()) return "Ayer";
  return d.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
}

/**
 * La sesión citada, dentro de la burbuja. Muestra también el feedback que dejó
 * el atleta sobre ELLA — que es, la mayoría de las veces, el motivo por el que
 * se está hablando de esa sesión.
 */
function CitationCard({ cited }: { cited: CitedAssignment }) {
  const rpe = formatAthleteRpe(cited.rpe);
  const feeling = formatAthleteFeeling(cited.feeling);

  return (
    <div className="mb-1.5 flex flex-col gap-0.5 rounded border-l-2 border-primary/50 bg-background/60 px-2 py-1">
      <span className="truncate text-[11px] font-medium text-foreground">
        {describeCitedAssignment(cited)}
      </span>
      {cited.note ? (
        <span className="line-clamp-2 text-[10px] italic text-muted-foreground">
          “{cited.note}”
        </span>
      ) : null}
      {!cited.note && (rpe || feeling) ? (
        <span className="text-[10px] text-muted-foreground">
          {[rpe ? `RPE ${rpe}` : null, feeling ? `${feeling.emoji} ${feeling.label}` : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      ) : null}
    </div>
  );
}

export function ChannelThread({
  messages,
  cited,
  viewerRole,
  className,
}: ChannelThreadProps) {
  /**
   * El hilo ya ordenado y con los separadores de día RESUELTOS.
   *
   * El "¿toca separador?" se calcula aquí y no dentro del `map` del render
   * porque necesita recordar el día anterior, y llevar esa cuenta en una
   * variable que se reasigna mientras se pinta es exactamente el patrón que
   * rompe con render concurrente (React puede reintentar un render a medias).
   */
  const items = React.useMemo(() => {
    const ordered = sortThread(messages);
    return ordered.map((message, i) => {
      const day = dayLabel(message.created_at);
      const previousDay = i > 0 ? dayLabel(ordered[i - 1].created_at) : "";
      return { message, day, showDay: day !== previousDay };
    });
  }, [messages]);

  const endRef = React.useRef<HTMLDivElement>(null);

  // Al fondo cuando entra un mensaje: una conversación se lee por el final.
  // `messages.length` y no el array: reordenar sin añadir no debe hacer saltar
  // la vista mientras el coach lee algo de más arriba.
  React.useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [items.length]);

  if (items.length === 0) {
    return (
      <div
        className={cn(
          "flex flex-1 items-center justify-center p-6 text-center",
          className,
        )}
      >
        <p className="max-w-xs text-sm text-muted-foreground">
          Todavía no habéis hablado. Escribe abajo para empezar la conversación.
        </p>
      </div>
    );
  }

  return (
    <ol className={cn("flex flex-col gap-2 overflow-y-auto p-3", className)}>
      {items.map(({ message: m, day, showDay }) => {
        const mine = m.sender_role === viewerRole;
        const citation = m.assignment_id ? cited[m.assignment_id] : undefined;

        return (
          <React.Fragment key={m.id}>
            {showDay && day ? (
              <li className="my-1 flex items-center gap-2" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  {day}
                </span>
                <span className="h-px flex-1 bg-border" />
              </li>
            ) : null}

            <li
              className={cn(
                "flex max-w-[85%] flex-col gap-0.5",
                mine ? "items-end self-end" : "items-start self-start",
              )}
            >
              <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                {authorLabel(m.sender_role, viewerRole)}
                {m.created_at ? ` · ${formatStamp(m.created_at)}` : null}
                {m.broadcast_id ? (
                  <span
                    className="flex items-center gap-0.5 normal-case text-amber-600 dark:text-amber-500"
                    title="Enviado como aviso a varios atletas"
                  >
                    <Megaphone aria-hidden="true" className="size-3" />
                    Aviso
                  </span>
                ) : null}
              </span>

              <div
                className={cn(
                  "min-w-0 rounded-md px-2.5 py-1.5",
                  mine
                    ? "bg-primary/10 text-foreground"
                    : "border border-border bg-muted/40 text-foreground",
                )}
              >
                {citation ? <CitationCard cited={citation} /> : null}
                <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">
                  {m.body}
                </p>
              </div>
            </li>
          </React.Fragment>
        );
      })}
      <div ref={endRef} />
    </ol>
  );
}
