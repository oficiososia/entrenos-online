"use client";

import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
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
  assignmentDragId,
  type AssignmentDragData,
} from "@/lib/periodization/drag-drop";
import { hasAthleteFeedback } from "@/lib/periodization/utils";
import { SessionBlocksSummary } from "@/components/sessions/session-blocks-summary";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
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

export function AssignmentCard({ assignment, draggable }: AssignmentCardProps) {
  const [pending, setPending] = React.useState(false);
  const { openDetailSheet, movingAssignmentId } = useTimeline();

  const hasSession = assignment.session != null;
  const block = assignment.workout?.block ?? null;
  const desc =
    assignment.workout?.description ?? assignment.custom_description ?? "—";
  const target = block
    ? block.target_volume_meters
      ? formatVolume(block.target_volume_meters)
      : formatDuration(block.target_duration_seconds)
    : null;

  // Fase 0 drag&drop (docs/specs/autoria-directa-entrenador/diagnostico.md § 2C):
  // mover una asignación ya colocada a otro día. `disabled: !draggable` keeps
  // cards outside the periodization's date range (day-cell.tsx passes
  // `draggable={withinPeriodization}`) inert, mirroring their disabled
  // droppable. The full `assignment` rides along in `data` purely so
  // `<DragOverlay>` (periodization-timeline.tsx) can paint a compact ghost —
  // it never gets parsed back out of the id string (same convention as the
  // `wk:<id>` workout draggables, which key off `data.current`, not `id`).
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: assignmentDragId(assignment.id),
    data: {
      assignmentId: assignment.id,
      sourceDate: assignment.scheduled_date,
      sourceMicrocycleId: assignment.microcycle_id,
      assignment,
    } satisfies AssignmentDragData,
    disabled: !draggable,
  });
  const isMoving = movingAssignmentId === assignment.id;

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

  const hasFeedback = hasAthleteFeedback(assignment);
  const ariaLabel =
    (hasSession
      ? `Ver detalle de la sesión: ${assignment.session!.name}`
      : `Ver detalle del entrenamiento: ${desc.slice(0, 80)}`) +
    (hasFeedback ? " · con feedback del atleta" : "");

  return (
    <div
      ref={setNodeRef}
      {...(draggable ? attributes : undefined)}
      {...(draggable ? listeners : undefined)}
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
        isDragging && "opacity-30",
        isMoving && "pointer-events-none opacity-50",
      )}
    >
      {hasSession ? (
        <SessionCardBody assignment={assignment} hasFeedback={hasFeedback} />
      ) : (
        <WorkoutCardBody
          discCode={block?.disc_code}
          zoneCode={block?.zone_code}
          target={target}
          desc={desc}
          hasFeedback={hasFeedback}
        />
      )}

      {/* FIX D (Review 2.0, P2): los botones de acción eran objetivos de
          ~16px (icono 12px + p-0.5) pegados entre sí (gap de 2px) — dos
          misclicks de precisión seguidos en prod acabaron abriendo el sheet
          del card vecino. Ahora cada botón es una caja de hit REAL de 24px
          (size-6) con el icono intacto a 12px; `-my-1` compensa los 8px de
          alto extra para que la card no crezca (la zona clicable sobresale
          4px hacia el hueco sobre la fila y hacia el padding inferior — justo
          donde caían los misses). gap-1 deja 4px de zona muerta entre los
          toggles (cajas reales, sin solape) y el ml-auto del borrado mantiene
          la acción destructiva físicamente lejos. El click NO burbujea al
          card: toggleStatus/handleDelete llaman e.stopPropagation() al entrar
          y el onKeyDown de cada botón corta Enter/Espacio hacia handleKey. */}
      <div className="-my-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={(e) =>
            toggleStatus(
              e,
              assignment.status === "completed" ? "planned" : "completed",
            )
          }
          onKeyDown={(e) => e.stopPropagation()}
          className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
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
          className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Marcar como saltado"
          disabled={pending}
        >
          <CircleSlash className="size-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
          onKeyDown={(e) => e.stopPropagation()}
          className="ml-auto flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label="Eliminar asignación"
          disabled={pending}
        >
          <Trash2 className="size-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * Compact, non-interactive ghost rendered inside `<DragOverlay>`
 * (`periodization-timeline.tsx`) while an already-placed assignment is being
 * dragged to a new day. Mirrors `AssignmentCard`'s body markup (same
 * `SessionCardBody`/`WorkoutCardBody`) but drops the click/keyboard/status
 * buttons — none of that makes sense on a floating drag preview. Same split
 * as `WorkoutItemPreview` for the side-panel's draggable workouts.
 */
