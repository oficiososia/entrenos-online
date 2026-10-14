"use client";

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
import { Dumbbell, X } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  daysBetween,
  parseDate,
} from "@/lib/periodization/utils";
import type {
  MesocycleRow,
  SuggestedWorkout,
  TrainingPhaseRow,
  UserSessionSummary,
} from "@/lib/periodization/queries";
import { Badge } from "@/components/ui/badge";
import { BLOCK_MODE_LABELS, type BlockMode } from "@/lib/periodization/block-modes";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";
import { phaseBorderFromHex } from "@/components/domain/zone-tokens";
import { MesocycleBar } from "./mesocycle-bar";
import {
  AddMesocycleButton,
  MesocycleStructureMenu,
} from "./mesocycle-structure-menu";
import { COLUMNAS_SEMANA, MicrocycleGrid } from "./microcycle-grid";
import { GenerateMesoWeeksButton } from "./generate-meso-weeks-button";
import { WorkoutsSidePanel, WorkoutItemPreview } from "./workouts-side-panel";
import { AssignmentCardGhost } from "./assignment-card";
import { PlanTotals } from "./plan-totals";
import { assignWorkout } from "@/app/(app)/periodization/actions";
import { moverConDeshacer } from "./quitar-con-deshacer";
import { PanelDelHueco, type HuecoAbierto } from "./panel-del-hueco";
import { ConmutadorDeVista, marcarSemanaActiva } from "./conmutador-de-vista";
import type { ActividadHecha } from "@/lib/periodization/vista-semanas";
import { formatShortDate } from "@/lib/periodization/utils";
import { fetchMesocyclesForModePicker } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import type { DisciplineCode } from "@/components/domain/discipline-badge";
import { AddAssignmentSheet } from "./add-assignment-sheet";
import { AssignmentDetailSheet } from "./assignment-detail-sheet";
import type { EscalerasPorCelda } from "@/lib/periodization/trayectoria-escalera";
import { TimelineProvider } from "./timeline-context";
import type { MarcaDelGrupo } from "@/lib/grupos/plan-del-grupo-queries";
import type { AssignmentRow } from "@/lib/periodization/queries";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import type { Horizonte } from "@/lib/periodization/doctrina-horizonte";
import type { EstadoDeSemana } from "@/lib/periodization/plan-temporal-state";
import type { ResumenSemanaPrevista } from "@/lib/periodization/resumen-semana-prevista";
import {
  isAssignmentDragData,
  resolveAssignmentMove,
  type AssignmentDragData,
  type WorkoutDragData,
} from "@/lib/periodization/drag-drop";

const PANEL_STORAGE_KEY = "periodization.workoutsPanelOpen";

/**
 * Default estable del mapa de no-leídos: un `{}` literal en la firma crearía
 * una referencia nueva por render y rompería el `useMemo` del contexto (y con
 * él la memoización de todo el árbol del calendario).
 */
const EMPTY_UNREAD: Record<string, number> = {};

/**
 * Store externo mínimo para sincronizar el estado abierto/cerrado del panel
 * con localStorage sin useEffect+setState: useSyncExternalStore lee el
 * snapshot directamente de localStorage (booleano, comparación por valor —
 * no hace falta cachear la referencia) y los suscriptores solo se notifican
 * cuando `setPanelOpen` escribe un valor nuevo. Mismo patrón que
 * `useMountedPortal` en components/workouts/step-editor.tsx.
 */
const panelOpenListeners = new Set<() => void>();

function getPanelOpenSnapshot(): boolean {
  try {
    const stored = localStorage.getItem(PANEL_STORAGE_KEY);
    return stored === null ? true : stored !== "false";
  } catch {
    // localStorage may be unavailable (SSR, private mode) — keep default true
    return true;
  }
}

/** Mismo valor por defecto que el render inicial en cliente, para no generar mismatch de hidratación. */
function getPanelOpenServerSnapshot(): boolean {
  return true;
}

function subscribePanelOpen(onStoreChange: () => void): () => void {
  panelOpenListeners.add(onStoreChange);
  return () => panelOpenListeners.delete(onStoreChange);
}

