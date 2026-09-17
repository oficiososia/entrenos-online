"use client";

import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { Check, CircleSlash, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { formatDuration } from "@/lib/format";
import { formatAssignmentTarget } from "@/lib/workouts/assignment-duration";
import {
  avisoDeDosisDistinta,
  prescripcionServida,
} from "@/lib/workouts/assignment-prescription";
import type { AssignmentRow } from "@/lib/periodization/queries";
import {
  assignmentDragId,
  type AssignmentDragData,
} from "@/lib/periodization/drag-drop";
import { hasAthleteFeedback } from "@/lib/periodization/utils";
import { UnreadDot, unreadLabel } from "@/components/messages/unread-dot";
import { SessionBlocksSummary } from "@/components/sessions/session-blocks-summary";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import {
  brickLabel,
  disciplinesPresent,
  isBrickSession,
} from "@/lib/workouts/brick-split";
import {
  deleteAssignment,
  updateAssignment,
} from "@/app/(app)/periodization/actions";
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
import { useTimeline } from "./timeline-context";

interface AssignmentCardProps {
  assignment: AssignmentRow;
  draggable?: boolean;
}

function isDisciplineCode(s: string | undefined): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera";
}

const ZONE_CODES = new Set(["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]);
/** Mismo guard que `session-blocks-summary.tsx`: `zone_code` llega como string. */
function isZoneCode(s: string | null | undefined): s is ZoneCode {
  return !!s && ZONE_CODES.has(s);
}

export function AssignmentCard({ assignment, draggable }: AssignmentCardProps) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const { openDetailSheet, movingAssignmentId, unreadByAssignment } =
    useTimeline();
  const unread = unreadByAssignment[assignment.id] ?? 0;

  const hasSession = assignment.session != null;
  const block = assignment.workout?.block ?? null;
  // El texto QUE SE SIRVE (`lib/workouts/assignment-prescription.ts`), no el
  // del catálogo a pelo: cuando el plan recorta o alarga la pieza, la etiqueta
  // de máquina («208' continuo Z2») se regenera con el número que manda y SU
  // notación se queda intacta con un aviso. Sin esto la tarjeta decía «3h»
  // arriba y «208'» abajo — 619 de 630, desvío mediano de 42 minutos.
  const servida = prescripcionServida(assignment);
  const desc = servida.texto ?? "—";
  const avisoDosis = avisoDeDosisDistinta(servida);
  // Distancia si el bloque la fija, si no la duración QUE MANDA — la del PLAN
  // sobre la del catálogo (`formatAssignmentTarget`,
  // lib/workouts/assignment-duration.ts; criterio COMPARTIDO con la celda del
  // calendario por día). Aquí se llamaba a `formatBlockTarget` con el bloque
  // suelto, que no puede ver `planned_duration_s` ni queriendo: por eso el
  // jueves 5-feb de «IM ancla» anunciaba 3h 28' donde el plan fija 3h 00'.
  // El "—" es el marcador propio de esta tarjeta para "hay bloque pero no fija
  // objetivo"; sin bloque no se pinta nada.
  const target = block ? (formatAssignmentTarget(assignment) ?? "—") : null;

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

  function handleDelete(e: React.MouseEvent) {
    e.stopPropagation();
    if (pending) return;
    setConfirmDelete(true);
  }

  async function executeDelete() {
    if (pending) return;
    setPending(true);
    try {
      const res = await deleteAssignment(assignment.id);
      if (!res.ok) {
        toast.error(res.error);
      } else {
        toast.success("Asignación eliminada.");
        router.refresh();
      }
    } finally {
      setPending(false);
      setConfirmDelete(false);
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
  // Los DOS estados van al aria-label: el punto es visual y `aria-hidden`, así
  // que sin esto un lector de pantalla no se enteraría de ninguno.
  const ariaLabel =
    (hasSession
      ? `Ver detalle de la sesión: ${assignment.session!.name}`
      : `Ver detalle del entrenamiento: ${desc.slice(0, 80)}`) +
    (hasFeedback ? " · con feedback del atleta" : "") +
    (unread > 0 ? ` · ${unreadLabel(unread)}` : "");

  return (
    <>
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
          "group relative flex cursor-pointer flex-col gap-1 rounded-md border border-border bg-card p-1.5 text-xs shadow-sm transition-colors hover:border-accent hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          assignment.status === "completed" && "border-green-500/40 bg-green-500/5",
          assignment.status === "skipped" && "border-muted bg-muted/40 opacity-60",
          draggable && "cursor-grab active:cursor-grabbing",
          isDragging && "opacity-30",
          isMoving && "pointer-events-none opacity-50",
        )}
      >
        {hasSession ? (
          <SessionCardBody
            assignment={assignment}
            hasFeedback={hasFeedback}
            unread={unread}
          />
        ) : (
          <WorkoutCardBody
            discCode={block?.disc_code}
            zoneCode={block?.zone_code}
            target={target}
            desc={desc}
            avisoDosis={avisoDosis}
            hasFeedback={hasFeedback}
            unread={unread}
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
        {/* `group-focus-within:opacity-100` (mismo patrón que los botones de
            export en microcycle-grid.tsx): con SOLO `group-hover` los tres
            botones seguían siendo focusables por teclado pero invisibles —
            tabulabas hacia un control que no se veía. Ahora, en cuanto el foco
            entra en la tarjeta, las acciones aparecen. */}
        <div className="-my-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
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

      {/* Confirmación destructiva — mismo patrón que el AlertDialog del sheet
          de detalle (assignment-detail-sheet.tsx). `e.stopPropagation()` en el
          botón de papelera ya cortó la burbuja hacia la tarjeta; el diálogo se
          monta en un portal así que no hereda el onClick de la tarjeta. */}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta asignación?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={executeDelete}
              disabled={pending}
            >
              {pending ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Trash2 aria-hidden="true" />
              )}
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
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
  // Mismo texto SERVIDO que la tarjeta real: el fantasma del drag no puede
  // decir otra duración que la tarjeta de la que salió.
  const servida = prescripcionServida(assignment);
  const desc = servida.texto ?? "—";
  const target = block ? (formatAssignmentTarget(assignment) ?? "—") : null;
  const hasFeedback = hasAthleteFeedback(assignment);

  return (
    <div className="flex cursor-grabbing flex-col gap-1 rounded-md border border-border bg-card p-1.5 text-xs shadow-lg ring-2 ring-accent">
      {hasSession ? (
        <SessionCardBody assignment={assignment} hasFeedback={hasFeedback} />
      ) : (
        <WorkoutCardBody
          discCode={block?.disc_code}
          zoneCode={block?.zone_code}
          target={target}
          desc={desc}
          avisoDosis={avisoDeDosisDistinta(servida)}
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
  /**
   * Una línea cuando el plan fija una dosis que SU texto no puede expresar
   * (`avisoDeDosisDistinta`). `null` en el caso normal.
   */
  avisoDosis?: string | null;
  hasFeedback?: boolean;
  /** Mensajes del atleta sin leer en esta asignación (0 = ninguno). */
  unread?: number;
}

function WorkoutCardBody({
  discCode,
  zoneCode,
  target,
  desc,
  avisoDosis,
  hasFeedback,
  unread = 0,
}: WorkoutCardBodyProps) {
  return (
    <>
      <div className="flex min-w-0 items-center gap-1">
        {isDisciplineCode(discCode) ? (
          <DisciplineBadge code={discCode} size="sm" showLabel={false} />
        ) : null}
        {/* La zona es la variable de intensidad del entreno: en el calendario
            tiene que LEERSE de un vistazo. Como texto gris de 10px se perdía
            entre el resto de metadatos y era el único sitio de la app donde una
            zona salía sin su color (el mismo `ZoneBadge` ya pinta las zonas en
            el sheet de detalle, en el resumen de bloques y en la biblioteca). */}
        {isZoneCode(zoneCode) ? (
          <ZoneBadge code={zoneCode} size="sm" className="shrink-0" />
        ) : zoneCode ? (
          <span className="font-mono text-xs text-muted-foreground">
            {zoneCode}
          </span>
        ) : null}
        {target || hasFeedback || unread > 0 ? (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1">
            {target ? (
              <span className="font-mono tabular-nums text-xs text-muted-foreground">
                {target}
              </span>
            ) : null}
            {/* El ámbar MANDA sobre el azul: "hay feedback" es un estado, "hay
                mensajes sin leer" es una deuda del coach. Nunca los dos. */}
            {unread > 0 ? (
              <UnreadDot count={unread} />
            ) : hasFeedback ? (
              <FeedbackDot />
            ) : null}
          </span>
        ) : null}
      </div>
      {/* Tres líneas: la descripción del entreno suelto es LA información de
          la tarjeta, y a dos líneas se cortaba a media serie. */}
      <p className="line-clamp-3 font-mono text-xs leading-tight text-foreground">
        {desc}
      </p>
      {/* SU notación se queda como la escribió, así que aquí hay DOS números y
          hay que decir cuál manda: el del plan (la regla de
          `assignment-duration.ts`). Solo aparece cuando el texto no se puede
          llevar a la dosis del plan sin inventar qué parte encoge — 11 de las
          630 medidas, todas piezas compuestas suyas. */}
      {avisoDosis ? (
        <p className="text-[10px] leading-tight text-amber-600 dark:text-amber-500">
          {avisoDosis}
        </p>
      ) : null}
    </>
  );
}

function SessionCardBody({
  assignment,
  hasFeedback,
  unread = 0,
}: {
  assignment: AssignmentRow;
  hasFeedback?: boolean;
  /** Mensajes del atleta sin leer en esta asignación (0 = ninguno). */
  unread?: number;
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
  const mainZone = mainBlock?.zone_code;
  const discCode = mainBlock?.disc_code ?? session.discipline.code;
  const totalDuration =
    session.total_duration_estimate_s ??
    segments.reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);

  // Detección de brick: ≥2 disciplinas efectivas distintas entre los segmentos.
  const brickSegInputs = segments.map((s) => ({
    disciplineCode: s.discipline_code ?? null,
    durationSeconds: s.duration_seconds ?? null,
    volumeMeters: s.volume_meters ?? null,
  }));
  const isBrick = isBrickSession(brickSegInputs, session.discipline.code);
  const brickDisciplines = isBrick
    ? disciplinesPresent(brickSegInputs, session.discipline.code)
    : null;

  return (
    <>
      <div className="flex min-w-0 items-center gap-1">
        {isBrick && brickDisciplines ? (
          <>
            {/* Para un brick se muestran los iconos de AMBAS disciplinas, sin
                etiqueta: la tarjeta es compacta y el nombre de la sesión ya
                identifica la sesión. La zona del bloque principal sigue
                apareciendo porque define la intensidad del tramo más duro. */}
            {brickDisciplines.map((code) =>
              isDisciplineCode(code) ? (
                <DisciplineBadge
                  key={code}
                  code={code}
                  size="sm"
                  showLabel={false}
                />
              ) : null,
            )}
          </>
        ) : isDisciplineCode(discCode) ? (
          <DisciplineBadge code={discCode} size="sm" showLabel={false} />
        ) : null}
        {/* Zona del bloque PRINCIPAL, en la cabecera y con color: es la que
            define la intensidad de la sesión. Sin ella la tarjeta de sesión
            compuesta era la única del calendario que no anunciaba intensidad
            arriba (la del workout suelto sí). Se pinta desde `mainBlock`, ya
            resuelto sobre los segmentos EFECTIVOS. */}
        {isZoneCode(mainZone) ? (
          <ZoneBadge code={mainZone} size="sm" className="shrink-0" />
        ) : null}
        {/* `min-w-0 flex-1` NO es cosmético: sin él este flex-item no puede
            encoger por debajo de su contenido, así que un nombre largo empujaba
            la duración FUERA de la tarjeta y se leía flotando sobre la columna
            de al lado. `truncate` por sí solo no lo evita. */}
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
          {isBrick && brickDisciplines
            ? brickLabel(brickDisciplines)
            : session.name}
        </span>
        {totalDuration > 0 || hasFeedback || unread > 0 ? (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1">
            {totalDuration > 0 ? (
              <span className="font-mono tabular-nums text-xs text-muted-foreground">
                {formatDuration(totalDuration)}
              </span>
            ) : null}
            {unread > 0 ? (
              <UnreadDot count={unread} />
            ) : hasFeedback ? (
              <FeedbackDot />
            ) : null}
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
