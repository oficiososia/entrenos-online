"use client";

/**
 * El aviso tras guardar (o adoptar) un umbral. Lo llaman la fila de umbrales
 * (`athlete-thresholds-card.tsx`) y la propuesta del atleta integrada en ella
 * (`athlete-threshold-proposals-card.tsx`); vive aparte para que ninguno de
 * los dos importe al otro.
 */

import { toast } from "sonner";

import {
  mensajeUmbralGuardado,
  type TssRecalculo,
} from "@/lib/athletes/threshold-sync";

/**
 * Cuenta lo que de verdad pasó con el TSS (`mensajeUmbralGuardado`). Antes
 * decía «Zonas y TSS al día» siempre, y el TSS no se recalculaba hasta pulsar
 * «Recalcular TSS».
 */
export function avisarUmbralGuardado(tss: TssRecalculo | undefined): void {
  if (!tss) {
    toast.success("Umbral guardado. Zonas al día.");
    return;
  }
  const { tono, texto } = mensajeUmbralGuardado(tss);
  if (tono === "ok") toast.success(texto);
  else toast.warning(texto);
}
