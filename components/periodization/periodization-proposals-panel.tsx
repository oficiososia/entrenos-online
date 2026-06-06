"use client";

import * as React from "react";
import { Sparkles, Check, X, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ProposalDispatcher,
  type FullProposalCardData,
} from "@/components/chat/proposal-card";
import {
  acceptProposalBatch,
  rejectProposal,
} from "@/app/(app)/chat/proposals-actions";
import type { PeriodizationProposal } from "@/lib/periodization/queries";
import type {
  ProposedWorkoutStructure,
  ProposedMeta,
} from "@/lib/workouts/structure-to-description";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Maps a PeriodizationProposal (from the server query) to FullProposalCardData
 * expected by ProposalDispatcher.
 *
 * - If proposed_workout_structure is set and workout_id is null → new-workout
 *   suggestion: pass structure + meta, no workout_summary.
 * - If workout_id is set → existing workout proposal: build a minimal
 *   workout_summary from the hydrated workout.
 * - Otherwise → plain date proposal with no workout content.
 */
function toFullProposalCardData(p: PeriodizationProposal): FullProposalCardData {
  const base: FullProposalCardData = {
    proposal_id: p.id,
    scheduled_date: p.scheduled_date,
    rationale: p.rationale ?? null,
    workout_id: p.workout_id ?? null,
  };

  // New-workout suggestion (generated structure, no catalog workout yet)
  if (p.proposed_workout_structure != null && p.workout_id == null) {
    return {
      ...base,
      proposed_workout_structure:
        p.proposed_workout_structure as ProposedWorkoutStructure,
      proposed_workout_meta:
        (p.proposed_workout_meta as ProposedMeta | null) ?? null,
    };
  }

  // Existing-catalog workout proposal (workout_id is set)
  if (p.workout_id != null) {
    return {
      ...base,
      workout_summary: {
        id: p.workout_id,
        description: p.workout?.description ?? "",
        discipline: null,
        zone: null,
        level: null,
      },
    };
  }

  return base;
}

/* -------------------------------------------------------------------------- */
/* BatchGroup — a group of proposals sharing a batch_id                        */
/* -------------------------------------------------------------------------- */

interface BatchGroupProps {
  batchId: string | null;
  proposals: PeriodizationProposal[];
  /** Called when all proposals in the batch are rejected */
  onBatchReject: (batchId: string | null, proposalIds: string[]) => void;
}

