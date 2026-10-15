"use client";

/**
 * ver-como.tsx — «CTL de …» sobre la tabla del mapa de temporada: el grupo no
 * tiene CTL propio, así que las filas CTL/TSB se calculan con el CTL de
 * partida, las horas, el ciclo y las carreras de UN atleta del grupo. Cada
 * botón lleva su CTL de hoy.
 */

import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import type { AtletaDelMapa } from "@/lib/periodization/mapa-temporada/fuente";

export function VerComo({
  atletas,
  verComo,
  onCambiar,
}: {
  atletas: AtletaDelMapa[];
  verComo: string | null;
  onCambiar: (id: string | null) => void;
}) {
  if (atletas.length === 0) return null;
  return (
    <div role="radiogroup" aria-label="CTL de" className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="mr-1 font-medium uppercase tracking-wider text-foreground/70">CTL de</span>
      {atletas.map((a) => {
        const activo = a.id === verComo;
        return (
          <button
            key={a.id}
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
            <span className="font-mono tabular-nums text-muted-foreground">{a.ctl != null ? formatNumber(a.ctl, 0) : "—"}</span>
          </button>
        );
      })}
    </div>
  );
}
