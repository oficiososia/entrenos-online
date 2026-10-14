"use client";

/**
 * tipo-de-transicion.tsx — Qué hacen los días de TRANSICIÓN de una carrera
 * (o de un participante): «Solo baja el volumen» o «Baja volumen e
 * intensidad (nada por encima de Z2)». Decisión del dueño (14-oct-2026):
 * «que lo diga el entrenador» — por eso el control se VE siempre, junto a los
 * − / + de los días, aunque esté en el defecto (solo volumen). Dos botones de
 * 44 px con el dedo (iPad, sin hover). Lo usan la tarjeta de carrera y el
 * diálogo de días de un participante. La regla vive en
 * lib/carreras/ventana-de-carrera.ts; el motor la impone en el reparto de días.
 */

import * as React from "react";
import { RotateCcw } from "lucide-react";

import { cn } from "@/lib/utils";
import { TEXTO_TIPO_TRANSICION, TIPOS_DE_TRANSICION, type TipoTransicion } from "@/lib/carreras/ventana-de-carrera";

export function TipoDeTransicion({
  valor,
  fijado,
  textoDefecto,
  disabled,
  onCambiar,
}: {
  /** El que cuenta ahora. */
  valor: TipoTransicion;
  /** ¿Lo fijó el entrenador (aquí)? */
  fijado: boolean;
  /** «Por defecto: solo volumen» / «El de la carrera». */
  textoDefecto: string;
  disabled?: boolean;
  /** null = volver al defecto (o a lo de la carrera). */
  onCambiar: (tipo: TipoTransicion | null) => void;
}) {
  const id = React.useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className="text-xs font-medium text-foreground">
        Esos días de transición
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap items-center gap-1">
        {TIPOS_DE_TRANSICION.map((t) => {
          const activo = valor === t;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={activo}
              disabled={disabled}
              onClick={() => (activo && fijado ? undefined : onCambiar(t))}
              className={cn(
                "touch-target inline-flex min-h-8 items-center rounded-md border px-2.5 text-xs transition-colors pointer-coarse:min-h-11 disabled:opacity-40",
                activo
                  ? fijado
                    ? "border-foreground/40 bg-foreground/10 font-semibold text-foreground"
                    : "border-border bg-muted text-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {TEXTO_TIPO_TRANSICION[t]}
            </button>
          );
        })}
        {fijado ? (
          <button
            type="button"
            onClick={() => onCambiar(null)}
            disabled={disabled}
            className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground underline-offset-2 pointer-coarse:min-h-11 hover:text-foreground hover:underline"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            Quitar
          </button>
        ) : null}
      </div>
      <span className="text-[11px] text-muted-foreground">{fijado ? "Lo has decidido tú" : textoDefecto}</span>
    </div>
  );
}
