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
} from "@/app/(app)/periodization/proposals-actions";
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
/* Acción masiva: gris con su motivo, nunca desaparecida                       */
/* -------------------------------------------------------------------------- */

/**
 * Motivo por el que "Aceptar todo" NO aplica a un grupo sin `batch_id`. La
 * aceptación en bloque va por lote (RPC `accept_batch_atomic`, ver
 * app/(app)/periodization/proposals-actions.ts), y hay propuestas que nacen SIN lote:
 * las que crea el copiloto de una en una (`lib/ai/tools.ts`, `batch_id ?? null`)
 * y las del MCP. Antes el botón simplemente no se pintaba para ellas.
 */
const MOTIVO_SIN_LOTE =
  "Estas propuestas no llegaron en un lote (las creó el copiloto una a una): acéptalas de una en una.";

/** Motivo por el que "Aceptar todo el plan" no aplica: no hay ni un lote que barrer. */
const MOTIVO_PLAN_SIN_LOTES =
  "Ninguna propuesta pendiente llegó en un lote, y aceptar en bloque va por lote: acéptalas de una en una.";

/**
 * "1 semana" / "3 semanas". Los textos del barrido de plan tenían el plural
 * FIJO ("de N semanas", "las N propuestas") porque el control sólo se pintaba
 * con ≥2 lotes y nunca podían valer 1. Ahora se pinta siempre que haya algo
 * pendiente, así que el 1 sí llega a pantalla.
 */
