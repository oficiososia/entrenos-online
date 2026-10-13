"use client";

/**
 * broadcast-dialog.tsx — un aviso a VARIOS atletas.
 *
 * QUÉ ES: N mensajes, uno por canal. Cada atleta lo recibe en SU hilo y puede
 * contestar en privado — que es lo que de verdad pasa con un aviso general
 * ("¿yo también, si el martes compito?"). NO hay canal colectivo ni grupo: el
 * modelo 1:1 se mantiene intacto y nadie ve las respuestas de los demás.
 *
 * DOS SALVAGUARDAS, porque esto es lo único de la pantalla que escribe a mucha
 * gente a la vez y no se puede deshacer (el canal es append-only):
 *  1. Nadie viene marcado por defecto. Seleccionar 14 atletas es un gesto
 *     deliberado; deseleccionarlos, un descuido caro.
 *  2. El botón dice a cuántos va a escribir, y avisa aparte de cuántos de esos
 *     no tienen cuenta y por tanto no lo van a leer todavía.
 */

import * as React from "react";
import { Loader2, Megaphone, UserRoundX } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { MESSAGE_BODY_MAX, isSendableBody, type InboxEntry } from "@/lib/messages/types";

import { sendBroadcast } from "@/app/(app)/mensajes/actions";

interface BroadcastDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: readonly InboxEntry[];
  onSent: () => void;
}

/**
 * El diálogo NO tiene estado: el formulario vive dentro y solo se monta cuando
 * está abierto.
 *
 * Así el borrador se olvida al cerrar SIN un efecto que lo limpie —desmontar es
 * el reset—, y no puede pasar que un aviso a medias reaparezca la próxima vez
 * que se abra y acabe enviado a quien no era.
 */
export function BroadcastDialog({
  open,
  onOpenChange,
  entries,
  onSent,
}: BroadcastDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <BroadcastForm
          entries={entries}
          onSent={onSent}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  );
}

function BroadcastForm({
  entries,
  onSent,
  onClose,
}: {
  entries: readonly InboxEntry[];
  onSent: () => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [body, setBody] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<string | null>(null);

  function toggle(athleteId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(athleteId)) next.delete(athleteId);
      else next.add(athleteId);
      return next;
    });
  }

  const selectedIds = [...selected];
  const withoutAccount = entries.filter(
    (e) => selected.has(e.athleteId) && !e.hasAccount,
  ).length;
  const canSend = !pending && selectedIds.length > 0 && isSendableBody(body);

  async function handleSend() {
    if (!canSend) return;
    setPending(true);
    setError(null);
    try {
      const res = await sendBroadcast({ athleteIds: selectedIds, body });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult(
        res.failed > 0
          ? `Enviado a ${res.sent}. No pudo entregarse a ${res.failed}.`
          : `Enviado a ${res.sent} ${res.sent === 1 ? "atleta" : "atletas"}.`,
      );
      onSent();
      // Se cierra solo si fue limpio; si hubo fallos parciales el aviso se
      // queda en pantalla para que el coach lo lea.
      if (res.failed === 0) onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <DialogContent className="flex max-h-[90vh] w-full max-w-lg flex-col gap-0 p-0 pointer-coarse:overflow-visible">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Megaphone aria-hidden="true" className="size-4" />
            Aviso a varios atletas
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
            Cada uno lo recibirá en su conversación y podrá contestarte en
            privado. No verán quién más lo ha recibido.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">
              Destinatarios{" "}
              <span className="text-muted-foreground">
                ({selectedIds.length} de {entries.length})
              </span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {entries.map((entry) => {
                const on = selected.has(entry.athleteId);
                return (
                  <button
                    key={entry.athleteId}
                    type="button"
                    onClick={() => toggle(entry.athleteId)}
                    aria-pressed={on}
                    disabled={pending}
                    className={cn(
                      "flex items-center gap-1 rounded-full border px-2.5 py-1 pointer-coarse:min-h-11 pointer-coarse:px-3.5 text-[11px] transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                      on
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-muted/30 text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {entry.athleteName}
                    {!entry.hasAccount ? (
                      <UserRoundX
                        aria-hidden="true"
                        className="size-3 text-amber-600 dark:text-amber-500"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Esta semana cambio el horario de piscina: los martes vamos a las 20:00."
            maxLength={MESSAGE_BODY_MAX}
            rows={4}
            disabled={pending}
            aria-label="Texto del aviso"
            className="resize-y text-sm"
          />

          {withoutAccount > 0 ? (
            <p className="flex items-start gap-1.5 text-[11px] text-amber-600 dark:text-amber-500">
              <UserRoundX aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
              {withoutAccount} de los seleccionados no tiene cuenta vinculada: el
              aviso se guardará, pero no podrán leerlo todavía.
            </p>
          ) : null}

          {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
          {result ? (
            <p className="text-[11px] text-muted-foreground">{result}</p>
          ) : null}
        </div>

      <DialogFooter className="border-t border-border px-5 py-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          disabled={pending}
        >
          Cancelar
        </Button>
        <Button type="button" size="sm" onClick={handleSend} disabled={!canSend}>
          {pending ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <Megaphone aria-hidden="true" />
          )}
          {selectedIds.length > 0
            ? `Enviar a ${selectedIds.length}`
            : "Elige destinatarios"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
