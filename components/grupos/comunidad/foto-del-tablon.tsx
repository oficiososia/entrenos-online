"use client";

/**
 * foto-del-tablon.tsx — la foto de una entrada del tablón: miniatura que abre a
 * pantalla completa. El bucket `grupo-adjuntos` es privado: la URL sale de
 * `createSignedUrl` con la sesión del entrenador (como
 * `components/messages/message-attachment.tsx`, el mismo cliente de
 * `attachment-client.ts`). El botón mide ≥ 44 px y no depende de hover.
 */

import * as React from "react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { signedAttachmentUrl } from "@/components/messages/attachment-client";
import { BUCKET_GRUPO } from "@/lib/grupo-social/contrato";

export function FotoDelTablon({ path }: { path: string }) {
  const [estado, setEstado] = React.useState<{ path: string; url: string | null } | null>(null);
  const [abierta, setAbierta] = React.useState(false);

  React.useEffect(() => {
    let cancelado = false;
    void signedAttachmentUrl(path, BUCKET_GRUPO).then((url) => {
      if (!cancelado) setEstado({ path, url });
    });
    return () => {
      cancelado = true;
    };
  }, [path]);

  const lista = estado?.path === path;
  const url = lista ? estado.url : null;
  if (lista && !url) return <p className="text-xs text-muted-foreground">Foto no disponible</p>;

  return (
    <>
      <button
        type="button"
        onClick={() => url && setAbierta(true)}
        disabled={!url}
        aria-label="Ver la foto a pantalla completa"
        className="block min-h-11 overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, caduca en 1 h: no es candidata a next/image
          <img src={url} alt="Foto del tablón" loading="lazy" className="max-h-40 max-w-full rounded-md object-cover" />
        ) : (
          <div className="h-28 w-40 max-w-full animate-pulse rounded-md bg-muted" />
        )}
      </button>
      <Dialog open={abierta} onOpenChange={setAbierta}>
        <DialogContent className="max-w-[calc(100%-1rem)] p-2 sm:max-w-[min(96vw,1100px)]">
          <DialogTitle className="sr-only">Foto del tablón</DialogTitle>
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- ídem: URL firmada
            <img src={url} alt="Foto del tablón" className="max-h-[85dvh] w-full rounded-lg object-contain" />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
