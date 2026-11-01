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
 *
 * Y los ADJUNTOS: una foto (se reduce a ~1600 px en el navegador) o un audio
 * (grabado con el micrófono, hasta 5 min) quedan "pendientes" encima del texto —
 * se ven y se oyen antes de enviar, y se pueden quitar — y se suben al bucket
 * privado recién al pulsar Enviar. Con adjunto el texto es opcional.
 */

import * as React from "react";
import { ImagePlus, Loader2, Mic, Send, Square, X } from "lucide-react";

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
import {
  attachmentProblem,
  formatDuration,
  type MessageAttachment,
} from "@/lib/messages/attachments";
import { MESSAGE_BODY_MAX, isSendableBody } from "@/lib/messages/types";

import {
  discardUploadedAttachment,
  prepareImage,
  uploadAttachment,
  type PreparedFile,
} from "./attachment-client";
import { useAudioRecorder, type RecordedAudio } from "./use-audio-recorder";

/** Valor centinela del select: "sin sesión citada" (un `Select` no admite `null`). */
const NO_CITATION = "__none__";

/** Un adjunto ya elegido (o grabado) pero todavía sin subir. */
interface StagedAttachment extends PreparedFile {
  kind: "image" | "audio";
  durationS: number | null;
  /** URL local (blob) para ver la foto / oír el audio antes de enviar; se revoca al soltarlo. */
  previewUrl: string;
}

interface ChannelComposerProps {
  /** El atleta del canal: la carpeta del bucket donde se sube el adjunto. */
  athleteId: string;
  /** Devuelve un error legible, o `null` si fue bien. */
  onSubmit: (
    body: string,
    assignmentId: string | null,
    attachment: MessageAttachment | null,
  ) => Promise<string | null>;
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
  athleteId,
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
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [staged, setStaged] = React.useState<StagedAttachment | null>(null);
  const [preparing, setPreparing] = React.useState(false);

  // La URL local vigente en una ref para revocarla al desmontar sin depender de
  // cuándo se renderice.
  const previewRef = React.useRef<string | null>(null);

  const stage = React.useCallback(
    (file: PreparedFile & { kind: "image" | "audio"; durationS: number | null }) => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      const previewUrl = URL.createObjectURL(file.blob);
      previewRef.current = previewUrl;
      setStaged({ ...file, previewUrl });
    },
    [],
  );

  const unstage = React.useCallback(() => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setStaged(null);
  }, []);

  React.useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const recorder = useAudioRecorder({
    onFinish: (audio: RecordedAudio) => {
      const problem = attachmentProblem({ mime: audio.mime, bytes: audio.blob.size });
      if (problem) {
        setError(problem);
        return;
      }
      setError(null);
      stage({ blob: audio.blob, mime: audio.mime, kind: "audio", durationS: audio.durationS });
    },
    onError: setError,
  });

  async function handlePickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Se vacía el input: elegir la MISMA foto dos veces seguidas debe volver a disparar el cambio.
    e.target.value = "";
    if (!file) return;
    setError(null);
    setPreparing(true);
    try {
      const prepared = await prepareImage(file);
      const problem = attachmentProblem({ mime: prepared.mime, bytes: prepared.blob.size });
      if (problem) {
        setError(problem);
        return;
      }
      stage({ ...prepared, kind: "image", durationS: null });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se ha podido leer la foto.");
    } finally {
      setPreparing(false);
    }
  }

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

  const busy = pending || preparing || recorder.recording;
  const canSend = !busy && !disabled && (staged !== null || isSendableBody(draft));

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
    let uploadedPath: string | null = null;
    try {
      let attachment: MessageAttachment | null = null;
      if (staged) {
        const uploaded = await uploadAttachment(athleteId, staged);
        if (!uploaded.ok) {
          setError(uploaded.error);
          return;
        }
        uploadedPath = uploaded.path;
        attachment = {
          path: uploaded.path,
          kind: staged.kind,
          mime: staged.mime,
          bytes: staged.blob.size,
          durationS: staged.durationS,
        };
      }

      const err = await onSubmit(draft, citation?.id ?? null, attachment);
      if (err) {
        setError(err);
        // El mensaje no se guardó: el fichero recién subido quedaría huérfano.
        if (uploadedPath) void discardUploadedAttachment(uploadedPath);
        return;
      }
      // Solo se limpia si el envío fue bien: un fallo no debe costarle al coach
      // lo que había escrito. La cita también se suelta — el siguiente mensaje
      // rara vez habla de la misma sesión.
      setDraft("");
      setCitationId(NO_CITATION);
      unstage();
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
          <span className="text-xs text-muted-foreground">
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
                  "max-w-full truncate rounded-lg border border-border bg-card px-3 py-1.5 pointer-coarse:min-h-11 text-xs text-foreground",
                  "transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  "disabled:opacity-50",
                )}
              >
                {reply}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {staged ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
          {staged.kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob), no se optimiza
            <img
              src={staged.previewUrl}
              alt="Foto pendiente de enviar"
              className="size-16 shrink-0 rounded-md object-cover"
            />
          ) : (
            <audio
              controls
              src={staged.previewUrl}
              className="h-11 min-w-0 flex-1"
              aria-label="Audio pendiente de enviar"
            />
          )}
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {staged.kind === "image"
              ? "Foto"
              : `Audio · ${formatDuration(staged.durationS ?? 0)}`}
          </span>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="pointer-coarse:size-11"
            onClick={unstage}
            disabled={pending}
            aria-label="Quitar el adjunto"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {recorder.recording ? (
        <div
          className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2"
          role="status"
        >
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 animate-pulse rounded-full bg-destructive"
          />
          <span className="text-sm font-medium tabular-nums">
            Grabando {formatDuration(recorder.elapsed)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto pointer-coarse:min-h-11"
            onClick={recorder.cancel}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="pointer-coarse:min-h-11"
            onClick={recorder.stop}
          >
            <Square aria-hidden="true" />
            Parar
          </Button>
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
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => void handlePickPhoto(e)}
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="pointer-coarse:size-11"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || busy || staged !== null}
          aria-label="Adjuntar una foto"
        >
          {preparing ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <ImagePlus aria-hidden="true" />
          )}
        </Button>
        {recorder.supported ? (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="pointer-coarse:size-11"
            onClick={() => void recorder.start()}
            disabled={disabled || busy || staged !== null}
            aria-label="Grabar un audio"
          >
            <Mic aria-hidden="true" />
          </Button>
        ) : null}

        {citable.length > 0 ? (
          <Select
            value={citationId}
            onValueChange={(v: string | null) => setCitationId(v ?? NO_CITATION)}
            disabled={disabled || pending}
          >
            <SelectTrigger
              aria-label="Citar una sesión"
              className="h-8 w-full min-w-0 text-sm pointer-coarse:h-11 sm:w-64"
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
            className="pointer-coarse:min-h-11"
            onClick={handleDraft}
            disabled={disabled || pending || drafting}
          >
            {drafting ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : null}
            Borrador
          </Button>
        ) : null}

        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={!canSend}
          className="ml-auto pointer-coarse:min-h-11"
        >
          {pending ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <Send aria-hidden="true" />
          )}
          Enviar
        </Button>
      </div>

      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </form>
  );
}
