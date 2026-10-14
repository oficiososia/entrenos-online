"use client";

/**
 * dias-de-carrera.tsx — El control de los días de AFINAMIENTO o de TRANSICIÓN
 * de una carrera (o de un participante): − / número / + y «Por defecto»,
 * con el origen siempre a la vista («por defecto (A)», «fijado en la
 * carrera»). Botones de 44 px con el dedo (iPad, sin hover). Lo usan la
 * tarjeta de carrera y el diálogo de días de un participante.
 */

import * as React from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";

import { cn } from "@/lib/utils";

export function DiasDeCarrera({
  etiqueta,
  valor,
  porDefecto,
  fijado,
  max,
  disabled,
  onCambiar,
  textoDefecto,
}: {
  etiqueta: string;
  /** El que cuenta ahora. */
  valor: number;
  /** El que tendría sin fijar. */
  porDefecto: number;
  /** ¿Lo fijó el entrenador (aquí)? */
  fijado: boolean;
  max: number;
  disabled?: boolean;
  /** null = volver al defecto. */
  onCambiar: (dias: number | null) => void;
  /** «por defecto (A, sprint)» / «los de la carrera». */
  textoDefecto: string;
}) {
  const id = React.useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className="text-xs font-medium text-foreground">
        {etiqueta}
      </span>
      <div role="group" aria-labelledby={id} className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onCambiar(Math.max(0, valor - 1))}
          disabled={disabled || valor <= 0}
          aria-label={`${etiqueta}: un día menos`}
          className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors pointer-coarse:size-11 hover:text-foreground disabled:opacity-40"
        >
          <Minus className="size-3.5" aria-hidden="true" />
        </button>
        <span
          className={cn(
            "min-w-14 text-center font-mono text-sm tabular-nums",
            fijado ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
          aria-live="polite"
        >
          {valor} {valor === 1 ? "día" : "días"}
        </span>
        <button
          type="button"
          onClick={() => onCambiar(Math.min(max, valor + 1))}
          disabled={disabled || valor >= max}
          aria-label={`${etiqueta}: un día más`}
          className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors pointer-coarse:size-11 hover:text-foreground disabled:opacity-40"
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </button>
        {fijado ? (
          <button
            type="button"
            onClick={() => onCambiar(null)}
            disabled={disabled}
            className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground underline-offset-2 pointer-coarse:min-h-11 hover:text-foreground hover:underline"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            {porDefecto === valor ? "Quitar" : `Volver a ${porDefecto}`}
          </button>
        ) : null}
      </div>
      <span className="text-[11px] text-muted-foreground">{fijado ? "Lo has fijado tú" : textoDefecto}</span>
    </div>
  );
}
