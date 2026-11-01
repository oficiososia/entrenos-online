"use client";

/**
 * coach-athlete-thread.tsx — el HILO, compartido por las dos superficies.
 *
 * Lo usan el sheet del coach (`AssignmentDetailSheet`) y la card del atleta en
 * `/perfil`. Es deliberadamente PRESENTACIONAL: recibe los mensajes ya leídos
 * y un `onSubmit`, y no sabe si detrás hay una policy (coach) o una RPC
 * (atleta). Esa asimetría vive en las actions de cada ruta, no aquí — es lo
 * que permite que el mismo componente sirva a los dos lados del canal sin
 * colar el camino de escritura del coach en la superficie del atleta.
 *
 * Sin librería de chat: burbujas alineadas por `sender_role === viewerRole` y
 * un compositor Textarea + botón (patrón `coach-notes-card.tsx`).
 */

import * as React from "react";
import { Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  MESSAGE_BODY_MAX,
  authorLabel,
  isSendableBody,
  sortThread,
  type CoachAthleteMessage,
  type MessageSenderRole,
} from "@/lib/messages/types";

import { MessageAttachmentView } from "./message-attachment";

export interface CoachAthleteThreadProps {
  messages: readonly CoachAthleteMessage[];
  /** Con qué sombrero mira quien está delante: alinea burbujas y etiquetas. */
  viewerRole: MessageSenderRole;
  /** Devuelve un error legible o `null` si fue bien (el caller decide toasts). */
  onSubmit: (body: string) => Promise<string | null>;
  /** Estado de carga inicial del hilo (el caller lo pide al abrir). */
  loading?: boolean;
  placeholder?: string;
  /** Texto cuando el hilo está vacío pero la feature SÍ está disponible. */
  emptyLabel?: string;
  className?: string;
}

/** Hora corta para la burbuja ("4 ago, 19:02"). Se calcula en cliente a
 *  propósito: la conversación se lee en la zona horaria de quien mira. */
function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("es-ES", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CoachAthleteThread({
  messages,
  viewerRole,
  onSubmit,
  loading = false,
  placeholder = "Escribe una respuesta…",
  emptyLabel = "Todavía no hay mensajes en esta sesión.",
  className,
}: CoachAthleteThreadProps) {
  const [draft, setDraft] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const ordered = React.useMemo(() => sortThread(messages), [messages]);
  const canSend = !pending && isSendableBody(draft);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setPending(true);
    setError(null);
    try {
      const err = await onSubmit(draft);
      if (err) {
        setError(err);
        return;
      }
      // Solo se limpia el borrador si el envío fue bien: si falló, el coach no
      // pierde lo que había escrito.
      setDraft("");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {loading ? (
        <p className="text-[11px] italic text-muted-foreground">
          Cargando conversación…
        </p>
      ) : ordered.length === 0 ? (
        <p className="text-[11px] italic text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {ordered.map((m) => {
            const mine = m.sender_role === viewerRole;
            return (
              <li
                key={m.id}
                className={cn(
                  "flex max-w-[85%] flex-col gap-0.5",
                  mine ? "items-end self-end" : "items-start self-start",
                )}
              >
                <span className="text-xs text-muted-foreground">
                  {authorLabel(m.sender_role, viewerRole)}
                  {m.created_at ? ` · ${formatStamp(m.created_at)}` : null}
                </span>
                <div
                  className={cn(
                    "flex min-w-0 flex-col gap-1.5 rounded-md px-2.5 py-1.5",
                    mine
                      ? "bg-primary/10 text-foreground"
                      : "border border-border bg-muted/40 text-foreground",
                  )}
                >
                  {m.attachment_path ? <MessageAttachmentView message={m} /> : null}
                  {m.body !== "" ? (
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed">
                      {m.body}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-1.5">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          maxLength={MESSAGE_BODY_MAX}
          rows={2}
          disabled={pending}
          aria-label="Escribir mensaje"
          className="min-h-[56px] resize-y text-sm"
        />
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" variant="outline" disabled={!canSend}>
            {pending ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <Send aria-hidden="true" />
            )}
            Enviar
          </Button>
          {error ? (
            <span className="text-[11px] text-destructive">{error}</span>
          ) : null}
        </div>
      </form>
    </div>
  );
}
