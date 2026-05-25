"use client";

import * as React from "react";
import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  daysBetween,
  parseDate,
} from "@/lib/periodization/utils";
import type {
  MesocycleRow,
  SuggestedWorkout,
} from "@/lib/periodization/queries";
import { MesocycleBar } from "./mesocycle-bar";
import { MicrocycleGrid } from "./microcycle-grid";
import { WorkoutsSidePanel } from "./workouts-side-panel";
import { WeeklyTotals } from "./weekly-totals";
import { assignWorkout } from "@/app/(app)/periodization/actions";
import type { DisciplineCode } from "@/components/domain/discipline-badge";

interface PeriodizationTimelineProps {
  mesocycles: MesocycleRow[];
  periodizationStart: string;
  periodizationEnd: string;
  athleteLevels: Record<string, number>;
  /** Horas/semana objetivo del atleta (para herencia en mesociclos sin override). */
  athleteWeeklyHoursTarget?: number | null;
  initialWorkouts: SuggestedWorkout[];
  /** Workouts grouped by discipline for client-side filtering, when no level. */
  workoutsByDiscipline: Record<string, SuggestedWorkout[]>;
}

export function PeriodizationTimeline({
  mesocycles,
  periodizationStart,
  periodizationEnd,
  athleteLevels,
  athleteWeeklyHoursTarget,
  initialWorkouts,
  workoutsByDiscipline,
}: PeriodizationTimelineProps) {
  const router = useRouter();
  const [selectedDisc, setSelectedDisc] = React.useState<
    DisciplineCode | "all"
  >("all");

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
    useSensor(KeyboardSensor),
  );

  const totalDays = Math.max(
    1,
    daysBetween(parseDate(periodizationStart), parseDate(periodizationEnd)),
  );

  const visibleWorkouts =
    selectedDisc === "all"
      ? initialWorkouts
      : workoutsByDiscipline[selectedDisc] ?? [];

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;

    const overData = over.data.current as
      | { microcycleId: string; date: string }
      | undefined;
    const activeData = active.data.current as
      | { workoutId: number }
      | undefined;

    if (!overData || !activeData) return;

    const res = await assignWorkout({
      microcycle_id: overData.microcycleId,
      scheduled_date: overData.date,
      workout_id: activeData.workoutId,
    });

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Entrenamiento asignado.");
    router.refresh();
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Gantt-like overview */}
          <div className="rounded-md border border-border bg-card p-3">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Mesociclos
            </p>
            <div className="flex flex-wrap items-stretch gap-1">
              {mesocycles.map((m) => {
                const days = daysBetween(
                  parseDate(m.start_date),
                  parseDate(m.end_date),
                );
                const pct = (days / totalDays) * 100;
                return (
                  <MesocycleBar
                    key={m.id}
                    phase={m.phase}
                    start={m.start_date}
                    end={m.end_date}
                    widthPct={pct}
                    weeklyHoursTarget={m.weekly_hours_target}
                    athleteWeeklyHoursTarget={athleteWeeklyHoursTarget}
                  />
                );
              })}
            </div>
          </div>

          {/* Mesocycles with their microcycles */}
          <div className="flex flex-col gap-4">
            {mesocycles.map((m) => (
              <section
                key={m.id}
                className={cn(
                  "flex flex-col gap-2 rounded-md border border-border bg-card p-3",
                )}
                style={{
                  borderColor: `${m.phase.color_hex}55`,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block size-2 rounded-full"
                      style={{ backgroundColor: m.phase.color_hex }}
                      aria-hidden="true"
                    />
                    <span
                      className="text-sm font-semibold"
                      style={{ color: m.phase.color_hex }}
                    >
                      {m.phase.name}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {m.start_date} → {m.end_date}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {m.microcycles.length} sem
                  </span>
                </div>
                <div className="flex flex-col gap-3">
                  {m.microcycles.map((mc) => (
                    <MicrocycleGrid
                      key={mc.id}
                      microcycle={mc}
                      mesoStart={m.start_date}
                      mesoEnd={m.end_date}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>

          <WeeklyTotals mesocycles={mesocycles} />
        </div>

        {/* Side panel */}
        <div className="sticky top-[var(--header-height,56px)] h-[calc(100svh-var(--header-height,56px)-1rem)] min-h-[400px]">
          <WorkoutsSidePanel
            workouts={visibleWorkouts}
            athleteLevels={athleteLevels}
            selectedDiscipline={selectedDisc}
            onSelectDiscipline={setSelectedDisc}
          />
        </div>
      </div>
    </DndContext>
  );
}
