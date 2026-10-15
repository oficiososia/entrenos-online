"use client";

/**
 * El aviso tras guardar (o adoptar) un umbral o la FC. Lo llaman la fila de
 * umbrales (`athlete-thresholds-card.tsx`), la propuesta del atleta integrada
 * en ella (`athlete-threshold-proposals-card.tsx`) y la FC del histórico
 * (`fc-del-historico.tsx`); vive aparte para que ninguno importe a otro.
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
export function avisarUmbralGuardado(
  tss: TssRecalculo | undefined,
  que: "umbral" | "fc" = "umbral",
): void {
  if (!tss) {
    toast.success(que === "fc" ? "FC guardada." : "Umbral guardado. Zonas al día.");
    return;
  }
  const { tono, texto } = mensajeUmbralGuardado(tss, que);
  if (tono === "ok") toast.success(texto);
  else toast.warning(texto);
}
