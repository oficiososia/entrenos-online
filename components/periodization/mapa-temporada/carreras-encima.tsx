"use client";

/**
 * carreras-encima.tsx — Las CARRERAS encima del mapa de temporada: las del
 * grupo (para todos) y las de cada subgrupo (con quién va), por prioridad.
 * Tocar una abre su detalle aquí mismo —fechas, quién va y quién no,
 * afinamiento y transición, y cómo llega a ella el atleta con el que se está
 * viendo la forma— y enlaza al calendario de carreras para cambiarla.
 * Las carreras se leen del ÚNICO resolvedor (lib/carreras/), no se editan aquí.
 */

import Link from "next/link";
import { ExternalLink, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import { textoDeDias } from "@/lib/carreras/ventana-de-carrera";
import type { CarreraDelMapa } from "@/lib/grupos/mapa-del-grupo";
import type { CarreraEnMapa } from "@/lib/periodization/mapa-temporada/tipos";

const COLOR_PRIORIDAD = {
  A: "bg-destructive/15 text-destructive",
  B: "bg-amber-500/15 text-amber-800 dark:text-amber-200",
  C: "bg-muted text-muted-foreground",
} as const;

export function CarrerasEncima({
  carreras,
  inicio,
  fin,
  abierta,
  onAbrir,
  enMapa,
  verComoNombre,
}: {
  carreras: CarreraDelMapa[];
  inicio: string;
  fin: string;
  abierta: string | null;
  onAbrir: (clave: string | null) => void;
  enMapa: CarreraEnMapa[];
  verComoNombre: string | null;
}) {
  const detalle = carreras.find((c) => c.clave === abierta) ?? null;
  const delMotor = detalle ? (enMapa.find((c) => c.carrera.id === detalle.clave) ?? null) : null;
  return (
    <section aria-label="Carreras" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-sm font-semibold">Carreras</h2>
        <span className="text-xs text-muted-foreground">
          del grupo y de sus subgrupos, por prioridad · se cambian en{" "}
          <Link href="/carreras" className="touch-target underline underline-offset-4">
            Carreras
          </Link>
        </span>
      </div>
      {carreras.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ni el grupo ni sus atletas tienen carreras desde el inicio del mapa.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {carreras.map((c) => {
            const fuera = c.fecha < inicio || c.fecha > fin;
            return (
              <li key={c.clave}>
                <button
                  type="button"
                  onClick={() => onAbrir(abierta === c.clave ? null : c.clave)}
                  aria-pressed={abierta === c.clave}
                  className={cn(
                    "touch-target flex min-h-11 max-w-[22rem] items-center gap-2 rounded-lg border px-2.5 py-1 text-left text-xs",
                    c.delGrupo ? "border-border" : "border-dashed border-primary/60",
                    abierta === c.clave && "ring-2 ring-primary/50",
                    fuera && "opacity-60",
                  )}
                >
                  <span className={cn("rounded px-1.5 py-0.5 font-bold", COLOR_PRIORIDAD[c.prioridad])}>{c.prioridad}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{c.nombre}</span>
                    <span className="text-muted-foreground">
                      {formatShortDate(c.fecha)} ·{" "}
                      {c.delGrupo
                        ? c.noVan.length > 0
                          ? `grupo, menos ${c.noVan.length}`
                          : "todo el grupo"
                        : `van ${c.van.map((v) => v.nombre.split(" ")[0]).join(", ")}`}
                      {fuera ? " · fuera del mapa" : ""}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {detalle ? (
        <div className="flex flex-col gap-2 rounded-md border border-primary/40 bg-background p-3 text-sm">
          <div className="flex flex-wrap items-start gap-2">
            <div className="mr-auto min-w-0">
              <p className="font-medium">
                <span className={cn("mr-1.5 rounded px-1.5 py-0.5 text-xs font-bold", COLOR_PRIORIDAD[detalle.prioridad])}>
                  {detalle.prioridad}
                </span>
                {detalle.nombre}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatShortDate(detalle.fecha)}
                {detalle.distancia ? ` · ${detalle.distancia}` : ""}
                {detalle.deporte ? ` · ${detalle.deporte}` : ""} ·{" "}
                {detalle.delGrupo ? "carrera del grupo" : "carrera de un subgrupo"}
              </p>
            </div>
            <Button variant="outline" render={<Link href="/carreras" />}>
              <ExternalLink aria-hidden="true" />
              Abrir en Carreras
            </Button>
            <Button variant="ghost" size="icon" aria-label="Cerrar el detalle" onClick={() => onAbrir(null)}>
              <X aria-hidden="true" />
            </Button>
          </div>
          <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
            <div>
              <dt className="inline font-medium">Van: </dt>
              <dd className="inline">
                {detalle.van.length > 0
                  ? detalle.van.map((v) => `${v.nombre}${v.prioridad !== detalle.prioridad ? ` (${v.prioridad})` : ""}`).join(", ")
                  : "nadie del grupo"}
              </dd>
            </div>
            <div>
              <dt className="inline font-medium">No van: </dt>
              <dd className="inline">{detalle.noVan.length > 0 ? detalle.noVan.join(", ") : "—"}</dd>
            </div>
            {detalle.afinamiento ? (
              <div>
                <dt className="inline font-medium">Afinamiento: </dt>
                <dd className="inline">{textoDeDias(detalle.afinamiento)}</dd>
              </div>
            ) : null}
            {detalle.transicion ? (
              <div>
                <dt className="inline font-medium">Transición: </dt>
                <dd className="inline">{textoDeDias(detalle.transicion)}</dd>
              </div>
            ) : null}
          </dl>
          {verComoNombre ? (
            <p className="text-xs">
              {delMotor == null
                ? `${verComoNombre} no tiene esta carrera entre las suyas.`
                : !delMotor.dentro_del_mapa
                  ? "Fuera del mapa: no se calcula cómo llega."
                  : delMotor.tsb_dia == null
                    ? `Sin CTL de partida de ${verComoNombre}: no se sabe con qué frescura llega.`
                    : `${verComoNombre} llegaría con CTL ${formatNumber(delMotor.ctl_dia ?? 0, 0)} y frescura (TSB) ${formatNumber(delMotor.tsb_dia, 0)}${
                        delMotor.rango_tsb ? ` — para una ${detalle.prioridad} se busca entre ${delMotor.rango_tsb.min} y ${delMotor.rango_tsb.max}` : ""
                      }.`}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
