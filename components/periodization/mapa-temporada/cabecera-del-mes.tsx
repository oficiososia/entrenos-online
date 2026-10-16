"use client";

/**
 * cabecera-del-mes.tsx — La cabecera del MES abierto debajo del mapa de
 * temporada, como la del calendario de TrainingPeaks: «Octubre 2026 · Hoy ·
 * ‹ ›». Solo pinta y avisa; el mes y la semana resaltada los guarda el mapa
 * (`mapa-de-temporada.tsx`). Botones de 44 px en iPad, sin texto de ayuda.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { etiquetaDelMes } from "@/lib/periodization/mapa-temporada/temporada";

export function CabeceraDelMes({
  mes,
  onAnterior,
  onSiguiente,
  onHoy,
}: {
  /** `YYYY-MM`. */
  mes: string;
  onAnterior: () => void;
  onSiguiente: () => void;
  onHoy: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-1 text-base font-semibold tabular-nums" aria-live="polite">
        {etiquetaDelMes(mes)}
      </h2>
      <Button variant="outline" className="pointer-coarse:min-h-11" onClick={onHoy}>
        Hoy
      </Button>
      <div role="group" aria-label="Cambiar de mes" className="flex items-center gap-1">
        <Button variant="outline" size="icon" className="pointer-coarse:size-11" aria-label="Mes anterior" onClick={onAnterior}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button variant="outline" size="icon" className="pointer-coarse:size-11" aria-label="Mes siguiente" onClick={onSiguiente}>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
