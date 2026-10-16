"use client";

/**
 * «desde»: el día desde el que vale lo que guarda el botón de al lado (un
 * umbral, la FC, adoptar la propuesta del atleta, usar la FC del histórico).
 * Por defecto hoy (el del navegador), nunca futuro. Lo de antes de ese día
 * sigue calculándose con el valor anterior (`athlete_physiology_history`,
 * `lib/athletes/umbrales-con-fecha.ts`).
 *
 * Lo usan `athlete-thresholds-card.tsx`, `athlete-threshold-proposals-card.tsx`
 * y `fc-del-historico.tsx`.
 */
import * as React from "react";

import { Input } from "@/components/ui/input";
import { diaLocal } from "@/lib/athletes/umbrales-con-fecha";

/** El día elegido (hoy al empezar) y cómo volver a hoy tras guardar. */
export function useVigenteDesde(): {
  desde: string;
  setDesde: (v: string) => void;
  volverAHoy: () => void;
} {
  const [desde, setDesde] = React.useState(() => diaLocal());
  const volverAHoy = React.useCallback(() => setDesde(diaLocal()), []);
  return { desde, setDesde, volverAHoy };
}

/** Lo que viaja a la action: vacío = hoy. */
export function vigenteDesdeParaGuardar(desde: string): string | null {
  return desde.trim() === "" ? null : desde;
}

export function VigenteDesde({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label htmlFor={id} className="inline-flex shrink-0 items-center gap-1.5">
      <span className="text-xs text-muted-foreground">desde</span>
      <Input
        id={id}
        type="date"
        value={value}
        max={diaLocal()}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Vigente desde"
        data-testid="vigente-desde"
        // El «hoy» del servidor (UTC) y el del navegador pueden no coincidir
        // cerca de medianoche: manda el del navegador.
        suppressHydrationWarning
        className="h-11 w-[9.5rem] tabular-nums"
      />
    </label>
  );
}