export function AssignmentCardGhost({ assignment }: { assignment: AssignmentRow }) {
  const hasSession = assignment.session != null;
  const block = assignment.workout?.block ?? null;
  const desc =
    assignment.workout?.description ?? assignment.custom_description ?? "—";
  const target = block
    ? block.target_volume_meters
      ? formatVolume(block.target_volume_meters)
      : formatDuration(block.target_duration_seconds)
    : null;
  const hasFeedback = hasAthleteFeedback(assignment);

  return (
    <div className="flex cursor-grabbing flex-col gap-1 rounded-md border border-border bg-card p-1.5 text-[11px] shadow-lg ring-2 ring-accent">
      {hasSession ? (
        <SessionCardBody assignment={assignment} hasFeedback={hasFeedback} />
      ) : (
        <WorkoutCardBody
          discCode={block?.disc_code}
          zoneCode={block?.zone_code}
          target={target}
          desc={desc}
          hasFeedback={hasFeedback}
        />
      )}
    </div>
  );
}

interface WorkoutCardBodyProps {
  discCode: string | undefined;
  zoneCode: string | undefined;
  target: string | null;
  desc: string;
  hasFeedback?: boolean;
}

function WorkoutCardBody({
  discCode,
  zoneCode,
  target,
  desc,
  hasFeedback,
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
        {target || hasFeedback ? (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1">
            {target ? (
              <span className="font-mono tabular-nums text-[10px] text-muted-foreground">
                {target}
              </span>
            ) : null}
            {hasFeedback ? <FeedbackDot /> : null}
          </span>
        ) : null}
      </div>
      <p className="line-clamp-2 font-mono text-[10px] leading-tight text-foreground">
        {desc}
      </p>
    </>
  );
}

function SessionCardBody({
  assignment,
  hasFeedback,
}: {
  assignment: AssignmentRow;
  hasFeedback?: boolean;
}) {
  const session = assignment.session!;
  // Fuente ÚNICA (lib/workouts/assignment-segments.ts): la tarjeta lista los
  // bloques EFECTIVOS — con el calentamiento / la vuelta a la calma del coach
  // ya sustituidos —, los mismos que pinta el sheet de detalle y los mismos
  // que salen por el export. Leyendo `session.segments` en crudo la tarjeta
  // anunciaba el calentamiento viejo.
  const segments = assignmentEffectiveSegments(assignment);
  const mainSegment = segments.find((s) => s.segment_kind === "main") ?? null;
  const mainBlock = mainSegment?.workout?.block ?? null;
  const discCode = mainBlock?.disc_code ?? session.discipline.code;
  const totalDuration =
    session.total_duration_estimate_s ??
    segments.reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);

  return (
    <>
      <div className="flex items-center gap-1">
        {isDisciplineCode(discCode) ? (
          <DisciplineBadge code={discCode} size="sm" showLabel={false} />
        ) : null}
        <span className="truncate text-[11px] font-medium text-foreground">
          {session.name}
        </span>
        {totalDuration > 0 || hasFeedback ? (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1">
            {totalDuration > 0 ? (
              <span className="font-mono tabular-nums text-[11px] text-muted-foreground">
                {formatDuration(totalDuration)}
              </span>
            ) : null}
            {hasFeedback ? <FeedbackDot /> : null}
          </span>
        ) : null}
      </div>
      <SessionBlocksSummary segments={segments} />
    </>
  );
}

/**
 * Indicador MUY discreto de "el atleta dejó feedback en esta asignación"
 * (RPE/sensación/nota — ver `hasAthleteFeedback`,
 * lib/periodization/utils.ts). Puramente decorativo: un punto de 6px, sin
 * interactividad propia ni texto (la accesibilidad va por el `aria-label`
 * del card completo, que ya añade " · con feedback del atleta"). Se renderiza
 * como hijo real del flex del encabezado (nunca `position: absolute`) para
 * que NUNCA pueda solaparse con la zona/duración/badges vecinas ni con las
 * hit-areas de 24px de los botones de acción (FIX D, review 2.0) — el layout
 * lo posiciona, no coordenadas adivinadas.
 */
function FeedbackDot() {
  return (
    <span
      aria-hidden="true"
      title="El atleta ha dejado feedback"
      className="inline-block size-1.5 shrink-0 rounded-full bg-blue-500 dark:bg-blue-400"
    />
  );
}
