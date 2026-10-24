"use client";

/**
 * semana-editable.tsx — EL CONTENEDOR DE LA SEMANA EDITABLE: todo lo que hace
 * falta alrededor de unos `MicrocycleGrid` para que sus días se puedan
 * trabajar. Pone el contexto que leen `DayCell` y `AssignmentCard`
 * (`TimelineProvider`), el arrastre (`DndContext`: mover una sesión de día, o
 * soltar un entreno de la biblioteca lateral), y las hojas que abren los
 * días: el panel del hueco (`PanelDelHueco`: sugerencias, entreno entero,
 * buscador), «Más opciones…» (`AddAssignmentSheet`) y el detalle de una
 * sesión (`AssignmentDetailSheet`).
 *
 * Es la máquina de estado de la semana editable: la semana abierta debajo del
 * mapa de temporada de un atleta (`mapa-temporada/mapa-del-atleta.tsx`). La
 * vista de semanas de `/periodization/[id]` que también la usaba se retiró el
 * 15-oct-2026: la semana se edita en el mapa. Quien la usa pone sus
 * semanas en `children` y le da los bloques con sus asignaciones; no copia
 * nada de aquí.
 *
 * Tras cualquier escritura las hojas y los botones hacen `router.refresh()`:
 * la página que la contiene vuelve a leer y el contenedor re-resuelve la
 * sesión abierta contra lo nuevo (`buscarAsignacion`).
 */

