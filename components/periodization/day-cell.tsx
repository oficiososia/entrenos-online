"use client";

import * as React from "react";
import { useDroppable } from "@dnd-kit/core";

import { cn } from "@/lib/utils";
import { dayInitial, parseDate, todayIso } from "@/lib/periodization/utils";
import { AssignmentCard } from "./assignment-card";
import { QuickAddPopover } from "./quick-add-popover";
import type { AssignmentRow } from "@/lib/periodization/queries";

interface DayCellProps {
  microcycleId: string;
  date: string; // YYYY-MM-DD
  assignments: AssignmentRow[];
  withinPeriodization: boolean;
  /** Id de la periodización — acota "Recientes" del quick-add a este plan. */
  periodizationId: string;
  /** Niveles del atleta por disciplina — para el filtro de catálogo del quick-add. */
  athleteLevels: Record<string, number>;
}

export function DayCell({
  microcycleId,
  date,
  assignments,
  withinPeriodization,
  periodizationId,
  athleteLevels,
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

  return (
    <div
      ref={setNodeRef}
      data-day-cell
      className={cn(
        "group/day flex min-h-[88px] flex-col gap-1 rounded-md border border-border bg-card p-1.5 transition-colors",
        !withinPeriodization && "bg-muted/40 opacity-50",
        // El drop-target se marca con --primary (4.9:1 sobre la tarjeta en
        // oscuro), no con --accent: `accent` es la SUPERFICIE de hover, un
        // tono a un paso de la tarjeta, y como borde/aro se quedaba en 1.2:1
        // — el día sobre el que soltabas no se distinguía de los demás.
        isOver && "border-primary bg-primary/10 ring-2 ring-primary/40",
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
        <QuickAddPopover
          microcycleId={microcycleId}
          date={date}
          periodizationId={periodizationId}
          athleteLevels={athleteLevels}
        />
      ) : null}
    </div>
  );
}
