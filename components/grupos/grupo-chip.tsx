/**
 * grupo-chip.tsx — La etiqueta de un grupo (punto de color + nombre). Sin
 * estado: vale en servidor y en cliente. La usan la vista de atletas, la
 * ficha del grupo y la del atleta.
 */

import * as React from "react";

import { cn } from "@/lib/utils";
import { CHIP_COLOR, PUNTO_COLOR, colorSeguro } from "@/lib/grupos/colores";

export function PuntoDeGrupo({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-2 shrink-0 rounded-full", PUNTO_COLOR[colorSeguro(color)], className)}
    />
  );
}

export function GrupoChip({
  nombre,
  color,
  className,
}: {
  nombre: string;
  color: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium",
        CHIP_COLOR[colorSeguro(color)],
        className,
      )}
    >
      <PuntoDeGrupo color={color} />
      <span className="truncate">{nombre}</span>
    </span>
  );
}
