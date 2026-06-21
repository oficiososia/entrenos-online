/**
 * Indicador sutil del estado de parseo de la estructura de un workout.
 *
 * - `parsed`   → no muestra nada (estructura completa, sin ruido).
 * - `manual`   → no muestra nada (estructura editada a mano, igualmente válida).
 * - `partial`  → "Estructura parcial" en ámbar.
 * - `unparsed` → "Estructura pendiente" en gris-muted.
 *
 * Diseño: pequeño, sin alarmar. Es solo informativo para el coach.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import type { StructureStatus } from "@/lib/workouts/structure";

interface StructureStatusBadgeProps {
  status: StructureStatus | null | undefined;
  className?: string;
}

export function StructureStatusBadge({
  status,
  className,
}: StructureStatusBadgeProps) {
  if (!status || status === "parsed" || status === "manual") {
    return null;
  }

  if (status === "partial") {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-full px-1.5 py-0.5",
          "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
          "text-[10px] font-medium leading-none",
          className,
        )}
      >
        Estructura parcial
      </span>
    );
  }

  // unparsed
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-1.5 py-0.5",
        "bg-muted text-muted-foreground",
        "text-[10px] font-medium leading-none",
        className,
      )}
    >
      Estructura pendiente
    </span>
  );
}
