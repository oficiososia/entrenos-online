import * as React from "react";

import { formatShortDate } from "@/lib/periodization/utils";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";

interface MesocycleBarProps {
  phase: TrainingPhaseRow;
  start: string;
  end: string;
  /** Width percentage relative to its container. */
  widthPct: number;
}

export function MesocycleBar({
  phase,
  start,
  end,
  widthPct,
}: MesocycleBarProps) {
  return (
    <div
      className="relative flex items-center gap-2 rounded-md border px-2 py-1 text-xs"
      style={{
        backgroundColor: `${phase.color_hex}1a`,
        borderColor: `${phase.color_hex}55`,
        width: `${Math.max(8, widthPct)}%`,
        minWidth: "fit-content",
      }}
    >
      <span
        className="inline-block size-2 shrink-0 rounded-full"
        style={{ backgroundColor: phase.color_hex }}
        aria-hidden="true"
      />
      <span className="truncate font-medium" style={{ color: phase.color_hex }}>
        {phase.name}
      </span>
      <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
        {formatShortDate(start)} — {formatShortDate(end)}
      </span>
    </div>
  );
}
