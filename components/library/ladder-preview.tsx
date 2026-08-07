/**
 * La progresión de una celda del catálogo, legible SIN abrir la celda.
 *
 * Se separa de `catalog-sheet.tsx` (2.400+ líneas) para poder verificarla
 * sola: la rejilla completa arrastra router y server actions, y este trozo
 * es justo lo que el coach mira de un vistazo.
 *
 * Tres modos, porque "ver la progresión" significa cosas distintas según lo
 * que estés haciendo (petición del coach: "veo el entreno pero no veo la
 * progresión para llegar"):
 *
 *   off      → nada (rejilla densa, como antes)
 *   compact  → LA PERILLA: la escalera entera resumida en una frase, con el
 *              eje (→ rampa / ⟳ rotación). Sin semántica cae al ARCO de
 *              siempre: `8x500Z4 r=1' → 4000Z4`
 *   full     → EL BOCETO B: esqueleto (gris, lo que no cambia) + perilla
 *              (negrita, lo que gira) y debajo la escalera, un peldaño por
 *              fila, con su barrita de medida y el texto repartido en
 *              negrita/gris:
 *                1  ▬▭▭▭▭  8x3'Z4 r=2'Z1
 *                2  ▬▬▭▭▭  8x3'Z4 r=1'50"Z1
 *
 * Lo que separa esto de una decoración: **la barrita no siempre mide dureza**.
 * En las celdas donde la medida corre al revés (bici Z8 mantenimiento) o es
 * ciega al eje que progresa (los 73 `creciente`), pasa a medir volumen o se
 * apaga, y lo dice con una línea de leyenda. La decisión vive en
 * `lib/library/ladder-bars.ts`; aquí solo se pinta.
 */
import * as React from "react";

import { cn } from "@/lib/utils";
import { ladderArcLine, type LadderSummary } from "@/lib/library/ladder-summary";
import type { LadderBarRow, LadderBars } from "@/lib/library/ladder-bars";
import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";
import {
  ProgressionHeader,
  ProgressionKnobLine,
} from "@/components/library/progression-semantics-view";

/** Cuánto se enseña de la escalera en cada celda de la rejilla. */
export type LadderViewMode = "off" | "compact" | "full";

export const LADDER_VIEW_LABELS: Record<LadderViewMode, string> = {
  off: "Sin progresiones",
  compact: "Progresión compacta",
  full: "Progresión completa",
};

export interface LadderPreviewProps {
  summary: LadderSummary;
  mode: LadderViewMode;
  /** Textos de los peldaños en orden — el respaldo cuando no hay `bars`. */
  steps: readonly string[];
  /**
   * Las filas ya construidas (`buildLadderBars`), con la barrita y el reparto
   * negrita/gris. Opcional: sin ellas el modo completo pinta la lista numerada
   * de siempre, que es exactamente lo que debe pasar si no hay medida.
   */
  bars?: LadderBars | null;
  /**
   * Semántica ya parseada de la celda. `null` en 140 de las 462 celdas — y ahí
   * NO se pinta ni esqueleto, ni perilla, ni aviso alguno. Cero ruido.
   */
  semantics?: ProgressionSemantics | null;
}

