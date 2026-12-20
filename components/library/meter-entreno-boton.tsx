"use client";

/**
 * «Meter entreno» en la cabecera del mapa de bloques (fase 7): abre la
 * ventana de siempre (`useEscribirEntreno().abrir`), sin coordenada; dónde va
 * se elige o se deduce dentro. Fuera del layout de la biblioteca no hay
 * ventana y el botón no se pinta. Lo monta `app/(app)/library/page.tsx`.
 */

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useEscribirEntreno } from "@/components/library/escribir-entreno-context";

export function MeterEntrenoBoton() {
  const escribir = useEscribirEntreno();
  if (!escribir) return null;
  return (
    <Button type="button" size="sm" className="pointer-coarse:min-h-11" onClick={() => escribir.abrir({})}>
      <Plus className="size-4" aria-hidden />
      Meter entreno
    </Button>
  );
}
