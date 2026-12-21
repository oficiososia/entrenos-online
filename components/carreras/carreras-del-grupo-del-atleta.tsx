"use client";

/**
 * carreras-del-grupo-del-atleta.tsx — En la ficha de un atleta, las carreras
 * de SU GRUPO, cada una cambiable a un toque: ¿va o no va? y SU prioridad
 * (la suya manda sobre la del grupo). Y apuntarle a otra carrera del
 * calendario. Sustituye al interruptor de todo-o-nada «No heredar las
 * carreras del grupo» (decisión del entrenador, 14-oct-2026: «pues se pueden
 * cambiar»). La regla vive en lib/carreras/ (carreras-del-atleta.ts, la misma
 * de `carrerasEfectivas`); las escrituras, en las acciones del calendario.
 *
 * iPad grande sin hover: botones de 44 px con el dedo, nada plegado.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { dominioDe, textoDeFechas } from "@/lib/carreras/carrera";
import type { CarreraDelGrupoParaElAtleta, Prioridad } from "@/lib/carreras/carreras-del-atleta";
import {
  apuntarAction,
  cambiarPrioridadAction,
  darDeBajaAction,
  quitarParticipacionAction,
} from "@/app/(app)/competiciones/carreras/actions";
import { Selector } from "@/components/ui/selector";
import { todayIso } from "@/lib/periodization/utils";
import { BloqueDeFecha, Chip, CuentaAtras, Segmentado, Segmento } from "@/components/carreras/piezas-de-carrera";

type Resultado = { ok: boolean; error?: string };

export interface InfoParaFicha {
  lugar: string | null;
  fecha_fin: string | null;
  enlace: string | null;
}

export interface CarreraParaApuntar {
  id: string;
  nombre: string;
  fecha: string;
}

const PRIORIDADES: readonly Prioridad[] = ["A", "B", "C"];

export function CarrerasDelGrupoDelAtleta({
  athleteId,
  nombreAtleta,
  grupoNombre,
  carreras,
  info,
}: {
  athleteId: string;
  nombreAtleta: string;
  grupoNombre: string;
  carreras: CarreraDelGrupoParaElAtleta[];
  /** carreraId → lugar/fin/enlace. */
  info: Record<string, InfoParaFicha>;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const [enCurso, setEnCurso] = React.useState<string | null>(null);

  function hacer(clave: string, accion: () => Promise<Resultado>, ok: string) {
    setEnCurso(clave);
    startTransition(async () => {
      const r = await accion();
      setEnCurso(null);
      if (!r.ok) {
        toast.error(r.error ?? "No se pudo guardar.");
        return;
      }
      toast.success(ok);
      router.refresh();
    });
  }

  if (carreras.length === 0) return null;
  const hoy = todayIso();

  return (
    <section aria-label={`Carreras del grupo ${grupoNombre}`} className="flex flex-col gap-2">
      <CabeceraDeSeccion titulo={`Del grupo ${grupoNombre}`} cuantas={carreras.length} />
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-[16px] bg-card shadow-tarjeta">
        {carreras.map((c) => {
          const i = info[c.carreraId];
          const ocupado = pendiente && enCurso === c.grupoParticipacionId;
          const puede = !pendiente;
          const va = c.estado !== "no_va";
          const pasada = c.fecha < hoy;
          const distintaDelGrupo = c.estado === "va_con_la_suya";
          return (
            <li
              key={c.grupoParticipacionId}
              data-carrera-del-grupo={c.carreraId}
              className={cn("flex gap-3 px-3 py-3", pasada && "opacity-55", !va && "bg-muted/40")}
            >
              <BloqueDeFecha fecha={c.fecha} apagado={!va || pasada} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={cn("min-w-0 text-sm font-semibold", va ? "text-foreground" : "text-muted-foreground line-through")}>
                    {c.nombre}
                  </span>
                  <CuentaAtras fecha={c.fecha} hoy={hoy} />
                  {ocupado ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {textoDeFechas(c.fecha, i?.fecha_fin ?? null)}
                  </span>
                  {i?.lugar ? <Chip>{i.lugar}</Chip> : null}
                  {i?.enlace ? (
                    <a
                      href={i.enlace}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground pointer-coarse:min-h-11"
                    >
                      <ExternalLink className="size-3" aria-hidden="true" />
                      {dominioDe(i.enlace)}
                    </a>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Segmentado etiqueta={`¿Va ${nombreAtleta} a ${c.nombre}?`}>
                    <Segmento
                      tono="va"
                      elegido={va}
                      disabled={!puede || va}
                      onClick={() =>
                        c.suParticipacionId &&
                        hacer(c.grupoParticipacionId, () => quitarParticipacionAction(c.suParticipacionId!), `${nombreAtleta} vuelve a ir a ${c.nombre}`)
                      }
                    >
                      Va
                    </Segmento>
                    <Segmento
                      tono="no"
                      elegido={!va}
                      disabled={!puede || !va || c.conPlan}
                      onClick={() =>
                        hacer(c.grupoParticipacionId, () => darDeBajaAction(c.carreraId, athleteId), `${nombreAtleta} no va a ${c.nombre}`)
                      }
                    >
                      No va
                    </Segmento>
                  </Segmentado>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span id={`prio-${c.grupoParticipacionId}`} className="text-xs text-muted-foreground">
                      Su prioridad
                    </span>
                    <Segmentado etiquetadoPor={`prio-${c.grupoParticipacionId}`}>
                      {PRIORIDADES.map((p) => (
                        <Segmento
                          key={p}
                          tono={p}
                          elegido={c.prioridad === p}
                          disabled={!puede || !va || c.prioridad === p}
                          className="w-8 px-0 font-mono pointer-coarse:w-11"
                          onClick={() =>
                            hacer(
                              c.grupoParticipacionId,
                              () =>
                                c.estado === "va_con_la_suya" && c.suParticipacionId
                                  ? cambiarPrioridadAction(c.suParticipacionId, p)
                                  : apuntarAction(c.carreraId, [{ athleteId }], p).then((r) => r as Resultado),
                              `${c.nombre}: prioridad ${p} para ${nombreAtleta}`,
                            )
                          }
                        >
                          {p}
                        </Segmento>
                      ))}
                    </Segmentado>
                  </div>

                  {/* Gris si sigue al grupo; resaltado si es distinta de la del grupo. */}
                  <span
                    className={cn(
                      "inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-medium",
                      distintaDelGrupo
                        ? "bg-[var(--tono-atencion-tinte)] text-[var(--tono-atencion)]"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {c.estado === "va_con_el_grupo"
                      ? `Como el grupo (${c.prioridadDelGrupo})`
                      : c.estado === "no_va"
                        ? "Baja"
                        : c.conPlan
                          ? `Carrera de un plan suyo · grupo: ${c.prioridadDelGrupo}`
                          : `Solo para ${nombreAtleta} · grupo: ${c.prioridadDelGrupo}`}
                  </span>
                  {c.estado === "va_con_la_suya" && !c.conPlan && c.suParticipacionId ? (
                    <button
                      type="button"
                      disabled={!puede}
                      onClick={() =>
                        hacer(
                          c.grupoParticipacionId,
                          () => quitarParticipacionAction(c.suParticipacionId!),
                          `${c.nombre}: ${nombreAtleta} vuelve a lo del grupo`,
                        )
                      }
                      className="rounded-md px-1 text-xs text-muted-foreground underline underline-offset-2 pointer-coarse:min-h-11 hover:text-foreground disabled:opacity-40"
                    >
                      Volver a lo del grupo
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** «Del grupo Élite · 3», «Las suyas · 2»: la cabecera de cada lista de carreras. */
export function CabeceraDeSeccion({ titulo, cuantas }: { titulo: string; cuantas: number }) {
  return (
    <h3 className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
      {titulo}
      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
        {cuantas}
      </span>
    </h3>
  );
}

/** Apuntarle a una carrera que ya está en tu calendario (no se duplica la carrera). */
export function ApuntarACarreraDelCalendario({
  athleteId,
  nombreAtleta,
  carreras,
}: {
  athleteId: string;
  nombreAtleta: string;
  carreras: CarreraParaApuntar[];
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const [carreraId, setCarreraId] = React.useState("");
  const [prioridad, setPrioridad] = React.useState<Prioridad>("A");
  const id = React.useId();
  if (carreras.length === 0) return null;

  function apuntar() {
    const c = carreras.find((x) => x.id === carreraId);
    if (!c) return;
    startTransition(async () => {
      const r = await apuntarAction(c.id, [{ athleteId }], prioridad);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`${nombreAtleta} apuntado a ${c.nombre} (${prioridad})`);
      setCarreraId("");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[16px] bg-muted/50 px-3 py-2.5">
      <label htmlFor={id} className="w-full text-xs font-semibold text-foreground sm:w-auto">
        Apuntarle a una de tu calendario
      </label>
      <Selector
        id={id}
        value={carreraId}
        onChange={(e) => setCarreraId(e.target.value)}
        disabled={pendiente}
        envoltorio="min-w-[12rem] max-w-full flex-1"
        className="bg-card dark:bg-input/40"
      >
        <option value="">Elige carrera…</option>
        {carreras.map((c) => (
          <option key={c.id} value={c.id}>
            {c.fecha} · {c.nombre}
          </option>
        ))}
      </Selector>
      <Segmentado etiqueta="Prioridad" className="bg-card dark:bg-muted">
        {PRIORIDADES.map((p) => (
          <Segmento
            key={p}
            tono={p}
            elegido={prioridad === p}
            disabled={pendiente}
            className="w-8 px-0 font-mono pointer-coarse:w-11"
            onClick={() => setPrioridad(p)}
          >
            {p}
          </Segmento>
        ))}
      </Segmentado>
      <Button onClick={apuntar} disabled={pendiente || !carreraId} className="h-[34px] rounded-full px-4 pointer-coarse:min-h-11">
        {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
        Apuntar
      </Button>
    </div>
  );
}
