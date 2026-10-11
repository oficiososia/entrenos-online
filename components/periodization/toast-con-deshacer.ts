"use client";

/**
 * toast-con-deshacer.ts — el toast de éxito de una pasada automática con su
 * botón «Deshacer» (lib/periodization/lotes-deshacer.ts). Sin `loteId` (no
 * cambió nada, o la migración del deshacer no está aplicada) es un toast de
 * éxito normal: nunca se ofrece un deshacer que no se puede cumplir.
 */

import { toast } from "sonner";

import { deshacerAccionAutomatica } from "@/app/(app)/periodization/deshacer-actions";

export function toastConDeshacer(
  mensaje: string,
  loteId: string | null | undefined,
  alTerminar: () => void,
  tipo: "success" | "info" = "success",
): void {
  if (!loteId) {
    toast[tipo](mensaje);
    return;
  }
  toast[tipo](mensaje, {
    // Tiempo de sobra para leerlo y decidir.
    duration: 20_000,
    action: {
      label: "Deshacer",
      onClick: () => {
        void deshacerAccionAutomatica(loteId)
          .then((r) => {
            if (!r.ok) {
              toast.error(r.error);
              return;
            }
            const { borradas, restauradas, conservadas } = r.data;
            toast.success(
              `Deshecho: ${borradas} entreno${borradas === 1 ? "" : "s"} quitado${borradas === 1 ? "" : "s"}` +
                (restauradas > 0 ? `, ${restauradas} recuperado${restauradas === 1 ? "" : "s"}` : "") +
                "." +
                (conservadas > 0
                  ? ` ${conservadas} se ${conservadas === 1 ? "queda" : "quedan"}: el atleta ya ${conservadas === 1 ? "lo había hecho" : "los había hecho"}.`
                  : ""),
            );
            alTerminar();
          })
          .catch(() => toast.error("No he podido deshacer."));
      },
    },
  });
}
