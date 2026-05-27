"use client";

import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { Bike, Footprints, Search, Waves } from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { Button } from "@/components/ui/button";
import { LevelBadge } from "@/components/domain/level-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SuggestedWorkout } from "@/lib/periodization/queries";

interface WorkoutsSidePanelProps {
  workouts: SuggestedWorkout[];
  athleteLevels: Record<string, number>;
  selectedDiscipline: DisciplineCode | "all";
  onSelectDiscipline: (code: DisciplineCode | "all") => void;
}

const DISCIPLINE_TABS: Array<{
  code: DisciplineCode | "all";
  label: string;
  icon: React.ReactNode;
}> = [
  { code: "all", label: "Todas", icon: null },
  {
    code: "natacion",
    label: "Nat",
    icon: <Waves className="size-3" aria-hidden="true" />,
  },
  {
    code: "ciclismo",
    label: "Cic",
    icon: <Bike className="size-3" aria-hidden="true" />,
  },
  {
    code: "carrera",
    label: "Car",
    icon: <Footprints className="size-3" aria-hidden="true" />,
  },
];

function isZoneCode(s: string): s is ZoneCode {
  return ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(s);
}

function isDisciplineCode(s: string): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera";
}

export function WorkoutsSidePanel({
  workouts,
  athleteLevels,
  selectedDiscipline,
  onSelectDiscipline,
}: WorkoutsSidePanelProps) {
  const [q, setQ] = React.useState("");

  const filtered = React.useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return workouts;
    return workouts.filter(
      (w) =>
        w.description.toLowerCase().includes(term) ||
        w.obj_name.toLowerCase().includes(term),
    );
  }, [workouts, q]);

  return (
    <aside className="flex h-full w-full flex-col gap-2 border-l border-border bg-card p-3 lg:max-w-xs">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold text-foreground">
          Workouts disponibles
        </h2>
        <p className="text-[11px] text-muted-foreground">
          Arrastra a un día del timeline para asignar.
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {DISCIPLINE_TABS.map((t) => (
          <Button
            key={t.code}
            type="button"
            variant={selectedDiscipline === t.code ? "default" : "outline"}
            size="sm"
            onClick={() => onSelectDiscipline(t.code)}
            className="h-7 px-2 text-[11px]"
          >
            {t.icon}
            {t.label}
            {t.code !== "all" && athleteLevels[t.code] != null ? (
              <span className="ml-1 font-mono tabular-nums text-[10px] opacity-70">
                N{athleteLevels[t.code]}
              </span>
            ) : null}
          </Button>
        ))}
      </div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar…"
          className="h-8 pl-7 text-xs"
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
            No hay workouts que coincidan.
          </p>
        ) : (
          filtered.map((w) => (
            <DraggableWorkoutItem key={w.id} workout={w} />
          ))
        )}
      </div>
    </aside>
  );
}

/**
 * Visual preview of a workout item (no DnD wiring).
 *
 * Used both as the source list item (wrapped by `DraggableWorkoutItem`) and
 * as the floating ghost rendered inside `<DragOverlay>` at the document body.
 * Keeping the markup identical avoids layout shift between the source row
 * and the overlay clone.
 */
export function WorkoutItemPreview({
  workout,
  isOverlay = false,
  isDragging = false,
}: {
  workout: SuggestedWorkout;
  isOverlay?: boolean;
  isDragging?: boolean;
}) {
  const target = workout.target_volume_meters
    ? formatVolume(workout.target_volume_meters)
    : formatDuration(workout.target_duration_seconds);

  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-md border border-border bg-background p-2 text-[11px] shadow-sm",
        !isOverlay && "cursor-grab hover:bg-muted/40 active:cursor-grabbing",
        isOverlay && "cursor-grabbing shadow-lg ring-2 ring-accent",
        isDragging && !isOverlay && "opacity-30",
      )}
      aria-roledescription={isOverlay ? undefined : "Arrastrable. Suelta sobre un día."}
    >
      <div className="flex flex-wrap items-center gap-1">
        {isDisciplineCode(workout.disc_code) ? (
          <DisciplineBadge
            code={workout.disc_code}
            size="sm"
            showLabel={false}
          />
        ) : null}
        {isZoneCode(workout.zone_code) ? (
          <ZoneBadge code={workout.zone_code} size="sm" />
        ) : null}
        <LevelBadge n={workout.level_n} size="sm" />
        <span className="ml-auto font-mono tabular-nums text-[10px] text-muted-foreground">
          {target}
        </span>
      </div>
      <p className="line-clamp-2 font-mono text-[10px] leading-tight text-foreground">
        {workout.description}
      </p>
      <p className="text-[10px] text-muted-foreground">{workout.obj_name}</p>
    </div>
  );
}

function DraggableWorkoutItem({ workout }: { workout: SuggestedWorkout }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `wk:${workout.id}`,
    data: { workoutId: workout.id, workout },
  });

  // No `transform` style here: the floating ghost is rendered by
  // <DragOverlay> at body root (see periodization-timeline). Applying
  // a transform on the source would (a) get clipped by the side panel's
  // overflow-y-auto scroll container and (b) create a stacking context
  // that sits under the sticky header/sidebar.
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-dragging={isDragging || undefined}
    >
      <WorkoutItemPreview workout={workout} isDragging={isDragging} />
    </div>
  );
}
