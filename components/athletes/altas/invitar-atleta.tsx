"use client";

/**
 * «Invitar», en la cabecera de `/athletes`: crea el enlace del cuestionario de
 * alta (`/alta/<código>` en la app del atleta), de tres tipos:
 *   · Una persona: un uso, grupo opcional.
 *   · Grupo: lo usan muchos; cada envío es su alta y al crearla entra en el
 *     grupo. Caduca pronto (7 días por defecto), con tope opcional, y se revoca
 *     o se amplía en un toque; se ve cuántos lo han usado.
 *   · Completar: para una ficha que ya existe (p. ej. importada de
 *     TrainingPeaks); lo enviado se vuelca en ESA ficha sin pisar.
 * Debajo, los enlaces que siguen valiendo. Mientras falte
 * `RESPONSABLE_DE_LOS_DATOS` (`lib/altas/cuestionario.ts`), el botón está
 * apagado y lo dice: sin responsable no se recogen datos de salud.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, Send, Share2 } from "lucide-react";
import { toast } from "sonner";

import {
  ampliarInvitacionAction,
  crearInvitacionAction,
  revocarInvitacionAction,
} from "@/app/(app)/athletes/altas-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DIAS_POR_DEFECTO, type InvitacionDeLaBandeja, type TipoDeInvitacion } from "@/lib/altas/bandeja-queries";
import { fechaCorta } from "@/lib/altas/campos-del-alta";
import { altaDisponible } from "@/lib/altas/cuestionario";
import { cn } from "@/lib/utils";
import { Selector } from "@/components/ui/selector";

interface Opcion {
  id: string;
  nombre: string;
}

const TIPOS: ReadonlyArray<{ tipo: TipoDeInvitacion; etiqueta: string }> = [
  { tipo: "individual", etiqueta: "Una persona" },
  { tipo: "grupo", etiqueta: "Grupo" },
  { tipo: "completar", etiqueta: "Completar ficha" },
];
const DIAS_DE_GRUPO = [3, 7, 30] as const;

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
      <Button variant="outline" className="min-h-11" onClick={() => copiar(enlace)} data-ayuda="invitar-copiar">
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

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-lg border px-3 text-sm font-medium",
        activo ? "border-transparent bg-primary text-primary-foreground" : "border-input bg-background text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function InvitarAtleta({
  grupos,
  atletas,
  invitaciones,
  baseDelEnlace,
  triggerClassName,
  abierto,
  onAbiertoChange,
}: {
  grupos: Opcion[];
  atletas: Opcion[];
  invitaciones: InvitacionDeLaBandeja[];
  baseDelEnlace: string;
  triggerClassName?: string;
  /** Abierto desde fuera (el menú «…» de Atletas en el móvil); sin esto, se abre con su botón. */
  abierto?: boolean;
  onAbiertoChange?: (abierto: boolean) => void;
}) {
  const router = useRouter();
  const [tipo, setTipo] = React.useState<TipoDeInvitacion>("individual");
  const [para, setPara] = React.useState("");
  const [grupoId, setGrupoId] = React.useState("");
  const [athleteId, setAthleteId] = React.useState("");
  const [dias, setDias] = React.useState<number>(DIAS_POR_DEFECTO.grupo);
  const [tope, setTope] = React.useState("");
  const [enlace, setEnlace] = React.useState<string | null>(null);
  const [pendiente, startTransition] = React.useTransition();
  const nombreDelGrupo = new Map(grupos.map((g) => [g.id, g.nombre]));
  const nombreDelAtleta = new Map(atletas.map((a) => [a.id, a.nombre]));
  // Los de grupo salen aunque estén revocados o caducados (para volver a abrirlos);
  // los de un uso, solo mientras valen y nadie los ha usado.
  const enlaces = invitaciones.filter((i) =>
    i.tipo === "grupo" ? !i.usada : !i.revocada && !i.caducada && !i.usada && !i.conAlta,
  );

  if (!altaDisponible()) {
    return (
      <Button variant="outline" className={triggerClassName} disabled data-ayuda="atletas-invitar">
        <Send aria-hidden="true" />
        Invitar · falta el responsable de los datos
      </Button>
    );
  }

  const puedeCrear = tipo === "individual" || (tipo === "grupo" ? grupoId !== "" : athleteId !== "");

  const crear = () =>
    startTransition(async () => {
      const n = tope.trim() === "" ? null : Number(tope);
      const entrada =
        tipo === "individual"
          ? { tipo, para: para.trim() || null, grupoId: grupoId || null }
          : tipo === "grupo"
            ? { tipo, grupoId, dias, usosMaximos: n != null && Number.isInteger(n) && n > 0 ? n : null }
            : { tipo, athleteId };
      const r = await crearInvitacionAction(entrada);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setEnlace(r.enlace);
      setPara("");
      router.refresh();
    });

  const revocar = (id: string) =>
    startTransition(async () => {
      const r = await revocarInvitacionAction(id);
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });

  const ampliar = (id: string) =>
    startTransition(async () => {
      const r = await ampliarInvitacionAction(id, 30);
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });

  const titulo = (i: InvitacionDeLaBandeja) =>
    i.tipo === "grupo"
      ? (nombreDelGrupo.get(i.grupoId ?? "") ?? "Grupo")
      : i.tipo === "completar"
        ? `Completar · ${nombreDelAtleta.get(i.athleteId ?? "") ?? "ficha"}`
        : (i.para ?? i.codigo);

  return (
    <Dialog
      {...(abierto !== undefined ? { open: abierto } : {})}
      onOpenChange={(o) => {
        if (!o) setEnlace(null);
        onAbiertoChange?.(o);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" className={triggerClassName} data-ayuda="atletas-invitar">
            <Send aria-hidden="true" />
            Invitar
          </Button>
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invitar</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de enlace" data-ayuda="invitar-tipo">
            {TIPOS.map((t) => (
              <Chip
                key={t.tipo}
                activo={tipo === t.tipo}
                onClick={() => {
                  setTipo(t.tipo);
                  setEnlace(null);
                }}
              >
                {t.etiqueta}
              </Chip>
            ))}
          </div>

          {tipo === "individual" ? (
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Para
              <Input
                value={para}
                maxLength={80}
                onChange={(e) => setPara(e.target.value)}
                placeholder="Nombre"
                data-ayuda="invitar-para"
                className="h-11 text-base md:text-sm"
              />
            </label>
          ) : null}

          {tipo !== "completar" ? (
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Grupo
              <Selector value={grupoId} onChange={(e) => setGrupoId(e.target.value)}>
                <option value="">{tipo === "grupo" ? "Elige el grupo" : "Sin grupo"}</option>
                {grupos.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre}
                  </option>
                ))}
              </Selector>
            </label>
          ) : (
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Atleta
              <Selector value={athleteId} onChange={(e) => setAthleteId(e.target.value)}>
                <option value="">Elige el atleta</option>
                {atletas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </Selector>
            </label>
          )}

          {tipo === "grupo" ? (
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                Vale
                <div className="flex gap-2" role="group" aria-label="Días que vale">
                  {DIAS_DE_GRUPO.map((d) => (
                    <Chip key={d} activo={dias === d} onClick={() => setDias(d)}>
                      {d} días
                    </Chip>
                  ))}
                </div>
              </div>
              <label className="flex w-28 flex-col gap-1 text-xs font-medium text-muted-foreground">
                Máximo
                <Input
                  inputMode="numeric"
                  value={tope}
                  onChange={(e) => setTope(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  placeholder="Sin tope"
                  className="h-11 text-base md:text-sm"
                />
              </label>
            </div>
          ) : null}

          <Button className="min-h-11" disabled={pendiente || !puedeCrear} onClick={crear} data-ayuda="invitar-crear">
            {tipo === "grupo" ? "Enlace del grupo" : "Crear enlace"}
          </Button>
          {enlace ? (
            <div className="flex flex-col gap-2">
              <code className="truncate rounded-md bg-muted px-3 py-2.5 text-sm">{enlace}</code>
              <BotonesDelEnlace enlace={enlace} />
            </div>
          ) : null}

          {enlaces.length > 0 ? (
            <section className="flex flex-col gap-2 border-t border-border pt-3">
              <h3 className="text-sm font-semibold text-foreground">Enlaces</h3>
              <ul className="flex flex-col gap-3">
                {enlaces.map((i) => {
                  const vale = !i.revocada && !i.caducada;
                  return (
                    <li key={i.id} className="flex flex-col gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">{titulo(i)}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[
                            i.tipo === "grupo" ? `${i.usos}${i.usosMaximos ? ` de ${i.usosMaximos}` : ""} enviados` : null,
                            i.revocada ? "revocado" : i.caducada ? "caducado" : `caduca ${fechaCorta(i.caducaEn)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {vale ? <BotonesDelEnlace enlace={`${baseDelEnlace}${i.codigo}`} /> : null}
                        {i.tipo === "grupo" && vale ? (
                          <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={() => revocar(i.id)}>
                            Revocar
                          </Button>
                        ) : null}
                        {i.tipo === "grupo" ? (
                          <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={() => ampliar(i.id)}>
                            +30 días
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
