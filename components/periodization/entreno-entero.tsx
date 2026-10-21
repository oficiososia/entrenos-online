"use client";

/**
 * entreno-entero.tsx — EL ENTRENO ENTERO de una sugerencia, antes de ponerlo:
 * calentamiento, principal, vuelta a la calma y totales.
 *
 * No compone nada: las piezas las resuelve `componerSesionParaCopiar`
 * (copiar-sesion-actions.ts) — la MISMA composición que se copia a
 * TrainingPeaks y llega al atleta, con el override del bloque, el escalado del
 * calentamiento y el contexto de ejecución. Se pide al desplegar (solo lee).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { componerSesionParaCopiar } from "@/app/(app)/periodization/copiar-sesion-actions";
import type { SesionCompletaParaCopiar } from "@/lib/publish/componer-sesion-core";
import type { TrainingPeaksDual } from "@/lib/workouts/trainingpeaks-format";
import {
  formatDuration,
  formatVolume,
  MEDIDA_MINIMA_CREIBLE_M,
  MEDIDA_MINIMA_CREIBLE_S,
} from "@/lib/format";

interface EntrenoEnteroProps {
  /** Entreno del catálogo; `null` = lo que se copia no es de catálogo (fuerza, sesión, libre). */
  workoutId: number | null;
  /** La notación del principal. */
  descripcion: string;
  duracionS: number | null;
  volumenM: number | null;
  tss: number | null;
  /** La duración pedida (s) con la que se pondría: el resto en Z1-Z2 entra en las piezas. */
  duracionPedidaS?: number | null;
}

function textoDePieza(p: TrainingPeaksDual | null): string {
  if (!p) return "";
  return (p.laps.trim() || p.description.trim()).trim();
}

function Parte({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{titulo}</span>
      <div className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground">{children}</div>
    </div>
  );
}

export function EntrenoEntero({ workoutId, descripcion, duracionS, volumenM, tss, duracionPedidaS = null }: EntrenoEnteroProps) {
  const [estado, setEstado] = React.useState<
    { tipo: "cargando" } | { tipo: "ok"; sesion: SesionCompletaParaCopiar } | { tipo: "error"; error: string } | null
  >(workoutId != null ? { tipo: "cargando" } : null);

  React.useEffect(() => {
    if (workoutId == null) return;
    let vivo = true;
    componerSesionParaCopiar({ workout_id: workoutId, duracion_pedida_s: duracionPedidaS })
      .then((r) => {
        if (!vivo) return;
        setEstado(r.ok ? { tipo: "ok", sesion: r.data } : { tipo: "error", error: r.error });
      })
      .catch(() => {
        if (vivo) setEstado({ tipo: "error", error: "No he podido componer el entreno." });
      });
    return () => {
      vivo = false;
    };
  }, [workoutId, duracionPedidaS]);

  // Solo medidas creíbles (`MEDIDA_MINIMA_CREIBLE_*`): un «1 m» de catálogo
  // sin rellenar no es un total.
  const totales = [
    duracionS != null && duracionS >= MEDIDA_MINIMA_CREIBLE_S ? formatDuration(duracionS) : null,
    volumenM != null && volumenM >= MEDIDA_MINIMA_CREIBLE_M ? formatVolume(volumenM) : null,
    tss ? `TSS ≈ ${Math.round(tss)}` : null,
  ].filter(Boolean);

  const sesion = estado?.tipo === "ok" ? estado.sesion : null;
  const cal = textoDePieza(sesion?.calentamiento ?? null);
  const vuelta = textoDePieza(sesion?.vueltaALaCalma ?? null);
  const sinPieza = (origen: string | undefined, que: string) =>
    origen === "whole_workout"
      ? `Sin ${que} aparte`
      : `Sin ${que} definido`;

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-2.5">
      {workoutId == null ? (
        <Parte titulo="Lo que se copia">{descripcion || "—"}</Parte>
      ) : (
        <>
          <Parte titulo="Calentamiento">
            {estado?.tipo === "cargando" ? (
              <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Cargando" />
            ) : estado?.tipo === "error" ? (
              <span className="font-sans text-muted-foreground">{estado.error}</span>
            ) : cal ? (
              cal
            ) : (
              <span className="font-sans text-muted-foreground">{sinPieza(sesion?.origenCalentamiento, "calentamiento")}</span>
            )}
          </Parte>
          <Parte titulo="Principal">
            {descripcion || "—"}
            {/* El contexto («subiendo puerto») solo si su notación no lo dice ya. */}
            {sesion?.contexto && !descripcion.toLowerCase().includes(sesion.contexto.toLowerCase()) ? (
              <span className="block font-sans text-muted-foreground">{sesion.contexto}</span>
            ) : null}
          </Parte>
          <Parte titulo="Vuelta a la calma">
            {estado?.tipo === "cargando" ? (
              <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Cargando" />
            ) : vuelta ? (
              vuelta
            ) : estado?.tipo === "ok" ? (
              <span className="font-sans text-muted-foreground">{sinPieza(sesion?.origenVueltaALaCalma, "vuelta a la calma")}</span>
            ) : null}
          </Parte>
        </>
      )}
      {totales.length > 0 ? (
        <p className="border-t border-border pt-1.5 font-mono text-xs tabular-nums text-muted-foreground">
          Principal: {totales.join(" · ")}
        </p>
      ) : null}
    </div>
  );
}
