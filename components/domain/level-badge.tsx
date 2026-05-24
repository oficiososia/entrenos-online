import * as React from "react";

import { cn } from "@/lib/utils";

interface LevelBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  n: number; // 1..10
  size?: "sm" | "md";
}

// Gradiente N1 (claro) → N10 (oscuro). Texto se invierte según luminosidad.
const LEVEL_STYLE: Record<number, string> = {
  1: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  2: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-100",
  3: "bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-slate-50",
  4: "bg-slate-400 text-slate-50 dark:bg-slate-500 dark:text-slate-50",
  5: "bg-slate-500 text-slate-50 dark:bg-slate-400 dark:text-slate-900",
  6: "bg-slate-600 text-slate-50 dark:bg-slate-300 dark:text-slate-900",
  7: "bg-slate-700 text-slate-50 dark:bg-slate-200 dark:text-slate-900",
  8: "bg-slate-800 text-slate-50 dark:bg-slate-100 dark:text-slate-900",
  9: "bg-slate-900 text-slate-50 dark:bg-slate-50 dark:text-slate-900",
  10: "bg-black text-white dark:bg-white dark:text-black",
};

export function LevelBadge({
  n,
  size = "md",
  className,
  ...props
}: LevelBadgeProps) {
  const clamped = Math.max(1, Math.min(10, Math.round(n)));
  const isSm = size === "sm";

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full font-mono font-semibold tabular-nums",
        LEVEL_STYLE[clamped],
        isSm ? "h-5 px-2 text-[10px]" : "h-6 px-2.5 text-xs",
        className,
      )}
      aria-label={`Nivel ${clamped}`}
      {...props}
    >
      N{clamped}
    </span>
  );
}
