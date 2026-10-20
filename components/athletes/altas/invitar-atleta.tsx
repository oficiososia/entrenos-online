"use client";

/**
 * «Invitar», en la cabecera de `/athletes` junto a «Nuevo atleta»: crea el
 * enlace del cuestionario de alta (`/alta/<código>` en la app del atleta),
 * con grupo opcional, para copiar o compartir; y debajo, los enlaces que aún
 * no se han usado. Lo que el atleta mande sale en «Por verificar». Mientras
 * falte `RESPONSABLE_DE_LOS_DATOS` (`lib/altas/cuestionario.ts`), el botón
 * está apagado y lo dice: sin responsable no se recogen datos de salud.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, Send, Share2 } from "lucide-react";
import { toast } from "sonner";

import { crearInvitacionAction } from "@/app/(app)/athletes/altas-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { InvitacionDeLaBandeja } from "@/lib/altas/bandeja-queries";
import { fechaCorta } from "@/lib/altas/campos-del-alta";
import { altaDisponible } from "@/lib/altas/cuestionario";

interface Grupo {
  id: string;
  nombre: string;
}

const sinSuscripcion = () => () => undefined;

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success("Enlace copiado");
  } catch {
    toast.error("No se ha podido copiar");
  }
}

function BotonesDelEnlace({ enlace }: { enlace: string }) {
  const puedeCompartir = React.useSyncExternalStore(sinSuscripcion, () => "share" in navigator, () => false);
  return (
    <div className="flex gap-2">
      <Button variant="outline" className="min-h-11" onClick={() => copiar(enlace)}>
        <Copy aria-hidden="true" />
        Copiar
      </Button>
      {puedeCompartir ? (
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => navigator.share({ title: "Alta", url: enlace }).catch(() => undefined)}
        >
          <Share2 aria-hidden="true" />
          Compartir
        </Button>
      ) : null}
    </div>
  );
}

export function InvitarAtleta({
  grupos,
  invitaciones,
  baseDelEnlace,
  triggerClassName,
}: {
  grupos: Grupo[];
  invitaciones: InvitacionDeLaBandeja[];
  baseDelEnlace: string;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const [para, setPara] = React.useState("");
  const [grupoId, setGrupoId] = React.useState("");
  const [enlace, setEnlace] = React.useState<string | null>(null);
  const [pendiente, startTransition] = React.useTransition();
  const nombreDelGrupo = new Map(grupos.map((g) => [g.id, g.nombre]));
  const abiertas = invitaciones.filter((i) => !i.usada && !i.conAlta && !i.caducada);

  if (!altaDisponible()) {
    return (
      <Button variant="outline" className={triggerClassName} disabled>
        <Send aria-hidden="true" />
        Invitar · falta el responsable de los datos
      </Button>
    );
  }

  const crear = () =>
    startTransition(async () => {
      const r = await crearInvitacionAction({ para: para.trim() || null, grupoId: grupoId || null });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setEnlace(r.enlace);
      setPara("");
      router.refresh();
    });

  return (
    <Dialog onOpenChange={(o) => (o ? null : setEnlace(null))}>
      <DialogTrigger
        render={
          <Button variant="outline" className={triggerClassName}>
            <Send aria-hidden="true" />
            Invitar
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invitar</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Para
            <Input
              value={para}
              maxLength={80}
              onChange={(e) => setPara(e.target.value)}
              placeholder="Nombre"
              className="h-11 text-base md:text-sm"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Grupo
            <select
              value={grupoId}
              onChange={(e) => setGrupoId(e.target.value)}
              className="h-11 rounded-lg border border-input bg-background px-3 text-base text-foreground md:text-sm"
            >
              <option value="">Sin grupo</option>
              {grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))}
            </select>
          </label>
          <Button className="min-h-11" disabled={pendiente} onClick={crear}>
            Crear enlace
          </Button>
          {enlace ? (
            <div className="flex flex-col gap-2">
              <code className="truncate rounded-md bg-muted px-3 py-2.5 text-sm">{enlace}</code>
              <BotonesDelEnlace enlace={enlace} />
            </div>
          ) : null}

          {abiertas.length > 0 ? (
            <section className="flex flex-col gap-2 border-t border-border pt-3">
              <h3 className="text-sm font-semibold text-foreground">Sin usar · {abiertas.length}</h3>
              <ul className="flex flex-col gap-2">
                {abiertas.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{i.para ?? i.codigo}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[i.grupoId ? nombreDelGrupo.get(i.grupoId) : null, `caduca ${fechaCorta(i.caducaEn)}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <BotonesDelEnlace enlace={`${baseDelEnlace}${i.codigo}`} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
