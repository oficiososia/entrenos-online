"use client";

/**
 * selector-de-mesociclo.tsx — el selector de arriba de «Semana tipo» y
 * «Técnica de natación» del grupo (decisión del entrenador, 18-oct-2026):
 * «Temporada» (la base) + un chip por mesociclo del plan del grupo, con su
 * nombre y sus fechas cortas, y un punto en los que tienen versión propia.
 * Una sola fila de chips de 44 px que se desplaza en horizontal si no cabe:
 * no alarga la tarjeta. El modelo, en `lib/grupos/por-mesociclo.ts`.
 *
 * Lo montan `components/grupos/semana-tipo-card.tsx` y
 * `components/grupos/tecnica-del-grupo-card.tsx`.
 */

import { cn } from "@/lib/utils";
import { etiquetaDelMesociclo, type MesocicloDelGrupo } from "@/lib/grupos/por-mesociclo";

/** «temporada» o el id del mesociclo elegido. */
export type Seleccion = "temporada" | string;

const CHIP =
  "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring";
const ACTIVO = "border-foreground/30 bg-foreground text-background";
const INACTIVO = "border-border bg-background text-muted-foreground hover:text-foreground";

export function SelectorDeMesociclo({
  mesos,
  valor,
  onCambiar,
  propio,
  etiqueta,
}: {
  mesos: readonly MesocicloDelGrupo[];
  valor: Seleccion;
  onCambiar: (s: Seleccion) => void;
  /** ¿Este mesociclo tiene versión propia? (la marca del chip) */
  propio: (m: MesocicloDelGrupo) => boolean;
  /** Nombre accesible del grupo de chips. */
  etiqueta: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      <button
        type="button"
        aria-pressed={valor === "temporada"}
        onClick={() => onCambiar("temporada")}
        className={cn(CHIP, valor === "temporada" ? ACTIVO : INACTIVO)}
      >
        Temporada
      </button>
      {mesos.map((m) => {
        const { nombre, fechas } = etiquetaDelMesociclo(m);
        const activo = valor === m.id;
        const suyo = propio(m);
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={activo}
            aria-label={`${nombre}, ${fechas}${suyo ? ", propia" : ""}`}
            onClick={() => onCambiar(m.id)}
            className={cn(CHIP, activo ? ACTIVO : INACTIVO)}
          >
            {suyo ? <span aria-hidden="true" data-propia="" className="size-2 rounded-full bg-amber-500" /> : null}
            <span className="max-w-32 truncate">{nombre}</span>
            <span className={cn("text-xs", activo ? "text-background/70" : "text-muted-foreground")}>{fechas}</span>
          </button>
        );
      })}
    </div>
  );
}