function conteo(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/**
 * Botón de acción masiva que, cuando NO aplica, se queda GRIS CON SU MOTIVO en
 * vez de desaparecer.
 *
 * Antes, "Aceptar todo" (del lote) y "Aceptar/Rechazar todo el plan" (de la
 * cabecera) se ocultaban en silencio —el primero sin `batch_id`, los segundos
 * con menos de dos lotes—, así que el mismo panel enseñaba a veces dos botones
 * y a veces uno sin decir por qué. Un control que va y viene sin explicación es
 * peor que uno apagado: no se puede aprender la regla.
 *
 * El `title` va en un `<span>` ENVOLVENTE y no en el propio `<Button>`: la
 * variante de botón del repo lleva `disabled:pointer-events-none`
 * (components/ui/button.tsx), así que un `title` en el botón deshabilitado no
 * llega a mostrarse nunca. El span sí recibe el hover. El mismo motivo va
 * dentro del `aria-label` para quien no ve tooltips.
 */
function BulkActionButton({
  label,
  ariaLabel,
  icon,
  onClick,
  busy,
  disabledReason,
  variant = "default",
}: {
  label: string;
  ariaLabel: string;
  icon: React.ReactNode;
  onClick: () => void;
  /** Hay una acción masiva en curso: todos los botones del grupo se apagan. */
  busy: boolean;
  /** `null` = el botón aplica. Texto = no aplica, y éste es el porqué. */
  disabledReason: string | null;
  variant?: "default" | "ghost";
}) {
  const button = (
    <Button
      variant={variant}
      size="sm"
      disabled={busy || disabledReason !== null}
      onClick={onClick}
      className={cn(
        "h-6 gap-1 px-2 text-xs",
        variant === "ghost" && "text-muted-foreground",
      )}
      aria-label={
        disabledReason ? `${ariaLabel}. ${disabledReason}` : ariaLabel
      }
    >
      {icon}
      {label}
    </Button>
  );

  if (disabledReason === null) return button;
  return (
    <span title={disabledReason} className="inline-flex">
      {button}
    </span>
  );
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
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Semana del {batchLabel}
          </span>
          <Badge variant="secondary" className="text-xs tabular-nums">
            {proposals.length} propuesta{proposals.length !== 1 ? "s" : ""}
          </Badge>
        </div>
        {bulkStatus !== "done" ? (
          <div className="flex items-center gap-1.5">
            <BulkActionButton
              variant="ghost"
              label="Rechazar todo"
              ariaLabel="Rechazar todas las propuestas del lote"
              busy={isBusy}
              disabledReason={null}
              onClick={handleRejectAll}
              icon={
                bulkStatus === "rejecting" ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <X className="size-3" aria-hidden />
                )
              }
            />
            {/* Sin `batch_id` este botón ya no desaparece: se queda gris con
                el motivo (ver MOTIVO_SIN_LOTE). El rechazo sí funciona
                siempre, porque va por proposal_id. */}
            <BulkActionButton
              label="Aceptar todo"
              ariaLabel="Aceptar todas las propuestas del lote"
              busy={isBusy}
              disabledReason={batchId ? null : MOTIVO_SIN_LOTE}
              onClick={handleAcceptAll}
              icon={
                bulkStatus === "accepting" ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <Check className="size-3" aria-hidden />
                )
              }
            />
          </div>
        ) : (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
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
          Todas las propuestas de este lote han sido procesadas.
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
 *
 * ES DONDE ACABA "Generar semana con IA": el endpoint
 * (POST /api/ai/generate-week-v2, y también las herramientas del copiloto)
 * escribe en `ai_workout_proposals` con `status:'pending'` y NO toca
 * `workout_assignments` — el calendario del plan no se mueve hasta que el
 * coach acepta aquí. Ese hecho, que antes sólo vivía en un toast que se
 * desvanece, ahora se dice en la propia cabecera del panel.
 *
 * Proposals are grouped by batch_id. Each batch has "Accept all" / "Reject
 * all" bulk actions, y la cabecera ofrece "Aceptar/Rechazar todo el plan"
 * SIEMPRE que haya algo pendiente: una confirmación (AlertDialog con los
 * conteos reales) que barre TODOS los lotes pendientes del plan en una sola
 * server action (accept_batch_atomic secuencial por lote, continue-on-error).
 * Gap #6 of docs/specs/autoria-directa-entrenador/diagnostico.md §3.
 *
 * Ningún botón masivo se OCULTA por no aplicar: se queda gris con el motivo
 * a la vista (ver `BulkActionButton`). Aceptar en bloque va por lote y
 * rechazar por proposal_id, así que lo que aplica depende de si las
 * propuestas traen `batch_id` — y eso hay que decirlo, no esconderlo.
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

  // Los controles de PLAN se pintan siempre que haya algo pendiente que
  // barrer, y no sólo con ≥2 lotes como antes: con un lote hacían exactamente
  // lo mismo que el "Aceptar todo" de ese lote, sí, pero aparecer y
  // desaparecer sin motivo visible le costaba al coach una regla que no podía
  // deducir. Lo que sí cambia con los datos es si el de ACEPTAR aplica: barre
  // por lote, así que sin ni un lote se queda gris con su motivo
  // (MOTIVO_PLAN_SIN_LOTES). El de RECHAZAR va por proposal_id y siempre
  // aplica — incluidas las propuestas sin lote.
  const planAcceptReason =
    planSummary.batchCount === 0 ? MOTIVO_PLAN_SIN_LOTES : null;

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
      // Ancla estable: es el sitio donde se revisa TODO lo que genera la IA
      // semanal, y vive en la pestaña "Calendario". `scroll-mt` para que la
      // cabecera sticky de la página no se lo coma al saltar aquí.
      id="propuestas-ia"
      aria-labelledby="ai-proposals-heading"
      className="scroll-mt-24 rounded-md border border-border bg-card p-3"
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
            className="font-mono text-xs tabular-nums"
          >
            {visibleCount}
          </Badge>
        ) : null}
        {visibleCount > 0 ? (
          <div className="ml-auto flex items-center gap-1.5">
            <BulkActionButton
              variant="ghost"
              label="Rechazar todo el plan"
              ariaLabel="Rechazar todas las propuestas pendientes del plan"
              busy={planBusy}
              disabledReason={null}
              onClick={() => setPlanConfirm("reject")}
              icon={
                planAction === "rejecting" ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <X className="size-3" aria-hidden />
                )
              }
            />
            <BulkActionButton
              label="Aceptar todo el plan"
              ariaLabel="Aceptar todas las propuestas pendientes del plan"
              busy={planBusy}
              disabledReason={planAcceptReason}
              onClick={() => setPlanConfirm("accept")}
              icon={
                planAction === "accepting" ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <Check className="size-3" aria-hidden />
                )
              }
            />
          </div>
        ) : null}
      </div>

      {/* QUÉ ES ESTO, en una línea. La IA no escribe en el calendario: deja
          propuestas pendientes, y el plan no se mueve hasta que el coach las
          acepta aquí. Sin esta frase, la única señal de lo que había pasado
          era un toast que se desvanece. */}
      {visibleCount > 0 ? (
        <p className="mb-3 text-xs text-muted-foreground">
          La IA las <span className="text-foreground">propone</span>: el
          calendario del plan no cambia hasta que las aceptes. Al aceptar una
          semana, sus entrenos se colocan en sus días.
        </p>
      ) : null}

      {/* Estado vacío. Antes decía «Pulsa **Generar semana**…» con el nombre
          del botón en negrita y color de primer plano: parecía un botón, no
          lo era, y no había ninguno que pulsar en este panel. Ahora es texto
          corriente que NOMBRA los dos controles (entre comillas, como se cita
          un rótulo) y dice dónde están. Un botón de verdad aquí no es
          posible: este panel recibe las propuestas del plan entero, no sabe a
          qué semana pedirle una. */}
      {visibleCount === 0 ? (
        <p className="text-xs text-muted-foreground">
          Aquí aparecen los entrenos que propone la IA, agrupados por semana.
          Se piden desde el calendario, más abajo: «Generar semana» en la fila
          de una semana, o «Generar semanas (IA)» en la cabecera de un
          mesociclo para varias de una vez.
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
                  {planSummary.totalPending === 1
                    ? "Se descartará "
                    : "Se descartarán "}
                  {conteo(
                    planSummary.totalPending,
                    "propuesta pendiente",
                    "propuestas pendientes",
                  )}{" "}
                  del plan
                  {planSummary.unbatchedCount > 0
                    ? " (incluidas las que no pertenecen a ningún lote)"
                    : ""}
                  . No se toca nada ya aceptado o editado.
                </>
              ) : (
                <>
                  {planSummary.proposalCountInBatches === 1
                    ? "Se aceptará "
                    : "Se aceptarán "}
                  {conteo(
                    planSummary.proposalCountInBatches,
                    "propuesta pendiente",
                    "propuestas pendientes",
                  )}{" "}
                  de {conteo(planSummary.batchCount, "semana", "semanas")}.
                  Cada semana se acepta de forma atómica; si una falla, las
                  demás continúan.
                  {planSummary.unbatchedCount > 0
                    ? ` ${conteo(planSummary.unbatchedCount, "propuesta", "propuestas")} sin lote no se toca${planSummary.unbatchedCount !== 1 ? "n" : ""} — revísala${planSummary.unbatchedCount !== 1 ? "s" : ""} una a una.`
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
                ? `Rechazar ${conteo(planSummary.totalPending, "propuesta", "propuestas")}`
                : `Aceptar ${conteo(planSummary.proposalCountInBatches, "propuesta", "propuestas")} de ${conteo(planSummary.batchCount, "semana", "semanas")}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
