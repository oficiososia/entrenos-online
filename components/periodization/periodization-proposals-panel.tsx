"use client";

import * as React from "react";
import { Sparkles, Check, X, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ProposalDispatcher,
  type FullProposalCardData,
} from "@/components/chat/proposal-card";
import {
  acceptProposalBatch,
  acceptAllProposalBatches,
  rejectProposal,
  rejectProposalsBulk,
} from "@/app/(app)/chat/proposals-actions";
import { summarizePendingPlanProposals } from "@/lib/periodization/plan-proposals-bulk";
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
 * bulk actions, and — when there are 2+ pending batches — the header offers
 * "Aceptar/Rechazar todo el plan": one confirmation (AlertDialog with the real
 * counts) that sweeps EVERY pending batch of the plan in a single server
 * action (sequential accept_batch_atomic per batch, continue-on-error). Gap #6
 * of docs/specs/autoria-directa-entrenador/diagnostico.md §3.
 *
 * This is a Client Component because ProposalDispatcher and the bulk-action
 * buttons need client-side interactivity.
 *
 * Re-renders are triggered by server action revalidatePath calls in
 * proposals-actions.ts (acceptProposal, acceptNewWorkoutProposal,
 * acceptAsCustom, rejectProposal, acceptAllProposalBatches and
 * rejectProposalsBulk all call revalidatePeriodization).
 */
