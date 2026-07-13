"use client";

import * as React from "react";
import { Check, CircleSlash, Flame, Snowflake, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import type {
  AssignmentRow,
  SessionSegmentSummary,
} from "@/lib/periodization/queries";
import {
  deleteAssignment,
  updateAssignment,
} from "@/app/(app)/periodization/actions";
import { useTimeline } from "./timeline-context";

interface AssignmentCardProps {
  assignment: AssignmentRow;
  draggable?: boolean;
}

function isDisciplineCode(s: string | undefined): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera";
}

function findSegment(
  segments: SessionSegmentSummary[],
  kind: "warmup" | "main" | "cooldown",
): SessionSegmentSummary | null {
  return segments.find((s) => s.segment_kind === kind) ?? null;
}

export function AssignmentCard({ assignment, draggable }: AssignmentCardProps) {
  const [pending, setPending] = React.useState(false);
  const { openDetailSheet } = useTimeline();

  const hasSession = assignment.session != null;
  const block = assignment.workout?.block ?? null;
  const desc =
    assignment.workout?.description ?? assignment.custom_description ?? "—";
  const target = block
    ? block.target_volume_meters
      ? formatVolume(block.target_volume_meters)
      : formatDuration(block.target_duration_seconds)
    : null;

  async function toggleStatus(
    e: React.MouseEvent,
    next: "planned" | "completed" | "skipped",
  ) {
    e.stopPropagation();
    if (pending) return;
    setPending(true);
    try {
      const res = await updateAssignment(assignment.id, { status: next });
      if (!res.ok) {
        toast.error(res.error);
      } else {
        toast.success("Estado actualizado.");
      }
    } finally {
      setPending(false);
    }
  }

  async function handleDelete(e: React.MouseEvent) {
    e.stopPropagation();
    if (pending) return;
    setPending(true);
    try {
      const res = await deleteAssignment(assignment.id);
      if (!res.ok) {
        toast.error(res.error);
      } else {
        toast.success("Asignación eliminada.");
      }
    } finally {
      setPending(false);
    }
  }

  function handleOpen() {
    openDetailSheet(assignment);
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openDetailSheet(assignment);
    }
  }

  const ariaLabel = hasSession
    ? `Ver detalle de la sesión: ${assignment.session!.name}`
    : `Ver detalle del entrenamiento: ${desc.slice(0, 80)}`;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleOpen}
      onKeyDown={handleKey}
      aria-label={ariaLabel}
      className={cn(
        "group relative flex cursor-pointer flex-col gap-1 rounded-md border border-border bg-card p-1.5 text-[11px] shadow-sm transition-colors hover:border-accent hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        assignment.status === "completed" && "border-green-500/40 bg-green-500/5",
        assignment.status === "skipped" && "border-muted bg-muted/40 opacity-60",
        draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      {hasSession ? (
        <SessionCardBody assignment={assignment} />
      ) : (
        <WorkoutCardBody
          discCode={block?.disc_code}
          zoneCode={block?.zone_code}
          target={target}
          desc={desc}
        />
      )}

      <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={(e) =>
            toggleStatus(
              e,
              assignment.status === "completed" ? "planned" : "completed",
            )
          }
          onKeyDown={(e) => e.stopPropagation()}
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Marcar como completado"
          disabled={pending}
        >
          <Check className="size-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={(e) =>
            toggleStatus(
              e,
              assignment.status === "skipped" ? "planned" : "skipped",
            )
          }
          onKeyDown={(e) => e.stopPropagation()}
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Marcar como saltado"
          disabled={pending}
        >
          <CircleSlash className="size-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
          onKeyDown={(e) => e.stopPropagation()}
          className="ml-auto rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label="Eliminar asignación"
          disabled={pending}
        >
          <Trash2 className="size-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface WorkoutCardBodyProps {
  discCode: string | undefined;
  zoneCode: string | undefined;
  target: string | null;
  desc: string;
}

function WorkoutCardBody({
  discCode,
  zoneCode,
  target,
  desc,
}: WorkoutCardBodyProps) {
  return (
    <>
      <div className="flex items-center gap-1">
        {isDisciplineCode(discCode) ? (
          <DisciplineBadge code={discCode} size="sm" showLabel={false} />
        ) : null}
        {zoneCode ? (
          <span className="font-mono text-[10px] text-muted-foreground">
            {zoneCode}
          </span>
        ) : null}
        {target ? (
          <span className="ml-auto font-mono tabular-nums text-[10px] text-muted-foreground">
            {target}
          </span>
        ) : null}
      </div>
      <p className="line-clamp-2 font-mono text-[10px] leading-tight text-foreground">
        {desc}
      </p>
    </>
  );
}

function SessionCardBody({ assignment }: { assignment: AssignmentRow }) {
  const session = assignment.session!;
  const warmup = findSegment(session.segments, "warmup");
  const main = findSegment(session.segments, "main");
  const cooldown = findSegment(session.segments, "cooldown");

  const mainBlock = main?.workout?.block ?? null;
  const discCode = mainBlock?.disc_code ?? session.discipline.code;
  const totalDuration =
    session.total_duration_estimate_s ??
    session.segments.reduce(
      (acc, s) => acc + (s.duration_seconds ?? 0),
      0,
    );

  return (
    <>
      <div className="flex items-center gap-1">
        {isDisciplineCode(discCode) ? (
          <DisciplineBadge code={discCode} size="sm" showLabel={false} />
        ) : null}
        <span className="truncate text-[10px] font-medium text-foreground">
          {session.name}
        </span>
        {totalDuration > 0 ? (
          <span className="ml-auto font-mono tabular-nums text-[10px] text-muted-foreground">
            {formatDuration(totalDuration)}
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-1">
        <SegmentChip
          kind="warmup"
          segment={warmup}
          icon={<Flame className="size-3" aria-hidden="true" />}
        />
        <SegmentChip
          kind="main"
          segment={main}
          icon={<Target className="size-3" aria-hidden="true" />}
          highlight
        />
        <SegmentChip
          kind="cooldown"
          segment={cooldown}
          icon={<Snowflake className="size-3" aria-hidden="true" />}
        />
      </div>
    </>
  );
}

interface SegmentChipProps {
  kind: "warmup" | "main" | "cooldown";
  segment: SessionSegmentSummary | null;
  icon: React.ReactNode;
  highlight?: boolean;
}

function SegmentChip({ segment, icon, highlight }: SegmentChipProps) {
  const present = segment != null;
  const block = segment?.workout?.block ?? null;
  const detail = block?.zone_code
    ? block.zone_code
    : segment?.duration_seconds
      ? formatDuration(segment.duration_seconds)
      : null;

  return (
    <span
      className={cn(
        "inline-flex flex-1 items-center gap-1 truncate rounded border px-1 py-0.5 font-mono text-[9px] tabular-nums",
        present
          ? highlight
            ? "border-foreground/30 bg-muted/60 text-foreground"
            : "border-border bg-card text-muted-foreground"
          : "border-dashed border-border/40 bg-transparent text-muted-foreground/40",
      )}
      aria-hidden={!present}
    >
      {icon}
      {present ? (
        <span className="truncate">{detail ?? "·"}</span>
      ) : (
        <span className="truncate">—</span>
      )}
    </span>
  );
}
