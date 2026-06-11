"use client";

import * as React from "react";
import { Clock, Ruler, Shuffle, TrendingUp } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";

export interface WorkoutTagBadge {
  code: string;
  label: string;
  dimension: "fisiologico" | "estructura" | "contexto" | "enfoque";
}

export interface WorkoutCardData {
  id: number;
  variation_index: number;
  description: string;
  block_id: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  notes: string | null;
  disc_code: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
  tags?: WorkoutTagBadge[];
  /** True when the block has progression_rules (auto-progression enabled). */
  has_auto_progression?: boolean;
}

interface WorkoutCardProps {
  workout: WorkoutCardData;
  onOpen: (id: number) => void;
  /** True when this workout is the one currently shown in the detail sheet. */
  active?: boolean;
}

const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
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

function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}
function isZoneCode(value: string): value is ZoneCode {
  return KNOWN_ZONE_CODES.has(value as ZoneCode);
}

/**
 * Maps a discipline code to a Tailwind border colour token defined in
 * `app/globals.css` (`--color-discipline-*`).
 */
function disciplineAccentClass(code: string): string {
  switch (code) {
    case "natacion":
      return "border-l-discipline-natacion";
    case "ciclismo":
      return "border-l-discipline-ciclismo";
    case "carrera":
      return "border-l-discipline-carrera";
    default:
      return "border-l-border";
  }
}

function disciplineHoverRingClass(code: string): string {
  switch (code) {
    case "natacion":
      return "hover:ring-discipline-natacion/40";
    case "ciclismo":
      return "hover:ring-discipline-ciclismo/40";
    case "carrera":
      return "hover:ring-discipline-carrera/40";
    default:
      return "hover:ring-border";
  }
}

function tagBadgeClass(dimension: WorkoutTagBadge["dimension"]): string {
  switch (dimension) {
    case "fisiologico":
      return "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300";
    case "estructura":
      return "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300";
    case "contexto":
      return "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300";
    case "enfoque":
      return "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300";
    default:
      return "bg-muted text-muted-foreground";
  }
}

const MAX_VISIBLE_TAGS = 3;

export function WorkoutCard({ workout, onOpen, active }: WorkoutCardProps) {
  const duration = formatDuration(workout.target_duration_seconds);
  const volume = formatVolume(workout.target_volume_meters);
  const hasVariation = workout.variation_index > 0;
  const hasAutoProgression = workout.has_auto_progression ?? false;

  const handleKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onOpen(workout.id);
      }
    },
    [onOpen, workout.id],
  );

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir detalle del workout ${workout.id}`}
      onClick={() => onOpen(workout.id)}
      onKeyDown={handleKeyDown}
      className={cn(
        "group relative flex h-full cursor-pointer flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-all",
        "border-l-[3px]",
        disciplineAccentClass(workout.disc_code),
        "ring-1 ring-transparent",
        disciplineHoverRingClass(workout.disc_code),
        "hover:-translate-y-0.5 hover:shadow-md",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        active && "ring-2 ring-accent",
      )}
    >
      {/* Top row: chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {isDisciplineCode(workout.disc_code) ? (
          <DisciplineBadge code={workout.disc_code} size="sm" showLabel={false} />
        ) : null}
        {isZoneCode(workout.zone_code) ? (
          <ZoneBadge code={workout.zone_code} size="sm" />
        ) : (
          <span className="font-mono text-[10px] text-muted-foreground">
            {workout.zone_code}
          </span>
        )}
        <LevelBadge n={workout.level_n} size="sm" />
        <span className="ml-auto text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {workout.obj_name}
        </span>
      </div>

      {/* Description (mono, 3-line clamp) */}
      <p className="line-clamp-3 whitespace-pre-wrap font-mono text-[13px] leading-snug text-foreground">
        {workout.description}
      </p>

      {/* Tag badges (max 3 visible + overflow count) */}
      {workout.tags && workout.tags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          {workout.tags.slice(0, MAX_VISIBLE_TAGS).map((tag) => (
            <span
              key={tag.code}
              title={tag.label}
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none",
                tagBadgeClass(tag.dimension),
              )}
            >
              {tag.label}
            </span>
          ))}
          {workout.tags.length > MAX_VISIBLE_TAGS ? (
            <span
              title={workout.tags
                .slice(MAX_VISIBLE_TAGS)
                .map((t) => t.label)
                .join(", ")}
              className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground"
            >
              +{workout.tags.length - MAX_VISIBLE_TAGS}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Footer row: duration + volume + variation */}
      <div className="mt-auto flex items-center gap-3 border-t border-border/60 pt-2 text-xs">
        {duration !== "—" ? (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
            <Clock aria-hidden="true" className="size-3 text-muted-foreground" />
            {duration}
          </span>
        ) : null}
        {volume !== "—" ? (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
            <Ruler aria-hidden="true" className="size-3 text-muted-foreground" />
            {volume}
          </span>
        ) : null}
        {duration === "—" && volume === "—" ? (
          <span className="font-mono text-muted-foreground">Sin objetivo</span>
        ) : null}
        {hasAutoProgression ? (
          <span
            title="Semana 1: base · Semana 2: +inc · Semana 3: +2×inc · Semana 4: descarga"
            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium leading-none text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
          >
            <TrendingUp aria-hidden="true" className="size-2.5" />
            Auto-progresión
          </span>
        ) : null}
        {hasVariation ? (
          <span className={cn("inline-flex items-center gap-1 font-mono tabular-nums text-muted-foreground", hasAutoProgression ? "" : "ml-auto")}>
            <Shuffle aria-hidden="true" className="size-3" />#
            {workout.variation_index}
          </span>
        ) : null}
        {!hasAutoProgression && !hasVariation ? null : null}
      </div>
    </div>
  );
}
