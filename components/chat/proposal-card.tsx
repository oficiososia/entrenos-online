"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  Clock,
  Flame,
  Layers,
  Loader2,
  Ruler,
  Shuffle,
  Snowflake,
  Target,
  Undo2,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatVolume,
  MEDIDA_MINIMA_CREIBLE_M,
  MEDIDA_MINIMA_CREIBLE_S,
} from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import {
  acceptProposal,
  rejectProposal,
  undoProposalAcceptance,
} from "@/app/(app)/chat/proposals-actions";
import { UNDO_WINDOW_SECONDS } from "@/lib/schemas/proposals";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import { formatAthleteZoneRange } from "@/lib/athletes/zone-lookup";
import { objectiveLabel } from "@/lib/library/types";
import {
  NewWorkoutSuggestionCard,
  type NewWorkoutProposalData,
} from "@/components/chat/new-workout-suggestion-card";
import type {
  ProposedWorkoutStructure,
  ProposedMeta,
} from "@/lib/workouts/structure-to-description";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface ProposalWorkoutSummary {
  id: number;
  description: string;
  discipline: string | null;
  zone: string | null;
  objective?: string | null;
  level: number | null;
  variation_index?: number;
  target_duration_seconds?: number | null;
  target_volume_meters?: number | null;
  /** Backwards-compat aliases used by the new propose_assignment output. */
  duration_seconds?: number | null;
  volume_meters?: number | null;
}

export interface ProposalSessionSegment {
  kind: "warmup" | "main" | "cooldown" | "transition" | "free";
  description: string;
  duration_minutes: number | null;
  workout_id: number | null;
}

export interface ProposalSessionSummary {
  discipline: string | null;
  total_duration_minutes: number;
  segments: ProposalSessionSegment[];
}

export interface ProposalCardData {
  proposal_id: string;
  scheduled_date: string;
  rationale?: string | null;
  /** Resumen del workout cuando la propuesta es de bloque suelto. */
  workout_summary?: ProposalWorkoutSummary;
  /** Resumen de la sesión cuando la propuesta envuelve warmup+main+cooldown. */
  session_summary?: ProposalSessionSummary;
}

export interface ProposalCardProps {
  proposal: ProposalCardData;
  /**
   * Estado inicial. Cuando el padre es la fuente de verdad (p.ej. dentro de un
   * batch), este prop es además autoritativo: si cambia tras el montaje (p.ej.
   * "Aceptar/Rechazar todas"), la tarjeta se resincroniza. Ver el patrón de
   * "ajustar estado al cambiar un prop" más abajo.
   */
  initialStatus?: ProposalStatus;
  /**
   * Callback opcional que notifica al padre cada transición terminal
   * (`accepted` / `rejected` / vuelta a `pending` tras deshacer) de ESTA
   * tarjeta. Permite que el padre (p.ej. ProposalBatchCard) mantenga su
   * contador de pendientes y su estado de lote sincronizados con las acciones
   * individuales. Si no se pasa, la tarjeta funciona de forma autónoma.
   */
  onStatusChange?: (status: ProposalStatus) => void;
  /** Compact mode used inside the batch list. */
  compact?: boolean;
  /**
   * Zonas del atleta destinatario. Si se pasan, mostramos el rango de ritmo
   * real del atleta para la zona del workout propuesto. Solo disponible donde
   * conocemos el atleta (p.ej. el drawer de voz de periodización).
   */
  athleteZones?: AthleteDisciplineZones[];
}

export type ProposalStatus =
  | "pending"
  | "accepting"
  | "accepted"
  | "rejecting"
  | "rejected"
  | "undoing"
  | "error";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const KNOWN_DISC: ReadonlySet<DisciplineCode> = new Set([
  "natacion",
  "ciclismo",
  "carrera",
]);

function asDisciplineCode(code: string | null | undefined): DisciplineCode | null {
  return code && KNOWN_DISC.has(code as DisciplineCode)
    ? (code as DisciplineCode)
    : null;
}

function asZoneCode(code: string | null | undefined): ZoneCode | null {
  if (!code) return null;
  if (/^Z[1-8]$/.test(code)) return code as ZoneCode;
  return null;
}

