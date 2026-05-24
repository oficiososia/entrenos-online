"use client";

import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { Plus, Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { dayInitial, parseDate, todayIso } from "@/lib/periodization/utils";
import { AssignmentCard } from "./assignment-card";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { assignWorkout } from "@/app/(app)/periodization/actions";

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

  const [popOpen, setPopOpen] = React.useState(false);
  const [customDesc, setCustomDesc] = React.useState("");
  const [pending, setPending] = React.useState(false);

  async function submitCustom() {
    if (pending) return;
    if (customDesc.trim().length === 0) {
      toast.error("Escribe una descripción.");
      return;
    }
    setPending(true);
    try {
      const res = await assignWorkout({
        microcycle_id: microcycleId,
        scheduled_date: date,
        custom_description: customDesc.trim(),
        workout_id: null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Asignación creada.");
      setCustomDesc("");
      setPopOpen(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      ref={setNodeRef}
      data-day-cell
      className={cn(
        "flex min-h-[88px] flex-col gap-1 rounded-md border border-border bg-card p-1.5 transition-colors",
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
          <AssignmentCard key={a.id} assignment={a} />
        ))}
      </div>
      {withinPeriodization ? (
        <Popover open={popOpen} onOpenChange={setPopOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="mt-auto flex items-center justify-center rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                aria-label="Añadir asignación"
              >
                <Plus className="size-3" aria-hidden="true" />
              </button>
            }
          />
          <PopoverContent className="w-72" align="start">
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-foreground">
                Asignación libre
              </p>
              <Textarea
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder="Descripción del entrenamiento…"
                rows={3}
                className="font-mono text-[12px]"
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPopOpen(false)}
                  disabled={pending}
                >
                  Cancelar
                </Button>
                <Button
                  size="sm"
                  onClick={submitCustom}
                  disabled={pending}
                >
                  {pending ? (
                    <Loader2
                      className="size-3 animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  Añadir
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                También puedes arrastrar un workout desde el panel lateral.
              </p>
            </div>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
