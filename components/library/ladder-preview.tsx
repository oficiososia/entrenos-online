/**
 * La progresión de una celda del catálogo, legible SIN abrir la celda.
 *
 * Se separa de `catalog-sheet.tsx` (1.800+ líneas) para poder verificarla
 * sola: la rejilla completa arrastra router y server actions, y este trozo
 * es justo lo que el coach mira de un vistazo.
 *
 * Muestra el tronco común una vez y debajo solo lo que cambia:
 *
 *     8x3'Z4 r=
 *     2'Z1 · 1'50"Z1 · 1'40"Z1 · … · 30"Z1
 */
import * as React from "react";

import { cn } from "@/lib/utils";
import type { LadderSummary } from "@/lib/library/ladder-summary";

export function LadderPreview({ summary }: { summary: LadderSummary }) {
  if (summary.count === 0) return null;

  return (
    // `min-w-0` en el contenedor Y en cada span: sin él, un hijo flex se niega
    // a encogerse por debajo de su contenido y `truncate` no recorta nada — el
    // texto se desborda y se pisa con el de la celda de al lado.
    <div
      data-testid="ladder-preview"
      className="flex w-full min-w-0 flex-col items-center gap-px overflow-hidden px-0.5"
    >
      {summary.prefix && (
        <span className="w-full min-w-0 truncate text-center font-mono text-[10px] leading-tight text-foreground/70">
          {summary.prefix}
        </span>
      )}
      <span
        className={cn(
          "w-full min-w-0 truncate text-center font-mono text-[10px] leading-tight",
          // Una escalera que no progresa se pinta apagada: no es contenido
          // que el coach deba leer, es una celda pendiente de trabajo.
          summary.isDegenerate ? "text-muted-foreground" : "text-foreground/90",
        )}
      >
        {summary.parts.join(" · ")}
      </span>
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
