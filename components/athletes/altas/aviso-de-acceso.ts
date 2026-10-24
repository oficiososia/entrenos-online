"use client";

/**
 * El aviso tras «Crear atleta» / «Completar ficha», con lo que pasó con el
 * correo de acceso del atleta (`lib/altas/acceso-del-atleta.ts`). Si no se
 * pudo enviar, el aviso lleva «Reintentar» (`reenviarAccesoAction`).
 * Lo usan `ficha-del-alta.tsx` y `completar-la-ficha.tsx`.
 */

import { toast } from "sonner";

import { reenviarAccesoAction } from "@/app/(app)/athletes/altas-actions";
import { textoDelAcceso, type Acceso } from "@/lib/altas/acceso-del-atleta";

export function avisarAlCrear(e: { titulo: string; noGuardado: string[]; acceso: Acceso; athleteId: string }) {
  const acceso = textoDelAcceso(e.acceso);
  const faltan = e.noGuardado.length > 0 ? ` No se guardó: ${e.noGuardado.join(", ")}.` : "";
  const texto = `${e.titulo}.${faltan} ${acceso.texto}`;
  if (!acceso.aviso && !faltan) {
    toast.success(texto, { duration: 8_000 });
    return;
  }
  toast.warning(texto, {
    duration: 15_000,
    ...(acceso.aviso
      ? {
          action: {
            label: "Reintentar",
            onClick: async () => {
              const r = await reenviarAccesoAction(e.athleteId);
              const t = textoDelAcceso(r);
              (t.aviso ? toast.error : toast.success)(t.texto);
            },
          },
        }
      : {}),
  });
}
