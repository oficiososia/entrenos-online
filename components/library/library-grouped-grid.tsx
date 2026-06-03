"use client";

import * as React from "react";
import { ChevronDown, Inbox } from "lucide-react";

import { cn } from "@/lib/utils";
import { EmptySearch } from "@/components/empty-states/empty-search";
import { EmptyState } from "@/components/empty-states/empty-state";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";

import type {
  GroupBy,
  GroupedWorkoutCard,
  GroupedWorkoutGroup,
  GroupedWorkoutsByDiscipline,
} from "@/lib/library/types";

import { WorkoutCard } from "./workout-card";
import {
  WorkoutDetailSheet,
  type WorkoutDetail,
} from "./workout-detail-sheet";

interface LibraryGroupedGridProps {
  group: GroupBy;
  byDiscipline: GroupedWorkoutsByDiscipline[];
  total: number;
  hasActiveFilters: boolean;
  clearHref: string;
}

const KNOWN_ZONE_CODES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]);
const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
function isZoneCode(value: string): value is ZoneCode {
  return KNOWN_ZONE_CODES.has(value as ZoneCode);
}
function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}

function findWorkout(
  byDiscipline: GroupedWorkoutsByDiscipline[],
  id: number,
): GroupedWorkoutCard | null {
  for (const d of byDiscipline) {
    for (const g of d.groups) {
      for (const w of g.workouts) {
        if (w.id === id) return w;
      }
    }
  }
  return null;
}

function GroupHeader({
  group,
  groupKey,
  label,
  count,
}: {
  group: GroupBy;
  groupKey: string;
  label: string;
  count: number;
}) {
  let leading: React.ReactNode = null;
  if (group === "zone" && isZoneCode(groupKey)) {
    leading = <ZoneBadge code={groupKey} size="md" />;
  } else if (group === "level") {
    // Group keys look like "L05" -> extract level number.
    const m = /^L0*(\d+)$/.exec(groupKey);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n)) leading = <LevelBadge n={n} size="md" />;
    }
  }

  return (
    <div
      className={cn(
        "sticky top-[calc(var(--header-height)+var(--library-filters-height,0px))] z-10",
        "-mx-2 mb-2 flex items-center gap-2 border-b border-border bg-background/95 px-2 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80",
      )}
    >
      {leading}
      <h3 className="text-sm font-semibold text-foreground">{label}</h3>
      <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
        {count.toLocaleString("es-ES")} entrenos
      </span>
    </div>
  );
}

function DisciplineSection({
  group,
  bucket,
  selectedId,
  onOpenCard,
}: {
  group: GroupBy;
  bucket: GroupedWorkoutsByDiscipline;
  selectedId: number | null;
  onOpenCard: (id: number) => void;
}) {
  const [expanded, setExpanded] = React.useState(true);
  const discCode = bucket.discipline.code;
  const hasBadge = isDisciplineCode(discCode);
  const sectionId = `library-disc-${discCode}`;

  return (
    <section
      aria-label={bucket.discipline.name}
      className="flex flex-col gap-3 rounded-lg border border-border bg-card/30"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={sectionId}
        className={cn(
          "flex w-full items-center gap-3 rounded-t-lg px-4 py-3",
          "transition-colors hover:bg-card/70",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        {hasBadge ? (
          <DisciplineBadge code={discCode as DisciplineCode} size="md" />
        ) : (
          <span className="text-sm font-semibold text-foreground">
            {bucket.discipline.name}
          </span>
        )}
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {bucket.total.toLocaleString("es-ES")} entrenos
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "ml-auto size-4 text-muted-foreground transition-transform",
            expanded ? "rotate-0" : "-rotate-90",
          )}
        />
      </button>

      {expanded ? (
        <div id={sectionId} className="flex flex-col gap-6 px-4 pb-4">
          {bucket.groups.map((g) => (
            <DisciplineGroupBlock
              key={g.key}
              group={group}
              entry={g}
              selectedId={selectedId}
              onOpenCard={onOpenCard}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function DisciplineGroupBlock({
  group,
  entry,
  selectedId,
  onOpenCard,
}: {
  group: GroupBy;
  entry: GroupedWorkoutGroup;
  selectedId: number | null;
  onOpenCard: (id: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <GroupHeader
        group={group}
        groupKey={entry.key}
        label={entry.label}
        count={entry.totalInGroup}
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {entry.workouts.map((w) => (
          <WorkoutCard
            key={w.id}
            workout={w}
            onOpen={onOpenCard}
            active={selectedId === w.id}
          />
        ))}
      </div>
      {entry.truncated ? (
        <p className="text-xs text-muted-foreground">
          Mostrando{" "}
          <span className="font-mono tabular-nums">
            {entry.workouts.length}
          </span>{" "}
          de{" "}
          <span className="font-mono tabular-nums">
            {entry.totalInGroup.toLocaleString("es-ES")}
          </span>
          . Afina los filtros para ver el resto.
        </p>
      ) : null}
    </div>
  );
}

export function LibraryGroupedGrid({
  group,
  byDiscipline,
  total,
  hasActiveFilters,
  clearHref,
}: LibraryGroupedGridProps) {
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);

  const selected = React.useMemo<WorkoutDetail | null>(() => {
    if (selectedId == null) return null;
    const w = findWorkout(byDiscipline, selectedId);
    if (!w) return null;
    return {
      id: w.id,
      variation_index: w.variation_index,
      description: w.description,
      block_id: w.block_id,
      target_duration_seconds: w.target_duration_seconds,
      target_volume_meters: w.target_volume_meters,
      notes: w.notes,
      disc_code: w.disc_code,
      zone_code: w.zone_code,
      obj_code: w.obj_code,
      obj_name: w.obj_name,
      level_n: w.level_n,
    };
  }, [byDiscipline, selectedId]);

  const openCard = React.useCallback((id: number) => {
    setSelectedId(id);
    setSheetOpen(true);
  }, []);

  const handleOpenChange = React.useCallback((open: boolean) => {
    setSheetOpen(open);
    if (!open) {
      setSelectedId(null);
    }
  }, []);

  if (total === 0) {
    if (hasActiveFilters) {
      return (
        <EmptySearch
          description="Ningún entrenamiento coincide con los filtros."
          clearHref={clearHref}
        />
      );
    }
    return (
      <EmptyState
        icon={<Inbox className="size-8 text-muted-foreground" aria-hidden="true" />}
        title="No hay entrenamientos en la biblioteca"
        description="Añade tu primer workout para empezar a construir el catálogo."
      />
    );
  }

  return (
    <>
      <div className="flex flex-col gap-6">
        {byDiscipline.map((bucket) => (
          <DisciplineSection
            key={bucket.discipline.code}
            group={group}
            bucket={bucket}
            selectedId={selectedId}
            onOpenCard={openCard}
          />
        ))}
      </div>

      <WorkoutDetailSheet
        workout={selected}
        open={sheetOpen}
        onOpenChange={handleOpenChange}
      />
    </>
  );
}

// Re-export Discipline check helper consumers may need.
export { isDisciplineCode };
