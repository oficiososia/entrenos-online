"use client";

import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { dayInitial, parseDate, todayIso } from "@/lib/periodization/utils";
import { AssignmentCard } from "./assignment-card";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { useTimeline } from "./timeline-context";

interface DayCellProps {
  microcycleId: string;
  date: string; // YYYY-MM-DD
  assignments: AssignmentRow[];
  withinPeriodization: boolean;
}

export function DayCell({
  microcycleId,
  date,
  assignments,
  withinPeriodization,
}: DayCellProps) {
  const droppableId = `day:${microcycleId}:${date}`;
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId,
    data: { microcycleId, date },
    disabled: !withinPeriodization,
  });

  const isToday = date === todayIso();
  const d = parseDate(date);
  const initial = dayInitial(d);
  const dayNum = d.getUTCDate();
  const { openAddSheet } = useTimeline();

  return (
    <div
      ref={setNodeRef}
      data-day-cell
      className={cn(
        "group/day flex min-h-[88px] flex-col gap-1 rounded-md border border-border bg-card p-1.5 transition-colors",
        !withinPeriodization && "bg-muted/40 opacity-50",
        isOver && "border-accent ring-2 ring-accent/40",
        isToday && "border-foreground/40",
      )}
    >
      <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        <span>{initial}</span>
        <span
          className={cn(
            "font-mono tabular-nums",
            isToday && "text-foreground",
          )}
        >
          {dayNum}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {assignments.map((a) => (
          <AssignmentCard
            key={a.id}
            assignment={a}
            draggable={withinPeriodization}
          />
        ))}
      </div>
      {withinPeriodization ? (
        <button
          type="button"
          onClick={() => openAddSheet(microcycleId, date)}
          className="mt-auto flex items-center justify-center gap-1 rounded border border-dashed border-border bg-transparent py-0.5 text-[10px] text-muted-foreground transition-colors hover:border-accent hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:opacity-0 md:group-hover/day:opacity-100"
          aria-label={`Añadir entrenamiento al ${date}`}
        >
          <Plus className="size-3" aria-hidden="true" />
          <span className="sr-only md:not-sr-only">Añadir</span>
        </button>
      ) : null}
    </div>
  );
}
