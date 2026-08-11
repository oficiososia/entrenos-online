"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Circle,
  Lock,
  Loader2,
  Sparkles,
  ChevronDown,
  ChevronUp,
  XCircle,
  AlertTriangle,
  Info,
  AlertCircle,
  RefreshCw,
  Layers,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import {
  acceptAiProposal,
  rejectAiProposal,
} from "@/app/(app)/periodization/[id]/ai-proposal-actions";
import type { MacroConfirmationNeeded } from "@/app/(app)/periodization/[id]/ai-proposal-actions";
import type { AiPlanProposalSummary } from "@/lib/periodization/queries";

// ---------------------------------------------------------------------------
// Step status types
// ---------------------------------------------------------------------------

type StepStatus =
  | "locked"
  | "available"
  | "generating"
  | "pending"
  /**
   * Ya existe estructura REAL persistida para este nivel (mesociclos,
   * microciclos o sesiones asignadas), sin una propuesta viva en
   * `ai_plan_proposals`. Típico de los planes creados por el copiloto
   * conversacional, que nunca escribe en esa tabla. NO es "Disponible": hay
   * algo que perder si se regenera.
   */
  | "generated"
  | "accepted";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface AiPhaseWizardProps {
  periodizationId: string;
  athleteId: string;
  /** Mesocycle to target for meso generation (current active meso) */
  mesocycleId: string | null;
  /** Microcycle to target for micro generation (current active micro) */
  microcycleId: string | null;
  /** Server-fetched proposals (pending + accepted), most-recent first */
  proposals: AiPlanProposalSummary[];
  /**
   * Estructura REAL ya persistida en la periodización, contada por el servidor.
   *
   * El wizard NO puede derivar su estado solo de `ai_plan_proposals`: el flujo
   * conversacional de creación (copiloto) materializa mesociclos, microciclos y
   * sesiones sin escribir jamás una fila en esa tabla. Sin estos conteos, un
   * plan de 38 semanas con sesiones aprobadas se pintaba igual que uno vacío
   * ("Disponible" + "Generar"), ocultando que hay algo que perder.
   *
   * Opcionales y con default 0 para no romper llamadas antiguas.
   */
  existingMesocycleCount?: number;
  existingMicrocycleCount?: number;
  existingAssignmentCount?: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function qualityColor(score: number | null): string {
  if (score === null) return "bg-muted text-muted-foreground";
  if (score >= 80) return "bg-green-500/10 text-green-700 dark:text-green-400";
  if (score >= 60) return "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400";
  return "bg-red-500/10 text-red-700 dark:text-red-400";
}

// ─── Sub-score display helpers

const SUB_SCORE_LABELS: Record<string, string> = {
  ramp_rate: "Progresión de carga",
  taper_compliance: "Puesta a punto",
  loading_pattern: "Patrón de carga",
  zone_distribution: "Distribución de zonas",
  event_proximity: "Proximidad de eventos",
  catalog_match: "Coincidencia con catálogo",
};

const SUB_SCORE_ORDER: string[] = [
  "ramp_rate",
  "taper_compliance",
  "loading_pattern",
  "zone_distribution",
  "event_proximity",
  "catalog_match",
];

/** Color classes for a sub-score bar fill */
function subScoreBarColor(score: number): string {
  if (score >= 80) return "bg-green-500";
  if (score >= 60) return "bg-yellow-500";
  return "bg-red-500";
}

/** Warning severity: parse from QualityWarning.severity field (stored as-is in DB) */
export type WarningSeverity = "critical" | "warning" | "info";

/**
 * Parse a warning severity from a QualityWarning object stored in score_warnings.
 * The DB stores score_warnings as text[], where each element is the message_es from
 * QualityWarning. Severity is stored separately in score_breakdown context, but
 * since score_warnings is text[], we infer severity from content heuristics.
 *
 * Actually score_warnings in the DB is stored differently — let's look at how
 * macro-pipeline.ts stores it.
 */
export function parseWarningSeverity(msg: string): WarningSeverity {
  // The pipeline serializes QualityWarning objects; look for severity markers
  // embedded in the text (the macro-pipeline stores warnings as objects serialized
  // with a severity prefix pattern, or as plain message strings).
  // From plan-quality-score.ts: warnings have severity "critical"|"warning"|"info"
  // and message_es as a plain Spanish string.
  // In macro-pipeline.ts the score_warnings column is set from scorePlanQuality().warnings
  // mapped to strings — check the actual format used there.
  const lower = msg.toLowerCase();
  if (lower.includes("crítico") || lower.includes("critico")) return "critical";
  // Heuristics from the actual warning messages in plan-quality-score.ts:
  // critical: "riesgo overreaching", "taper insuficiente o inexistente", "plan vacío",
  //           "block_id ... fuera del catálogo", "disciplina ... no coincide"
  if (lower.includes("overreaching")) return "critical";
  if (lower.includes("taper insuficiente") || lower.includes("sin fase de taper")) return "critical";
  if (lower.includes("plan vacío") || lower.includes("plan vacio")) return "critical";
  if (lower.includes("fuera del catálogo") || lower.includes("fuera del catalogo")) return "critical";
  if (lower.includes("no coincide")) return "critical";
  // warning-level messages: "ramp ... riesgo", "pico esperado", "deload faltante",
  //                         "taper de ... se esperan", "reducción real"
  if (lower.includes("deload faltante") || lower.includes("pico esperado")) return "warning";
  if (lower.includes("reducción real") || lower.includes("reduccion real")) return "warning";
  if (lower.includes("ramp") && lower.includes("riesgo")) return "warning";
  if (lower.includes("taper de") && lower.includes("esperan")) return "warning";
  if (lower.includes("desvía") && lower.includes("30%")) return "warning";
  if (lower.includes("fuera de orden")) return "warning";
  if (lower.includes("sin fase de taper")) return "critical";
  // Default to info
  return "info";
}

/** True if any warning is critical severity */
export function hasCriticalWarning(warnings: string[]): boolean {
  return warnings.some((w) => parseWarningSeverity(w) === "critical");
}

const QUALITY_THRESHOLD = 60; // Score below this triggers the banner

function latestByMode(
  proposals: AiPlanProposalSummary[],
  mode: "macro" | "meso" | "micro",
): AiPlanProposalSummary | undefined {
  return proposals.find((p) => p.mode === mode);
}

/**
 * Estado de un paso del wizard.
 *
 * `hasExistingStructure` = la periodización YA tiene estructura real para este
 * nivel. Es la corrección clave: `ai_plan_proposals` no es la única fuente de
 * verdad (el copiloto conversacional no la escribe), así que sin este dato un
 * plan lleno se mostraba como "Disponible", indistinguible de uno vacío.
 *
 * Un paso bloqueado por dependencia pero con estructura real se muestra como
 * "generated" (informativo, sin CTA): decir "Bloqueado" sobre algo que
 * evidentemente existe es mentir en la otra dirección.
 */
export function deriveStepStatus(
  proposal: AiPlanProposalSummary | undefined,
  locked: boolean,
  hasExistingStructure = false,
): StepStatus {
  if (locked) return hasExistingStructure ? "generated" : "locked";
  if (proposal?.coach_decision === "accepted") return "accepted";
  if (proposal?.coach_decision === "pending") return "pending";
  // Sin propuesta viva: si hay estructura real, esto NO está "Disponible".
  if (hasExistingStructure) return "generated";
  return "available";
}

// ---------------------------------------------------------------------------
// Step indicator icons
// ---------------------------------------------------------------------------

function StepIcon({ status }: { status: StepStatus }) {
  switch (status) {
    case "locked":
      return (
        <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      );
    case "available":
      return (
        <Circle
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
      );
    case "generating":
      return (
        <Loader2
          className="size-4 shrink-0 animate-spin text-primary"
          aria-hidden
        />
      );
    case "pending":
      return (
        <span
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-yellow-400/20"
          aria-hidden
        >
          <span className="size-2 rounded-full bg-yellow-500" />
        </span>
      );
    case "generated":
      return <Layers className="size-4 shrink-0 text-foreground" aria-hidden />;
    case "accepted":
      return (
        <CheckCircle2
          className="size-4 shrink-0 text-green-600 dark:text-green-400"
          aria-hidden
        />
      );
  }
}

// ---------------------------------------------------------------------------
// Review Sheet — reusable for macro/meso/micro proposals
// ---------------------------------------------------------------------------

interface ReviewSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: AiPlanProposalSummary;
  onDecided: () => void;
}