export function LadderPreview({
  summary,
  mode,
  steps,
  bars,
  semantics,
}: LadderPreviewProps) {
  if (mode === "off" || summary.count === 0) return null;

  // `min-w-0` en el contenedor Y en cada span: sin él, un hijo flex se niega
  // a encogerse por debajo de su contenido y `truncate` no recorta nada — el
  // texto se desborda y se pisa con el de la celda de al lado.
  const wrapper = "flex w-full min-w-0 flex-col gap-px overflow-hidden px-0.5";

  if (mode === "compact") {
    // Con semántica, la frase del coach es MEJOR resumen que el arco: dice qué
    // gira, no solo entre qué extremos. Sin ella, el arco de siempre.
    if (semantics?.perilla) {
      return (
        <div data-testid="ladder-preview" className={cn(wrapper, "items-center")}>
          <ProgressionKnobLine semantics={semantics} />
        </div>
      );
    }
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

  // full — el Boceto B. Es lo que responde a "no veo la progresión para
  // llegar": se lee el camino del peldaño 1 al 10 sin abrir la celda, y se ve
  // la FORMA de la escalera sin leer la notación.
  return (
    <div data-testid="ladder-preview" className={cn(wrapper, "items-stretch")}>
      {semantics && <ProgressionHeader semantics={semantics} variant="cell" />}
      {bars ? (
        <>
          {bars.policy.legend && (
            <p
              data-testid="ladder-bars-legend"
              className="min-w-0 truncate text-[11px] leading-tight text-muted-foreground"
              title={bars.policy.reason}
            >
              {bars.policy.legend}
            </p>
          )}
          <div className="mt-0.5 border-t border-border/60">
            {bars.rows.map((row) => (
              <LadderRungRow key={row.idx} row={row} suspect={bars.policy.suspect} />
            ))}
          </div>
        </>
      ) : (
        steps.map((text, i) => (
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
        ))
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Una fila de peldaño                                                         */
/* -------------------------------------------------------------------------- */

/**
 * `idx · barrita · texto · chip`, en rejilla de 4 columnas y no en un flex
 * anidado: cada trozo tiene su celda propia, así el texto puede truncar sin
 * arrastrar al chip y sin que dos elementos acaben con el mismo contenido.
 */
function LadderRungRow({ row, suspect }: { row: LadderBarRow; suspect: boolean }) {
  return (
    <div
      data-testid={`ladder-rung-${row.idx}`}
      className="grid grid-cols-[0.9rem_2.25rem_minmax(0,1fr)_auto] items-center gap-1.5 border-b border-border/40 py-px last:border-b-0"
    >
      <span className="text-right text-[10px] tabular-nums leading-none text-muted-foreground/70">
        {row.idx}
      </span>
      <LadderBar row={row} suspect={suspect} />
      <RungText row={row} />
      {row.repeats ? (
        <span
          data-testid={`ladder-chip-repite-${row.idx}`}
          title="Mismo entreno que el peldaño anterior — la escalera no avanza aquí"
          className="shrink-0 rounded bg-muted px-1 text-[10px] font-semibold leading-none text-muted-foreground"
        >
          = repite
        </span>
      ) : row.dips ? (
        <span
          data-testid={`ladder-chip-baja-${row.idx}`}
          title="Este peldaño mide MENOS dureza que el anterior, y esta celda es una rampa: o el orden está mal, o la medida se queda corta aquí"
          className="shrink-0 rounded bg-amber-100 px-1 text-[10px] font-semibold leading-none text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
        >
          ▾ baja
        </span>
      ) : null}
    </div>
  );
}

/**
 * La barrita. Tres estados, distinguibles por FORMA además de por color (misma
 * regla que `ladder-curve.tsx`, que es la pieza que mejor resuelve esto):
 *
 *   · sólida en `primary`     → medida fiable
 *   · apagada en gris         → la medida existe pero no es de fiar
 *   · pista vacía a trazos    → sin medir; "aún no lo sé" ≠ "está mal"
 */
function LadderBar({ row, suspect }: { row: LadderBarRow; suspect: boolean }) {
  if (row.widthPct == null) {
    return (
      <div
        data-testid={`ladder-bar-${row.idx}`}
        data-measured="false"
        title={row.title}
        className="h-1.5 rounded-full border border-dashed border-muted-foreground/40"
      />
    );
  }
  return (
    <div
      data-testid={`ladder-bar-${row.idx}`}
      data-measured="true"
      data-suspect={suspect ? "true" : "false"}
      title={row.title}
      className="h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn(
          "h-full rounded-full",
          suspect ? "bg-muted-foreground/40" : "bg-primary",
        )}
        // Mínimo visible: una dureza de 0,02 tiene que verse como "casi nada",
        // no como "nada" — que es lo mismo que se le pinta a lo no medido.
        style={{ width: `${Math.max(4, row.widthPct)}%` }}
      />
    </div>
  );
}

/**
 * El texto del peldaño con **lo que cambia en negrita y lo que no en gris**.
 *
 * Cuando el peldaño no comparte NADA con su vecino (`wholeLine`) se pinta en
 * peso normal y de una pieza: una línea entera en negrita no destaca nada, y
 * además dejaría dos elementos con el mismo contenido colgando del mismo nodo.
 */
function RungText({ row }: { row: LadderBarRow }) {
  const { prefix, changed, suffix, repeats, wholeLine } = row.split;
  const base = "min-w-0 truncate font-mono text-[11px] leading-tight";

  if (wholeLine || (!prefix && !suffix)) {
    return (
      <span title={row.text} className={cn(base, "text-foreground/90")}>
        {row.text}
      </span>
    );
  }

  return (
    <span title={row.text} className={cn(base, "text-muted-foreground")}>
      {prefix}
      {changed && (
        <b className={cn("font-bold", repeats ? "text-muted-foreground" : "text-foreground")}>
          {changed}
        </b>
      )}
      {suffix}
    </span>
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
