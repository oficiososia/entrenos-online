"use client";

/**
 * El veredicto del entrenador sobre el resumen de una temporada: Confirmar ·
 * Corregir (con su texto, obligatorio) · volver a pendiente. Imita los
 * botones de la cola de validación (`components/periodization/
 * validation-queue-panel.tsx`): icono + palabra, spinner en el que está en
 * vuelo, y ≥44 px en el iPad.
 *
 * Lo pinta `tabla-temporadas-pasadas.tsx`; escribe por la acción
 * `ponerVeredictoDeTemporada` (app/(app)/athletes/[id]/temporadas-pasadas-actions.ts).
 */

import * as React from "react";
import { Check, Loader2, Pencil, Undo2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { VeredictoDelEntrenador } from "@/lib/corpus/temporadas-pasadas";
import { ponerVeredictoDeTemporada } from "@/app/(app)/athletes/[id]/temporadas-pasadas-actions";
import { ETIQUETA_VEREDICTO } from "./formato";

type Accion = "confirmar" | "corregir" | "pendiente";

const BOTON = "gap-1 text-xs pointer-coarse:h-11 pointer-coarse:px-3";

export function VeredictoDeTemporada({
  athleteId,
  temporadaId,
  veredicto,
  veredictoTexto,
}: {
  athleteId: string;
  temporadaId: string;
  veredicto: VeredictoDelEntrenador;
  veredictoTexto: string | null;
}) {
  const [enVuelo, setEnVuelo] = React.useState<Accion | null>(null);
  const [corrigiendo, setCorrigiendo] = React.useState(false);
  const [texto, setTexto] = React.useState(veredicto === "corregido" ? (veredictoTexto ?? "") : "");

  async function poner(accion: Accion, conTexto: string | null) {
    setEnVuelo(accion);
    try {
      const r = await ponerVeredictoDeTemporada({ athleteId, temporadaId, accion, texto: conTexto });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setCorrigiendo(false);
    } finally {
      setEnVuelo(null);
    }
  }

  const ocupado = enVuelo !== null;
  const icono = (accion: Accion, Icono: typeof Check) =>
    enVuelo === accion ? (
      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
    ) : (
      <Icono className="size-3" aria-hidden="true" />
    );

  return (
    <div className="flex flex-col gap-2 border-t pt-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold">Tu veredicto</span>
        <span className="text-xs text-muted-foreground">{ETIQUETA_VEREDICTO[veredicto]}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            className={BOTON}
            disabled={ocupado || veredicto === "confirmado"}
            onClick={() => poner("confirmar", null)}
          >
            {icono("confirmar", Check)}
            Confirmar
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={BOTON}
            disabled={ocupado}
            aria-expanded={corrigiendo}
            onClick={() => setCorrigiendo((c) => !c)}
          >
            <Pencil className="size-3" aria-hidden="true" />
            Corregir
          </Button>
          {veredicto !== "pendiente" ? (
            <Button
              variant="outline"
              size="sm"
              className={BOTON}
              disabled={ocupado}
              onClick={() => poner("pendiente", null)}
            >
              {icono("pendiente", Undo2)}
              Pendiente
            </Button>
          ) : null}
        </div>
      </div>

      {veredictoTexto && !corrigiendo ? (
        <p className="whitespace-pre-wrap text-xs leading-snug">{veredictoTexto}</p>
      ) : null}

      {corrigiendo ? (
        <div className="flex flex-col gap-1.5">
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Tu corrección"
            rows={3}
            maxLength={2000}
          />
          <div className="flex justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className={BOTON}
              disabled={ocupado}
              onClick={() => setCorrigiendo(false)}
            >
              <X className="size-3" aria-hidden="true" />
              Cancelar
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className={BOTON}
              disabled={ocupado || texto.trim() === ""}
              onClick={() => poner("corregir", texto)}
            >
              {icono("corregir", Check)}
              Guardar corrección
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
