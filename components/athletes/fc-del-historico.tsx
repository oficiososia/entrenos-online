"use client";

/**
 * La FC del histórico en la fila FC de los umbrales: lo que se propone (campo
 * vacío, con «Usar») y lo que solo se dice (campo lleno que difiere, sin botón
 * que pise). La decisión es de `proponerFc` (`lib/athletes/fc-del-historico.ts`);
 * aquí solo se pinta y se llama a `usarFcDelHistorico`.
 *
 * La pinta `app/(app)/athletes/[id]/fc-del-historico.tsx` dentro de
 * `AthleteThresholdsCard` (hueco `propuestaFc`).
 */

import * as React from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { usarFcDelHistorico } from "@/app/(app)/athletes/[id]/physiology-actions";
import { avisarUmbralGuardado } from "@/components/athletes/umbral-guardado-aviso";
import {
  VigenteDesde,
  useVigenteDesde,
  vigenteDesdeParaGuardar,
} from "@/components/athletes/vigente-desde";
import {
  textoDelRespaldo,
  valoresAUsar,
  type PropuestaFc,
} from "@/lib/athletes/fc-del-historico";

export function FcDelHistorico({
  athleteId,
  propuesta,
}: {
  athleteId: string;
  propuesta: PropuestaFc;
}) {
  const router = useRouter();
  const [usando, setUsando] = React.useState(false);
  const { desde, setDesde } = useVigenteDesde();
  const usar = valoresAUsar(propuesta);
  const respaldo = textoDelRespaldo(propuesta);
  const { maxHr, umbral } = propuesta;

  async function handleUsar() {
    if (usando || !usar) return;
    setUsando(true);
    try {
      const res = await usarFcDelHistorico({
        athleteId,
        ...usar,
        vigenteDesde: vigenteDesdeParaGuardar(desde),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      avisarUmbralGuardado(res.tss, "fc");
      if (!res.historialAnotado) toast.warning("No se ha podido anotar en el historial de la ficha.");
      router.refresh();
    } finally {
      setUsando(false);
    }
  }

  const difieren = [
    maxHr.estado === "difiere" ? { que: "FC máx", lpm: maxHr.lpm, actual: maxHr.actual } : null,
    umbral.estado === "difiere" ? { que: "FC umbral ≈", lpm: umbral.lpm, actual: umbral.actual } : null,
  ].filter((d) => d != null);

  if (!usar && difieren.length === 0) return null;

  return (
    <>
      {usar ? (
        <div
          data-testid="fc-del-historico"
          className="flex min-w-0 flex-wrap items-center gap-x-2 rounded-lg border border-amber-300/60 bg-amber-50/60 py-0.5 pr-0.5 pl-2 dark:border-amber-500/30 dark:bg-amber-500/5"
        >
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm text-foreground">
            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
              Del histórico
            </span>
            {maxHr.estado === "proponer" ? (
              <>
                <span>
                  FC máx <span className="font-mono tabular-nums">{maxHr.lpm}</span>
                </span>
                <span className="text-xs text-muted-foreground">({respaldo})</span>
              </>
            ) : null}
            {umbral.estado === "proponer" ? (
              <>
                {maxHr.estado === "proponer" ? <span aria-hidden="true">·</span> : null}
                <span>
                  FC umbral ≈ <span className="font-mono tabular-nums">{umbral.lpm}</span>
                </span>
                {maxHr.estado !== "proponer" ? (
                  <span className="text-xs text-muted-foreground">
                    (de FC máx {propuesta.maxEstimada}: {respaldo})
                  </span>
                ) : null}
              </>
            ) : null}
          </span>
          <VigenteDesde id="fc-del-historico-desde" value={desde} onChange={setDesde} />
          <Button
            type="button"
            onClick={() => void handleUsar()}
            disabled={usando}
            aria-label="Usar la FC del histórico"
            className="h-11 shrink-0 px-3"
          >
            {usando ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-3.5" aria-hidden="true" />
            )}
            Usar
          </Button>
        </div>
      ) : null}
      {difieren.map((d) => (
        <span
          key={d.que}
          data-testid="fc-del-historico-difiere"
          className="text-xs text-muted-foreground"
        >
          Del histórico: {d.que} <span className="font-mono tabular-nums">{d.lpm}</span> (ahora{" "}
          <span className="font-mono tabular-nums">{d.actual}</span>)
        </span>
      ))}
    </>
  );
}
