import * as React from "react";

import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import type { MesocycleRow } from "@/lib/periodization/queries";

interface WeeklyTotalsProps {
  mesocycles: MesocycleRow[];
}

interface Totals {
  natacion: { duration: number; volume: number; sessions: number };
  ciclismo: { duration: number; volume: number; sessions: number };
  carrera: { duration: number; volume: number; sessions: number };
}

function emptyTotals(): Totals {
  return {
    natacion: { duration: 0, volume: 0, sessions: 0 },
    ciclismo: { duration: 0, volume: 0, sessions: 0 },
    carrera: { duration: 0, volume: 0, sessions: 0 },
  };
}

export function WeeklyTotals({ mesocycles }: WeeklyTotalsProps) {
  // Sum across the whole periodization for the bottom summary.
  const totals = emptyTotals();
  let totalSessions = 0;

  for (const meso of mesocycles) {
    for (const mc of meso.microcycles) {
      for (const a of mc.assignments) {
        const code = a.workout?.block?.disc_code as DisciplineCode | undefined;
        if (!code || !(code in totals)) continue;
        totals[code].sessions += 1;
        totalSessions += 1;
        const d = a.workout?.block?.target_duration_seconds ?? 0;
        const v = a.workout?.block?.target_volume_meters ?? 0;
        totals[code].duration += d ?? 0;
        totals[code].volume += v ?? 0;
      }
    }
  }

  const items: Array<{
    code: DisciplineCode;
    duration: number;
    volume: number;
    sessions: number;
  }> = [
    { code: "natacion", ...totals.natacion },
    { code: "ciclismo", ...totals.ciclismo },
    { code: "carrera", ...totals.carrera },
  ];

  return (
    <div className="rounded-md border border-border bg-card p-3">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Totales del plan
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {items.map((it) => (
          <div
            key={it.code}
            className="flex items-center justify-between rounded border border-border bg-background px-2 py-1.5"
          >
            <DisciplineBadge code={it.code} size="sm" />
            <div className="flex flex-col items-end">
              <span className="font-mono text-xs tabular-nums text-foreground">
                {formatDuration(it.duration)}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {it.volume > 0 ? formatVolume(it.volume) : `${it.sessions} ses`}
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Total{" "}
        <span className="font-mono tabular-nums text-foreground">
          {totalSessions}
        </span>{" "}
        sesiones planificadas.
      </p>
    </div>
  );
}