const DATE_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function formatScheduledDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  const formatted = DATE_FORMATTER.format(d);
  // Capitaliza la primera letra (lunes -> Lunes).
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function disciplineAccentClass(code: string | null): string {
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

/* Los dos suelos de credibilidad son los de `lib/format.ts`, los mismos que
   usan la ficha del bloque y la tarjeta del calendario. Aquí hacen falta
   sueltos —y no vía `formatBlockTarget`— porque esta tarjeta pinta las DOS
   medidas a la vez, en dos chips, y no una o la otra. Sin ellos, una propuesta
   sobre uno de los 23 bloques de ciclismo cuyo `target_volume_meters` es un
   conteo de repeticiones anunciaba «1 m». */
function getDurationSeconds(w: ProposalWorkoutSummary): number | null {
  const s = w.target_duration_seconds ?? w.duration_seconds ?? null;
  return s != null && s >= MEDIDA_MINIMA_CREIBLE_S ? s : null;
}
function getVolumeMeters(w: ProposalWorkoutSummary): number | null {
  const m = w.target_volume_meters ?? w.volume_meters ?? null;
  return m != null && m >= MEDIDA_MINIMA_CREIBLE_M ? m : null;
}

function segmentIcon(kind: ProposalSessionSegment["kind"]): React.ReactNode {
  switch (kind) {
    case "warmup":
      return <Flame aria-hidden className="size-3.5 text-muted-foreground" />;
    case "main":
      return <Target aria-hidden className="size-3.5 text-foreground" />;
    case "cooldown":
      return (
        <Snowflake aria-hidden className="size-3.5 text-muted-foreground" />
      );
    case "transition":
    case "free":
    default:
      return <Target aria-hidden className="size-3.5 text-muted-foreground" />;
  }
}

function segmentLabel(kind: ProposalSessionSegment["kind"]): string {
  switch (kind) {
    case "warmup":
      return "Calentamiento";
    case "main":
      return "Principal";
    case "cooldown":
      return "Vuelta a la calma";
    case "transition":
      return "Transición";
    case "free":
    default:
      return "Bloque";
  }
}

/* -------------------------------------------------------------------------- */
/* Hook: undo countdown                                                        */
/* -------------------------------------------------------------------------- */

function useUndoCountdown(active: boolean, onExpire: () => void): number {
  const [remaining, setRemaining] = React.useState<number>(UNDO_WINDOW_SECONDS);

  React.useEffect(() => {
    if (!active) {
      setRemaining(UNDO_WINDOW_SECONDS);
      return;
    }
    setRemaining(UNDO_WINDOW_SECONDS);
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

export function ProposalCard({
  proposal,
  initialStatus = "pending",
  onStatusChange,
  compact = false,
  athleteZones,
}: ProposalCardProps) {
  const [status, setStatus] = React.useState<ProposalStatus>(initialStatus);
  const [confirmReject, setConfirmReject] = React.useState(false);
  const confirmTimeoutRef = React.useRef<number | null>(null);
  const [undoActive, setUndoActive] = React.useState(false);

  // Resincroniza con el estado autoritativo del padre cuando `initialStatus`
  // cambia tras el montaje (p.ej. "Aceptar/Rechazar todas" en el batch). Sin
  // esto, `useState(initialStatus)` ignora los cambios posteriores del prop y
  // la tarjeta se queda desincronizada: seguiría ofreciendo "Aceptar" sobre una
  // propuesta que el lote ya resolvió, disparando un error de RPC sin contexto.
  // Es el patrón oficial de React "ajustar estado durante el render" (guardado
  // con el valor previo en state, no en un efecto): adoptamos el valor del
  // padre solo cuando el prop realmente cambia, preservando las transiciones
  // internas en vuelo (accepting/rejecting/undoing) que el padre aún no conoce.
  const [lastSyncedStatus, setLastSyncedStatus] =
    React.useState<ProposalStatus>(initialStatus);
  if (lastSyncedStatus !== initialStatus) {
    setLastSyncedStatus(initialStatus);
    setStatus(initialStatus);
  }

  const handleUndoExpire = React.useCallback(() => {
    setUndoActive(false);
  }, []);
  const undoRemaining = useUndoCountdown(undoActive, handleUndoExpire);

  const workout = proposal.workout_summary ?? null;
  const session = proposal.session_summary ?? null;
  const isSession = session !== null;
  const disc = asDisciplineCode(workout?.discipline ?? session?.discipline ?? null);
  const zone = asZoneCode(workout?.zone ?? null);
  const durationSec = workout ? getDurationSeconds(workout) : null;
  const volume = workout ? getVolumeMeters(workout) : null;
  const durationText = formatDuration(durationSec);
  const volumeText = formatVolume(volume);

  // Rango de ritmo real del atleta para la zona del workout (si lo conocemos).
  const athleteZoneRange =
    athleteZones && disc && zone
      ? formatAthleteZoneRange(athleteZones, disc, zone)
      : null;

  const onAccept = React.useCallback(() => {
    setStatus("accepting");
    void (async () => {
      const result = await acceptProposal(proposal.proposal_id);
      if (result.ok) {
        setStatus("accepted");
        setUndoActive(true);
        // Notifica al padre (fuente de verdad en modo batch). NO tocamos
        // lastSyncedStatus aquí: dejamos que el guard de render lo adopte cuando
        // el padre propague initialStatus="accepted", evitando pisar el estado
        // en vuelo si el prop aún no se ha actualizado.
        onStatusChange?.("accepted");
        toast.success("Propuesta aceptada.");
      } else {
        setStatus("pending");
        toast.error(result.error);
      }
    })();
  }, [proposal.proposal_id, onStatusChange]);

  const onRejectClick = React.useCallback(() => {
    if (!confirmReject) {
      setConfirmReject(true);
      if (confirmTimeoutRef.current) {
        window.clearTimeout(confirmTimeoutRef.current);
      }
      confirmTimeoutRef.current = window.setTimeout(() => {
        setConfirmReject(false);
        confirmTimeoutRef.current = null;
      }, 3000);
      return;
    }
    setConfirmReject(false);
    if (confirmTimeoutRef.current) {
      window.clearTimeout(confirmTimeoutRef.current);
      confirmTimeoutRef.current = null;
    }
    setStatus("rejecting");
    void (async () => {
      const result = await rejectProposal(proposal.proposal_id);
      if (result.ok) {
        setStatus("rejected");
        onStatusChange?.("rejected");
        toast.success("Propuesta descartada.");
      } else {
        setStatus("pending");
        toast.error(result.error);
      }
    })();
  }, [confirmReject, proposal.proposal_id, onStatusChange]);

  const onUndo = React.useCallback(() => {
    setStatus("undoing");
    void (async () => {
      const result = await undoProposalAcceptance(proposal.proposal_id);
      if (result.ok) {
        setStatus("pending");
        setUndoActive(false);
        onStatusChange?.("pending");
        toast.success("Aceptación deshecha.");
      } else {
        setStatus("accepted");
        toast.error(result.error);
      }
    })();
  }, [proposal.proposal_id, onStatusChange]);

  React.useEffect(() => {
    return () => {
      if (confirmTimeoutRef.current) {
        window.clearTimeout(confirmTimeoutRef.current);
      }
    };
  }, []);

  const isBusy: boolean =
    status === "accepting" || status === "rejecting" || status === "undoing";
  const isAccepted: boolean = status === "accepted" || status === "undoing";
  const isRejected: boolean = status === "rejected";

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 rounded-lg border border-border bg-card text-card-foreground transition-opacity",
        "border-l-[3px]",
        disciplineAccentClass(disc),
        isRejected && "opacity-60",
        compact ? "p-2.5" : "p-3",
      )}
    >
      {/* Scheduled date band */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {formatScheduledDate(proposal.scheduled_date)}
        </span>
        {workout ? (
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            #{workout.id}
            {workout.variation_index ? ` · v${workout.variation_index}` : null}
          </span>
        ) : isSession && session ? (
          <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
            <Clock aria-hidden className="size-3" />
            {session.total_duration_minutes} min
          </span>
        ) : null}
      </div>

      {/* Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {disc ? <DisciplineBadge code={disc} size="sm" /> : null}
        {zone ? <ZoneBadge code={zone} size="sm" /> : null}
        {athleteZoneRange ? (
          <span
            className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-foreground"
            title="Ritmo de la zona para este atleta"
          >
            {athleteZoneRange}
          </span>
        ) : null}
        {workout && workout.level != null ? (
          <LevelBadge n={workout.level} size="sm" />
        ) : null}
        {workout?.objective ? (
          <span className="ml-auto text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {objectiveLabel(workout.objective)}
          </span>
        ) : isSession && session ? (
          <span
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-accent-foreground"
            aria-label={`Sesión completa de ${session.total_duration_minutes} minutos`}
          >
            <Layers aria-hidden className="size-3" />
            Sesión completa · {session.total_duration_minutes} min
          </span>
        ) : null}
      </div>

      {/* Body: workout description OR session segments */}
      {isSession && session ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2">
          {session.segments.map((seg, idx) => (
            <div
              key={idx}
              className={cn(
                "flex items-start gap-2 rounded border border-border/60 bg-muted/40 px-2 py-1.5",
                seg.kind === "main" && "bg-muted",
              )}
            >
              <div className="mt-0.5 shrink-0">{segmentIcon(seg.kind)}</div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {segmentLabel(seg.kind)}
                  </span>
                  {seg.duration_minutes != null ? (
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {seg.duration_minutes} min
                    </span>
                  ) : null}
                </div>
                <p className="line-clamp-2 whitespace-pre-wrap break-words font-mono text-[11.5px] leading-snug text-foreground">
                  {seg.description || "—"}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : workout ? (
        <>
          {/* Description (mono, 3-line clamp) */}
          <p
            className={cn(
              "whitespace-pre-wrap break-words font-mono leading-snug text-foreground",
              compact ? "line-clamp-2 text-[12px]" : "line-clamp-3 text-[12.5px]",
            )}
          >
            {workout.description}
          </p>

          {/* Footer: duration + volume */}
          <div className="flex items-center gap-3 border-t border-border/60 pt-2 text-xs">
            {durationText !== "—" ? (
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
                <Clock aria-hidden className="size-3 text-muted-foreground" />
                {durationText}
              </span>
            ) : null}
            {volumeText !== "—" ? (
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
                <Ruler aria-hidden className="size-3 text-muted-foreground" />
                {volumeText}
              </span>
            ) : null}
            {durationText === "—" && volumeText === "—" ? (
              <span className="font-mono text-muted-foreground">Sin objetivo</span>
            ) : null}
            {workout.variation_index ? (
              <span className="ml-auto inline-flex items-center gap-1 font-mono tabular-nums text-muted-foreground">
                <Shuffle aria-hidden className="size-3" />#{workout.variation_index}
              </span>
            ) : null}
          </div>
        </>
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

      {/* Status banner / actions */}
      {isAccepted && undoActive ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <Check className="size-3.5" aria-hidden />
            Asignada · puedes deshacer
          </span>
          <Button
            variant="ghost"
            size="xs"
            onClick={onUndo}
            disabled={status === "undoing"}
          >
            {status === "undoing" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Undo2 aria-hidden />
            )}
            Deshacer ({undoRemaining}s)
          </Button>
        </div>
      ) : isAccepted ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-foreground">
          <Check className="size-3.5" aria-hidden />
          Asignada
        </p>
      ) : isRejected ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
          <XCircle className="size-3.5" aria-hidden />
          Descartada
        </p>
      ) : (
        <div className="flex justify-end gap-2">
          <Button
            variant={confirmReject ? "destructive" : "ghost"}
            size="sm"
            disabled={isBusy}
            onClick={onRejectClick}
            aria-label={confirmReject ? "Confirmar rechazo" : "Rechazar propuesta"}
          >
            {status === "rejecting" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <X aria-hidden />
            )}
            {confirmReject ? "Confirmar" : "Rechazar"}
          </Button>
          <Button
            size="sm"
            disabled={isBusy}
            onClick={onAccept}
            aria-label="Aceptar propuesta"
          >
            {status === "accepting" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Check aria-hidden />
            )}
            Aceptar
          </Button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ProposalDispatcher — routes to correct card based on proposal type          */
/* -------------------------------------------------------------------------- */

/**
 * Extended proposal data that may carry new-workout fields from generate-week-v2.
 * These fields are added by Agente A's migration and are absent on old proposals.
 */
export interface FullProposalCardData extends ProposalCardData {
  /** Present when the proposal is `new_workout_suggestion` type. */
  proposed_workout_structure?: ProposedWorkoutStructure | null;
  proposed_workout_meta?: ProposedMeta | null;
  /** The existing catalog workout ID, when not a new-workout suggestion. */
  workout_id?: number | null;
}

export interface ProposalDispatcherProps {
  proposal: FullProposalCardData;
  initialStatus?: ProposalStatus;
  compact?: boolean;
  athleteZones?: AthleteDisciplineZones[];
}

/**
 * Detects the proposal type and renders the appropriate card:
 *
 * - `proposed_workout_structure !== null` → `NewWorkoutSuggestionCard`
 * - otherwise → `ProposalCard` (existing workout or session)
 *
 * Drop-in replacement for `<ProposalCard>` wherever the parent may receive
 * either type of proposal.
 */
export function ProposalDispatcher({
  proposal,
  initialStatus,
  compact,
  athleteZones,
}: ProposalDispatcherProps) {
  const isNewWorkout =
    proposal.proposed_workout_structure != null &&
    proposal.workout_id == null;

  if (isNewWorkout) {
    const newProposalData: NewWorkoutProposalData = {
      proposal_id: proposal.proposal_id,
      scheduled_date: proposal.scheduled_date,
      rationale: proposal.rationale,
      proposed_workout_structure: proposal.proposed_workout_structure!,
      proposed_workout_meta: proposal.proposed_workout_meta,
    };
    return <NewWorkoutSuggestionCard proposal={newProposalData} compact={compact} />;
  }

  return (
    <ProposalCard
      proposal={proposal}
      initialStatus={initialStatus}
      compact={compact}
      athleteZones={athleteZones}
    />
  );
}
