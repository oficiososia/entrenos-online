"use client";

import * as React from "react";
import { CheckCircle, ChevronDown, ChevronUp, XCircle } from "lucide-react";
import { toast } from "sonner";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { acceptAiProposal, rejectAiProposal } from "@/app/(app)/periodization/[id]/ai-proposal-actions";
import type { AiMicroProposal } from "./generate-ai-plan-button";

// ---------------------------------------------------------------------------
// Quality score badge
// ---------------------------------------------------------------------------

function qualityColor(score: number): string {
  if (score >= 80) return "bg-green-500/10 text-green-700 dark:text-green-400";
  if (score >= 60) return "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400";
  return "bg-red-500/10 text-red-700 dark:text-red-400";
}

function QualityScoreBadge({ score }: { score: number }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-semibold",
        qualityColor(score),
      )}
    >
      {score}/100
    </span>
  );
}

// ---------------------------------------------------------------------------
// Breakdown bar
// ---------------------------------------------------------------------------

function BreakdownBar({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground capitalize">
          {label.replace(/_/g, " ")}
        </span>
        <span className="font-mono">{pct}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full",
            pct >= 80
              ? "bg-green-500"
              : pct >= 60
                ? "bg-yellow-500"
                : "bg-red-500",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Assignment row
// ---------------------------------------------------------------------------

function AssignmentRow({
  assignment,
}: {
  assignment: AiMicroProposal["assignments"][number];
}) {
  return (
    <div className="flex items-start justify-between gap-2 py-2">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-mono text-muted-foreground">
          {assignment.scheduled_date}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {assignment.discipline_code && (
            <Badge variant="secondary" className="text-xs">
              {assignment.discipline_code}
            </Badge>
          )}
          {assignment.zone_code && (
            <Badge variant="outline" className="text-xs">
              {assignment.zone_code}
            </Badge>
          )}
          {!assignment.workout_id && !assignment.discipline_code && (
            <span className="text-xs text-muted-foreground">Sin asignar</span>
          )}
        </div>
      </div>
      {assignment.planned_tss != null && (
        <span className="shrink-0 text-xs font-mono tabular-nums text-muted-foreground">
          {assignment.planned_tss} TSS
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main sheet component
// ---------------------------------------------------------------------------

interface AiProposalReviewSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: AiMicroProposal | null;
  periodizationId: string;
}

export function AiProposalReviewSheet({
  open,
  onOpenChange,
  proposal,
  periodizationId: _periodizationId,
}: AiProposalReviewSheetProps) {
  const [accepting, setAccepting] = React.useState(false);
  const [rejecting, setRejecting] = React.useState(false);
  const [showMeta, setShowMeta] = React.useState(false);

  async function handleAccept() {
    if (!proposal?.proposal_id) return;
    setAccepting(true);
    try {
      await acceptAiProposal(proposal.proposal_id);
      toast.success("Plan aceptado y aplicado al calendario.");
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al aceptar";
      toast.error(msg);
    } finally {
      setAccepting(false);
    }
  }

  async function handleReject() {
    if (!proposal?.proposal_id) return;
    setRejecting(true);
    try {
      await rejectAiProposal(proposal.proposal_id);
      toast.success("Propuesta rechazada.");
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al rechazar";
      toast.error(msg);
    } finally {
      setRejecting(false);
    }
  }

  if (!proposal) return null;

  const hasProposalId = Boolean(proposal.proposal_id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <div className="flex items-center justify-between gap-2">
            <SheetTitle>Propuesta de plan IA</SheetTitle>
            <QualityScoreBadge score={proposal.quality_score} />
          </div>
          <SheetDescription>
            Revisa las sesiones propuestas y acepta o rechaza el plan.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
          {/* Quality breakdown */}
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Puntuación
            </p>
            {Object.entries(proposal.quality_breakdown).map(([key, val]) => (
              <BreakdownBar key={key} label={key} value={val} />
            ))}
          </div>

          <Separator />

          {/* Warnings */}
          {proposal.warnings.length > 0 && (
            <>
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Avisos
                </p>
                {proposal.warnings.map((w, i) => (
                  <div
                    key={i}
                    className="rounded-md border border-yellow-200 bg-yellow-50 px-3 py-2 text-xs text-yellow-800 dark:border-yellow-800/40 dark:bg-yellow-900/20 dark:text-yellow-300"
                  >
                    {w}
                  </div>
                ))}
              </div>
              <Separator />
            </>
          )}

          {/* Assignments */}
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Sesiones propuestas ({proposal.assignments.length})
            </p>
            <div className="divide-y divide-border">
              {proposal.assignments.map((a) => (
                <AssignmentRow key={a.id ?? a.scheduled_date} assignment={a} />
              ))}
            </div>
          </div>

          <Separator />

          {/* Rationale (collapsible) */}
          <div className="flex flex-col gap-1">
            <button
              type="button"
              className="flex items-center justify-between text-xs font-medium text-muted-foreground uppercase tracking-wide"
              onClick={() => setShowMeta((v) => !v)}
            >
              Razonamiento IA
              {showMeta ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </button>
            {showMeta && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                {proposal.rationale}
              </p>
            )}
          </div>
        </div>

        <SheetFooter className="flex flex-col gap-2">
          {!hasProposalId && (
            <p className="text-xs text-center text-muted-foreground">
              Esta propuesta no se puede aplicar (modo dry-run).
            </p>
          )}
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={handleReject}
              disabled={rejecting || accepting || !hasProposalId}
            >
              <XCircle className="size-3.5" aria-hidden="true" />
              {rejecting ? "Rechazando..." : "Rechazar"}
            </Button>
            <Button
              size="sm"
              className="flex-1"
              onClick={handleAccept}
              disabled={accepting || rejecting || !hasProposalId}
            >
              <CheckCircle className="size-3.5" aria-hidden="true" />
              {accepting ? "Aplicando..." : "Aceptar"}
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={accepting || rejecting}
          >
            Cerrar
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
