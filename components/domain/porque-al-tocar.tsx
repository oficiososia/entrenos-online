"use client";

/**
 * porque-al-tocar.tsx — EL PORQUÉ, AL TOCAR (2-nov-2026, validador: «el iPad
 * no tiene hover»). Las vistas previas enseñan marcas cortas (contadores, la
 * zona y la etapa de una lesión…) y la frase entera que las explica no puede
 * vivir solo en un `title`, que en el iPad no se ve, ni como párrafo fijo
 * («pantallas muy IA»). Tocar las marcas abre o cierra la frase debajo;
 * cerrada, sigue ahí para el lector de pantalla. Controlable (`abierto` /
 * `onAbierto`) para quien enseña más cosas enteras al abrirla (las opciones
 * de `fila-por-lesion.tsx`). La usan `fila-por-lesion.tsx` y `aplicar-dialogo.tsx`.
 */

import * as React from "react";

import { cn } from "@/lib/utils";

export function PorqueAlTocar({
  marcas,
  porque,
  abierto: abiertoFuera,
  onAbierto,
  className,
  ...resto
}: {
  /** Lo que se ve siempre: las marcas cortas. */
  marcas: React.ReactNode;
  /** La frase entera. */
  porque: string;
  abierto?: boolean;
  onAbierto?: (abierto: boolean) => void;
  className?: string;
} & Record<`data-${string}`, unknown>) {
  const [abiertoDentro, setAbiertoDentro] = React.useState(false);
  const abierto = abiertoFuera ?? abiertoDentro;
  const cambiar = () => {
    setAbiertoDentro(!abierto);
    onAbierto?.(!abierto);
  };
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <button
        type="button"
        {...resto}
        aria-expanded={abierto}
        onClick={cambiar}
        className="flex min-h-8 min-w-0 flex-wrap items-center gap-1.5 rounded-md text-left pointer-coarse:min-h-11"
      >
        {marcas}
      </button>
      {abierto ? (
        <p data-porque className="text-xs text-muted-foreground">
          {porque}
        </p>
      ) : (
        <span data-porque className="sr-only">
          {porque}
        </span>
      )}
    </div>
  );
}
