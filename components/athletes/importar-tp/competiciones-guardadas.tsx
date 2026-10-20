"use client";

/**
 * LAS COMPETICIONES QUE SE GUARDAN — después de las sesiones: mientras se
 * guardan, cuántas entraron como carreras del atleta y cuántas ya estaban (ese
 * día ya tenía una). Si una llamada falla, dice con quién y ofrece reintentar
 * (no duplica: casan por fecha).
 *
 * Lo pinta `resultado-de-crear.tsx` (en su hueco `ademas`). Presentación pura:
 * el estado lo lleva `importar-tp.tsx` con `guardarCompeticionesEnOrden`
 * (`lib/importacion-tp/competiciones-en-orden.ts`).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { CompeticionesDeAtletaGuardadas, ParadaDeCompeticiones } from "@/lib/importacion-tp/competiciones-en-orden";
import { Cartel } from "./bloques";
import { plural } from "./formato";

export interface EstadoDeCompeticiones {
  fase: "trabajando" | "terminado" | "parado";
  porAtleta: CompeticionesDeAtletaGuardadas[];
  parada: ParadaDeCompeticiones | null;
}

/** Competiciones guardadas como carreras en esta importación. */
export function competicionesGuardadas(e: EstadoDeCompeticiones | null): number {
  return e ? e.porAtleta.reduce((n, a) => n + a.guardadas, 0) : 0;
}

export function CompeticionesGuardadas({
  estado,
  onReintentar,
  reintentando,
}: {
  estado: EstadoDeCompeticiones;
  onReintentar: () => void;
  reintentando: boolean;
}) {
  const yaEstaban = estado.porAtleta.reduce((n, a) => n + a.yaEstaban, 0);
  return (
    <div className="flex flex-col gap-2" data-testid="competiciones-guardadas" data-fase={estado.fase}>
      {estado.fase === "trabajando" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Guardando las competiciones…
        </p>
      ) : null}

      {estado.parada ? (
        <Cartel tono="error" titulo="Las competiciones se han parado a medias" role="alert" testId="error-de-competiciones">
          <p>{estado.parada.mensaje}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-2 min-h-11 px-4 text-sm"
            disabled={reintentando}
            onClick={onReintentar}
          >
            Reintentar
          </Button>
        </Cartel>
      ) : null}

      {estado.fase === "terminado" ? (
        <p className="text-sm" data-testid="total-de-competiciones">
          <strong className="font-medium">
            {plural(competicionesGuardadas(estado), "competición guardada", "competiciones guardadas")} en sus carreras (prioridad C)
          </strong>
          {yaEstaban > 0 ? <span className="text-muted-foreground"> · {plural(yaEstaban, "ya estaba", "ya estaban")}</span> : null}.
        </p>
      ) : null}
    </div>
  );
}
