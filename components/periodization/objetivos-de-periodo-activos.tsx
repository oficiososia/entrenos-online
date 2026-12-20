"use client";

/**
 * objetivos-de-periodo-activos.tsx — «Objetivos activos»: la lista de los
 * objetivos por periodo ACEPTADOS de un plan (`period_objectives`), cada uno
 * con su «Quitar».
 *
 * Vivía dentro del panel de Individualización (`coach-dials-panel.tsx`), que
 * se borró en la limpieza del 20-dic-2026 (decisión 19). Los objetivos SE
 * QUEDAN (entran por la decisión 19), así que la lista se sacó tal cual y la
 * pinta la sección «Objetivos de los bloques» de
 * `/athletes/[id]/temporada/reserva`, debajo de los pendientes
 * (`period-objective-pending.tsx`), solo con «Objetivos por periodo»
 * encendida (Ajustes › En reserva).
 */

import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  fetchActivePeriodObjectives,
  removePeriodObjective,
  type PeriodObjectiveListItem,
} from "@/app/(app)/periodization/[id]/period-objective-actions";

const DISCIPLINAS: Record<string, string> = { swim: "Natación", bike: "Ciclismo", run: "Carrera" };

export function ObjetivosDePeriodoActivos({ periodizationId }: { periodizationId: string }) {
  const [objetivos, setObjetivos] = React.useState<PeriodObjectiveListItem[]>([]);
  const cargar = React.useCallback(() => {
    void fetchActivePeriodObjectives(periodizationId).then(setObjetivos);
  }, [periodizationId]);

  React.useEffect(() => {
    cargar();
  }, [cargar]);

  const quitar = React.useCallback(
    (id: string) => {
      void removePeriodObjective({ objectiveId: id, periodizationId }).then((result) => {
        if (result.ok) {
          toast.success("Objetivo quitado.");
          cargar();
        } else {
          toast.error(result.error);
        }
      });
    },
    [periodizationId, cargar],
  );

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-muted-foreground">Objetivos activos</span>
      {objetivos.length === 0 ? (
        <span className="text-xs text-muted-foreground">Sin objetivos activos.</span>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {objetivos.map((o) => (
            <li
              key={o.id}
              className="flex items-start justify-between gap-2 rounded-md border border-border/60 px-2 py-1.5 text-xs"
              title={o.rationale ?? undefined}
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium text-foreground">
                  {DISCIPLINAS[o.discipline] ?? o.discipline} · sem {o.week_from}-{o.week_to}
                </span>
                <span className="truncate text-muted-foreground">{o.free_text}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-5 shrink-0 px-1 text-xs text-muted-foreground pointer-coarse:h-11 pointer-coarse:px-3"
                onClick={() => quitar(o.id)}
              >
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
