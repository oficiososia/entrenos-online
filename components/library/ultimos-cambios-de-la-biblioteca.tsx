"use client";

/**
 * «Últimos cambios» de la biblioteca: la lista genérica
 * (`components/ultimos-cambios/`) con el registro de la biblioteca
 * (`app/(app)/library/ultimos-cambios-actions.ts`).
 *
 * Desde la fase 7 es una pestaña de la biblioteca (`?type=cambios`); la monta
 * `app/(app)/library/page.tsx`. Antes era un botón de la cabecera que abría
 * la lista en una hoja lateral.
 */

import { useRouter } from "next/navigation";

import { UltimosCambios } from "@/components/ultimos-cambios/ultimos-cambios";
import {
  deshacerCambioDeLaBiblioteca,
  leerUltimosCambiosDeLaBiblioteca,
} from "@/app/(app)/library/ultimos-cambios-actions";

export function UltimosCambiosDeLaBiblioteca() {
  const router = useRouter();
  return (
    <div className="max-w-2xl">
      <UltimosCambios
        titulo="Biblioteca"
        cargar={leerUltimosCambiosDeLaBiblioteca}
        deshacer={deshacerCambioDeLaBiblioteca}
        onCambio={() => router.refresh()}
      />
    </div>
  );
}
