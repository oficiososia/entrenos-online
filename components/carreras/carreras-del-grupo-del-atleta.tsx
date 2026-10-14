"use client";

/**
 * carreras-del-grupo-del-atleta.tsx — En la ficha de un atleta, las carreras
 * de SU GRUPO, cada una cambiable a un toque: ¿va o no va? y su prioridad
 * PARA ÉL (la suya manda sobre la del grupo). Y apuntarle a otra carrera del
 * calendario. Sustituye al interruptor de todo-o-nada «No heredar las
 * carreras del grupo» (decisión del entrenador, 14-oct-2026: «pues se pueden
 * cambiar»). La regla vive en lib/carreras/ (carreras-del-atleta.ts, la misma
 * de `carrerasEfectivas`); las escrituras, en las acciones del calendario.
 *
 * iPad grande sin hover: botones de 44 px con el dedo, nada plegado.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { OptionButton } from "@/components/athletes/athlete-fields";
import { cn } from "@/lib/utils";
import { dominioDe, textoDeFechas } from "@/lib/carreras/carrera";
import type { CarreraDelGrupoParaElAtleta, Prioridad } from "@/lib/carreras/carreras-del-atleta";
import {
  apuntarAction,
  cambiarPrioridadAction,
  darDeBajaAction,
  quitarParticipacionAction,
} from "@/app/(app)/carreras/actions";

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
  editable,
}: {
  athleteId: string;
  nombreAtleta: string;
  grupoNombre: string;
  carreras: CarreraDelGrupoParaElAtleta[];
  /** carreraId → lugar/fin/enlace. */
  info: Record<string, InfoParaFicha>;
  /** false sin la migración de carreras (se enseñan, no se cambian). */
  editable: boolean;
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

  return (
    <section aria-label={`Carreras del grupo ${grupoNombre}`} className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        Del grupo {grupoNombre}. Cámbialas una a una: si {nombreAtleta} va y con qué prioridad para él. Los días de
        afinamiento y transición, en{" "}
        <Link href="/carreras" className="underline underline-offset-2">
          Carreras
        </Link>
        .
      </p>
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {carreras.map((c) => {
          const i = c.carreraId ? info[c.carreraId] : undefined;
          const ocupado = pendiente && enCurso === c.grupoParticipacionId;
          const puede = editable && c.carreraId != null && !pendiente;
          const va = c.estado !== "no_va";
          return (
            <li
              key={c.grupoParticipacionId}
              data-carrera-del-grupo={c.carreraId ?? c.grupoParticipacionId}
              className={cn("flex flex-col gap-2 px-3 py-2.5", !va && "bg-muted/40")}
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className={cn("text-sm font-medium", va ? "text-foreground" : "text-muted-foreground line-through")}>
                  {c.nombre}
                </span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {textoDeFechas(c.fecha, i?.fecha_fin ?? null)}
                </span>
                {i?.lugar ? <span className="text-xs text-muted-foreground">· {i.lugar}</span> : null}
                {i?.enlace ? (
                  <a
                    href={i.enlace}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-2 pointer-coarse:min-h-11"
                  >
                    <ExternalLink className="size-3" aria-hidden="true" />
                    {dominioDe(i.enlace)}
                  </a>
                ) : null}
                {ocupado ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <div role="radiogroup" aria-label={`¿Va ${nombreAtleta} a ${c.nombre}?`} className="flex items-center gap-1">
                  <OptionButton
                    selected={va}
                    disabled={!puede || va}
                    onClick={() =>
                      c.suParticipacionId &&
                      hacer(c.grupoParticipacionId, () => quitarParticipacionAction(c.suParticipacionId!), `${nombreAtleta} vuelve a ir a ${c.nombre}`)
                    }
                  >
                    Va
                  </OptionButton>
                  <OptionButton
                    selected={!va}
                    disabled={!puede || !va || c.conPlan}
                    onClick={() =>
                      hacer(c.grupoParticipacionId, () => darDeBajaAction(c.carreraId!, athleteId), `${nombreAtleta} no va a ${c.nombre}`)
                    }
                  >
                    No va
                  </OptionButton>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span id={`prio-${c.grupoParticipacionId}`} className="text-xs text-muted-foreground">
                    Prioridad para él
                  </span>
                  <div role="radiogroup" aria-labelledby={`prio-${c.grupoParticipacionId}`} className="flex items-center gap-1">
                    {PRIORIDADES.map((p) => (
                      <OptionButton
                        key={p}
                        selected={c.prioridad === p}
                        disabled={!puede || !va || c.prioridad === p}
                        className="min-w-9 justify-center font-mono pointer-coarse:min-w-11"
                        onClick={() =>
                          hacer(
                            c.grupoParticipacionId,
                            () =>
                              c.estado === "va_con_la_suya" && c.suParticipacionId
                                ? cambiarPrioridadAction(c.suParticipacionId, p)
                                : apuntarAction(c.carreraId!, [{ athleteId }], p).then((r) => r as Resultado),
                            `${c.nombre}: prioridad ${p} para ${nombreAtleta}`,
                          )
                        }
                      >
                        {p}
                      </OptionButton>
                    ))}
                  </div>
                </div>

                <span className="text-[11px] text-muted-foreground">
                  {c.estado === "va_con_el_grupo"
                    ? `Como el grupo (${c.prioridadDelGrupo})`
                    : c.estado === "no_va"
                      ? "Baja: solo tú la quitas (él no puede desde su app)"
                      : c.conPlan
                        ? `Es la carrera de un plan suyo · el grupo la tiene en ${c.prioridadDelGrupo}`
                        : `Solo para él · el grupo la tiene en ${c.prioridadDelGrupo}`}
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
                    className="rounded-md px-2 text-xs text-muted-foreground underline underline-offset-2 pointer-coarse:min-h-11 hover:text-foreground disabled:opacity-40"
                  >
                    Volver a lo del grupo
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {!editable ? (
        <p className="text-[11px] text-muted-foreground">
          Se podrán cambiar una a una cuando se active el calendario de carreras (falta aplicar su migración).
        </p>
      ) : null}
    </section>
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
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2">
      <label htmlFor={id} className="text-xs font-medium text-foreground">
        Apuntarle a una de tu calendario
      </label>
      <select
        id={id}
        value={carreraId}
        onChange={(e) => setCarreraId(e.target.value)}
        disabled={pendiente}
        className="h-8 min-w-0 max-w-full flex-1 rounded-md border border-border bg-background px-2 text-sm pointer-coarse:h-11"
      >
        <option value="">Elige carrera…</option>
        {carreras.map((c) => (
          <option key={c.id} value={c.id}>
            {c.fecha} · {c.nombre}
          </option>
        ))}
      </select>
      <div role="radiogroup" aria-label="Prioridad" className="flex items-center gap-1">
        {PRIORIDADES.map((p) => (
          <OptionButton
            key={p}
            selected={prioridad === p}
            disabled={pendiente}
            className="min-w-9 justify-center font-mono pointer-coarse:min-w-11"
            onClick={() => setPrioridad(p)}
          >
            {p}
          </OptionButton>
        ))}
      </div>
      <Button size="sm" onClick={apuntar} disabled={pendiente || !carreraId} className="pointer-coarse:min-h-11">
        {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
        Apuntar
      </Button>
    </div>
  );
}
