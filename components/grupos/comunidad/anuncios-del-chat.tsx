/**
 * anuncios-del-chat.tsx — en la pestaña «Comunidad», los anuncios FIJADOS del
 * chat del grupo (lo que era el tablón: se fundió en el chat el 11-nov-2026).
 * Solo lectura: se escriben, fijan y sueltan en el chat (`/mensajes?grupo=<id>`).
 * Una sola fila en la base, dos sitios donde se ve.
 */

import Link from "next/link";
import { ImageIcon, MessagesSquare, Pin } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AnuncioFijado } from "@/lib/grupo-chat/contrato";
import type { LecturaDelChat } from "@/lib/grupo-chat/lecturas";

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" });

export function AnunciosDelChat({ groupId, anuncios }: { groupId: string; anuncios: LecturaDelChat<AnuncioFijado[]> }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>Anuncios fijados</CardTitle>
        <Link href={`/mensajes?grupo=${groupId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <MessagesSquare aria-hidden="true" />
          Abrir el chat
        </Link>
      </CardHeader>
      <CardContent>
        {anuncios.estado === "ok" ? (
          anuncios.datos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin anuncios fijados.</p>
          ) : (
            <ul className="divide-y divide-border">
              {anuncios.datos.map((a) => (
                <li key={a.id} className="flex items-start gap-2 py-2 text-sm">
                  <Pin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 whitespace-pre-line break-words">
                    {a.cuerpo || (a.adjuntoPath ? "Foto" : "")}
                    {a.adjuntoPath && a.cuerpo ? (
                      <ImageIcon className="ml-1 inline size-4 text-muted-foreground" aria-label="Con foto" />
                    ) : null}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{fecha(a.creadoEn)}</span>
                </li>
              ))}
            </ul>
          )
        ) : anuncios.estado === "no_activado" ? (
          <p role="status" className="text-sm text-muted-foreground">
            Pendiente de activar · <code className="font-mono text-xs">20261111100000_grupo_chat</code>
          </p>
        ) : anuncios.estado === "sin_grupo" ? (
          <p role="alert" className="text-sm text-destructive">No encuentro el grupo.</p>
        ) : (
          <p role="alert" className="text-sm text-destructive">{anuncios.mensaje}</p>
        )}
      </CardContent>
    </Card>
  );
}
