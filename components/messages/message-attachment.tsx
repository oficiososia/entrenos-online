"use client";

/**
 * message-attachment.tsx — el adjunto de una burbuja: foto (miniatura que abre a
 * pantalla completa) o audio (reproductor).
 *
 * El bucket es privado: la URL sale de `createSignedUrl` (~1 h) con la sesión de
 * quien mira, así que la policy de storage decide si ve el fichero. El
 * reproductor y el botón de la foto miden ≥ 44 px y no dependen de hover: el
 * entrenador trabaja en iPad.
 *
 * Lo usan `channel-thread.tsx` (la bandeja) y `coach-athlete-thread.tsx` (el
 * hilo de una sesión y la card de `/perfil`).
 */

import * as React from "react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatDuration } from "@/lib/messages/attachments";
import type { CoachAthleteMessage } from "@/lib/messages/types";

import { signedAttachmentUrl } from "./attachment-client";

type AttachmentFields = Pick<
  CoachAthleteMessage,
  "attachment_path" | "attachment_kind" | "attachment_duration_s"
>;

type UrlState = { path: string; url: string | null } | null;

export function MessageAttachmentView({ message }: { message: AttachmentFields }) {
  const path = message.attachment_path;
  const kind = message.attachment_kind;
  const [state, setState] = React.useState<UrlState>(null);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void signedAttachmentUrl(path).then((url) => {
      if (!cancelled) setState({ path, url });
    });
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (!path || !kind) return null;

  // Mientras `state` es de otro path (la burbuja cambió de mensaje) o aún no hay
  // nada, se pinta el hueco: sin saltos de altura al llegar la URL.
  const ready = state?.path === path;
  const url = ready ? state.url : null;

  if (ready && !url) {
    return (
      <p className="text-xs text-muted-foreground">No se puede mostrar el adjunto.</p>
    );
  }

  if (kind === "audio") {
    return (
      <div className="flex min-w-0 flex-col gap-0.5">
        {url ? (
          <audio
            controls
            preload="metadata"
            src={url}
            className="h-11 w-64 max-w-full"
            aria-label="Audio del mensaje"
          />
        ) : (
          <div className="h-11 w-64 max-w-full animate-pulse rounded-md bg-muted" />
        )}
        {/* El reproductor ya enseña la duración; la columna solo hace falta
            mientras la URL firmada no ha llegado. */}
        {!url && message.attachment_duration_s != null ? (
          <span className="text-xs tabular-nums text-muted-foreground">
            {formatDuration(message.attachment_duration_s)}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => url && setOpen(true)}
        disabled={!url}
        aria-label="Ver la foto a pantalla completa"
        className="block min-h-11 overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, caduca en 1 h: no es candidata a next/image
          <img
            src={url}
            alt="Foto del mensaje"
            loading="lazy"
            className="max-h-56 max-w-full rounded-md object-cover"
          />
        ) : (
          <div className="h-40 w-52 max-w-full animate-pulse rounded-md bg-muted" />
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[calc(100%-1rem)] p-2 sm:max-w-[min(96vw,1100px)]">
          <DialogTitle className="sr-only">Foto del mensaje</DialogTitle>
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- ídem: URL firmada
            <img
              src={url}
              alt="Foto del mensaje"
              className="max-h-[85dvh] w-full rounded-lg object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
