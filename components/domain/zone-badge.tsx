import * as React from "react";

import { cn } from "@/lib/utils";

export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

interface ZoneBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  code: ZoneCode;
  size?: "sm" | "md";
}

/**
 * El CHIP de zona (rediseño iPhone, 20-dic-2026): tinte del relleno al 16 %
 * (24 % en oscuro) con el texto en la TINTA de la zona (`--zone-zN-ink`), que
 * pasa AA sobre ese tinte en los dos temas (tabla de Tokens del canvas). Antes
 * el chip iba relleno pleno con texto oscuro; con los rellenos nuevos (más
 * saturados) el texto oscuro ya no pasaba.
 */
const ZONE_CHIP: Record<ZoneCode, string> = {
  Z1: "bg-zone-z1/16 text-zone-z1-ink dark:bg-zone-z1/24",
  Z2: "bg-zone-z2/16 text-zone-z2-ink dark:bg-zone-z2/24",
  Z3: "bg-zone-z3/16 text-zone-z3-ink dark:bg-zone-z3/24",
  Z4: "bg-zone-z4/16 text-zone-z4-ink dark:bg-zone-z4/24",
  Z5: "bg-zone-z5/16 text-zone-z5-ink dark:bg-zone-z5/24",
  Z6: "bg-zone-z6/16 text-zone-z6-ink dark:bg-zone-z6/24",
  Z7: "bg-zone-z7/16 text-zone-z7-ink dark:bg-zone-z7/24",
  Z8: "bg-zone-z8/16 text-zone-z8-ink dark:bg-zone-z8/24",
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
        "inline-flex items-center justify-center rounded-md font-mono font-bold tabular-nums",
        ZONE_CHIP[code],
        isSm ? "h-5 w-7 text-xs" : "h-6 w-8 text-xs",
        className,
      )}
      aria-label={`Zona ${code}`}
      {...props}
    >
      {code}
    </span>
  );
}
