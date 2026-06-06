"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  Clock,
  Loader2,
  Plus,
  Sparkles,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import {
  acceptNewWorkoutProposal,
  acceptAsCustom,
  rejectProposal,
} from "@/app/(app)/chat/proposals-actions";
import { formatScheduledDate } from "@/components/chat/proposal-card";
import type {
  ProposedWorkoutStructure,
  ProposedMeta,
  ProposedBlock,
} from "@/lib/workouts/structure-to-description";
import { formatDurationShort } from "@/lib/workouts/structure-to-description";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface NewWorkoutProposalData {
  proposal_id: string;
  scheduled_date: string;
  rationale?: string | null;
  proposed_workout_structure: ProposedWorkoutStructure;
  proposed_workout_meta?: ProposedMeta | null;
}

export interface NewWorkoutSuggestionCardProps {
  proposal: NewWorkoutProposalData;
  /** Compact mode — used inside batch lists. */
  compact?: boolean;
}

type ActionStatus =
  | "pending"
  | "creating"
  | "assigning_custom"
  | "rejecting"
  | "created"
  | "assigned_custom"
  | "rejected"
  | "error";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const KNOWN_DISC: ReadonlySet<DisciplineCode> = new Set([
  "natacion",
  "ciclismo",
  "carrera",
]);

function asDisciplineCode(
  code: string | null | undefined,
): DisciplineCode | null {
  return code && KNOWN_DISC.has(code as DisciplineCode)
    ? (code as DisciplineCode)
    : null;
}

function asZoneCode(code: string | null | undefined): ZoneCode | null {
  if (!code) return null;
  if (/^Z[1-8]$/.test(code)) return code as ZoneCode;
  return null;
}

