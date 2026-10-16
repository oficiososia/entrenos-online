"use client";

/**
 * ver-como.tsx — «CTL de …» sobre la tabla del mapa de temporada: las filas
 * CTL/TSB se calculan con el ancla, lo puesto, las horas, el ciclo y las
 * carreras de UN atleta del grupo (lo mismo que su propio mapa) o con los del
 * GRUPO (la mediana de la forma de sus atletas y sus huecos). Cada botón lleva
 * su CTL de hoy.
 */

import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import type { AtletaDelMapa, DuenoDelMapa } from "@/lib/periodization/mapa-temporada/fuente";

/**
 * La opción «el grupo» de «CTL de»: solo si el dueño trae SU forma (la mediana
 * del grupo, `formaDelGrupo`) y no es ya uno de los atletas de la lista (en el
 * plan de un atleta, el dueño es él).
 */
export function opcionDelGrupo(
  dueno: Pick<DuenoDelMapa, "nombre" | "forma">,
  atletas: ReadonlyArray<Pick<AtletaDelMapa, "nombre">>,
): { nombre: string; ctl: number } | null {
  if (!dueno.forma || atletas.some((a) => a.nombre === dueno.nombre)) return null;
  return { nombre: dueno.nombre, ctl: dueno.forma.ctl };
}

export function VerComo({
  atletas,
  verComo,
  onCambiar,
  grupo = null,
}: {
  atletas: AtletaDelMapa[];
  verComo: string | null;
  onCambiar: (id: string | null) => void;
  /** El grupo con su forma (la mediana de sus atletas): la opción «ver como» el grupo (`verComo = null`). */
  grupo?: { nombre: string; ctl: number } | null;
}) {
  if (atletas.length === 0) return null;
  const opciones = [
    ...(grupo ? [{ id: null as string | null, nombre: grupo.nombre, ctl: grupo.ctl as number | null }] : []),
    ...atletas.map((a) => ({ id: a.id as string | null, nombre: a.nombre, ctl: a.ctl })),
  ];
  return (
    <div role="radiogroup" aria-label="CTL de" className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="mr-1 font-medium uppercase tracking-wider text-foreground/70">CTL de</span>
      {opciones.map((a) => {
        const activo = a.id === verComo;
        return (
          <button
            key={a.id ?? "grupo"}
            type="button"
            role="radio"
            aria-checked={activo}
            onClick={() => onCambiar(a.id)}
            className={cn(
              "touch-target inline-flex min-h-8 items-center gap-1.5 rounded border px-2 pointer-coarse:min-h-11",
              activo ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-muted",
            )}
          >
            <span className="font-medium">{a.nombre}</span>
            {/* El número con su nombre: «CTL 7», no un 7 suelto. */}
            {a.ctl != null ? <span className="font-mono tabular-nums text-muted-foreground">CTL {formatNumber(a.ctl, 0)}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