export function PeriodizationProposalsPanel({
  proposals,
}: PeriodizationProposalsPanelProps) {
  // Track locally which batches are fully processed (rejected via "Reject
  // all", or swept by the plan-level accept/reject), so we can hide them
  // immediately without waiting for a full server re-render (the actions
  // revalidate, but optimistic removal is nicer UX).
  const [processedBatchKeys, setProcessedBatchKeys] = React.useState<
    Set<string>
  >(new Set());

  const markBatchesProcessed = React.useCallback((keys: string[]) => {
    setProcessedBatchKeys((prev) => {
      const next = new Set(prev);
      for (const key of keys) next.add(key);
      return next;
    });
  }, []);

  const handleBatchReject = React.useCallback(
    (batchId: string | null, _proposalIds: string[]) => {
      markBatchesProcessed([batchId ?? "__no_batch__"]);
    },
    [markBatchesProcessed],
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
      .filter(([key]) => !processedBatchKeys.has(key));
  }, [proposals, processedBatchKeys]);

  const visibleCount = grouped.reduce((sum, [, arr]) => sum + arr.length, 0);

  /* ----------------------- Barrido a nivel de PLAN ----------------------- */

  // Resumen de lo VISIBLE (ya sin los grupos procesados localmente): es lo que
  // el coach ve y lo que la confirmación cuenta.
  const visibleProposals = React.useMemo(
    () => grouped.flatMap(([, arr]) => arr),
    [grouped],
  );
  const planSummary = React.useMemo(
    () => summarizePendingPlanProposals(visibleProposals),
    [visibleProposals],
  );

  const [planConfirm, setPlanConfirm] = React.useState<
    "accept" | "reject" | null
  >(null);
  const [planAction, setPlanAction] = React.useState<
    "idle" | "accepting" | "rejecting"
  >("idle");
  const planBusy = planAction !== "idle";

  // Solo con ≥2 lotes pendientes: con un único lote, el "Aceptar todo" del
  // propio batch ya cubre el caso sin añadir ruido a la cabecera.
  const showPlanControls = planSummary.batchCount >= 2;

  async function handleAcceptPlan() {
    if (planSummary.batchIds.length === 0 || planBusy) return;
    setPlanAction("accepting");
    const result = await acceptAllProposalBatches(planSummary.batchIds);
    setPlanAction("idle");
    setPlanConfirm(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    const d = result.data;
    if (d.processed_batch_ids.length > 0) {
      markBatchesProcessed(d.processed_batch_ids);
    }
    if (d.failed_batches > 0) {
      toast.error(
        `Aceptadas ${d.accepted_count} propuestas; ${d.failed_batches} semana${d.failed_batches !== 1 ? "s" : ""} fallaron — reintenta desde su lote.`,
      );
    } else if (d.accepted_count === 0) {
      // Todos los lotes estaban ya decididos (p.ej. en otra pestaña).
      toast.success("No quedaban propuestas pendientes; vista actualizada.");
    } else {
      toast.success(
        `${d.accepted_count} propuesta${d.accepted_count !== 1 ? "s" : ""} aceptada${d.accepted_count !== 1 ? "s" : ""} en ${d.accepted_batches} semana${d.accepted_batches !== 1 ? "s" : ""}.`,
      );
    }
  }

  async function handleRejectPlan() {
    const proposalIds = visibleProposals.map((p) => p.id);
    if (proposalIds.length === 0 || planBusy) return;
    const visibleKeys = grouped.map(([key]) => key);

    setPlanAction("rejecting");
    const result = await rejectProposalsBulk(proposalIds);
    setPlanAction("idle");
    setPlanConfirm(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    // Las no-rechazadas ya estaban decididas en otra pestaña — en cualquier
    // caso, ninguno de los grupos visibles sigue pendiente.
    markBatchesProcessed(visibleKeys);
    const count = result.data.rejected_count;
    toast.success(
      `${count} propuesta${count !== 1 ? "s" : ""} descartada${count !== 1 ? "s" : ""}.`,
    );
  }

  return (
    <section
      aria-labelledby="ai-proposals-heading"
      className="rounded-md border border-border bg-card p-3"
    >
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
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
        {showPlanControls ? (
          <div className="ml-auto flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              disabled={planBusy}
              onClick={() => setPlanConfirm("reject")}
              className="h-6 gap-1 px-2 text-[10px] text-muted-foreground"
              aria-label="Rechazar todas las propuestas pendientes del plan"
            >
              {planAction === "rejecting" ? (
                <Loader2 className="size-3 animate-spin" aria-hidden />
              ) : (
                <X className="size-3" aria-hidden />
              )}
              Rechazar todo el plan
            </Button>
            <Button
              size="sm"
              disabled={planBusy}
              onClick={() => setPlanConfirm("accept")}
              className="h-6 gap-1 px-2 text-[10px]"
              aria-label="Aceptar todas las propuestas pendientes del plan"
            >
              {planAction === "accepting" ? (
                <Loader2 className="size-3 animate-spin" aria-hidden />
              ) : (
                <Check className="size-3" aria-hidden />
              )}
              Aceptar todo el plan
            </Button>
          </div>
        ) : null}
      </div>

      {/* Empty state */}
      {visibleCount === 0 ? (
        <p className="text-xs text-muted-foreground">
          Pulsa{" "}
          <span className="font-medium text-foreground">Generar semana</span>{" "}
          en un microciclo para que la IA proponga entrenos.
        </p>
      ) : (
        <div
          className={cn(
            "flex flex-col gap-6",
            planBusy && "pointer-events-none opacity-60",
          )}
        >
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

      {/* Confirmación del barrido de plan — acción masiva, siempre con los
          conteos reales delante antes de disparar. */}
      <AlertDialog
        open={planConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !planBusy) setPlanConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {planConfirm === "reject"
                ? "¿Rechazar todo el plan?"
                : "¿Aceptar todo el plan?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {planConfirm === "reject" ? (
                <>
                  Se descartarán las {planSummary.totalPending} propuestas
                  pendientes del plan
                  {planSummary.unbatchedCount > 0
                    ? " (incluidas las que no pertenecen a ningún lote)"
                    : ""}
                  . No se toca nada ya aceptado o editado.
                </>
              ) : (
                <>
                  Se aceptarán las {planSummary.proposalCountInBatches}{" "}
                  propuestas pendientes de {planSummary.batchCount} semanas.
                  Cada semana se acepta de forma atómica; si una falla, las
                  demás continúan.
                  {planSummary.unbatchedCount > 0
                    ? ` ${planSummary.unbatchedCount} propuesta${planSummary.unbatchedCount !== 1 ? "s" : ""} sin lote no se toca${planSummary.unbatchedCount !== 1 ? "n" : ""} — revísala${planSummary.unbatchedCount !== 1 ? "s" : ""} una a una.`
                    : ""}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={planBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant={planConfirm === "reject" ? "destructive" : "default"}
              disabled={planBusy}
              onClick={
                planConfirm === "reject" ? handleRejectPlan : handleAcceptPlan
              }
            >
              {planBusy ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : null}
              {planConfirm === "reject"
                ? `Rechazar las ${planSummary.totalPending} propuestas`
                : `Aceptar las ${planSummary.proposalCountInBatches} propuestas de ${planSummary.batchCount} semanas`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