function disciplineAccentClass(code: DisciplineCode | null): string {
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

/* -------------------------------------------------------------------------- */
/* BlocksTable                                                                  */
/* -------------------------------------------------------------------------- */

function BlocksTable({
  blocks,
  compact,
}: {
  blocks: ProposedBlock[];
  compact?: boolean;
}) {
  const MAX_VISIBLE = 5;
  const [expanded, setExpanded] = React.useState(false);
  const visibleBlocks =
    expanded || blocks.length <= MAX_VISIBLE
      ? blocks
      : blocks.slice(0, MAX_VISIBLE);
  const hiddenCount = blocks.length - visibleBlocks.length;

  return (
    <div className="flex flex-col gap-1">
      <table className="w-full border-collapse text-[11px]" role="table">
        <thead>
          <tr className="border-b border-border/60 text-left text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            <th className="w-5 pb-1 pr-2 font-medium" scope="col">
              #
            </th>
            <th className="pb-1 pr-2 font-medium" scope="col">
              Bloque
            </th>
            <th className="pb-1 pr-2 font-medium" scope="col">
              Zona
            </th>
            <th className="pb-1 text-right font-medium" scope="col">
              <Clock className="inline size-3" aria-hidden />
            </th>
          </tr>
        </thead>
        <tbody>
          {visibleBlocks.map((block, i) => (
            <tr
              key={i}
              className={cn(
                "border-b border-border/40 last:border-0",
                compact ? "py-0.5" : "py-1",
              )}
            >
              <td className="py-0.5 pr-2 font-mono tabular-nums text-muted-foreground">
                {i + 1}
              </td>
              <td className="py-0.5 pr-2 text-foreground">
                {block.repeats && block.repeats > 1
                  ? `${block.repeats}x `
                  : ""}
                {block.notes ?? (block.zone_code ? block.zone_code : "Bloque")}
              </td>
              <td className="py-0.5 pr-2">
                {block.zone_code ? (
                  <ZoneBadge
                    code={asZoneCode(block.zone_code) ?? ("Z1" as ZoneCode)}
                    size="sm"
                  />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="py-0.5 text-right font-mono tabular-nums text-muted-foreground">
                {formatDurationShort(block.duration_s)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {hiddenCount > 0 && !expanded ? (
        <button
          type="button"
          className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
          onClick={() => setExpanded(true)}
        >
          <ChevronDown className="size-3" aria-hidden />
          Ver {hiddenCount} bloques más
        </button>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* NewWorkoutSuggestionCard                                                    */
/* -------------------------------------------------------------------------- */

export function NewWorkoutSuggestionCard({
  proposal,
  compact = false,
}: NewWorkoutSuggestionCardProps) {
  const [status, setStatus] = React.useState<ActionStatus>("pending");

  const structure = proposal.proposed_workout_structure;
  const meta = proposal.proposed_workout_meta;

  const disc = asDisciplineCode(
    meta?.discipline_code ?? structure?.name ?? null,
  );
  const primaryZone = asZoneCode(meta?.primary_zone ?? null);
  const totalDurSec =
    meta?.total_duration_s ?? structure?.total_duration_s ?? null;
  const levelN = meta?.level_n ?? null;
  const tags = meta?.tags ?? [];
  const workoutName =
    meta?.name ?? structure?.name ?? "Workout sugerido por IA";
  const blocks = structure?.blocks ?? [];

  const isBusy =
    status === "creating" ||
    status === "assigning_custom" ||
    status === "rejecting";
  const isDone =
    status === "created" ||
    status === "assigned_custom" ||
    status === "rejected";

  const onCreateAndAssign = React.useCallback(() => {
    setStatus("creating");
    void (async () => {
      const result = await acceptNewWorkoutProposal(proposal.proposal_id);
      if (result.ok) {
        setStatus("created");
        toast.success("Workout creado en catálogo y asignado.");
      } else {
        setStatus("pending");
        toast.error(result.error);
      }
    })();
  }, [proposal.proposal_id]);

  const onAssignCustom = React.useCallback(() => {
    setStatus("assigning_custom");
    void (async () => {
      const result = await acceptAsCustom(proposal.proposal_id);
      if (result.ok) {
        setStatus("assigned_custom");
        toast.success("Asignado como workout personalizado.");
      } else {
        setStatus("pending");
        toast.error(result.error);
      }
    })();
  }, [proposal.proposal_id]);

  const onReject = React.useCallback(() => {
    setStatus("rejecting");
    void (async () => {
      const result = await rejectProposal(proposal.proposal_id);
      if (result.ok) {
        setStatus("rejected");
        toast.success("Propuesta descartada.");
      } else {
        setStatus("pending");
        toast.error(result.error);
      }
    })();
  }, [proposal.proposal_id]);

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 rounded-lg border bg-card text-card-foreground transition-opacity",
        // Dashed border to visually distinguish from existing workout proposals
        "border-dashed border-l-[3px]",
        disc ? disciplineAccentClass(disc) : "border-border",
        status === "rejected" && "opacity-60",
        compact ? "p-2.5" : "p-3",
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Sparkles
              className="size-3.5 shrink-0 text-foreground"
              aria-hidden="true"
            />
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-foreground">
              Nuevo en biblioteca
            </span>
          </div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {formatScheduledDate(proposal.scheduled_date)}
          </p>
        </div>
        {totalDurSec != null && totalDurSec > 0 ? (
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatDuration(totalDurSec)}
          </span>
        ) : null}
      </div>

      {/* Workout name */}
      <p
        className={cn(
          "font-semibold text-foreground",
          compact ? "text-sm" : "text-base",
        )}
      >
        {workoutName}
      </p>

      {/* Meta chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {disc ? <DisciplineBadge code={disc} size="sm" /> : null}
        {primaryZone ? <ZoneBadge code={primaryZone} size="sm" /> : null}
        {levelN != null ? <LevelBadge n={levelN} size="sm" /> : null}
        {meta?.objective_code ? (
          <Badge variant="outline" className="text-[10px]">
            {meta.objective_code}
          </Badge>
        ) : null}
        {totalDurSec != null && totalDurSec > 0 && compact ? (
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
            {formatDuration(totalDurSec)}
          </span>
        ) : null}
      </div>

      {/* Tags */}
      {tags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          <Tag className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
      ) : null}

      {/* Structure blocks table */}
      {blocks.length > 0 && !compact ? (
        <div className="rounded-md border border-border/60 bg-muted/30 p-2">
          <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Estructura
          </p>
          <BlocksTable blocks={blocks} compact={compact} />
        </div>
      ) : blocks.length > 0 && compact ? (
        <p className="font-mono text-[11px] text-muted-foreground">
          {blocks.length} bloque{blocks.length !== 1 ? "s" : ""}
        </p>
      ) : null}

      {/* Rationale */}
      {proposal.rationale ? (
        <details className="group/why rounded border border-border/60 bg-muted/40 text-xs">
          <summary className="flex cursor-pointer items-center gap-1 px-2.5 py-1.5 text-muted-foreground hover:text-foreground">
            <ChevronDown
              aria-hidden
              className="size-3 transition-transform group-open/why:rotate-180"
            />
            Por qué
          </summary>
          <p className="px-2.5 pb-2 pt-0 italic text-muted-foreground">
            {proposal.rationale}
          </p>
        </details>
      ) : null}

      {/* Status / Actions */}
      {status === "created" ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-foreground">
          <Check className="size-3.5 text-green-600" aria-hidden />
          Creado en catálogo y asignado
        </p>
      ) : status === "assigned_custom" ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-foreground">
          <Check className="size-3.5" aria-hidden />
          Asignado como personalizado
        </p>
      ) : status === "rejected" ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
          <XCircle className="size-3.5" aria-hidden />
          Descartada
        </p>
      ) : (
        <div
          className={cn(
            "flex gap-2",
            compact ? "flex-wrap justify-end" : "flex-col sm:flex-row sm:justify-end",
          )}
        >
          {/* Reject button — tertiary */}
          <Button
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onClick={onReject}
            className="shrink-0 text-muted-foreground"
            aria-label="Rechazar propuesta"
          >
            {status === "rejecting" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <X aria-hidden />
            )}
            Rechazar
          </Button>

          {/* Assign custom — secondary */}
          <Button
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={onAssignCustom}
            aria-label="Asignar como workout personalizado sin guardar en catálogo"
          >
            {status === "assigning_custom" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Check aria-hidden />
            )}
            Solo asignar
          </Button>

          {/* Create and assign — primary */}
          <Button
            size="sm"
            disabled={isBusy}
            onClick={onCreateAndAssign}
            className="bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700"
            aria-label="Crear workout en catálogo y asignar"
          >
            {status === "creating" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Plus aria-hidden />
            )}
            Crear y asignar
          </Button>
        </div>
      )}
    </div>
  );
}
