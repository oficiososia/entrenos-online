"use client";

/**
 * ver-como.tsx — «Ver como …» en el mapa de temporada: el grupo no tiene CTL
 * propio, así que la forma prevista se calcula con el CTL de partida, las
 * horas, el ciclo y las carreras de UN atleta del grupo. Cada botón dice con
 * qué datos cuenta (CTL, horas, nivel) para que nada se lea solo al tocar.
 */

import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import type { AtletaDelMapa } from "@/lib/grupos/mapa-del-grupo-queries";

const ORIGEN: Record<string, string> = { grupo: "del grupo", excepcion: "suyas", atleta: "de su ficha" };

function niveles(n: AtletaDelMapa["niveles"]): string | null {
  const partes = [
    n.natacion != null ? `nat N${n.natacion}` : null,
    n.ciclismo != null ? `bici N${n.ciclismo}` : null,
    n.carrera != null ? `carr N${n.carrera}` : null,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(" · ") : null;
}

export function VerComo({
  atletas,
  verComo,
  onCambiar,
}: {
  atletas: AtletaDelMapa[];
  verComo: string | null;
  onCambiar: (id: string | null) => void;
}) {
  const conCtl = atletas.filter((a) => a.ctl != null).length;
  return (
    <section aria-label="Ver como" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-sm font-semibold">Ver la forma como…</h2>
        <span className="text-xs text-muted-foreground">
          {atletas.length === 0
            ? "el grupo no tiene atletas: se calcula con las horas y el ciclo del grupo, sin forma."
            : conCtl === 0
              ? "nadie del grupo tiene CTL de partida (sin actividades con carga): se ve la carga, no la forma."
              : "el grupo no tiene CTL propio: elige con qué atleta se calcula (su CTL de hoy, sus horas, su ciclo y sus carreras)."}
        </span>
      </div>
      {atletas.length > 0 ? (
        <div role="radiogroup" aria-label="Atleta con el que se calcula" className="flex flex-wrap gap-1.5">
          {atletas.map((a) => {
            const activo = a.id === verComo;
            const nv = niveles(a.niveles);
            return (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={activo}
                onClick={() => onCambiar(a.id)}
                className={cn(
                  "touch-target flex min-h-11 flex-col items-start rounded-lg border px-3 py-1.5 text-left text-sm",
                  activo ? "border-primary bg-primary/10" : "border-border bg-background hover:bg-muted",
                )}
              >
                <span className={cn("font-medium", activo && "text-primary")}>{a.nombre}</span>
                <span className="text-[11px] text-muted-foreground">
                  {a.ctl != null ? `CTL ${formatNumber(a.ctl, 0)}` : "sin CTL"} ·{" "}
                  {a.horas != null ? `${formatNumber(a.horas, 1)} h ${ORIGEN[a.origenHoras ?? ""] ?? ""}`.trim() : "sin horas"}
                  {a.ciclo != null ? ` · ciclo ${a.ciclo}+1` : ""}
                  {nv ? ` · ${nv}` : ""}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
