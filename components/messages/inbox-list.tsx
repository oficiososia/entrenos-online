"use client";

/**
 * inbox-list.tsx — la lista de conversaciones de la bandeja.
 *
 * Presentacional puro: recibe las entradas ya ordenadas por `buildInbox` (sin
 * leer primero, luego recencia, y al final quien nunca ha hablado) y no decide
 * nada sobre los datos.
 *
 * DOS COSAS QUE SE DICEN AQUÍ Y NO SE CALLAN:
 *  - el contador de no-leídos, que es lo que hace de esto un buzón;
 *  - "sin cuenta": el coach PUEDE escribir a un atleta sin cuenta vinculada,
 *    pero ese mensaje no lo va a leer nadie todavía. Fingir que se entregó
 *    sería el peor fallo posible de una pantalla de mensajería.
 */

import * as React from "react";
import { MessageSquareDashed, UserRoundX } from "lucide-react";

import { cn } from "@/lib/utils";
import { previewBody, type InboxEntry } from "@/lib/messages/types";

interface InboxListProps {
  entries: readonly InboxEntry[];
  selectedAthleteId: string | null;
  onSelect: (athleteId: string) => void;
  className?: string;
}

/** Fecha relativa corta para la fila: hoy → hora, esta semana → día, resto → fecha. */
function formatWhen(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";

  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  }

  const daysAgo = (now.getTime() - d.getTime()) / 86400000;
  if (daysAgo < 7) return d.toLocaleDateString("es-ES", { weekday: "short" });
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

export function InboxList({
  entries,
  selectedAthleteId,
  onSelect,
  className,
}: InboxListProps) {
  if (entries.length === 0) {
    return (
      <div
        className={cn(
          "flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center",
          className,
        )}
      >
        <MessageSquareDashed
          aria-hidden="true"
          className="size-5 text-muted-foreground"
        />
        <p className="text-sm text-muted-foreground">
          No tienes atletas activos con los que conversar.
        </p>
      </div>
    );
  }

  return (
    <ul className={cn("flex flex-col", className)}>
      {entries.map((entry) => {
        const selected = entry.athleteId === selectedAthleteId;
        const hasUnread = entry.unreadCount > 0;

        return (
          <li key={entry.athleteId}>
            <button
              type="button"
              onClick={() => onSelect(entry.athleteId)}
              aria-current={selected ? "true" : undefined}
              className={cn(
                "flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left transition-colors",
                "hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected && "bg-muted",
              )}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-sm",
                      hasUnread ? "font-semibold text-foreground" : "text-foreground",
                    )}
                  >
                    {entry.athleteName}
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                    {formatWhen(entry.lastAt)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-xs",
                      hasUnread
                        ? "text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {entry.lastBody ? (
                      <>
                        {entry.lastSenderRole === "coach" ? (
                          <span className="text-muted-foreground">Tú: </span>
                        ) : null}
                        {previewBody(entry.lastBody, 60)}
                      </>
                    ) : (
                      <span className="italic text-muted-foreground">
                        Sin mensajes todavía
                      </span>
                    )}
                  </span>

                  {hasUnread ? (
                    <span
                      className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-primary-foreground"
                      aria-label={`${entry.unreadCount} sin leer`}
                    >
                      {entry.unreadCount}
                    </span>
                  ) : null}
                </div>

                {!entry.hasAccount ? (
                  <span
                    className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-500"
                    title="Este atleta aún no tiene cuenta vinculada: puedes escribirle, pero no podrá leerlo hasta que la tenga."
                  >
                    <UserRoundX aria-hidden="true" className="size-3" />
                    Sin cuenta — no puede leerlo aún
                  </span>
                ) : null}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
