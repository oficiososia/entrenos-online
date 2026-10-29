import * as React from "react";

import { cn } from "@/lib/utils";

export interface UsageKpiCardProps {
  label: string;
  value: string;
  /** Tono del valor: `neutral` (default), `positive` (verde), `negative` (rojo). */
  tone?: "neutral" | "positive" | "negative";
  /** Detalle junto al valor (p.ej. "+44,7%"). */
  trailing?: string | null;
}

const TONE_CLASSES: Record<NonNullable<UsageKpiCardProps["tone"]>, string> = {
  neutral: "text-foreground",
  positive: "text-emerald-600 dark:text-emerald-400",
  negative: "text-rose-600 dark:text-rose-400",
};

/** Una celda de la banda de cifras clave de Consumo IA (la banda lleva el borde). */
export function UsageKpiCard({
  label,
  value,
  tone = "neutral",
  trailing,
}: UsageKpiCardProps) {
  return (
    <div className="flex flex-col gap-1 p-4">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <div className="flex items-baseline gap-2">
        <span
          className={cn(
            "font-mono text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums",
            TONE_CLASSES[tone],
          )}
        >
          {value}
        </span>
        {trailing ? (
          <span className={cn("font-mono text-sm tabular-nums", TONE_CLASSES[tone])}>
            {trailing}
          </span>
        ) : null}
      </div>
    </div>
  );
}
