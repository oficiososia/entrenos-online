"use client";

/**
 * ciclo-recuperacion-field.tsx — El campo «Ciclo de recuperación» de la
 * cabecera del plan (AthleteContextCard, periodization-foto.tsx), ahora
 * diciendo LA VERDAD.
 *
 * La etiqueta se abreviaba «Ciclo recu», que en mayúsculas se leía «CICLO
 * RECU» — idéntico al código de microciclo `RECU` que el 2026-08-29 pasó a
 * llamarse `RECUPERA`. Son cosas DISTINTAS (esto es la cadencia de descargas
 * del plan, aquello el tipo de UNA semana) y compartían aspecto; se escribe
 * entera.
 *
 * Antes pintaba `athletes.recovery_cycle_weeks ?? override` — un dato que el
 * motor no consultaba (NUCLEO-PERIODIZACION §1.4: «la parte que miente») y
 * además con la precedencia al revés. Ahora pinta el ciclo RESUELTO por la
 * cascada plan → atleta → doctrina (`ciclo-de-recuperacion.ts`) — el valor que
 * `mesocycleWeekPlan` y el troceado usan de verdad — y SIEMPRE con su origen,
 * el mismo criterio que `HorizonteNota` («nunca se enseña el número sin el
 * origen»).
 *
 * Y es además el ESCRITOR del override por plan
 * (`periodizations.recovery_cycle_weeks_override`, hallazgo C-5 del diseño D3:
 * se pintaba y no había forma de rellenarlo): un popover al estilo de
 * `MicrocycleTypeCell` con «Heredar» + 2..8. Guardar NO regenera el plan — la
 * cadencia nueva se aplica en el siguiente «Rellenar/Regenerar foto», y las
 * semanas sin tipo persistido ya se derivan con ella al recargar.
 */

import * as React from "react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import type { CicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { upsertRecoveryCycleOverride } from "@/app/(app)/periodization/[id]/foto-actions";

/** Los valores que admite el override por plan (mismo rango que la ficha). */
const OVERRIDE_OPTIONS = [2, 3, 4, 5, 6, 7, 8] as const;

const ORIGEN_LABEL: Record<CicloDeRecuperacion["origen"], string> = {
  plan: "este plan",
  atleta: "atleta",
  grupo: "grupo",
  excepcion: "excepción del atleta",
};

/** «grupo Élite» cuando manda el grupo; el resto, su etiqueta fija. */
function origenTexto(ciclo: CicloDeRecuperacion): string {
  if (ciclo.origen === "grupo" && ciclo.grupo) return `grupo ${ciclo.grupo}`;
  return ORIGEN_LABEL[ciclo.origen];
}

export function cicloValueLabel(ciclo: CicloDeRecuperacion | null | undefined): string {
  return ciclo ? `${ciclo.semanasDeCarga}+1` : "Por fase";
}

export function cicloOrigenLabel(ciclo: CicloDeRecuperacion | null | undefined): string {
  return ciclo ? origenTexto(ciclo) : "doctrina";
}

export interface CicloRecuperacionFieldProps {
  periodizationId: string;
  /** Ciclo RESUELTO (cascada plan→atleta) que usa el motor; null = por fase. */
  ciclo: CicloDeRecuperacion | null | undefined;
  /** Valor crudo del override del plan (para marcar la opción activa). */
  overrideValue: number | null;
  /** Valor crudo de la ficha del atleta (para describir qué hereda «Heredar»). */
  athleteValue: number | null;
  /**
   * Lo que daría «Heredar» ya resuelto (excepción → grupo → ficha). Si llega,
   * manda sobre `athleteValue` para describir la opción: con grupo, «Heredar»
   * hereda del GRUPO, no de la ficha.
   */
  heredado?: CicloDeRecuperacion | null;
  /** Inyectable en tests; en producción es el server action real. */
  saveAction?: typeof upsertRecoveryCycleOverride;
}

/**
 * Mismo esqueleto visual que `ContextField` (label uppercase + valor mono) para
 * encajar en la rejilla de la tarjeta sin desentonar.
 */
export function CicloRecuperacionField({
  periodizationId,
  ciclo,
  overrideValue,
  athleteValue,
  heredado,
  saveAction = upsertRecoveryCycleOverride,
}: CicloRecuperacionFieldProps) {
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const handlePick = (value: number | null) => {
    setOpen(false);
    if (value === overrideValue) return;
    startTransition(async () => {
      const r = await saveAction({ periodizationId, value });
      if (!r.ok) {
        toast.error(r.error || "Error al guardar el ciclo del plan");
      } else {
        toast.success(
          value == null
            ? "El plan hereda el ciclo del atleta"
            : `Ciclo del plan: ${value}+1`,
        );
      }
    });
  };

  const title = ciclo
    ? `Descarga cada ${ciclo.semanasDeCarga + 1} semanas (${ciclo.semanasDeCarga} de carga + 1 de descarga), fijado por ${origenTexto(ciclo)}. Es la cadencia que usa el motor; un cambio se aplica al siguiente «Rellenar/Regenerar foto».`
    : "Sin ciclo declarado: la cadencia de descargas la decide la fase (base 4+1, específico 3+1, pico 2+1). Puedes fijar uno para este plan.";

  return (
    <div className="flex flex-col">
      <span className="text-xs uppercase tracking-wider text-muted-foreground">
        Ciclo de recuperación
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <button
              type="button"
              disabled={isPending}
              title={title}
              className="touch-target inline-flex items-baseline gap-1 self-start rounded border border-transparent font-mono tabular-nums text-foreground hover:border-border hover:bg-muted/50 disabled:opacity-50"
            >
              <span>{cicloValueLabel(ciclo)}</span>
              <span className="text-[10px] font-sans normal-case text-muted-foreground">
                · {cicloOrigenLabel(ciclo)}
              </span>
            </button>
          }
        />
        <PopoverContent className="w-64 p-1">
          <div className="flex flex-col">
            <p className="px-2 py-1 text-[11px] text-muted-foreground">
              Semanas de carga por descarga, para ESTE plan. Se aplica al
              siguiente «Rellenar/Regenerar foto».
            </p>
            <button
              type="button"
              onClick={() => handlePick(null)}
              className={cn(
                "rounded px-2 py-1 text-left text-xs hover:bg-muted pointer-coarse:min-h-11",
                overrideValue == null && "bg-muted font-medium",
              )}
            >
              Heredar{" "}
              <span className="text-muted-foreground">
                (
                {heredado !== undefined
                  ? heredado
                    ? `${origenTexto(heredado)}: ${heredado.semanasDeCarga}+1`
                    : "sin ciclo: por fase"
                  : athleteValue != null
                    ? `atleta: ${athleteValue}+1`
                    : "sin ciclo: por fase"}
                )
              </span>
            </button>
            {OVERRIDE_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handlePick(n)}
                className={cn(
                  "rounded px-2 py-1 text-left font-mono text-xs tabular-nums hover:bg-muted pointer-coarse:min-h-11",
                  overrideValue === n && "bg-muted font-medium",
                )}
              >
                {n}+1
                <span className="ml-2 font-sans text-muted-foreground">
                  descarga cada {n + 1} sem
                </span>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