import * as React from "react";
import {
  DndContext,
  DragOverlay,
  type DragEndEvent,
  type DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { formatShortDate } from "@/lib/periodization/utils";
import type { AssignmentRow, SuggestedWorkout, UserSessionSummary } from "@/lib/periodization/queries";
import { buscarAsignacion, indiceDeSemanas, type BloqueDeSemanas } from "@/lib/periodization/indice-de-semanas";
import type { ActividadHecha } from "@/lib/periodization/vista-semanas";
import type { EscalerasPorCelda } from "@/lib/periodization/trayectoria-escalera";
import type { MarcaDelGrupo } from "@/lib/grupos/plan-del-grupo-queries";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import {
  isAssignmentDragData,
  resolveAssignmentMove,
  type AssignmentDragData,
  type WorkoutDragData,
} from "@/lib/periodization/drag-drop";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";
import { assignWorkout } from "@/app/(app)/periodization/actions";
import { AddAssignmentSheet } from "./add-assignment-sheet";
import { AssignmentCardGhost } from "./assignment-card";
import { AssignmentDetailSheet } from "./assignment-detail-sheet";
import { PanelDelHueco, type HuecoAbierto } from "./panel-del-hueco";
import { moverConDeshacer } from "./quitar-con-deshacer";
import { TimelineProvider } from "./timeline-context";
import { WorkoutItemPreview } from "./workouts-side-panel";

/**
 * Defaults estables: un `{}` literal en la firma crearía una referencia nueva
 * por render y rompería el `useMemo` del contexto (y con él la memoización de
 * todo el árbol de la semana).
 */
const EMPTY_UNREAD: Record<string, number> = {};
const EMPTY_HECHO: Record<string, ActividadHecha> = {};
const EMPTY_GRUPO: Record<string, MarcaDelGrupo> = {};

export interface SemanaEditableProps {
  /** Id del plan al que pertenecen las semanas (export, completar, quitar con deshacer). */
  periodizationId: string;
  /** Los bloques del plan con sus semanas y asignaciones (los de las semanas que se pintan en `children` y el resto). */
  bloques: readonly BloqueDeSemanas[];
  /** Niveles del atleta por disciplina: filtran lo que se sugiere y se busca. */
  athleteLevels: Record<string, number>;
  /** Las sesiones del entrenador, para la pestaña «Sesión completa» de «Más opciones…». */
  userSessions: UserSessionSummary[];
  /** Zonas del atleta: traducen la zona del entreno a su ritmo. */
  athleteZones: AthleteDisciplineZones[];
  warmupOptions?: WarmupCooldownOption[];
  cooldownOptions?: WarmupCooldownOption[];
  /** Escaleras de las celdas del plan (`block_id → peldaños`), para situar el entreno abierto. */
  escaleras?: EscalerasPorCelda;
  /** Lo HECHO de cada sesión (actividad emparejada), por id. */
  hechoPorAsignacion?: Record<string, ActividadHecha>;
  /** Mensajes del atleta sin leer, por asignación. */
  unreadByAssignment?: Record<string, number>;
  /** Plan del grupo: la marca de cada sesión que viene del grupo, por id. */
  grupoPorAsignacion?: Record<string, MarcaDelGrupo>;
  /** Avisa de la semana que se está tocando (el conmutador Semanas ↔ Foto la lleva a la otra vista). */
  onSemanaActiva?: (microcycleId: string) => void;
  /** Las semanas (`MicrocycleGrid`) y lo que vaya a su lado dentro del arrastre (la biblioteca lateral). */
  children: React.ReactNode;
  /**
   * Id estable del arrastre. Varias en la misma página (el mes que cruza el
   * 1-nov: una por temporada) necesitan uno cada una. Por defecto «plan-semanas».
   */
  dndId?: string;
}

export function SemanaEditable({
  periodizationId,
  bloques,
  athleteLevels,
  userSessions,
  athleteZones,
  warmupOptions = [],
  cooldownOptions = [],
  escaleras,
  hechoPorAsignacion = EMPTY_HECHO,
  unreadByAssignment = EMPTY_UNREAD,
  grupoPorAsignacion = EMPTY_GRUPO,
  onSemanaActiva,
  children,
  dndId = "plan-semanas",
}: SemanaEditableProps) {
  const router = useRouter();

  // «Más opciones…»: el sheet clásico de un día.
  const [addTarget, setAddTarget] = React.useState<{ microcycleId: string; date: string } | null>(null);

  // El hueco abierto (el «＋» de un día): panel de sugerencias + buscador.
  const [hueco, setHueco] = React.useState<HuecoAbierto | null>(null);

  // El detalle de una sesión (clic en su tarjeta).
  const [detailTarget, setDetailTarget] = React.useState<AssignmentRow | null>(null);

  // La asignación seleccionada RE-RESUELTA contra el árbol fresco en cada
  // render: `detailTarget` es un snapshot del momento del click y, tras un
  // `router.refresh()` (completar, saltar, editar estructura…), quedaba stale
  // — el sheet mostraba el entreno viejo hasta cerrar y reabrir. Con el
  // re-resolve por id, la edición copy-on-write (edit-assignment-actions.ts)
  // se ve nada más guardar (nueva estructura + badge "Editada por ti"). Si la
  // asignación ya no está en el árbol (borrada en otra pestaña), se cae al
  // snapshot: mismo comportamiento que antes, sin cerrar el sheet de golpe.
  const detailAssignment = React.useMemo(
    () => (detailTarget ? (buscarAsignacion(bloques, detailTarget.id) ?? detailTarget) : null),
    [detailTarget, bloques],
  );

  const indice = React.useMemo(() => indiceDeSemanas(bloques), [bloques]);

  // Active drag being dragged — rendered inside <DragOverlay> at body root so
  // the ghost is not clipped by the side panel's `overflow-y-auto`. Two kinds
  // share the same overlay: a catalog workout (new assignment) or an
  // already-placed assignment (move — Fase 0 drag&drop,
  // docs/specs/autoria-directa-entrenador/diagnostico.md § 2C).
  const [activeDrag, setActiveDrag] = React.useState<
    { kind: "workout"; workout: SuggestedWorkout } | { kind: "assignment"; assignment: AssignmentRow } | null
  >(null);

  // Id of the assignment currently awaiting its moveAssignment round-trip —
  // surfaced through TimelineContext so AssignmentCard can render itself
  // semi-transparent without prop-drilling through MicrocycleGrid/DayCell.
  const [movingAssignmentId, setMovingAssignmentId] = React.useState<string | null>(null);

  const timelineCtx = React.useMemo(
    () => ({
      openAddSheet: (microcycleId: string, date: string) => setAddTarget({ microcycleId, date }),
      openDetailSheet: (assignment: AssignmentRow) => {
        onSemanaActiva?.(assignment.microcycle_id);
        setDetailTarget(assignment);
      },
      openHueco: (microcycleId: string, date: string) => {
        onSemanaActiva?.(microcycleId);
        const week = indice.semanas.find((m) => m.id === microcycleId);
        const n = indice.numeroEnElPlan.get(microcycleId);
        setHueco({
          microcycleId,
          date,
          etiquetaSemana: week ? `Sem ${n ?? "?"} · semana del ${formatShortDate(week.week_start)}` : "",
        });
      },
      huecoAbierto: hueco ? { microcycleId: hueco.microcycleId, date: hueco.date } : null,
      hechoPorAsignacion,
      periodizationId,
      movingAssignmentId,
      unreadByAssignment,
      grupoPorAsignacion,
    }),
    [movingAssignmentId, unreadByAssignment, hueco, hechoPorAsignacion, periodizationId, indice, grupoPorAsignacion, onSemanaActiva],
  );

  const sensors = useSensors(
    // Ratón: arrastra a los 4 px. Dedo: PRESIÓN LARGA (250 ms) — con
    // `PointerSensor` el dedo no arrastraba nada: el navegador interpretaba el
    // gesto como scroll y cancelaba el puntero. Con la pausa, deslizar sigue
    // desplazando la semana y solo «mantener y arrastrar» mueve una sesión.
    // («Mover a…» del detalle es la alternativa sin arrastre.)
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  function handleDragStart(event: DragStartEvent) {
    const data = event.active.data.current as WorkoutDragData | AssignmentDragData | undefined;
    if (isAssignmentDragData(data)) {
      setActiveDrag({ kind: "assignment", assignment: data.assignment });
    } else if (data) {
      setActiveDrag({ kind: "workout", workout: data.workout });
    } else {
      setActiveDrag(null);
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveDrag(null);
    if (!over) return;

    const overData = over.data.current as { microcycleId: string; date: string } | undefined;
    const activeData = active.data.current as WorkoutDragData | AssignmentDragData | undefined;

    if (!overData || !activeData) return;

    // Moving an already-placed assignment to a new day.
    if (isAssignmentDragData(activeData)) {
      const plan = resolveAssignmentMove(activeData, overData);
      if (!plan) return; // dropped back on its own day → silent no-op

      setMovingAssignmentId(plan.assignmentId);
      // Mismo «Mover» que el detalle, con «Deshacer» en el toast. Si falla, la
      // tarjeta no salió de su celda (no hay movimiento optimista).
      await moverConDeshacer({
        assignmentId: plan.assignmentId,
        desde: activeData.sourceDate,
        hasta: plan.newDate,
        refrescar: () => router.refresh(),
      });
      setMovingAssignmentId(null);
      return;
    }

    // Assigning a brand-new workout dragged from the side panel.
    const res = await assignWorkout({
      microcycle_id: overData.microcycleId,
      scheduled_date: overData.date,
      workout_id: activeData.workoutId,
    });

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Entrenamiento asignado.");
    router.refresh();
  }

  function handleDragCancel() {
    setActiveDrag(null);
  }

  return (
    <TimelineProvider value={timelineCtx}>
      <DndContext
        // `id` estable: sin él dnd-kit numera su `aria-describedby` con un
        // contador global y el HTML del servidor no casa con el del cliente
        // (aviso de hidratación en cada tarjeta).
        id={dndId}
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {children}

        {/* El hueco: sugerencias de su biblioteca + buscador (el «＋» de un día). */}
        <PanelDelHueco
          hueco={hueco}
          onClose={() => setHueco(null)}
          periodizationId={periodizationId}
          athleteLevels={athleteLevels}
          onMasOpciones={(microcycleId, date) => setAddTarget({ microcycleId, date })}
        />

        {/* Add-assignment sheet */}
        {addTarget ? (
          <AddAssignmentSheet
            open={true}
            onOpenChange={(o) => {
              if (!o) setAddTarget(null);
            }}
            microcycleId={addTarget.microcycleId}
            date={addTarget.date}
            athleteLevels={athleteLevels}
            userSessions={userSessions}
            athleteZones={athleteZones}
          />
        ) : null}

        {/* Assignment detail sheet */}
        <AssignmentDetailSheet
          assignment={detailAssignment}
          open={detailAssignment !== null}
          onOpenChange={(o) => {
            if (!o) setDetailTarget(null);
          }}
          periodizationId={periodizationId}
          weekInMeso={detailAssignment ? (indice.semanaEnElBloque.get(detailAssignment.microcycle_id) ?? 1) : 1}
          athleteLevels={athleteLevels}
          warmupOptions={warmupOptions}
          cooldownOptions={cooldownOptions}
          escaleras={escaleras}
          hecho={detailAssignment ? (hechoPorAsignacion[detailAssignment.id] ?? null) : null}
        />

        {/*
          Floating ghost during drag. <DragOverlay> portals to document.body by
          default, so the preview escapes any ancestor `overflow-*` / `transform`
          and floats above sticky headers/sidebars.
        */}
        <DragOverlay dropAnimation={null} zIndex={9999}>
          {activeDrag?.kind === "workout" ? (
            <div className="w-64 max-w-xs">
              <WorkoutItemPreview workout={activeDrag.workout} isOverlay />
            </div>
          ) : activeDrag?.kind === "assignment" ? (
            <div className="w-36">
              <AssignmentCardGhost assignment={activeDrag.assignment} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </TimelineProvider>
  );
}
