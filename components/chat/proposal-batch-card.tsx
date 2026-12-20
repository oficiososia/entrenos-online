"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Layers,
  Loader2,
  RotateCw,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  ProposalCard,
  type ProposalCardData,
  type ProposalSessionSummary,
  type ProposalStatus,
  type ProposalWorkoutSummary,
  formatScheduledDate,
} from "@/components/chat/proposal-card";
import {
  acceptProposalBatch,
  rejectProposal,
  undoProposalAcceptance,
} from "@/app/(app)/periodization/proposals-actions";
import {
  getWorkoutSummary,
  type WorkoutSummary,
} from "@/app/(app)/periodization/copilot-card-actions";
import { disciplineLabel, formatNumber } from "@/lib/format";
import { UNDO_WINDOW_SECONDS } from "@/lib/schemas/proposals";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

interface BatchProposalIn {
  proposal_id: string;
  scheduled_date: string;
  /** Una propuesta lleva workout_id (bloque suelto) o session_id (sesión envuelta). */
  workout_id: number | null;
  session_id?: string | null;
  rationale?: string | null;
  /** Algunos backends pueden embeber el resumen del workout. */
  workout_summary?: ProposalWorkoutSummary;
  /** Cuando es sesión envuelta, viene el resumen aquí. */
  session_summary?: ProposalSessionSummary;
}

export interface ProposalBatchCardData {
  batch_id: string;
  proposals: BatchProposalIn[];
  hours_total: number;
  distribution_by_discipline: Record<string, number>;
  warnings?: string[] | null;
  notes?: string | null;
}

export interface ProposalBatchCardProps {
  batch: ProposalBatchCardData;
  /** Zonas del atleta destinatario — propagadas a cada ProposalCard. */
  athleteZones?: AthleteDisciplineZones[];
}

/** Estado de carga del resumen de workout de una fila (solo bloques sueltos). */
type SummaryStatus = "ok" | "loading" | "error";

interface ProposalRowState {
  proposal_id: string;
  scheduled_date: string;
  rationale: string | null;
  /** Necesario para reintentar la carga del resumen de una fila concreta. */
  workout_id: number | null;
  workout_summary: ProposalWorkoutSummary | null;
  session_summary: ProposalSessionSummary | null;
  status: ProposalStatus;
  /**
   * "ok"      → hay resumen embebido/cargado, o no hay nada que cargar.
   * "loading" → resumen en vuelo (bloque suelto sin summary aún).
   * "error"   → la carga del resumen falló; la fila ofrece reintentar y, aun
   *             así, permite Aceptar/Rechazar (que solo necesitan proposal_id).
   */
  summaryStatus: SummaryStatus;
}

/** Estado inicial del resumen según lo que traiga la propuesta. */
function initialSummaryStatus(p: BatchProposalIn): SummaryStatus {
  if (p.workout_summary || p.session_summary) return "ok";
  if (p.workout_id != null) return "loading";
  // Sin workout_id y sin summary: no hay nada que cargar; la tarjeta se
  // renderiza igualmente (fecha + Aceptar/Rechazar), nunca colgada en spinner.
  return "ok";
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function summaryFromAction(w: WorkoutSummary): ProposalWorkoutSummary {
  return {
    id: w.id,
    description: w.description,
    discipline: w.discipline,
    zone: w.zone,
    objective: w.objective,
    level: w.level,
    variation_index: w.variation_index,
    target_duration_seconds: w.target_duration_seconds,
    target_volume_meters: w.target_volume_meters,
  };
}

/**
 * Horas con COMA, y sin el `,0` de los enteros. Escribía
 * `.toFixed(1).replace(/\.0$/, "")` — punto inglés en el resumen que el
 * copiloto le enseña antes de aceptar un lote. `formatNumber` es la fuente
 * única de la coma decimal (`lib/format.ts`).
 */
function formatHours(h: number): string {
  return `${formatNumber(h, Number.isInteger(h) ? 0 : 1)} h`;
}

/* -------------------------------------------------------------------------- */
/* Hook: batch undo countdown                                                  */
/* -------------------------------------------------------------------------- */

function useUndoCountdown(active: boolean, onExpire: () => void): number {
  const [remaining, setRemaining] = React.useState<number>(UNDO_WINDOW_SECONDS);

  // Cada vez que se (re)arma la cuenta atrás vuelve a la ventana completa
  // (ajuste de estado durante el render, no en un efecto).
  const [armado, setArmado] = React.useState({ active, onExpire });
  if (armado.active !== active || armado.onExpire !== onExpire) {
    setArmado({ active, onExpire });
    setRemaining(UNDO_WINDOW_SECONDS);
  }

  React.useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const interval = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - start) / 1000);
      const rem = Math.max(0, UNDO_WINDOW_SECONDS - elapsedSec);
      setRemaining(rem);
      if (rem <= 0) {
        window.clearInterval(interval);
        onExpire();
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [active, onExpire]);

  return remaining;
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

