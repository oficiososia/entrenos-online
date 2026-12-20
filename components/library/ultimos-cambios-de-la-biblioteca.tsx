"use client";

/**
 * «Últimos cambios» de la biblioteca: un botón en la cabecera que abre la
 * lista genérica (`components/ultimos-cambios/`) con el registro de la
 * biblioteca (`app/(app)/library/ultimos-cambios-actions.ts`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { UltimosCambios } from "@/components/ultimos-cambios/ultimos-cambios";
import {
  deshacerCambioDeLaBiblioteca,
  leerUltimosCambiosDeLaBiblioteca,
} from "@/app/(app)/library/ultimos-cambios-actions";

export function UltimosCambiosDeLaBiblioteca() {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  return (
    <>
      <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => setAbierto(true)}>
        Últimos cambios
      </Button>
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent side="right" className="w-full overflow-y-auto p-5 sm:max-w-lg">
          <SheetTitle className="sr-only">Últimos cambios de la biblioteca</SheetTitle>
          {abierto ? (
            <UltimosCambios
              titulo="Biblioteca"
              cargar={leerUltimosCambiosDeLaBiblioteca}
              deshacer={deshacerCambioDeLaBiblioteca}
              onCambio={() => router.refresh()}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