function BatchGroup({ batchId, proposals, onBatchReject }: BatchGroupProps) {
  const [bulkStatus, setBulkStatus] = React.useState<
    "idle" | "accepting" | "rejecting" | "done"
  >("idle");

  // Derive the label from the earliest scheduled_date in the batch
  const sortedDates = proposals
    .map((p) => p.scheduled_date)
    .sort((a, b) => a.localeCompare(b));
  const firstDate = sortedDates[0];
  const batchLabel = firstDate
    ? new Intl.DateTimeFormat("es-ES", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(firstDate + "T00:00:00"))
    : "Propuestas generadas";

  async function handleAcceptAll() {
    if (!batchId) return; // Can't batch-accept without a batch_id
    setBulkStatus("accepting");
    const result = await acceptProposalBatch(batchId);
    if (result.ok) {
      setBulkStatus("done");
      toast.success(
        `${result.data.accepted_count} propuesta${result.data.accepted_count !== 1 ? "s" : ""} aceptada${result.data.accepted_count !== 1 ? "s" : ""}.`,
      );
    } else {
      setBulkStatus("idle");
      toast.error(result.error);
    }
  }

  async function handleRejectAll() {
    setBulkStatus("rejecting");
    const proposalIds = proposals.map((p) => p.id);
    let allOk = true;
    for (const pid of proposalIds) {
      const result = await rejectProposal(pid);
      if (!result.ok) {
        allOk = false;
      }
    }
    if (allOk) {
      setBulkStatus("done");
      toast.success(`${proposalIds.length} propuesta${proposalIds.length !== 1 ? "s" : ""} descartada${proposalIds.length !== 1 ? "s" : ""}.`);
      onBatchReject(batchId, proposalIds);
    } else {
      setBulkStatus("idle");
      toast.error("Algunas propuestas no se pudieron rechazar.");
    }
  }

  const isBusy = bulkStatus === "accepting" || bulkStatus === "rejecting";

  return (
    <div className="flex flex-col gap-3">
      {/* Batch header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Semana del {batchLabel}
          </span>
          <Badge variant="secondary" className="text-[10px] tabular-nums">
            {proposals.length} propuesta{proposals.length !== 1 ? "s" : ""}
          </Badge>
        </div>
        {bulkStatus !== "done" ? (
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onClick={handleRejectAll}
              className="h-6 gap-1 px-2 text-[10px] text-muted-foreground"
              aria-label="Rechazar todas las propuestas del batch"
            >
              {bulkStatus === "rejecting" ? (
                <Loader2 className="size-3 animate-spin" aria-hidden />
              ) : (
                <X className="size-3" aria-hidden />
              )}
              Rechazar todo
            </Button>
            {batchId ? (
              <Button
                size="sm"
                disabled={isBusy}
                onClick={handleAcceptAll}
                className="h-6 gap-1 px-2 text-[10px]"
                aria-label="Aceptar todas las propuestas del batch"
              >
                {bulkStatus === "accepting" ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <Check className="size-3" aria-hidden />
                )}
                Aceptar todo
              </Button>
            ) : null}
          </div>
        ) : (
          <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Check className="size-3" aria-hidden />
            Procesado
          </span>
        )}
      </div>

      {/* Proposal cards */}
      {bulkStatus !== "done" ? (
        <div className={cn("flex flex-col gap-2", isBusy && "pointer-events-none opacity-60")}>
          {proposals.map((p) => (
            <ProposalDispatcher
              key={p.id}
              proposal={toFullProposalCardData(p)}
              initialStatus="pending"
            />
          ))}
        </div>
      ) : (
        <p className="flex items-center gap-1.5 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          <Check className="size-3.5" aria-hidden />
          Todas las propuestas de este batch han sido procesadas.
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* PeriodizationProposalsPanel — public                                        */
/* -------------------------------------------------------------------------- */

interface PeriodizationProposalsPanelProps {
  proposals: PeriodizationProposal[];
}

/**
 * Panel that shows pending AI workout proposals for a periodization.
 * Proposals are grouped by batch_id. Each batch has "Accept all" / "Reject all"
 * bulk actions.
 *
 * This is a Client Component because ProposalDispatcher and the bulk-action
 * buttons need client-side interactivity.
 *
 * Re-renders are triggered by server action revalidatePath calls in
 * proposals-actions.ts (acceptProposal, acceptNewWorkoutProposal,
 * acceptAsCustom, and rejectProposal all call revalidatePeriodization).
 */
export function PeriodizationProposalsPanel({
  proposals,
}: PeriodizationProposalsPanelProps) {
  // Track locally which batches have been fully rejected via "Reject all",
  // so we can hide them immediately without waiting for a full server
  // re-render (rejectProposal revalidates, but optimistic removal is nicer UX).
  const [rejectedBatchKeys, setRejectedBatchKeys] = React.useState<
    Set<string>
  >(new Set());

  const handleBatchReject = React.useCallback(
    (batchId: string | null, _proposalIds: string[]) => {
      const key = batchId ?? "__no_batch__";
      setRejectedBatchKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    },
    [],
  );

  // Group proposals by batch_id (null grouped under __no_batch__)
  const grouped = React.useMemo(() => {
    const map = new Map<string, PeriodizationProposal[]>();
    for (const p of proposals) {
      const key = p.batch_id ?? "__no_batch__";
      let arr = map.get(key);
      if (!arr) {
        arr = [];
        map.set(key, arr);
      }
      arr.push(p);
    }
    // Sort each group by scheduled_date
    for (const [, arr] of map) {
      arr.sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
    }
    // Sort groups by the earliest scheduled_date within each group
    return [...map.entries()]
      .sort(([, aArr], [, bArr]) =>
        (aArr[0]?.scheduled_date ?? "").localeCompare(
          bArr[0]?.scheduled_date ?? "",
        ),
      )
      .filter(([key]) => !rejectedBatchKeys.has(key));
  }, [proposals, rejectedBatchKeys]);

  const visibleCount = grouped.reduce((sum, [, arr]) => sum + arr.length, 0);

  return (
    <section
      aria-labelledby="ai-proposals-heading"
      className="rounded-md border border-border bg-card p-3"
    >
      {/* Header */}
      <div className="mb-3 flex items-center gap-2">
        <Sparkles
          className="size-4 shrink-0 text-foreground"
          aria-hidden="true"
        />
        <h2
          id="ai-proposals-heading"
          className="text-sm font-semibold text-foreground"
        >
          Propuestas de IA pendientes
        </h2>
        {visibleCount > 0 ? (
          <Badge
            variant="secondary"
            className="font-mono text-[11px] tabular-nums"
          >
            {visibleCount}
          </Badge>
        ) : null}
      </div>

      {/* Empty state */}
      {visibleCount === 0 ? (
        <p className="text-xs text-muted-foreground">
          Pulsa{" "}
          <span className="font-medium text-foreground">
            ✨ Generar semana
          </span>{" "}
          en un microciclo para que la IA proponga entrenos.
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {grouped.map(([batchKey, batchProposals]) => (
            <BatchGroup
              key={batchKey}
              batchId={
                batchKey === "__no_batch__" ? null : batchKey
              }
              proposals={batchProposals}
              onBatchReject={handleBatchReject}
            />
          ))}
        </div>
      )}
    </section>
  );
}
