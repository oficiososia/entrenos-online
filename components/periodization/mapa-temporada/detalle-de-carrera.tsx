"use client";

/**
 * detalle-de-carrera.tsx — El pop-up de una CARRERA en la tabla del mapa de
 * temporada (`tabla-del-mapa.tsx`): fecha, quién va y quién no, afinamiento y
 * transición, y con qué CTL/TSB llega el atleta del «CTL de». Las carreras se
 * leen del ÚNICO resolvedor (lib/carreras/) y se cambian en /carreras.
 */

import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import { textoDeDias } from "@/lib/carreras/ventana-de-carrera";
import { distanceLabel } from "@/lib/periodization/distance-options";
import type { GoalDistance } from "@/lib/periodization/goal-events-queries";
import { etiquetaDeporteEvento } from "@/lib/periodization/vocabulario-modalidad";
import type { CarreraDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import type { CarreraEnMapa } from "@/lib/periodization/mapa-temporada/tipos";

export const COLOR_PRIORIDAD = {
  A: "bg-destructive/15 text-destructive",
  B: "bg-amber-500/15 text-amber-800 dark:text-amber-200",
  C: "bg-muted text-muted-foreground",
} as const;

export function DetalleDeCarrera({
  carrera,
  delMotor,
  verComoNombre,
}: {
  carrera: CarreraDelMapa;
  delMotor: CarreraEnMapa | null;
  verComoNombre: string | null;
}) {
  const c = carrera;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-start gap-2">
        <span className={cn("rounded px-1.5 py-0.5 text-xs font-bold", COLOR_PRIORIDAD[c.prioridad])}>{c.prioridad}</span>
        <div className="min-w-0">
          <p className="font-medium">{c.nombre}</p>
          <p className="text-xs text-muted-foreground">
            {formatShortDate(c.fecha)}
            {c.distancia ? ` · ${distanceLabel(c.distancia as GoalDistance)}` : ""}
            {c.deporte ? ` · ${etiquetaDeporteEvento(c.deporte)}` : ""}
            {c.delGrupo ? "" : " · subgrupo"}
          </p>
        </div>
      </div>
      <dl className="grid gap-y-1 text-xs">
        <div>
          <dt className="inline font-medium">Van: </dt>
          <dd className="inline">
            {c.van.length > 0 ? c.van.map((v) => `${v.nombre}${v.prioridad !== c.prioridad ? ` (${v.prioridad})` : ""}`).join(", ") : "—"}
          </dd>
        </div>
        {c.noVan.length > 0 ? (
          <div>
            <dt className="inline font-medium">No van: </dt>
            <dd className="inline">{c.noVan.join(", ")}</dd>
          </div>
        ) : null}
        {c.afinamiento ? (
          <div>
            <dt className="inline font-medium">Afinamiento: </dt>
            <dd className="inline">{textoDeDias(c.afinamiento)}</dd>
          </div>
        ) : null}
        {c.transicion ? (
          <div>
            <dt className="inline font-medium">Transición: </dt>
            <dd className="inline">{textoDeDias(c.transicion)}</dd>
          </div>
        ) : null}
        {verComoNombre && delMotor?.dentro_del_mapa && delMotor.tsb_dia != null ? (
          <div>
            <dt className="inline font-medium">{verComoNombre}: </dt>
            <dd className="inline">
              CTL {formatNumber(delMotor.ctl_dia ?? 0, 0)} · TSB {formatNumber(delMotor.tsb_dia, 0)}
              {delMotor.rango_tsb ? ` (objetivo ${delMotor.rango_tsb.min} a ${delMotor.rango_tsb.max})` : ""}
            </dd>
          </div>
        ) : null}
      </dl>
      <Button variant="outline" size="sm" className="self-start pointer-coarse:min-h-11" render={<Link href="/competiciones/carreras" />}>
        <ExternalLink aria-hidden="true" />
        Abrir en Carreras
      </Button>
    </div>
  );
}
