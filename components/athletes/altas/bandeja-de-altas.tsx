"use client";

/**
 * LA BANDEJA DE ALTAS (`/athletes/altas`): invitar (enlace con código, para
 * copiar o compartir), las altas pendientes (tocar una abre su ficha en una
 * hoja lateral), los enlaces aún sin usar, las resueltas y «Exportar CSV».
 * Para el iPad: dianas de 44 px, sin hover, sin textos explicativos.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, Share2 } from "lucide-react";
import { toast } from "sonner";

import { crearInvitacionAction, exportarAltasCsvAction } from "@/app/(app)/athletes/altas/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { AltaDeLaBandeja, InvitacionDeLaBandeja } from "@/lib/altas/bandeja-queries";
import { fechaCorta } from "@/lib/altas/campos-del-alta";

import { FichaDelAlta } from "./ficha-del-alta";

interface Grupo {
  id: string;
  nombre: string;
}

const ESTADO_ETIQUETA = { pendiente: "Pendiente", creado: "Creado", descartado: "Descartado" } as const;

function nombreDe(a: AltaDeLaBandeja): string {
  return a.cuestionario ? `${a.cuestionario.first_name} ${a.cuestionario.last_name}` : (a.para ?? "Sin nombre");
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

function Invitar({ grupos }: { grupos: Grupo[] }) {
  const router = useRouter();
  const [para, setPara] = React.useState("");
  const [grupoId, setGrupoId] = React.useState("");
  const [enlace, setEnlace] = React.useState<string | null>(null);
  const [pendiente, startTransition] = React.useTransition();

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
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-base font-semibold text-foreground">Invitar</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground">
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
            className="h-11 min-w-48 rounded-lg border border-input bg-background px-3 text-base text-foreground md:text-sm"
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
      </div>
      {enlace ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-2.5 text-sm">{enlace}</code>
          <BotonesDelEnlace enlace={enlace} />
        </div>
      ) : null}
    </section>
  );
}

function FilaDeAlta({ alta, grupo, onAbrir }: { alta: AltaDeLaBandeja; grupo: string | null; onAbrir: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onAbrir}
        className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-2 text-left active:bg-muted"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-foreground">{nombreDe(alta)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {[fechaCorta(alta.enviadaEn), grupo].filter(Boolean).join(" · ")}
          </span>
        </span>
        {alta.estado !== "pendiente" ? (
          <span className="text-xs text-muted-foreground">{ESTADO_ETIQUETA[alta.estado]}</span>
        ) : null}
      </button>
    </li>
  );
}

export function BandejaDeAltas({
  altas,
  invitaciones,
  grupos,
  baseDelEnlace,
}: {
  altas: AltaDeLaBandeja[];
  invitaciones: InvitacionDeLaBandeja[];
  grupos: Grupo[];
  baseDelEnlace: string;
}) {
  const [abierta, setAbierta] = React.useState<string | null>(null);
  const [exportando, startTransition] = React.useTransition();
  const nombreDelGrupo = new Map(grupos.map((g) => [g.id, g.nombre]));
  const pendientes = altas.filter((a) => a.estado === "pendiente");
  const resueltas = altas.filter((a) => a.estado !== "pendiente");
  const abiertas = invitaciones.filter((i) => !i.usada && !i.conAlta && !i.caducada);
  const alta = altas.find((a) => a.id === abierta) ?? null;

  const exportar = () =>
    startTransition(async () => {
      const r = await exportarAltasCsvAction();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `altas-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Altas</h1>
        <Button variant="outline" className="min-h-11" disabled={exportando || altas.length === 0} onClick={exportar}>
          <Download aria-hidden="true" />
          Exportar CSV
        </Button>
      </div>

      <Invitar grupos={grupos} />

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-foreground">Pendientes · {pendientes.length}</h2>
        {pendientes.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {pendientes.map((a) => (
              <FilaDeAlta
                key={a.id}
                alta={a}
                grupo={a.grupoId ? (nombreDelGrupo.get(a.grupoId) ?? null) : null}
                onAbrir={() => setAbierta(a.id)}
              />
            ))}
          </ul>
        ) : null}
      </section>

      {abiertas.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-foreground">Enlaces sin usar · {abiertas.length}</h2>
          <ul className="flex flex-col gap-2">
            {abiertas.map((i) => (
              <li
                key={i.id}
                className="flex min-h-14 flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{i.para ?? i.codigo}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[
                      i.grupoId ? nombreDelGrupo.get(i.grupoId) : null,
                      `caduca ${fechaCorta(i.caducaEn)}`,
                    ]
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

      {resueltas.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-foreground">Resueltas · {resueltas.length}</h2>
          <ul className="flex flex-col gap-2">
            {resueltas.map((a) => (
              <FilaDeAlta
                key={a.id}
                alta={a}
                grupo={a.grupoId ? (nombreDelGrupo.get(a.grupoId) ?? null) : null}
                onAbrir={() => setAbierta(a.id)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <Sheet open={alta != null} onOpenChange={(o) => (o ? null : setAbierta(null))}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {alta ? (
            <>
              <SheetHeader>
                <SheetTitle>{nombreDe(alta)}</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6">
                <FichaDelAlta key={alta.id} alta={alta} onCerrada={() => setAbierta(null)} />
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
