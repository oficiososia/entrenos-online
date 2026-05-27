import * as React from "react";
import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface UsageKpiCardProps {
  label: string;
  value: string;
  hint?: string | null;
  icon?: LucideIcon;
  /** Tono visual del valor: `neutral` (default), `positive` (verde), `negative` (rojo). */
  tone?: "neutral" | "positive" | "negative";
  /** Detalle secundario opcional debajo del valor (p.ej. "44.7%"). */
  trailing?: string | null;
}

const TONE_CLASSES: Record<NonNullable<UsageKpiCardProps["tone"]>, string> = {
  neutral: "text-foreground",
  positive: "text-emerald-600 dark:text-emerald-400",
  negative: "text-rose-600 dark:text-rose-400",
};

export function UsageKpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "neutral",
  trailing,
}: UsageKpiCardProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {label}
          </span>
          {Icon ? (
            <Icon
              className="size-4 text-muted-foreground"
              aria-hidden
            />
          ) : null}
        </div>
        <div
          className={cn(
            "font-mono text-3xl font-semibold tabular-nums leading-none",
            TONE_CLASSES[tone],
          )}
        >
          {value}
        </div>
        {trailing ? (
          <div
            className={cn(
              "font-mono text-sm tabular-nums",
              TONE_CLASSES[tone],
            )}
          >
            {trailing}
          </div>
        ) : null}
        {hint ? (
          <p className="text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