function setPanelOpen(v: boolean): void {
  try {
    localStorage.setItem(PANEL_STORAGE_KEY, String(v));
  } catch {
    // ignore
  }
  for (const listener of panelOpenListeners) listener();
}

function usePanelOpen(): [boolean, (v: boolean) => void] {
  const open = React.useSyncExternalStore(
    subscribePanelOpen,
    getPanelOpenSnapshot,
    getPanelOpenServerSnapshot,
  );
  return [open, setPanelOpen];
}

interface PeriodizationTimelineProps {
  /** Id de la periodización (para los botones de export CSV). */
  periodizationId: string;
  mesocycles: MesocycleRow[];
  periodizationStart: string;
  periodizationEnd: string;
  athleteLevels: Record<string, number>;
  /** Horas/semana objetivo del atleta (para herencia en mesociclos sin override). */
  athleteWeeklyHoursTarget?: number | null;
  /** Coach's own sessions, for "Sesión completa" tab in AddAssignmentSheet. */
  userSessions: UserSessionSummary[];
  /** Zonas calculadas del atleta — para traducir la zona del workout a su ritmo. */
  athleteZones: AthleteDisciplineZones[];
  /**
   * methodology_id del plan. Lo usa la puerta de IA por bloque
   * («Generar semanas (IA)», generate-meso-weeks-button.tsx) para su aviso.
   */
  methodologyId?: string | null;
  warmupOptions?: WarmupCooldownOption[];
  cooldownOptions?: WarmupCooldownOption[];
  /**
   * Catálogo de fases (training_phases) para la edición ESTRUCTURAL de
   * mesociclos (menú "⋯" por bloque + "Añadir mesociclo" — hueco #3 de
   * review-3-en-vivo-y-mcp.md §3). Opcional y aditivo: sin él (llamantes
   * antiguos), esos controles no se montan y la barra queda como antes.
   */
  trainingPhases?: TrainingPhaseRow[];
  /**
   * Mensajes del atleta SIN LEER por asignación (F0 de
   * docs/specs/comunicacion-coach-atleta/spec.md). Una sola query batch por
   * plan en el Server Component; aquí solo se reparte por contexto.
   *
   * Opcional y aditivo: sin él (o con la migración sin aplicar) el calendario
   * se pinta exactamente igual que antes de la feature.
   */
  unreadByAssignment?: Record<string, number>;
  /**
   * EL HORIZONTE DE MATERIALIZACIÓN con su origen, resuelto en la página. Solo
   * llega cuando `MOTOR_HORIZONTE_MATERIALIZACION` está ENCENDIDO; con él
   * apagado (y en cualquier llamante antiguo) es `undefined` y todo el
   * calendario se pinta exactamente como hoy. Ver el jsdoc de la prop homónima
   * en `microcycle-grid.tsx`.
   */
  horizonte?: Horizonte | null;
  /** `estadoDeSemana(...)` por `microcycle_id`. Se deriva siempre; solo se pinta con horizonte. */
  estadosPorMicrociclo?: Record<string, EstadoDeSemana>;
  /** Lo que cada semana SÍ tiene (volumen/zonas/tipo), sacado de la Foto, por `microcycle_id`. */
  previstosPorMicrociclo?: Record<string, ResumenSemanaPrevista>;
  /**
   * Escaleras de las celdas del plan (`block_id -> peldaños`), leídas UNA vez
   * en el Server Component (`lib/periodization/fetch-escaleras.ts`). Solo se
   * reparten: quien las usa es el `AssignmentDetailSheet`, para situar el
   * entreno abierto en su escalera. Opcional y aditivo.
   */
  escaleras?: EscalerasPorCelda;
  /**
   * LO HECHO de cada sesión (actividad de Strava emparejada), por id — lo lee
   * la página una vez (`fetchHechoPorAsignacion`). Opcional: sin él, cada
   * tarjeta enseña solo el estado (hecho / saltado) que ya trae la fila.
   */
  hechoPorAsignacion?: Record<string, ActividadHecha>;
  /** Tipo de semana tal como lo resuelve la Foto (persistido o derivado), por `microcycle_id`. */
  tipoPorMicrociclo?: Record<string, string | null>;
  /** La semana sobre la que abre el conmutador si no se ha tocado ninguna (la en curso). */
  semanaPorDefecto?: string | null;
  /** Plan del grupo: la marca de cada sesión que viene del grupo, por id (`leerVinculoDelPlanDelAtleta`). */
  grupoPorAsignacion?: Record<string, MarcaDelGrupo>;
  /**
   * «Generar semanas (IA)» en la cabecera de cada bloque. Es una función EN
   * RESERVA (lib/ajustes/funciones-en-reserva.ts): oculta salvo que el
   * entrenador la vuelva a encender en Ajustes › En reserva.
   */
  mostrarGenerarSemanas?: boolean;
}

