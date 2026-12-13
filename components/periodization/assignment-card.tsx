"use client";

import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { Check, CircleSlash, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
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
import { updateAssignment } from "@/app/(app)/periodization/actions";
import { resumenDeLoHecho } from "@/lib/periodization/vista-semanas";
import { medidaPlanificada, planificadoDeAsignacion } from "@/lib/periodization/planificado-y-hecho";
import { useTimeline } from "./timeline-context";
import { quitarConDeshacer } from "./quitar-con-deshacer";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";
import { disciplinaDelLibre } from "@/lib/periodization/disciplina-del-libre";
import { MarcaDelGrupoEnTarjeta } from "@/components/grupos/plan-del-grupo/vinculo-en-el-plan";
import { BotonCopiar, textoDeAsignaciones } from "@/components/publish/copiar-para-tp";
import { MarcaIcu } from "@/components/publish/estado-icu";

interface AssignmentCardProps {
  assignment: AssignmentRow;
  draggable?: boolean;
}

/**
 * La caja de una tarjeta de sesión en la semana. La comparten esta tarjeta y
 * la del hueco del grupo (`components/grupos/plan-del-grupo/semanas-del-grupo.tsx`),
 * con el mismo cuerpo (`WorkoutCardBody`): las dos semanas se ven iguales.
 */
export const CLASE_TARJETA_DE_SESION =
  "group relative flex cursor-pointer flex-col gap-1 rounded-lg border border-border bg-card p-2 text-xs transition-colors hover:bg-muted/40 foco";

export function AssignmentCard({ assignment, draggable }: AssignmentCardProps) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const { openDetailSheet, movingAssignmentId, unreadByAssignment, hechoPorAsignacion, periodizationId, grupoPorAsignacion } =
    useTimeline();
  const marcaDelGrupo = grupoPorAsignacion?.[assignment.id];
  const unread = unreadByAssignment[assignment.id] ?? 0;
  // Lo hecho (actividad emparejada o marcada) y de quién es: las dos cosas que
  // la vista de semanas enseña de cada sesión sin abrirla.
  // Marcada sin actividad: la línea es lo planificado (`estadoDelHecho`, caso (b)).
  const hecho = resumenDeLoHecho(assignment, hechoPorAsignacion[assignment.id], {
    ...medidaPlanificada(planificadoDeAsignacion(assignment, null)),
    tss: assignment.planned_tss,
  });
  const marcadaSinDatos = hecho?.tipo === "marcado";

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
  const target = block ? (formatAssignmentTarget(assignment) ?? "—") : formatAssignmentTarget(assignment);
  // Un «Libre» no tiene bloque: su deporte lo dice su primera línea.
  const discCode = block?.disc_code ?? deporteDelLibre(assignment.custom_description);

  // Fase 0 drag&drop (docs/specs/autoria-directa-entrenador/diagnostico.md § 2C):
  // mover una asignación ya colocada a otro día. `disabled: !draggable` keeps
  // cards outside the periodization's date range (day-cell.tsx passes
  // `draggable={withinPeriodization}`) inert, mirroring their disabled
  // droppable. The full `assignment` rides along in `data` purely so
  // `<DragOverlay>` (semana-editable.tsx) can paint a compact ghost —
  // it never gets parsed back out of the id string (same convention as the
  // `wk:<id>` workout draggables, which key off `data.current`, not `id`).
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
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

  // «Quitar» sin «¿seguro?»: se puede deshacer desde el toast
  // (quitar-con-deshacer.ts guarda la sesión entera antes de quitarla).
  async function handleQuitar(e: React.MouseEvent) {
    e.stopPropagation();
    if (pending) return;
    setPending(true);
    try {
      await quitarConDeshacer({ assignmentId: assignment.id, periodizationId, refrescar: () => router.refresh() });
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
      {/* LA TARJETA NO ES UN BOTÓN QUE CONTIENE BOTONES (axe
          `nested-interactive`, auditoría 13-dic #6): el contenedor es un `div`
          sin rol y lo que abre el detalle es un botón que lo cubre entero
          (`absolute inset-0`), hermano —no padre— de las acciones, que van
          encima (`z-[2]`). El arrastre sale de ese mismo botón
          (`setActivatorNodeRef`): se coge la tarjeta por cualquier sitio
          menos por una acción, como antes. `onKeyDown` va DESPUÉS de los
          `listeners`: Intro/Espacio abren el detalle, no arrancan el arrastre
          por teclado (igual que antes). */}
      <div
        ref={setNodeRef}
        data-ayuda="semana-entreno"
        className={cn(
          CLASE_TARJETA_DE_SESION,
          assignment.status === "completed" && "border-green-500/40 bg-green-500/5",
          marcadaSinDatos && "border-dashed",
          assignment.status === "skipped" && "border-muted bg-muted/40 opacity-60",
          draggable && "cursor-grab active:cursor-grabbing pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]",
          isDragging && "opacity-30",
          isMoving && "pointer-events-none opacity-50",
        )}
      >
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...(draggable ? attributes : undefined)}
          {...(draggable ? listeners : undefined)}
          onClick={handleOpen}
          onKeyDown={handleKey}
          aria-label={ariaLabel}
          className="foco absolute inset-0 z-[1] rounded-lg"
        />
        {hasSession ? (
          <SessionCardBody
            assignment={assignment}
            hasFeedback={hasFeedback}
            unread={unread}
          />
        ) : (
          <WorkoutCardBody
            discCode={discCode}
            zoneCode={block?.zone_code}
            target={target}
            desc={desc}
            avisoDosis={avisoDosis}
            hasFeedback={hasFeedback}
            unread={unread}
          />
        )}

        {/* LO QUE LA SEMANA ENSEÑA SIN ABRIR: de quién es (la regla con la que
            el motor no la pisa, resuelta en el servidor) y lo hecho. */}
        {assignment.autoria || hecho ? (
          <div className="flex flex-wrap items-center gap-1">
            {/* «tuya» es lo normal y se calla; solo se marca lo que puso el motor. */}
            {assignment.autoria === "maquina" ? (
              <span className="rounded-[4px] border border-border px-1 py-px text-[11px] font-medium text-muted-foreground">
                máquina
              </span>
            ) : null}
            {hecho ? (
              <span
                className={cn(
                  "min-w-0 truncate font-mono text-[11px] tabular-nums",
                  hecho.tipo === "hecho" ? "text-foreground" : "text-muted-foreground",
                )}
                data-hecho={hecho.tipo}
                title={marcadaSinDatos ? "Marcado sin datos: según lo planificado" : undefined}
              >
                {hecho.tipo === "hecho" ? "✓ " : marcadaSinDatos ? "✓ ≈" : ""}
                {hecho.texto}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Plan del grupo: si viene del grupo, si la cambiaste tú, si hay
            conflicto o algo que revisar — a la vista, sin pasar el ratón. */}
        <MarcaDelGrupoEnTarjeta marca={marcaDelGrupo} />
        <MarcaIcu assignmentId={assignment.id} />

        {/* Las acciones a la VISTA (antes solo aparecían al pasar el ratón):
            cada botón es una caja de 24px (FIX D, Review 2.0), el click no
            burbujea a la tarjeta, y «Quitar» va lejos de los otros dos y se
            deshace desde el toast. */}
        {/* En iPad esta fila NO se pinta: tres cajas de 44 px no caben en una
            tarjeta de ~110 px, y a 24 px el dedo se equivoca de botón. Las tres
            acciones (completar, saltar, quitar) están, a 44 px, en el pie del
            detalle que abre tocar la tarjeta. */}
        <div className="relative z-[2] -my-1 flex flex-wrap items-center gap-1 text-muted-foreground/70 pointer-coarse:hidden">
          <button
            type="button"
            onClick={(e) =>
              toggleStatus(
                e,
                assignment.status === "completed" ? "planned" : "completed",
              )
            }
            onKeyDown={(e) => e.stopPropagation()}
            className="flex size-6 shrink-0 items-center justify-center rounded hover:bg-muted hover:text-foreground"
            aria-label={assignment.status === "completed" ? "Quitar completado" : "Marcar como completado"}
            aria-pressed={assignment.status === "completed"}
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
            className="flex size-6 shrink-0 items-center justify-center rounded hover:bg-muted hover:text-foreground"
            aria-label={assignment.status === "skipped" ? "Quitar saltado" : "Marcar como saltado"}
            aria-pressed={assignment.status === "skipped"}
            disabled={pending}
          >
            <CircleSlash className="size-3" aria-hidden="true" />
          </button>
          <BotonCopiar
            soloIcono
            etiqueta="Copiar sesión"
            texto={() => textoDeAsignaciones([assignment], { modo: "sesion" })}
            className="size-6 p-0 text-muted-foreground/70 [&_svg]:size-3"
          />
          <button
            type="button"
            onClick={handleQuitar}
            onKeyDown={(e) => e.stopPropagation()}
            className="ml-auto flex size-6 shrink-0 items-center justify-center rounded hover:bg-destructive/10 hover:text-destructive"
            aria-label="Quitar sesión (se puede deshacer)"
            disabled={pending}
          >
            <Trash2 className="size-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );
}

/**
 * Compact, non-interactive ghost rendered inside `<DragOverlay>`
 * (`semana-editable.tsx`) while an already-placed assignment is being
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
  const target = block ? (formatAssignmentTarget(assignment) ?? "—") : formatAssignmentTarget(assignment);
  const hasFeedback = hasAthleteFeedback(assignment);

  return (
    <div className="flex cursor-grabbing flex-col gap-1 rounded-lg border border-border bg-card p-2 text-xs shadow-[0_8px_24px_rgb(18_26_38/0.12)]">
      {hasSession ? (
        <SessionCardBody assignment={assignment} hasFeedback={hasFeedback} />
      ) : (
        <WorkoutCardBody
          discCode={block?.disc_code ?? deporteDelLibre(assignment.custom_description)}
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
  /** Lo que va en el sitio de la disciplina cuando no es de resistencia (la fuerza del grupo). */
  icono?: React.ReactNode;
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

/**
 * El cuerpo de la tarjeta de un entreno suelto: disciplina, zona, medida y su
 * notación. Exportado para la tarjeta del hueco del grupo (mismo aspecto).
 */
export function WorkoutCardBody({
  discCode,
  icono,
  zoneCode,
  target,
  desc,
  avisoDosis,
  hasFeedback,
  unread = 0,
}: WorkoutCardBodyProps) {
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {isDisciplineCode(discCode) ? (
          <DisciplineBadge code={discCode} size="sm" showLabel={false} />
        ) : (
          (icono ?? null)
        )}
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
          la tarjeta, y a dos líneas se cortaba a media serie. `wrap-anywhere`:
          su notación trae tramos sin espacios («10’PZ4/bajada;») más anchos
          que la columna de un día (76 px en el iPad), que se cortaban a media
          palabra sin «…»; así parten de línea y el «…» lo pone el tope. */}
      <p className="line-clamp-3 font-mono text-xs leading-tight text-foreground wrap-anywhere">
        {desc}
      </p>
      {/* SU notación se queda como la escribió, así que aquí hay DOS números y
          hay que decir cuál manda: el del plan (la regla de
          `assignment-duration.ts`). Solo aparece cuando el texto no se puede
          llevar a la dosis del plan sin inventar qué parte encoge — 11 de las
          630 medidas, todas piezas compuestas suyas. */}
      {avisoDosis ? (
        <p className="text-[11px] leading-tight text-amber-700 dark:text-amber-400">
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
      <div className="flex min-w-0 flex-wrap items-center gap-1">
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
      className="inline-block size-1.5 shrink-0 rounded-full bg-blue-500 dark:bg-blue-400"
    />
  );
}

/** El deporte de resistencia de un «Libre» por su primera línea; undefined si no lo dice (o es fuerza). */
function deporteDelLibre(texto: string | null | undefined): string | undefined {
  const d = disciplinaDelLibre(texto);
  return d && d !== "gimnasio" ? d : undefined;
}
