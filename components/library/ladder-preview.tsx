/**
 * La progresión de una celda del catálogo, legible SIN abrir la celda.
 *
 * Se separa de `catalog-sheet.tsx` (1.800+ líneas) para poder verificarla
 * sola: la rejilla completa arrastra router y server actions, y este trozo
 * es justo lo que el coach mira de un vistazo.
 *
 * Tres modos, porque "ver la progresión" significa cosas distintas según lo
 * que estés haciendo (petición del coach: "veo el entreno pero no veo la
 * progresión para llegar"):
 *
 *   off      → nada (rejilla densa, como antes)
 *   compact  → el ARCO: de dónde parte y a dónde llega
 *              `8x500Z4 r=1' → 4000Z4`
 *   full     → LA ESCALERA ENTERA, un peldaño por línea, numerada
 *              1 8x500Z4 r=1'
 *              2 4x(1000Z4 r=2' +2x500Z4 r=1')R=2'Z1
 *              …
 *              10 4000Z4
 */
import * as React from "react";

import { cn } from "@/lib/utils";
import { ladderArcLine, type LadderSummary } from "@/lib/library/ladder-summary";

/** Cuánto se enseña de la escalera en cada celda de la rejilla. */
export type LadderViewMode = "off" | "compact" | "full";

export const LADDER_VIEW_LABELS: Record<LadderViewMode, string> = {
  off: "Sin progresiones",
  compact: "Progresión compacta",
  full: "Progresión completa",
};

export function LadderPreview({
  summary,
  mode,
  steps,
}: {
  summary: LadderSummary;
  mode: LadderViewMode;
  /** Textos de los peldaños en orden — solo se usan en modo `full`. */
  steps: readonly string[];
}) {
  if (mode === "off" || summary.count === 0) return null;

  // `min-w-0` en el contenedor Y en cada span: sin él, un hijo flex se niega
  // a encogerse por debajo de su contenido y `truncate` no recorta nada — el
  // texto se desborda y se pisa con el de la celda de al lado.
  const wrapper = "flex w-full min-w-0 flex-col gap-px overflow-hidden px-0.5";

  if (mode === "compact") {
    return (
      <div data-testid="ladder-preview" className={cn(wrapper, "items-center")}>
        {summary.prefix && (
          <span className="w-full min-w-0 truncate text-center font-mono text-[10px] leading-tight text-foreground/70">
            {summary.prefix}
          </span>
        )}
        <span
          className={cn(
            "w-full min-w-0 truncate text-center font-mono text-[10px] leading-tight",
            // Una celda que no progresa se pinta apagada: no es contenido que
            // el coach deba leer, es trabajo pendiente.
            summary.isDegenerate ? "text-muted-foreground" : "text-foreground/90",
          )}
        >
          {ladderArcLine(summary)}
        </span>
      </div>
    );
  }

  // full — la escalera entera. Es lo que responde a "no veo la progresión
  // para llegar": se lee el camino del peldaño 1 al 10 sin abrir la celda.
  return (
    <div data-testid="ladder-preview" className={cn(wrapper, "items-stretch")}>
      {steps.map((text, i) => (
        <span
          key={i}
          className={cn(
            "flex min-w-0 items-baseline gap-1 font-mono text-[10px] leading-tight",
            summary.isDegenerate ? "text-muted-foreground" : "text-foreground/90",
          )}
        >
          <span className="w-3 shrink-0 text-right tabular-nums text-muted-foreground/70">
            {i + 1}
          </span>
          <span className="min-w-0 flex-1 truncate">{text}</span>
        </span>
      ))}
    </div>
  );
}

/** Chivato de celda sin progresión real (1 peldaño, o N idénticos). */
export function NoLadderBadge() {
  return (
    <span className="rounded bg-amber-100 px-0.5 py-px text-[10px] font-medium leading-none text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
      sin progresión
    </span>
  );
}