/** Defaults estables: un literal en la firma rompería memoizaciones por render. */
const EMPTY_ESTADOS: Record<string, EstadoDeSemana> = {};
const EMPTY_PREVISTOS: Record<string, ResumenSemanaPrevista> = {};
const EMPTY_HECHO: Record<string, ActividadHecha> = {};
const EMPTY_TIPOS: Record<string, string | null> = {};
const EMPTY_GRUPO: Record<string, MarcaDelGrupo> = {};
const DIAS_CABECERA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

export function PeriodizationTimeline({
  periodizationId,
  mesocycles,
  periodizationStart,
  periodizationEnd,
  athleteLevels,
  athleteWeeklyHoursTarget,
  userSessions,
  athleteZones,
  methodologyId,
  warmupOptions = [],
  cooldownOptions = [],
  trainingPhases = [],
  unreadByAssignment = EMPTY_UNREAD,
  horizonte,
  estadosPorMicrociclo = EMPTY_ESTADOS,
  previstosPorMicrociclo = EMPTY_PREVISTOS,
  escaleras,
  hechoPorAsignacion = EMPTY_HECHO,
  tipoPorMicrociclo = EMPTY_TIPOS,
  semanaPorDefecto = null,
  grupoPorAsignacion = EMPTY_GRUPO,
  mostrarGenerarSemanas = false,
}: PeriodizationTimelineProps) {
  const router = useRouter();
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const [selectedDisc, setSelectedDisc] = React.useState<
    DisciplineCode | "all"
  >("all");

  // Add-assignment sheet state (open via day-cell "+" button)
  const [addTarget, setAddTarget] = React.useState<{
    microcycleId: string;
    date: string;
  } | null>(null);

  // El hueco abierto (el «＋» de un día): panel de sugerencias + buscador.
  const [hueco, setHueco] = React.useState<HuecoAbierto | null>(null);

  // Assignment detail sheet state (open via click on assignment card)
  const [detailTarget, setDetailTarget] = React.useState<AssignmentRow | null>(
    null,
  );

  // La asignación seleccionada RE-RESUELTA contra el árbol fresco en cada
  // render: `detailTarget` es un snapshot del momento del click y, tras un
  // `router.refresh()` (completar, saltar, editar estructura…), quedaba stale
  // — el sheet mostraba el entreno viejo hasta cerrar y reabrir. Con el
  // re-resolve por id, la edición copy-on-write (edit-assignment-actions.ts)
  // se ve nada más guardar (nueva estructura + badge "Editada por ti"). Si la
  // asignación ya no está en el árbol (borrada en otra pestaña), se cae al
  // snapshot: mismo comportamiento que antes, sin cerrar el sheet de golpe.
  const detailAssignment = React.useMemo(() => {
    if (!detailTarget) return null;
    for (const meso of mesocycles) {
      for (const micro of meso.microcycles) {
        const fresh = micro.assignments.find((a) => a.id === detailTarget.id);
        if (fresh) return fresh;
      }
    }
    return detailTarget;
  }, [detailTarget, mesocycles]);

  // Precompute a map from microcycle_id → week_in_meso (1-indexed within its mesocycle)
  const microcycleWeekMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const meso of mesocycles) {
      const mesoStart = new Date(meso.start_date);
      for (const micro of meso.microcycles) {
        const microStart = new Date(micro.week_start);
        const diffDays = Math.round(
          (microStart.getTime() - mesoStart.getTime()) / (1000 * 60 * 60 * 24),
        );
        const week = Math.floor(diffDays / 7) + 1;
        map.set(micro.id, Math.max(1, week));
      }
    }
    return map;
  }, [mesocycles]);

  // Fase 1 autoría directa (duplicar semana): TODAS las semanas del plan,
  // aplanadas ACROSS mesociclos y ordenadas por fecha — MicrocycleGrid solo
  // conoce su propio microciclo, así que el selector de destino de
  // <DuplicateWeekDialog> necesita esta lista completa desde aquí (el único
  // nivel que ya tiene el árbol entero de mesocycles/microcycles).
  const allMicrocyclesFlat = React.useMemo(() => {
    const flat: Array<{ id: string; week_start: string }> = [];
    for (const meso of mesocycles) {
      for (const micro of meso.microcycles) {
        flat.push({ id: micro.id, week_start: micro.week_start });
      }
    }
    return flat.sort((a, b) => a.week_start.localeCompare(b.week_start));
  }, [mesocycles]);

  // Active drag being dragged — rendered inside <DragOverlay> at body root so
  // the ghost is not clipped by the side panel's `overflow-y-auto`. Two kinds
  // share the same overlay: a catalog workout (new assignment) or an
  // already-placed assignment (move — Fase 0 drag&drop,
  // docs/specs/autoria-directa-entrenador/diagnostico.md § 2C).
  const [activeDrag, setActiveDrag] = React.useState<
    | { kind: "workout"; workout: SuggestedWorkout }
    | { kind: "assignment"; assignment: AssignmentRow }
    | null
  >(null);

  // Id of the assignment currently awaiting its moveAssignment round-trip —
  // surfaced through TimelineContext so AssignmentCard can render itself
  // semi-transparent without prop-drilling through MicrocycleGrid/DayCell.
  const [movingAssignmentId, setMovingAssignmentId] = React.useState<
    string | null
  >(null);

  /** Nº de cada semana en el plan (1-based), para «Sem 3». */
  const numeroDeSemana = React.useMemo(
    () => new Map(allMicrocyclesFlat.map((m, i) => [m.id, i + 1] as const)),
    [allMicrocyclesFlat],
  );

  const timelineCtx = React.useMemo(
    () => ({
      openAddSheet: (microcycleId: string, date: string) =>
        setAddTarget({ microcycleId, date }),
      openDetailSheet: (assignment: AssignmentRow) => {
        marcarSemanaActiva(assignment.microcycle_id);
        setDetailTarget(assignment);
      },
      openHueco: (microcycleId: string, date: string) => {
        marcarSemanaActiva(microcycleId);
        const week = allMicrocyclesFlat.find((m) => m.id === microcycleId);
        const n = numeroDeSemana.get(microcycleId);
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
    [movingAssignmentId, unreadByAssignment, hueco, hechoPorAsignacion, periodizationId, allMicrocyclesFlat, numeroDeSemana, grupoPorAsignacion],
  );

  // Fusión "Objetivo del bloque" (docs/specs pendiente de archivar):
  // `mesocycles.coach_block_objective` NO viaja en `MesocycleRow`
  // (lib/periodization/queries.ts) — mismo motivo por el que ya necesitó su
  // propio self-fetch en mesocycle-mode-panel.tsx. Se resuelve UNA vez aquí
  // (no una por barra) y se reparte por prop, para que abrir un plan con 5-6
  // mesociclos no dispare 5-6 fetches redundantes del mismo picker. Depende
  // SOLO de `periodizationId`: los guardados desde la propia barra actualizan
  // su bar con estado local optimista (ver mesocycle-bar.tsx), y los
  // guardados desde el paso "Objetivos de los bloques" llegan aquí en la
  // siguiente navegación/montaje (esta pantalla y esa son rutas distintas).
  const [objectiveByMesocycle, setObjectiveByMesocycle] = React.useState<
    Record<string, string | null>
  >({});
  React.useEffect(() => {
    let cancelled = false;
    void fetchMesocyclesForModePicker(periodizationId).then((rows) => {
      if (cancelled) return;
      setObjectiveByMesocycle(
        Object.fromEntries(rows.map((r) => [r.id, r.coach_block_objective])),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [periodizationId]);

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

  const totalDays = Math.max(
    1,
    daysBetween(parseDate(periodizationStart), parseDate(periodizationEnd)),
  );

  function handleDragStart(event: DragStartEvent) {
    const data = event.active.data.current as
      | WorkoutDragData
      | AssignmentDragData
      | undefined;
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

    const overData = over.data.current as
      | { microcycleId: string; date: string }
      | undefined;
    const activeData = active.data.current as
      | WorkoutDragData
      | AssignmentDragData
      | undefined;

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
      id="plan-semanas"
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        className={cn(
          "grid grid-cols-1 gap-4 transition-all duration-200",
          // Mismo motivo que el shell: por debajo de 1536px la biblioteca se
          // apila debajo en vez de robarle 300px a los 7 dias.
          panelOpen ? "2xl:grid-cols-[1fr_300px]" : "2xl:grid-cols-[1fr_40px]",
        )}
      >
        <div className="flex min-w-0 flex-col gap-4">
          {/* Las dos caras del plan: esta (semanas × días) y la Foto, en la
              misma semana. */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ConmutadorDeVista actual="semanas" semanaPorDefecto={semanaPorDefecto} />
            <p className="text-xs text-muted-foreground">
              Pincha «＋» en un día para ver sugerencias de tu biblioteca, o una sesión para verla entera.
            </p>
          </div>

          {/* Gantt-like overview */}
          <div className="rounded-md border border-border bg-card p-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Mesociclos
            </p>
            <div className="flex flex-wrap items-stretch gap-1">
              {mesocycles.map((m, idx) => {
                const days = daysBetween(
                  parseDate(m.start_date),
                  parseDate(m.end_date),
                );
                const pct = (days / totalDays) * 100;
                return (
                  <MesocycleBar
                    key={m.id}
                    phase={m.phase}
                    start={m.start_date}
                    end={m.end_date}
                    widthPct={pct}
                    weeklyHoursTarget={m.weekly_hours_target}
                    athleteWeeklyHoursTarget={athleteWeeklyHoursTarget}
                    coachBlockObjective={objectiveByMesocycle[m.id] ?? null}
                    coachBlockMode={m.coach_block_mode as BlockMode | null}
                    periodizationId={periodizationId}
                    mesocycleId={m.id}
                    structureMenu={
                      trainingPhases.length > 0 ? (
                        <MesocycleStructureMenu
                          periodizationId={periodizationId}
                          mesocycleId={m.id}
                          phaseName={m.phase.name}
                          // `mesocycles` llega ordenado por start_date
                          // (queries.ts) — primero/último VISUALES.
                          isFirst={idx === 0}
                          isLast={idx === mesocycles.length - 1}
                          phases={trainingPhases}
                        />
                      ) : undefined
                    }
                  />
                );
              })}
              {trainingPhases.length > 0 ? (
                <AddMesocycleButton
                  periodizationId={periodizationId}
                  phases={trainingPhases}
                />
              ) : null}
            </div>
          </div>

          {/* Mesocycles with their microcycles */}
          <div className="flex flex-col gap-4">
            {mesocycles.map((m) => (
              <section
                key={m.id}
                className={cn(
                  "flex flex-col gap-2 rounded-md border border-border bg-card p-3",
                )}
                style={{
                  borderColor: phaseBorderFromHex(m.phase.color_hex),
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-block size-2 rounded-full"
                      style={{ backgroundColor: m.phase.color_hex }}
                      aria-hidden="true"
                    />
                    {/* El punto de la izquierda lleva el color de la fase; el
                        nombre va en `foreground` — el hex crudo de BD no
                        garantiza contraste de texto en ninguno de los dos
                        temas (p. ej. #94A3B8 base sobre tarjeta clara). */}
                    <span className="text-sm font-semibold text-foreground">
                      {m.phase.name}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {m.start_date} → {m.end_date}
                    </span>
                    {/* Etiqueta del modo, sin más: no lleva `onClick`. El
                        `title` que tenía mandaba "al panel de
                        individualización" a hacer justo lo que se hace aquí
                        mismo, en el menú "⋯" de la barra de mesociclos de
                        arriba (MesocycleStructureMenu → Modo). */}
                    {m.coach_block_mode ? (
                      <Badge variant="secondary" className="text-xs font-normal">
                        {BLOCK_MODE_LABELS[m.coach_block_mode as BlockMode] ?? m.coach_block_mode}
                      </Badge>
                    ) : null}
                    {mostrarGenerarSemanas ? (
                      <GenerateMesoWeeksButton
                        weeks={m.microcycles.map((mc) => ({
                          id: mc.id,
                          week_start: mc.week_start,
                          assignmentsCount: mc.assignments.length,
                        }))}
                        methodologyId={methodologyId}
                        mesoLabel={`${m.phase.name} · ${m.start_date} → ${m.end_date}`}
                      />
                    ) : null}
                  </div>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {m.microcycles.length} sem
                  </span>
                </div>
                {/* FILAS = SEMANAS, COLUMNAS = DÍAS. La cabecera de días va una
                    vez por bloque; en pantallas estrechas el bloque se desplaza
                    en horizontal con la semana intacta (lunes → domingo). */}
                {/* `relative`: lo que va `absolute` dentro (los `sr-only` de cada
                    día) tiene que quedarse DENTRO del desplazamiento; sin un
                    ancestro posicionado aquí, en móvil ensanchaban la página
                    entera a 900 px. */}
                <div className="relative -mx-1 overflow-x-auto px-1 pb-1">
                  <div className="flex min-w-[56rem] flex-col gap-2">
                    <div className={cn(COLUMNAS_SEMANA, "sticky top-0 z-[1]")} aria-hidden="true">
                      <span className="px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Semana
                      </span>
                      {DIAS_CABECERA.map((d) => (
                        <span
                          key={d}
                          className="px-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                    {m.microcycles.map((mc) => (
                      <MicrocycleGrid
                        key={mc.id}
                        microcycle={mc}
                        numero={numeroDeSemana.get(mc.id) ?? 0}
                        mesoStart={m.start_date}
                        mesoEnd={m.end_date}
                        periodizationId={periodizationId}
                        tipoSemana={mc.id in tipoPorMicrociclo ? tipoPorMicrociclo[mc.id] : undefined}
                        allMicrocycles={allMicrocyclesFlat}
                        horizonte={horizonte}
                        estado={estadosPorMicrociclo[mc.id] ?? null}
                        resumenPrevisto={previstosPorMicrociclo[mc.id] ?? null}
                      />
                    ))}
                  </div>
                </div>
              </section>
            ))}
          </div>

          <PlanTotals mesocycles={mesocycles} />
        </div>

        {/* Side panel — lazy-loads workouts after the page renders */}
        <div className="sticky top-[var(--mobile-bar-height)] h-[calc(100svh-var(--mobile-bar-height)-1rem)] min-h-[400px] transition-all duration-200">
          {panelOpen ? (
            <div className="relative flex h-full flex-col">
              {/* Close button */}
              <button
                type="button"
                aria-label="Colapsar panel de entrenos"
                onClick={() => setPanelOpen(false)}
                className="touch-target absolute right-2 top-2 z-10 flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
              <WorkoutsSidePanel
                athleteLevels={athleteLevels}
                selectedDiscipline={selectedDisc}
                onSelectDiscipline={setSelectedDisc}
              />
            </div>
          ) : (
            /* Collapsed vertical bar */
            <button
              type="button"
              aria-label="Expandir panel de entrenos"
              onClick={() => setPanelOpen(true)}
              className="flex h-full w-10 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Dumbbell className="size-4 shrink-0" aria-hidden="true" />
              <span
                className="text-xs font-medium uppercase tracking-wider whitespace-nowrap"
                style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
              >
                Entrenos disponibles
              </span>
            </button>
          )}
        </div>
      </div>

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
        weekInMeso={
          detailAssignment
            ? (microcycleWeekMap.get(detailAssignment.microcycle_id) ?? 1)
            : 1
        }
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
