import * as React from "react";

import { cn } from "@/lib/utils";
import {
  durezaEnEscalaDelCoach,
  formatearDureza,
  type PosicionEnLaEscalera,
} from "@/lib/periodization/trayectoria-escalera";

/**
 * escalera-de-celda.tsx — DÓNDE ESTÁ este entreno dentro de su escalera.
 *
 * El motor elegía el peldaño de cada semana por dureza medida y no lo enseñaba
 * en ningún sitio: hasta hoy la única huella de `variation_index` en la pantalla
 * del plan era el título de respaldo del sheet ("variación 3"), que decía el
 * índice sin decir de cuántos ni con qué dureza. Esto lo sustituye: el peldaño,
 * el total, la dureza, y los HERMANOS — porque lo que el coach quiere ver es en
 * qué se diferencian.
 *
 * Sin `"use client"`: es pintura pura, sin estado ni eventos. Se monta dentro
 * del sheet (que sí es cliente) y también podría montarse en un Server
 * Component sin cambiar nada.
 */

/** Barra de dureza: la misma dosis en formas distintas cuesta distinto. */
function BarraDeDureza({ hardness }: { hardness: number | null }) {
  const v = durezaEnEscalaDelCoach(hardness);
  const pct = v == null ? 0 : ((v - 1) / 9) * 100;
  return (
    <span
      className="inline-block h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-muted"
      aria-hidden="true"
    >
      <span
        className="block h-full rounded-full bg-primary/70"
        style={{ width: `${Math.max(v == null ? 0 : 4, pct)}%` }}
      />
    </span>
  );
}

/**
 * Frase del caso PLANO. Nunca alarmista, y nunca la misma para los dos casos:
 * Z1/Z2 no llevan escalera POR DISEÑO (son rodajes: se definen por función, no
 * por objetivo) y decirles "te falta" sería mentir; de Z3 para arriba sí es un
 * hueco de la biblioteca, y el coach necesita verlo dicho con calma.
 */
function frasePlana(estado: PosicionEnLaEscalera["estado"], total: number): string {
  const cabeza = total === 1 ? "1 peldaño" : `${total} peldaños`;
  if (estado === "plana_por_diseno") {
    return `${cabeza} — esta celda no lleva escalera por diseño: Z1 y Z2 son rodajes, se definen por función y la dosis la pone la semana.`;
  }
  return `${cabeza} — esta celda no tiene escalera todavía.`;
}

export function EscaleraDeLaCelda({
  posicion,
  className,
}: {
  posicion: PosicionEnLaEscalera;
  className?: string;
}) {
  const { peldano, total, hardness, estado, esCopiaPropia, peldanos } = posicion;
  const hayEscalera = estado === "escalera";

  return (
    <section
      className={cn("flex flex-col gap-2", className)}
      data-testid="escalera-de-celda"
      data-estado={estado}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Escalera de la celda
        </h3>
        {hayEscalera && peldano != null ? (
          <span
            className="font-mono text-sm tabular-nums text-foreground"
            data-testid="escalera-posicion"
          >
            Peldaño {peldano} de {total} · dureza {formatearDureza(hardness)}
          </span>
        ) : null}
      </div>

      {hayEscalera && peldano == null ? (
        <p className="text-xs text-muted-foreground">
          Este entreno no está entre los {total} peldaños de la celda — lo has
          traído de fuera o ya no vive en ella.
        </p>
      ) : null}

      {esCopiaPropia ? (
        <p className="text-xs text-muted-foreground">
          Estás viendo tu copia propia; el peldaño señalado es del que deriva.
        </p>
      ) : null}

      {!hayEscalera ? (
        <p className="text-xs text-muted-foreground" data-testid="escalera-plana">
          {frasePlana(estado, total)}
        </p>
      ) : null}

      {peldanos.length > 0 ? (
        <ol className="flex flex-col gap-px overflow-hidden rounded-md border border-border">
          {peldanos.map((p, i) => {
            const actual = peldano === i + 1;
            return (
              <li
                key={p.workoutId}
                aria-current={actual ? "step" : undefined}
                data-actual={actual ? "true" : undefined}
                className={cn(
                  "flex items-center gap-2 px-2 py-1.5 text-xs",
                  actual ? "bg-accent" : "bg-card",
                )}
              >
                <span
                  className={cn(
                    "w-6 shrink-0 font-mono tabular-nums",
                    actual
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {i + 1}
                </span>
                <BarraDeDureza hardness={p.hardness} />
                <span className="w-8 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                  {formatearDureza(p.hardness)}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate font-mono",
                    actual ? "text-foreground" : "text-muted-foreground",
                  )}
                  title={p.description}
                >
                  {p.description || "—"}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
