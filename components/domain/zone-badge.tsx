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

// Z1-Z3: fondo claro -> texto oscuro. Z6-Z8: fondo saturado -> texto blanco.
const ZONE_TEXT: Record<ZoneCode, string> = {
  Z1: "text-slate-900",
  Z2: "text-slate-900",
  Z3: "text-slate-900",
  Z4: "text-slate-900",
  Z5: "text-slate-900",
  Z6: "text-white",
  Z7: "text-white",
  Z8: "text-white",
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
