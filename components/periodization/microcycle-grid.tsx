"use client";

import * as React from "react";

import {
  addDays,
  formatDate,
  formatShortDate,
  parseDate,
} from "@/lib/periodization/utils";
import { DayCell } from "./day-cell";
import type { AssignmentRow, MicrocycleRow } from "@/lib/periodization/queries";

interface MicrocycleGridProps {
  microcycle: MicrocycleRow;
  /** Date range of the mesocycle this microcycle belongs to (clamp visuals). */
  mesoStart: string;
  mesoEnd: string;
}

export function MicrocycleGrid({
  microcycle,
  mesoStart,
  mesoEnd,
}: MicrocycleGridProps) {
  const start = parseDate(microcycle.week_start);
  const days: Array<{ iso: string; assignments: AssignmentRow[]; within: boolean }> =
    [];

  // 7 days, Monday → Sunday
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(start, i);
    const iso = formatDate(d);
    const within = iso >= mesoStart && iso <= mesoEnd;
    const assignments = microcycle.assignments.filter(
      (a) => a.scheduled_date === iso,
    );
    days.push({ iso, assignments, within });
  }

  return (
    <div className="group flex flex-col gap-1">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="font-mono tabular-nums">
          Sem {formatShortDate(microcycle.week_start)}
        </span>
        {microcycle.intensity_target ? (
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider">
            {microcycle.intensity_target}
          </span>
        ) : null}
        <span className="ml-auto font-mono tabular-nums">
          {microcycle.assignments.length} sesiones
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => (
          <DayCell
            key={day.iso}
            microcycleId={microcycle.id}
            date={day.iso}
            assignments={day.assignments}
            withinPeriodization={day.within}
          />
        ))}
      </div>
    </div>
  );
}