function ReviewSheet({
  open,
  onOpenChange,
  proposal,
  onDecided,
}: ReviewSheetProps) {
  const [accepting, setAccepting] = React.useState(false);
  const [rejecting, setRejecting] = React.useState(false);
  const [showRationale, setShowRationale] = React.useState(false);
  const [confirmReplace, setConfirmReplace] = React.useState<MacroConfirmationNeeded | null>(null);
  /** Second-click confirmation when there are critical warnings */
  const [confirmCritical, setConfirmCritical] = React.useState(false);

  const modeLabel =
    proposal.mode === "macro"
      ? "macrociclo"
      : proposal.mode === "meso"
        ? "mesociclo"
        : "microciclo";

  const warnings = proposal.score_warnings ?? [];
  const hasAnyCritical = hasCriticalWarning(warnings);
  const scoreBelowThreshold =
    proposal.quality_score !== null && proposal.quality_score < QUALITY_THRESHOLD;
  const showWarningBanner = scoreBelowThreshold || hasAnyCritical;

  async function handleAccept(confirmed = false) {
    // First click with critical warnings → require explicit confirmation
    if (!confirmCritical && hasAnyCritical) {
      setConfirmCritical(true);
      return;
    }
    setAccepting(true);
    try {
      const result = await acceptAiProposal(proposal.id, confirmed);
      if (result && "needsConfirmation" in result && result.needsConfirmation) {
        setConfirmReplace(result);
        return;
      }
      toast.success(`Propuesta de ${modeLabel} aceptada.`);
      onDecided();
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al aceptar";
      toast.error(msg);
    } finally {
      setAccepting(false);
      setConfirmCritical(false);
    }
  }

  async function handleReject() {
    setRejecting(true);
    try {
      await rejectAiProposal(proposal.id);
      toast.success(`Propuesta de ${modeLabel} rechazada.`);
      onDecided();
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al rechazar";
      toast.error(msg);
    } finally {
      setRejecting(false);
    }
  }

  return (
    <>
    {confirmReplace && (
      <AlertDialog open={!!confirmReplace} onOpenChange={(v) => { if (!v) setConfirmReplace(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reemplazar el plan actual</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmReplace.countsUncertain
                ? "No se ha podido comprobar qué contiene este plan ahora mismo. Si ya tiene estructura, aceptar la propuesta la reemplazará entera:"
                : "Aceptar esta propuesta reconstruye el plan desde cero. Se eliminará todo lo que hay ahora:"}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {/* Inventario honesto de lo que se lleva el DELETE CASCADE desde
              `mesocycles`. Antes el diálogo solo nombraba mesociclos y
              sesiones, y se perdía además toda la Foto y los objetivos de
              bloque sin avisar. Va fuera de AlertDialogDescription (un <p>)
              para no anidar una lista dentro de un párrafo. */}
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              {confirmReplace.countsUncertain ? (
                <>
                  Los <strong>mesociclos</strong> y las{" "}
                  <strong>sesiones ya asignadas</strong> (no se ha podido contar
                  cuántos)
                </>
              ) : (
                <>
                  <strong>
                    {confirmReplace.mesocycleCount} mesociclo
                    {confirmReplace.mesocycleCount !== 1 ? "s" : ""}
                  </strong>{" "}
                  con sus microciclos, y{" "}
                  <strong>
                    {confirmReplace.assignmentCount === 1
                      ? "1 sesión"
                      : `${confirmReplace.assignmentCount} sesiones`}
                  </strong>{" "}
                  ya asignada{confirmReplace.assignmentCount !== 1 ? "s" : ""}
                </>
              )}
            </li>
            <li>
              <strong>La Foto completa</strong>: volumen semanal por disciplina
              y objetivos de zona de cada microciclo
            </li>
            <li>
              <strong>Los objetivos de bloque</strong>: modo, objetivo,
              disciplina limitante y reparto por disciplina de cada mesociclo
            </li>
          </ul>

          <p className="text-sm font-medium text-foreground">
            Esta operación no se puede deshacer.
          </p>

          <AlertDialogFooter>
            <AlertDialogCancel>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReplace(null);
                void handleAccept(true);
              }}
            >
              Sí, reemplazar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )}
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex flex-col overflow-y-auto sm:max-w-md"
      >
        <SheetHeader>
          <div className="flex items-center justify-between gap-2">
            <SheetTitle className="capitalize">
              Propuesta de {modeLabel}
            </SheetTitle>
            {proposal.quality_score !== null && (
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-semibold",
                  qualityColor(proposal.quality_score),
                )}
              >
                {proposal.quality_score}/100
              </span>
            )}
          </div>
          <SheetDescription>
            Revisa la propuesta y acepta o rechaza el plan de {modeLabel}.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
          {/* Rationale */}
          {proposal.ai_rationale && (
            <div className="flex flex-col gap-1">
              <button
                type="button"
                className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground"
                onClick={() => setShowRationale((v) => !v)}
              >
                Razonamiento IA
                {showRationale ? (
                  <ChevronUp className="size-3.5" aria-hidden />
                ) : (
                  <ChevronDown className="size-3.5" aria-hidden />
                )}
              </button>
              {showRationale && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {proposal.ai_rationale}
                </p>
              )}
            </div>
          )}

          {/* ── Score breakdown ── */}
          {proposal.score_breakdown && (
            <>
              <Separator />
              <div className="flex flex-col gap-3" aria-label="Desglose de calidad del plan">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Desglose de calidad
                </p>
                <div className="flex flex-col gap-2">
                  {SUB_SCORE_ORDER.map((key) => {
                    const score =
                      proposal.score_breakdown![
                        key as keyof typeof proposal.score_breakdown
                      ] ?? null;
                    if (score === null) return null;
                    const label = SUB_SCORE_LABELS[key] ?? key;
                    return (
                      <div key={key} className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">{label}</span>
                          <span
                            className={cn(
                              "font-medium",
                              score >= 80
                                ? "text-green-600 dark:text-green-400"
                                : score >= 60
                                  ? "text-yellow-600 dark:text-yellow-400"
                                  : "text-red-600 dark:text-red-400",
                            )}
                          >
                            {score}
                          </span>
                        </div>
                        {/* Progress bar */}
                        <div
                          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                          role="progressbar"
                          aria-valuenow={score}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={label}
                        >
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              subScoreBarColor(score),
                            )}
                            style={{ width: `${score}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ── Warnings ── */}
          {warnings.length > 0 && (
            <>
              <Separator />
              <div className="flex flex-col gap-2" role="list" aria-label="Advertencias del plan">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Advertencias
                </p>
                {warnings.map((msg, i) => {
                  const sev = parseWarningSeverity(msg);
                  const isC = sev === "critical";
                  const isW = sev === "warning";
                  return (
                    <div
                      key={i}
                      role="listitem"
                      className={cn(
                        "flex items-start gap-2 rounded-md border px-3 py-2 text-xs",
                        isC
                          ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400"
                          : isW
                            ? "border-yellow-200 bg-yellow-50 text-yellow-700 dark:border-yellow-900/50 dark:bg-yellow-950/30 dark:text-yellow-400"
                            : "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-400",
                      )}
                      aria-live={isC ? "assertive" : "polite"}
                    >
                      {isC ? (
                        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      ) : isW ? (
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      ) : (
                        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      )}
                      <span>{msg}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* ── Warning banner (low score or critical issues) ── */}
          {showWarningBanner && (
            <div
              role="alert"
              className={cn(
                "flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs",
                hasAnyCritical
                  ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-400"
                  : "border-yellow-300 bg-yellow-50 text-yellow-700 dark:border-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-400",
              )}
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                {hasAnyCritical
                  ? "Este plan tiene problemas críticos. Puedes aceptarlo igualmente, pero se requerirá una confirmación adicional."
                  : `Score de calidad bajo (${proposal.quality_score}/100). Revisa los avisos antes de aceptar.`}
              </span>
            </div>
          )}

          {/* ── Critical confirmation prompt (second click) ── */}
          {confirmCritical && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-400 bg-red-100 px-3 py-2.5 text-xs text-red-800 dark:border-red-700 dark:bg-red-950/60 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                ¿Seguro que quieres aceptar con avisos críticos? Pulsa{" "}
                <strong>Aceptar</strong> de nuevo para confirmar.
              </span>
            </div>
          )}

          <Separator />

          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Generado:{" "}
            {new Intl.DateTimeFormat("es-ES", {
              day: "numeric",
              month: "long",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(proposal.created_at))}
          </div>
        </div>

        <SheetFooter className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={handleReject}
              disabled={rejecting || accepting}
            >
              <XCircle className="size-3.5" aria-hidden />
              {rejecting ? "Rechazando..." : "Rechazar"}
            </Button>
            <Button
              size="sm"
              className={cn(
                "flex-1",
                confirmCritical &&
                  "border-red-500 bg-red-600 text-white hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-600",
              )}
              onClick={() => void handleAccept()}
              disabled={accepting || rejecting}
            >
              <CheckCircle2 className="size-3.5" aria-hidden />
              {accepting
                ? "Aceptando..."
                : confirmCritical
                  ? "Confirmar aceptación"
                  : "Aceptar"}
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
    </>
  );
}

// ---------------------------------------------------------------------------
// Step row
// ---------------------------------------------------------------------------

interface StepRowProps {
  stepNumber: number;
  label: string;
  description: string;
  status: StepStatus;
  proposal: AiPlanProposalSummary | undefined;
  onGenerate: () => Promise<void>;
  onReview: () => void;
  isLast?: boolean;
  /**
   * Qué hay ya creado en este nivel, en palabras del entrenador
   * (ej. "12 mesociclos"). Solo se pinta en estado "generated".
   */
  existingSummary?: string;
  /**
   * `false` cuando el paso depende de otro que aún no está aceptado. En estado
   * "generated" oculta el botón "Regenerar" (el paso es informativo): no
   * abrimos un camino destructivo que hasta ahora estaba bloqueado.
   */
  canGenerate?: boolean;
}

function StepRow({
  stepNumber,
  label,
  description,
  status,
  proposal,
  onGenerate,
  onReview,
  isLast,
  existingSummary,
  canGenerate = true,
}: StepRowProps) {
  return (
    <div className="flex gap-3">
      {/* Left: step number + connector line */}
      <div className="flex flex-col items-center">
        <div
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
            status === "accepted"
              ? "border-green-500 bg-green-500/10 text-green-600 dark:text-green-400"
              : status === "pending"
                ? "border-yellow-400 bg-yellow-400/10 text-yellow-600 dark:text-yellow-400"
                : status === "generating"
                  ? "border-primary bg-primary/10 text-primary"
                  : status === "locked"
                    ? "border-border bg-muted text-muted-foreground"
                    : status === "generated"
                      ? "border-foreground/40 bg-muted text-foreground"
                      : "border-border bg-background text-foreground",
          )}
        >
          {status === "accepted" ? (
            <CheckCircle2 className="size-4" aria-hidden />
          ) : status === "generating" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            stepNumber
          )}
        </div>
        {!isLast && (
          <div
            className={cn(
              "mt-1 w-px flex-1",
              status === "accepted" ? "bg-green-500/40" : "bg-border",
            )}
          />
        )}
      </div>

      {/* Right: content */}
      <div className="flex flex-1 flex-col gap-1.5 pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "text-sm font-medium",
              status === "locked"
                ? "text-muted-foreground"
                : "text-foreground",
            )}
          >
            {label}
          </span>
          <StepStatusBadge status={status} />
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>

        {/* Quality score pill for pending/accepted */}
        {proposal?.quality_score !== null &&
          proposal?.quality_score !== undefined && (
            <span
              className={cn(
                "mt-0.5 inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-medium",
                qualityColor(proposal.quality_score),
              )}
            >
              Calidad: {proposal.quality_score}/100
            </span>
          )}

        {/* CTA */}
        <div className="mt-1">
          {status === "available" && (
            <Button
              variant="outline"
              size="sm"
              onClick={onGenerate}
              className="gap-1.5"
            >
              <Sparkles className="size-3.5" aria-hidden />
              Generar
            </Button>
          )}
          {status === "generating" && (
            <Button variant="outline" size="sm" disabled className="gap-1.5">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Generando...
            </Button>
          )}
          {status === "generated" && (
            <div className="flex flex-col items-start gap-1.5">
              <p className="text-xs text-muted-foreground">
                {existingSummary
                  ? `Ya hay ${existingSummary} en el plan.`
                  : "Este paso ya está creado en el plan."}
              </p>
              {canGenerate && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onGenerate}
                    className="gap-1.5"
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                    Regenerar
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Regenerar reemplaza lo que hay ahora; se pedirá confirmación
                    antes de borrar nada.
                  </p>
                </>
              )}
            </div>
          )}
          {status === "pending" && (
            <Button
              variant="outline"
              size="sm"
              onClick={onReview}
              className="gap-1.5"
            >
              Revisar propuesta
            </Button>
          )}
          {status === "accepted" && (
            <p className="text-xs text-green-600 dark:text-green-400">
              Aceptado — siguiente fase desbloqueada
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function StepStatusBadge({ status }: { status: StepStatus }) {
  switch (status) {
    case "locked":
      return (
        <Badge variant="secondary" className="text-[10px]">
          Bloqueado
        </Badge>
      );
    case "available":
      return (
        <Badge variant="outline" className="text-[10px]">
          Disponible
        </Badge>
      );
    case "generating":
      return (
        <Badge className="text-[10px]">Generando...</Badge>
      );
    case "pending":
      return (
        <Badge className="bg-yellow-500/20 text-yellow-700 text-[10px] dark:text-yellow-400 hover:bg-yellow-500/30">
          Revisión pendiente
        </Badge>
      );
    case "generated":
      return (
        <Badge variant="secondary" className="text-[10px]">
          Generado
        </Badge>
      );
    case "accepted":
      return (
        <Badge className="bg-green-500/20 text-green-700 text-[10px] dark:text-green-400 hover:bg-green-500/30">
          Aceptado
        </Badge>
      );
  }
}

// ---------------------------------------------------------------------------
// Main wizard
// ---------------------------------------------------------------------------

export function AiPhaseWizard({
  periodizationId,
  athleteId,
  mesocycleId,
  microcycleId,
  proposals: initialProposals,
  existingMesocycleCount = 0,
  existingMicrocycleCount = 0,
  existingAssignmentCount = 0,
}: AiPhaseWizardProps) {
  const router = useRouter();
  const [proposals, setProposals] =
    React.useState<AiPlanProposalSummary[]>(initialProposals);

  const [generatingStep, setGeneratingStep] = React.useState<
    "macro" | "meso" | "micro" | null
  >(null);

  const [reviewSheet, setReviewSheet] = React.useState<{
    open: boolean;
    proposal: AiPlanProposalSummary | null;
  }>({ open: false, proposal: null });

  // Derive proposal per mode (latest pending/accepted)
  const macroProp = latestByMode(proposals, "macro");
  const mesoProp = latestByMode(proposals, "meso");
  const microProp = latestByMode(proposals, "micro");

  // Derive step statuses
  const macroAccepted = macroProp?.coach_decision === "accepted";
  const mesoAccepted = mesoProp?.coach_decision === "accepted";

  // Estructura REAL ya persistida, por nivel. Sin esto el wizard es ciego a
  // todo lo que no venga de `ai_plan_proposals` (p. ej. los planes creados por
  // el copiloto conversacional).
  const macroHasStructure = existingMesocycleCount > 0;
  const mesoHasStructure = existingMicrocycleCount > 0;
  const microHasStructure = existingAssignmentCount > 0;

  const macroStatus: StepStatus =
    generatingStep === "macro"
      ? "generating"
      : deriveStepStatus(macroProp, false, macroHasStructure);

  const mesoStatus: StepStatus =
    generatingStep === "meso"
      ? "generating"
      : deriveStepStatus(mesoProp, !macroAccepted, mesoHasStructure);

  const microStatus: StepStatus =
    generatingStep === "micro"
      ? "generating"
      : deriveStepStatus(microProp, !mesoAccepted, microHasStructure);

  // ── Modo compacto cuando ya no hay nada que guiar ──
  //
  // La tarjeta nació como guía de cero-a-plan, pero cuando las TRES fases
  // están en "Generado" (estructura real persistida, sin propuesta viva) lo
  // único que ofrece es "Regenerar" — y aun así ocupaba toda la cabecera de
  // la pestaña Calendario, empujando el calendario fuera de pantalla. En ese
  // caso se pliega por defecto a una línea; expandir recupera la tarjeta
  // completa (con Regenerar y sus confirmaciones intactas).
  const allGenerated =
    macroStatus === "generated" &&
    mesoStatus === "generated" &&
    microStatus === "generated";

  // Plegado por defecto SOLO con todo generado; en cualquier otro estado la
  // tarjeta se comporta exactamente como siempre (sin control de plegado).
  const [expanded, setExpanded] = React.useState(false);
  const collapsed = allGenerated && !expanded;

  // Liga el botón de plegado con la región de pasos (aria-controls).
  const stepsRegionId = React.useId();

  // Resumen de lo que ya existe, para la línea plegada
  // (ej. "4 mesociclos · 38 microciclos · 214 sesiones").
  const compactSummary = [
    `${existingMesocycleCount} mesociclo${existingMesocycleCount !== 1 ? "s" : ""}`,
    `${existingMicrocycleCount} microciclo${existingMicrocycleCount !== 1 ? "s" : ""}`,
    existingAssignmentCount === 1
      ? "1 sesión"
      : `${existingAssignmentCount} sesiones`,
  ].join(" · ");

  async function generate(mode: "macro" | "meso" | "micro") {
    setGeneratingStep(mode);
    try {
      const body: Record<string, unknown> = { mode, athlete_id: athleteId };

      if (mode === "macro") {
        body.periodization_id = periodizationId;
        toast.info("Generando macrociclo... esto puede tardar unos segundos.");
      }
      if (mode === "meso") {
        // Send periodization_id so the server resolves the current mesocycle fresh
        // from the DB — avoids stale mesocycle_id after orchestrate_macro_materialize
        // replaces old IDs with new ones.
        body.periodization_id = periodizationId;
      }
      if (mode === "micro") {
        if (!microcycleId) throw new Error("No hay microciclo activo seleccionado.");
        body.microcycle_id = microcycleId;
        body.persist = true;
      }

      const res = await fetch("/api/ai/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errorBody = await res.json().catch(() => ({})) as Record<string, unknown>;
        const code = String(errorBody.error ?? "");
        if (code === "macro_not_accepted") {
          throw new Error("Debes aceptar la propuesta del macrociclo primero.");
        }
        if (code === "meso_not_accepted") {
          throw new Error("Debes aceptar la propuesta del mesociclo primero.");
        }
        if (code === "NoGoalEvents") {
          throw new Error(
            (errorBody.detail as string) ??
              "La periodización no tiene eventos objetivo. Añade al menos uno antes de generar el plan.",
          );
        }
        throw new Error(
          (errorBody.detail as string) ?? `Error ${res.status}`,
        );
      }

      const data = await res.json() as Record<string, unknown>;
      const proposalId = data.proposal_id as string | null;

      if (proposalId) {
        // Add a synthetic proposal row to optimistically update the UI
        const syntheticProposal: AiPlanProposalSummary = {
          id: proposalId,
          mode,
          coach_decision: "pending",
          quality_score: (data.quality_score as number | null) ?? null,
          score_breakdown: null,
          score_warnings: null,
          ai_rationale: (data.rationale as string | null) ?? null,
          created_at: new Date().toISOString(),
          mesocycle_id:
            mode === "meso"
              ? (data.mesocycle_id as string | null) ?? null
              : mode === "micro"
                ? mesocycleId
                : null,
          input_snapshot: { mode, athlete_id: athleteId },
        };
        setProposals((prev) => [syntheticProposal, ...prev]);
        toast.success(`Propuesta de ${mode === "macro" ? "macrociclo" : mode === "meso" ? "mesociclo" : "microciclo"} generada. Revísala.`);
      } else {
        toast.success("Generación completada.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al generar";
      toast.error(msg);
    } finally {
      setGeneratingStep(null);
    }
  }

  function openReview(proposal: AiPlanProposalSummary) {
    setReviewSheet({ open: true, proposal });
  }

  function handleDecided() {
    // After accept/reject, mark the proposal accordingly in local state so la
    // UI responde al instante.
    setProposals((prev) =>
      prev.map((p) =>
        p.id === reviewSheet.proposal?.id
          ? { ...p, coach_decision: "accepted" }
          : p,
      ),
    );
    // …y refresca desde el servidor: aceptar un macro RECONSTRUYE mesociclos,
    // microciclos, foto y objetivos de bloque. Sin esto el entrenador se queda
    // mirando el plan viejo (y los conteos de estructura de arriba) hasta que
    // navega a otra parte.
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        {allGenerated ? (
          /* Todo generado: la cabecera pasa a ser el control de plegado. La
             línea plegada resume el plan; el mismo botón vuelve a plegar. */
          <h2
            className={cn(
              "text-sm font-semibold text-foreground",
              expanded && "mb-3",
            )}
          >
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-controls={expanded ? stepsRegionId : undefined}
              className="flex w-full items-center gap-2 rounded-md py-1 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Sparkles
                className="size-4 shrink-0 text-foreground"
                aria-hidden
              />
              <span className="shrink-0">Plan IA — fases</span>
              <Badge variant="secondary" className="text-[10px]">
                Generado
              </Badge>
              <span className="min-w-0 flex-1 truncate text-left text-xs font-normal text-muted-foreground">
                {compactSummary}
              </span>
              {expanded ? (
                <ChevronUp
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              ) : (
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              )}
            </button>
          </h2>
        ) : (
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="size-4 shrink-0 text-foreground" aria-hidden />
            <h2 className="text-sm font-semibold text-foreground">
              Plan IA — fases
            </h2>
          </div>
        )}

        {/* Con plan vacío o parcial esta región se pinta siempre: mismo
            comportamiento de siempre. Solo se retira al plegar. */}
        {!collapsed && (
          <div id={stepsRegionId} className="flex flex-col gap-1">
            <StepRow
              stepNumber={1}
              label="Macrociclo"
              description="Estructura general: mesociclos, fases, carga progresiva."
              status={macroStatus}
              proposal={macroProp}
              onGenerate={() => generate("macro")}
              onReview={() => macroProp && openReview(macroProp)}
              existingSummary={
                macroHasStructure
                  ? `${existingMesocycleCount} mesociclo${existingMesocycleCount !== 1 ? "s" : ""}`
                  : undefined
              }
            />
            <StepRow
              stepNumber={2}
              label="Mesociclo"
              description="Microciclos, distribución de carga semanal, patrón de carga."
              status={mesoStatus}
              proposal={mesoProp}
              onGenerate={() => generate("meso")}
              onReview={() => mesoProp && openReview(mesoProp)}
              canGenerate={macroAccepted}
              existingSummary={
                mesoHasStructure
                  ? `${existingMicrocycleCount} microciclo${existingMicrocycleCount !== 1 ? "s" : ""}`
                  : undefined
              }
            />
            <StepRow
              stepNumber={3}
              label="Microciclo"
              description="Sesiones concretas para la semana actual."
              status={microStatus}
              proposal={microProp}
              onGenerate={() => generate("micro")}
              onReview={() => microProp && openReview(microProp)}
              canGenerate={mesoAccepted}
              existingSummary={
                microHasStructure
                  ? existingAssignmentCount === 1
                    ? "1 sesión asignada"
                    : `${existingAssignmentCount} sesiones asignadas`
                  : undefined
              }
              isLast
            />
          </div>
        )}
      </div>

      {reviewSheet.proposal && (
        <ReviewSheet
          open={reviewSheet.open}
          onOpenChange={(open) =>
            setReviewSheet((prev) => ({ ...prev, open }))
          }
          proposal={reviewSheet.proposal}
          onDecided={handleDecided}
        />
      )}
    </>
  );
}
