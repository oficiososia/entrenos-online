import * as React from "react";

import { formatShortDate } from "@/lib/periodization/utils";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";

interface MesocycleBarProps {
  phase: TrainingPhaseRow;
  start: string;
  end: string;
  /** Width percentage relative to its container. */
  widthPct: number;
  /** Horas/semana objetivo (override por mesociclo). Si null, hereda del atleta. */
  weeklyHoursTarget?: number | null;
  /** Horas/semana del atleta (para mostrar herencia). */
  athleteWeeklyHoursTarget?: number | null;
}

export function MesocycleBar({
  phase,
  start,
  end,
  widthPct,
  weeklyHoursTarget,
  athleteWeeklyHoursTarget,
}: MesocycleBarProps) {
  // Valor efectivo: override del mesociclo o herencia del atleta.
  const effectiveHours =
    weeklyHoursTarget != null
      ? weeklyHoursTarget
      : athleteWeeklyHoursTarget ?? null;
  const isInherited =
    weeklyHoursTarget == null && athleteWeeklyHoursTarget != null;

  // TODO: edición inline de weekly_hours_target del mesociclo desde aquí.
  // De momento, sólo lectura — el override se gestiona vía updateMesocycle.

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
      {effectiveHours != null ? (
        <span
          className="hidden font-mono text-[10px] tabular-nums text-muted-foreground sm:inline"
          title={
            isInherited
              ? "Heredado del atleta"
              : "Sobrescrito en el mesociclo"
          }
        >
          {effectiveHours}h{isInherited ? " (herencia)" : ""}
        </span>
      ) : null}
      <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
        {formatShortDate(start)} — {formatShortDate(end)}
      </span>
    </div>
  );
}
