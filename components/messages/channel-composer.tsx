"use client";

/**
 * channel-composer.tsx — donde el coach escribe.
 *
 * Concentra las tres piezas que hacen que esto sea mensajería DE ESTA APP y no
 * un WhatsApp con otro color:
 *
 *  1. CITAR UNA SESIÓN — el mensaje se ancla a un entreno del plan y la burbuja
 *     muestra su tarjeta. Es el ancla que la tabla ya tenía, hecha visible.
 *  2. RESPUESTAS RÁPIDAS — si la sesión citada trae feedback del atleta (RPE,
 *     sensación), aparecen borradores acordes al tono. RELLENAN el compositor,
 *     nunca envían: el coach siempre ve lo que va a salir con su nombre.
 *  3. BORRADOR CON IA — el copiloto redacta a partir del historial y la carga
 *     del atleta. También rellena y también se edita.
 *
 * Las tres comparten la misma regla: acercan el texto, no lo mandan.
 */

import * as React from "react";
import { Loader2, Send, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  describeCitedAssignment,
  type CitedAssignment,
} from "@/lib/messages/citation";
import {
  quickRepliesFor,
  quickReplyHeading,
  readFeedbackTone,
} from "@/lib/messages/quick-replies";
import { MESSAGE_BODY_MAX, isSendableBody } from "@/lib/messages/types";

/** Valor centinela del select: "sin sesión citada" (un `Select` no admite `null`). */
const NO_CITATION = "__none__";

interface ChannelComposerProps {
  /** Devuelve un error legible, o `null` si fue bien. */
  onSubmit: (body: string, assignmentId: string | null) => Promise<string | null>;
  /** Sesiones recientes del atleta que se pueden citar. */
  citable: readonly CitedAssignment[];
  /** Pide un borrador a la IA para la sesión citada (o para el canal si no hay). */
  onDraft?: (assignmentId: string | null) => Promise<string | null>;
  /** Se avisa si el atleta no puede leer todavía — cambia el texto, no el permiso. */
  canBeRead?: boolean;
  disabled?: boolean;
  className?: string;
}

export function ChannelComposer({
  onSubmit,
  citable,
  onDraft,
  canBeRead = true,
  disabled = false,
  className,
}: ChannelComposerProps) {
  const [draft, setDraft] = React.useState("");
  const [citationId, setCitationId] = React.useState<string>(NO_CITATION);
  const [pending, setPending] = React.useState(false);
  const [drafting, setDrafting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const citation = React.useMemo(
    () => citable.find((c) => c.id === citationId) ?? null,
    [citable, citationId],
  );

  // Los chips dependen del feedback de la sesión CITADA: sin cita no hay señal
  // que leer, y ofrecer genéricos sería fingir que se ha leído algo.
  const tone = citation
    ? readFeedbackTone({
        rpe: citation.rpe,
        feeling: citation.feeling,
        note: citation.note,
      })
    : "none";
  const replies = citation
    ? quickRepliesFor({
        rpe: citation.rpe,
        feeling: citation.feeling,
        note: citation.note,
      })
    : [];

  const canSend = !pending && !disabled && isSendableBody(draft);

  function applyDraft(text: string) {
    setDraft(text);
    // El foco vuelve al textarea con el cursor al final: el chip es un punto de
    // partida para seguir escribiendo, no un mensaje cerrado.
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  }

  async function handleDraft() {
    if (!onDraft || drafting) return;
    setDrafting(true);
    setError(null);
    try {
      const text = await onDraft(citation?.id ?? null);
      if (text) applyDraft(text);
      else setError("No hemos podido redactar un borrador.");
    } finally {
      setDrafting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setPending(true);
    setError(null);
    try {
      const err = await onSubmit(draft, citation?.id ?? null);
      if (err) {
        setError(err);
        return;
      }
      // Solo se limpia si el envío fue bien: un fallo no debe costarle al coach
      // lo que había escrito. La cita también se suelta — el siguiente mensaje
      // rara vez habla de la misma sesión.
      setDraft("");
      setCitationId(NO_CITATION);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn("flex flex-col gap-2 border-t p-3", className)}
    >
      {replies.length > 0 ? (
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {quickReplyHeading(tone)}
          </span>
          <div className="flex flex-wrap gap-1">
            {replies.map((reply) => (
              <button
                key={reply}
                type="button"
                onClick={() => applyDraft(reply)}
                disabled={disabled || pending}
                className={cn(
                  "max-w-full truncate rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] text-foreground",
                  "transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  "disabled:opacity-50",
                )}
                title={reply}
              >
                {reply}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <Textarea
        ref={textareaRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={
          canBeRead
            ? "Escribe un mensaje…"
            : "Escribe un mensaje (lo leerá cuando tenga cuenta)…"
        }
        maxLength={MESSAGE_BODY_MAX}
        rows={2}
        disabled={disabled || pending}
        aria-label="Escribir mensaje"
        className="min-h-[60px] resize-y text-sm"
      />

      <div className="flex flex-wrap items-center gap-2">
        {citable.length > 0 ? (
          <Select
            value={citationId}
            onValueChange={(v: string | null) => setCitationId(v ?? NO_CITATION)}
            disabled={disabled || pending}
          >
            <SelectTrigger
              aria-label="Citar una sesión"
              className="h-8 w-full min-w-0 text-xs sm:w-64"
            >
              <SelectValue placeholder="Citar sesión">
                {citation ? (
                  <span className="truncate">{describeCitedAssignment(citation)}</span>
                ) : (
                  <span className="text-muted-foreground">Citar sesión…</span>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CITATION}>
                <span className="text-muted-foreground">Sin sesión</span>
              </SelectItem>
              {citable.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {describeCitedAssignment(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {onDraft ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleDraft}
            disabled={disabled || pending || drafting}
            title="Redactar un borrador con el contexto de este atleta"
          >
            {drafting ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <Sparkles aria-hidden="true" />
            )}
            Borrador
          </Button>
        ) : null}

        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={!canSend}
          className="ml-auto"
        >
          {pending ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <Send aria-hidden="true" />
          )}
          Enviar
        </Button>
      </div>

      {error ? <span className="text-[11px] text-destructive">{error}</span> : null}
    </form>
  );
}