export function ProposalBatchCard({
  batch,
  athleteZones,
}: ProposalBatchCardProps) {
  const [rows, setRows] = React.useState<ProposalRowState[]>(() =>
    batch.proposals.map((p) => ({
      proposal_id: p.proposal_id,
      scheduled_date: p.scheduled_date,
      rationale: p.rationale ?? null,
      workout_id: p.workout_id ?? null,
      workout_summary: p.workout_summary ?? null,
      session_summary: p.session_summary ?? null,
      status: "pending" as ProposalStatus,
      summaryStatus: initialSummaryStatus(p),
    })),
  );
  const [batchAccepting, setBatchAccepting] = React.useState(false);
  const [batchRejecting, setBatchRejecting] = React.useState(false);
  const [batchUndoing, setBatchUndoing] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);

  // Aplica el resultado de una carga de resumen a todas las filas de ese
  // workout_id: éxito → summary + "ok"; fallo → "error" (fila reintenta-able).
  const applyFetchedSummary = React.useCallback(
    (workoutId: number, summary: ProposalWorkoutSummary | null) => {
      setRows((prev) =>
        prev.map((row) => {
          if (row.workout_id !== workoutId) return row;
          if (row.workout_summary || row.session_summary) return row;
          return summary
            ? { ...row, workout_summary: summary, summaryStatus: "ok" }
            : { ...row, summaryStatus: "error" };
        }),
      );
    },
    [],
  );

  // Fetch missing workout summaries on mount (solo bloques sueltos sin summary).
  // Un fallo marca la fila como "error" (no la deja colgada en spinner): la fila
  // ofrece reintentar y permite Aceptar/Rechazar igualmente.
  React.useEffect(() => {
    const idsToFetch = Array.from(
      new Set(
        batch.proposals
          .filter(
            (p) =>
              !p.workout_summary &&
              !p.session_summary &&
              p.workout_id != null,
          )
          .map((p) => p.workout_id as number),
      ),
    );
    if (idsToFetch.length === 0) return;

    let cancelled = false;
    void (async () => {
      const results = await Promise.all(
        idsToFetch.map(async (id) => {
          const r = await getWorkoutSummary(id);
          return [id, r.ok ? summaryFromAction(r.workout) : null] as const;
        }),
      );
      if (cancelled) return;
      const map = new Map(results);
      setRows((prev) =>
        prev.map((row) => {
          if (row.workout_summary || row.session_summary) return row;
          if (row.workout_id == null) return row;
          if (!map.has(row.workout_id)) return row;
          const summary = map.get(row.workout_id) ?? null;
          return summary
            ? { ...row, workout_summary: summary, summaryStatus: "ok" }
            : { ...row, summaryStatus: "error" };
        }),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [batch.proposals]);

  // Reintenta la carga del resumen de una sola fila (botón "Reintentar").
  const retrySummary = React.useCallback(
    (proposalId: string, workoutId: number) => {
      setRows((prev) =>
        prev.map((row) =>
          row.proposal_id === proposalId
            ? { ...row, summaryStatus: "loading" }
            : row,
        ),
      );
      void (async () => {
        const r = await getWorkoutSummary(workoutId);
        applyFetchedSummary(workoutId, r.ok ? summaryFromAction(r.workout) : null);
      })();
    },
    [applyFetchedSummary],
  );

  const loadingSummaries = rows.some((r) => r.summaryStatus === "loading");

  // Batch-level undo state.
  const acceptedIds = React.useMemo(
    () => rows.filter((r) => r.status === "accepted").map((r) => r.proposal_id),
    [rows],
  );
  const [undoActive, setUndoActive] = React.useState(false);
  const handleUndoExpire = React.useCallback(() => {
    setUndoActive(false);
  }, []);
  const undoRemaining = useUndoCountdown(undoActive, handleUndoExpire);

  const setRowStatus = React.useCallback(
    (proposalId: string, status: ProposalStatus) => {
      setRows((prev) =>
        prev.map((r) =>
          r.proposal_id === proposalId ? { ...r, status } : r,
        ),
      );
    },
    [],
  );

  const onAcceptAll = React.useCallback(() => {
    setBatchAccepting(true);
    void (async () => {
      const result = await acceptProposalBatch(batch.batch_id);
      if (result.ok) {
        const acceptedSet = new Set(
          result.data.pairs.map((p) => p.proposal_id),
        );
        setRows((prev) =>
          prev.map((r) =>
            acceptedSet.has(r.proposal_id)
              ? { ...r, status: "accepted" as ProposalStatus }
              : r,
          ),
        );
        setUndoActive(true);
        toast.success(`${result.data.accepted_count} sesiones asignadas.`);
      } else {
        toast.error(result.error);
      }
      setBatchAccepting(false);
    })();
  }, [batch.batch_id]);

  const onRejectAll = React.useCallback(() => {
    const pendingIds = rows
      .filter((r) => r.status === "pending")
      .map((r) => r.proposal_id);
    if (pendingIds.length === 0) return;
    setBatchRejecting(true);
    void (async () => {
      const results = await Promise.all(
        pendingIds.map((id) => rejectProposal(id)),
      );
      let okCount = 0;
      for (let i = 0; i < results.length; i += 1) {
        const id = pendingIds[i];
        const r = results[i];
        if (r.ok) {
          okCount += 1;
          setRowStatus(id, "rejected");
        }
      }
      if (okCount > 0) {
        toast.success(`${okCount} propuestas descartadas.`);
      } else {
        toast.error("No hemos podido descartar las propuestas.");
      }
      setBatchRejecting(false);
    })();
  }, [rows, setRowStatus]);

  const onUndoAll = React.useCallback(() => {
    if (acceptedIds.length === 0) return;
    setBatchUndoing(true);
    void (async () => {
      const results = await Promise.all(
        acceptedIds.map((id) => undoProposalAcceptance(id)),
      );
      let okCount = 0;
      for (let i = 0; i < results.length; i += 1) {
        const id = acceptedIds[i];
        const r = results[i];
        if (r.ok) {
          okCount += 1;
          setRowStatus(id, "pending");
        }
      }
      if (okCount === acceptedIds.length) {
        toast.success("Aceptación del batch deshecha.");
      } else if (okCount > 0) {
        toast.message(`Deshechas ${okCount}/${acceptedIds.length}.`);
      } else {
        toast.error("No hemos podido deshacer la aceptación.");
      }
      setUndoActive(false);
      setBatchUndoing(false);
    })();
  }, [acceptedIds, setRowStatus]);

  const pendingCount = rows.filter((r) => r.status === "pending").length;
  const acceptedCount = rows.filter((r) => r.status === "accepted").length;
  const sortedRows = React.useMemo(
    () =>
      [...rows].sort((a, b) =>
        a.scheduled_date < b.scheduled_date ? -1 : 1,
      ),
    [rows],
  );

  const initialVisibleCount = 3;
  const visibleRows =
    showAll || sortedRows.length <= initialVisibleCount
      ? sortedRows
      : sortedRows.slice(0, initialVisibleCount);
  const hiddenCount = sortedRows.length - visibleRows.length;

  const disciplineEntries = Object.entries(batch.distribution_by_discipline)
    .filter(([, h]) => h > 0)
    .sort((a, b) => b[1] - a[1]);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            Plan propuesto
          </span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {batch.proposals.length} sesiones · {formatHours(batch.hours_total)}
          </span>
        </div>
        {disciplineEntries.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {disciplineEntries.map(([code, hours]) => (
              <span
                key={code}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  code === "natacion"
                    ? "bg-discipline-natacion/10 text-discipline-natacion-ink"
                    : code === "ciclismo"
                      ? "bg-discipline-ciclismo/10 text-discipline-ciclismo-ink"
                      : code === "carrera"
                        ? "bg-discipline-carrera/10 text-discipline-carrera-ink"
                        : "bg-muted text-muted-foreground",
                )}
              >
                {disciplineLabel(code)} · {formatHours(hours)}
              </span>
            ))}
          </div>
        ) : null}
        {batch.notes ? (
          <p className="text-xs italic text-muted-foreground">{batch.notes}</p>
        ) : null}
      </div>

      {/* Warnings */}
      {batch.warnings && batch.warnings.length > 0 ? (
        <div className="mx-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <ul className="flex list-none flex-col gap-0.5">
            {batch.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Loading summaries */}
      {loadingSummaries ? (
        <p className="mx-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          Cargando workouts…
        </p>
      ) : null}

      {/* Proposal rows */}
      <div className="flex flex-col gap-2 px-3">
        {visibleRows.map((row) => (
          <BatchRow
            key={row.proposal_id}
            row={row}
            athleteZones={athleteZones}
            // El padre es la fuente de verdad: cuando una tarjeta individual se
            // acepta/rechaza/deshace, actualiza `rows` para que pendingCount,
            // acceptedCount y la barra global de acciones queden sincronizados.
            onStatusChange={(status) => setRowStatus(row.proposal_id, status)}
            onRetrySummary={
              row.workout_id != null
                ? () => retrySummary(row.proposal_id, row.workout_id as number)
                : undefined
            }
          />
        ))}
        {hiddenCount > 0 ? (
          <button
            type="button"
            className="touch-target rounded-md border border-dashed border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => setShowAll(true)}
          >
            Mostrar {hiddenCount} más
          </button>
        ) : null}
      </div>

      {/* Global undo banner */}
      {acceptedCount > 0 && undoActive ? (
        <div className="mx-3 flex items-center justify-between gap-2 rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <Check className="size-3.5" aria-hidden />
            {acceptedCount} sesiones asignadas
          </span>
          <Button
            variant="ghost"
            size="xs"
            onClick={onUndoAll}
            disabled={batchUndoing}
          >
            {batchUndoing ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Undo2 aria-hidden />
            )}
            Deshacer todas ({undoRemaining}s)
          </Button>
        </div>
      ) : null}

      {/* Global (bulk) actions. Solo aparecen cuando quedan 2+ pendientes: con
          una sola pendiente los controles por fila bastan, y mostrar además
          "Aceptar/Rechazar todas" era redundante y confuso. */}
      {pendingCount > 1 ? (
        <div className="flex justify-end gap-2 border-t border-border/60 p-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={batchAccepting || batchRejecting}
            onClick={onRejectAll}
          >
            {batchRejecting ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <X aria-hidden />
            )}
            Rechazar todas
          </Button>
          <Button
            size="sm"
            disabled={batchAccepting || batchRejecting}
            onClick={onAcceptAll}
          >
            {batchAccepting ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Check aria-hidden />
            )}
            Aceptar todas
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* BatchRow                                                                    */
/* -------------------------------------------------------------------------- */

function BatchRow({
  row,
  onStatusChange,
  onRetrySummary,
  athleteZones,
}: {
  row: ProposalRowState;
  /** Notifica al padre cada transición terminal de esta fila (fuente de verdad). */
  onStatusChange: (status: ProposalStatus) => void;
  /** Reintenta cargar el resumen de esta fila. Ausente si no hay workout_id. */
  onRetrySummary?: () => void;
  athleteZones?: AthleteDisciplineZones[];
}) {
  const hasSummary =
    row.workout_summary != null || row.session_summary != null;

  // Resumen en vuelo: spinner ACOTADO (el efecto del padre siempre resuelve a
  // "ok" o "error", nunca deja la fila colgada aquí).
  if (!hasSummary && row.summaryStatus === "loading") {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-xs">
        <span className="font-medium text-muted-foreground">
          {formatScheduledDate(row.scheduled_date)}
        </span>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <Loader2 className="size-3 animate-spin" aria-hidden />
          Cargando…
        </span>
      </div>
    );
  }

  const proposalData: ProposalCardData = {
    proposal_id: row.proposal_id,
    scheduled_date: row.scheduled_date,
    rationale: row.rationale,
    workout_summary: row.workout_summary ?? undefined,
    session_summary: row.session_summary ?? undefined,
  };

  // Fallo al cargar el resumen: en vez de colgar la fila en spinner, mostramos
  // un aviso con "Reintentar" y renderizamos igualmente la ProposalCard — que
  // sin summary muestra fecha + Aceptar/Rechazar (solo necesitan proposal_id).
  // El coach nunca se queda sin poder actuar sobre la propuesta.
  const showSummaryError = !hasSummary && row.summaryStatus === "error";

  return (
    <div className="flex flex-col gap-1">
      {row.session_summary ? (
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          <Layers className="size-3" aria-hidden />
          Sesión completa · {row.session_summary.total_duration_minutes}min
        </span>
      ) : null}
      {showSummaryError ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-300">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            No pudimos cargar el detalle del entreno.
          </span>
          {onRetrySummary ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={onRetrySummary}
              className="text-amber-700 dark:text-amber-300"
            >
              <RotateCw aria-hidden />
              Reintentar
            </Button>
          ) : null}
        </div>
      ) : null}
      <ProposalCard
        proposal={proposalData}
        initialStatus={row.status}
        onStatusChange={onStatusChange}
        compact
        athleteZones={athleteZones}
      />
    </div>
  );
}
