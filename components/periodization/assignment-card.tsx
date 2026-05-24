"use client";

import * as React from "react";
import { Check, CircleSlash, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import type { AssignmentRow } from "@/lib/periodization/queries";
import {
  deleteAssignment,
  updateAssignment,
} from "@/app/(app)/periodization/actions";

interface AssignmentCardProps {
  assignment: AssignmentRow;
  draggable?: boolean;
}

function isDisciplineCode(s: string | undefined): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera";
}

export function AssignmentCard({ assignment, draggable }: AssignmentCardProps) {
  const [pending, setPending] = React.useState(false);
  const block = assignment.workout?.block;
  const desc =
    assignment.workout?.description ?? assignment.custom_description ?? "—";
  const target = block
    ? block.target_volume_meters
      ? formatVolume(block.target_volume_meters)
      : formatDuration(block.target_duration_seconds)
    : null;

  async function toggleStatus(next: "planned" | "completed" | "skipped") {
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

  return (
    <div
      className={cn(
        "group relative flex flex-col gap-1 rounded-md border border-border bg-card p-1.5 text-[11px] shadow-sm",
        assignment.status === "completed" && "border-green-500/40 bg-green-500/5",
        assignment.status === "skipped" && "border-muted bg-muted/40 opacity-60",
        draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-center gap-1">
        {isDisciplineCode(block?.disc_code) ? (
          <DisciplineBadge
            code={block!.disc_code as DisciplineCode}
            size="sm"
            showLabel={false}
          />
        ) : null}
        {block?.zone_code ? (
          <span className="font-mono text-[10px] text-muted-foreground">
            {block.zone_code}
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
      <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleStatus(
              assignment.status === "completed" ? "planned" : "completed",
            );
          }}
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Marcar como completado"
          disabled={pending}
        >
          <Check className="size-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleStatus(
              assignment.status === "skipped" ? "planned" : "skipped",
            );
          }}
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Marcar como saltado"
          disabled={pending}
        >
          <CircleSlash className="size-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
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
