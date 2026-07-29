import * as React from "react";

import { cn } from "@/lib/utils";

export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

interface ZoneBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  code: ZoneCode;
  size?: "sm" | "md";
}

const ZONE_BG: Record<ZoneCode, string> = {
  Z1: "bg-zone-z1",
  Z2: "bg-zone-z2",
  Z3: "bg-zone-z3",
  Z4: "bg-zone-z4",
  Z5: "bg-zone-z5",
  Z6: "bg-zone-z6",
  Z7: "bg-zone-z7",
  Z8: "bg-zone-z8",
};

/**
 * Tinta POR ZONA, no por tramo (fix WCAG, auditoría de diseño).
 *
 * La regla vieja ("Z6-Z8 saturado → texto blanco") suspendía en dos de las
 * tres: sobre Z6 (#FB923C, naranja claro) el blanco da 2.26:1 y sobre Z7
 * (#F87171, rojo claro) 2.77:1 — muy por debajo del 4.5:1 de WCAG AA para
 * texto pequeño, y estos badges son de 10-12px. Ni Z6 ni Z7 cambian de color
 * entre temas (globals.css), así que su tinta oscura vale para los dos.
 *
 * Z8 sí cambia: #E11D48 en claro (blanco ≈ 5.0:1, pasa) y #F43F5E en oscuro
 * (blanco ≈ 3.3:1, suspende; slate-900 ≈ 5.1:1, pasa) — de ahí la variante.
 */
const ZONE_TEXT: Record<ZoneCode, string> = {
  Z1: "text-slate-900",
  Z2: "text-slate-900",
  Z3: "text-slate-900",
  Z4: "text-slate-900",
  Z5: "text-slate-900",
  Z6: "text-slate-900",
  Z7: "text-slate-900",
  Z8: "text-white dark:text-slate-900",
};

export function ZoneBadge({
  code,
  size = "md",
  className,
  ...props
}: ZoneBadgeProps) {
  const isSm = size === "sm";
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-md font-mono font-semibold tabular-nums",
        ZONE_BG[code],
        ZONE_TEXT[code],
        isSm ? "h-5 w-7 text-[10px]" : "h-6 w-8 text-xs",
        className,
      )}
      aria-label={`Zona ${code}`}
      {...props}
    >
      {code}
    </span>
  );
}
