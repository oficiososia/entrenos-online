"use client"

import * as React from "react"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable"
import { useRouter } from "next/navigation"
import { Calendar, Loader2, PlusCircle, Save } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DisciplineBadge,
  type DisciplineCode as DiscCode,
} from "@/components/domain/discipline-badge"
import {
  WorkoutsSidePanel,
  WorkoutItemPreview,
} from "@/components/periodization/workouts-side-panel"
import type { SuggestedWorkout, PeriodizationOption } from "@/lib/periodization/queries"
import { formatSessionDuration, totalDurationSeconds } from "@/lib/sessions/duration"
import { cn } from "@/lib/utils"
import {
  createAndAssignSession,
  createSession,
  getPeriodizationsForAthlete,
} from "@/app/(app)/sessions/actions"
import { SessionSegmentRow } from "./session-segment-row"
import {
  emptySlot,
  newSegmentItem,
  type DisciplineCode,
  type SegmentItem,
  type SegmentKind,
} from "./session-builder-types"
import type { CatalogDimensions } from "@/components/library/save-block-dialog"
import { isDisciplineCode } from "@/lib/workouts/codigos"

interface SessionBuilderProps {
  disciplines: Array<{
    id: number
    code: string
    name: string
    order_index: number
  }>
  levels: Array<{ id: number; n: number }>
  /**
   * Dimensiones del catálogo (disciplinas, zonas, objetivos, niveles) para el
   * dialog "Guardar como bloque". Se carga en el server component de la página.
   */
  catalog: CatalogDimensions
  athletes: Array<{ id: string; first_name: string; last_name: string }>
}

/** Duración efectiva de un SegmentItem (override > workout default > null). */
function effectiveDuration(item: SegmentItem): number | null {
  if (item.state.duration_seconds != null) return item.state.duration_seconds
  if (item.state.workout?.target_duration_seconds != null)
    return item.state.workout.target_duration_seconds
  return null
}

export function SessionBuilder({
  disciplines,
  levels,
  catalog,
  athletes,
}: SessionBuilderProps) {
  const router = useRouter()

  const [name, setName] = React.useState<string>("")
  const [discipline, setDiscipline] = React.useState<DisciplineCode | null>(null)
  const [levelN, setLevelN] = React.useState<number | null>(null)

  // Lista ordenada de N segmentos (array mutable).
  const [segments, setSegments] = React.useState<SegmentItem[]>(() => [
    newSegmentItem("warmup"),
    newSegmentItem("main"),
    newSegmentItem("cooldown"),
  ])

  // Estado UI: drag overlay, save pending, modal de asignación.
  const [activeWorkout, setActiveWorkout] = React.useState<SuggestedWorkout | null>(
    null,
  )
  const [pending, setPending] = React.useState<"save" | "assign" | null>(null)
  const [assignOpen, setAssignOpen] = React.useState(false)

  // Filtro del panel izquierdo.
  const [sidePanelDisc, setSidePanelDisc] = React.useState<DiscCode | "all">(
    "all",
  )

  const dndId = React.useId()
  const sensors = useSensors(
    // Ratón: arrastra a los 4 px. Dedo: PRESIÓN LARGA (250 ms) — con
    // `PointerSensor` el dedo no arrastraba un entreno de la lista (el
    // navegador lo leía como scroll y cancelaba el puntero). Misma técnica que
    // el calendario del plan. Subir/bajar un bloque tiene su asa de siempre.
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  // Mapeo code → id de disciplina.
  const disciplineIdByCode = React.useMemo(() => {
    const m = new Map<string, number>()
    for (const d of disciplines) m.set(d.code, d.id)
    return m
  }, [disciplines])
  // Mapeo n → id de nivel.
  const levelIdByN = React.useMemo(() => {
    const m = new Map<number, number>()
    for (const l of levels) m.set(l.n, l.id)
    return m
  }, [levels])

  // Duración total sumando todos los segmentos.
  const totalDuration = React.useMemo(
    () =>
      totalDurationSeconds(
        segments.map((seg) => ({ duration_seconds: effectiveDuration(seg) })),
      ),
    [segments],
  )

  const sidePanelAthletelevels = React.useMemo<Record<string, number>>(() => {
    if (sidePanelDisc !== "all" && levelN != null) {
      return { [sidePanelDisc]: levelN }
    }
    return {}
  }, [sidePanelDisc, levelN])

  /* ---------- mutadores de segmentos --------------------------------------- */

  function updateSegment(id: string, patch: Partial<SegmentItem["state"]>) {
    setSegments((prev) =>
      prev.map((seg) =>
        seg.id === id ? { ...seg, state: { ...seg.state, ...patch } } : seg,
      ),
    )
  }

  function applyWorkoutToSegment(id: string, workout: SuggestedWorkout) {
    setSegments((prev) =>
      prev.map((seg) =>
        seg.id === id
          ? {
              ...seg,
              state: {
                mode: "workout",
                workout,
                free_text: "",
                // F2-T3: No copiamos la duración del workout como override explícito.
                // La duración efectiva se resuelve en visualización via effectiveDuration()
                // (override del coach > workout.target_duration_seconds > null).
                // Solo se persiste un override real si el coach lo cambia manualmente.
                duration_seconds: null,
                volume_meters: null,
                notes: null,
              },
            }
          : seg,
      ),
    )
    // Heurística: adopta la disciplina del primer workout `main` arrastrado.
    const seg = segments.find((s) => s.id === id)
    if (seg?.kind === "main" && !discipline && isDisciplineCode(workout.disc_code)) {
      setDiscipline(workout.disc_code)
      if (typeof workout.level_n === "number") setLevelN(workout.level_n)
    }
    // Actualiza el nivel del segmento con el nivel del workout arrastrado (si tiene).
    if (typeof workout.level_n === "number") {
      setSegments((prev) =>
        prev.map((s) => (s.id === id ? { ...s, level: workout.level_n } : s)),
      )
    }
  }

  function clearSegment(id: string) {
    setSegments((prev) =>
      prev.map((seg) =>
        seg.id === id ? { ...seg, state: emptySlot() } : seg,
      ),
    )
  }

  function toggleFreeText(id: string) {
    setSegments((prev) =>
      prev.map((seg) => {
        if (seg.id !== id) return seg
        const current = seg.state
        if (current.mode === "free") {
          return { ...seg, state: emptySlot() }
        }
        if (current.mode === "workout" && current.workout) {
          return {
            ...seg,
            state: {
              mode: "free",
              workout: null,
              free_text: current.workout.description,
              duration_seconds:
                current.duration_seconds ?? current.workout.target_duration_seconds,
              volume_meters:
                current.volume_meters ?? current.workout.target_volume_meters,
              notes: null,
            },
          }
        }
        return {
          ...seg,
          state: {
            mode: "free",
            workout: null,
            free_text: "",
            duration_seconds: null,
            volume_meters: null,
            notes: null,
          },
        }
      }),
    )
  }

  function changeSegmentKind(id: string, kind: SegmentKind) {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === id ? { ...seg, kind } : seg)),
    )
  }

  function removeSegment(id: string) {
    setSegments((prev) => prev.filter((seg) => seg.id !== id))
  }

  function addSegment() {
    // El nuevo segmento hereda el nivel global de sesión si está fijado.
    setSegments((prev) => [...prev, newSegmentItem("main", levelN)])
  }

  function changeSegmentLevel(id: string, level: number | null) {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === id ? { ...seg, level } : seg)),
    )
  }

  function moveSegment(id: string, direction: "up" | "down") {
    setSegments((prev) => {
      const idx = prev.findIndex((s) => s.id === id)
      if (idx === -1) return prev
      const target = direction === "up" ? idx - 1 : idx + 1
      if (target < 0 || target >= prev.length) return prev
      return arrayMove(prev, idx, target)
    })
  }

  /* ---------- DnD --------------------------------------------------------- */

  function handleDragStart(event: DragStartEvent) {
    // Si el ítem arrastrado es un workout del panel lateral, guardamos el workout.
    const data = event.active.data.current as
      | { workoutId: number; workout: SuggestedWorkout }
      | { sortable?: unknown }
      | undefined
    if (data && "workoutId" in data) {
      setActiveWorkout(data.workout)
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setActiveWorkout(null)

    if (!over) return

    // Caso 1: se soltó un workout sobre un segmento (drop target: `segment-drop:<id>`).
    const overData = over.data.current as { segmentId?: string; sortable?: unknown } | undefined
    const activeData = active.data.current as
      | { workoutId?: number; workout?: SuggestedWorkout }
      | undefined

    if (activeData?.workoutId != null && activeData.workout && overData?.segmentId) {
      applyWorkoutToSegment(overData.segmentId, activeData.workout)
      return
    }

    // Caso 2: reordenación sortable entre segmentos.
    if (active.id !== over.id) {
      setSegments((prev) => {
        const oldIdx = prev.findIndex((s) => s.id === active.id)
        const newIdx = prev.findIndex((s) => s.id === over.id)
        if (oldIdx === -1 || newIdx === -1) return prev
        return arrayMove(prev, oldIdx, newIdx)
      })
    }
  }

  function handleDragCancel() {
    setActiveWorkout(null)
  }

  /* ---------- validación y submit ----------------------------------------- */

  function buildPayloadSegments() {
    const out: Array<{
      position: number
      segment_kind: SegmentKind
      workout_id: number | null
      custom_description: string | null
      duration_seconds: number | null
      volume_meters: number | null
      notes: string | null
    }> = []
    let position = 0
    for (const seg of segments) {
      const s = seg.state
      if (s.mode === "empty") continue
      if (s.mode === "workout" && s.workout) {
        out.push({
          position,
          segment_kind: seg.kind,
          workout_id: s.workout.id,
          custom_description: null,
          // F2-T3: Solo persistir override REAL del coach (null = heredar del workout).
          // La duración efectiva se resuelve en lectura: override > workout.target_duration_seconds > null.
          // No propagamos workout.target_duration_seconds aquí para que la fuente de
          // verdad sea workout_blocks, no la fila session_segments.
          duration_seconds: s.duration_seconds,
          volume_meters: s.volume_meters,
          notes: s.notes,
        })
        position += 1
        continue
      }
      if (s.mode === "free" && s.free_text.trim().length > 0) {
        out.push({
          position,
          segment_kind: seg.kind,
          workout_id: null,
          custom_description: s.free_text.trim(),
          duration_seconds: s.duration_seconds,
          volume_meters: s.volume_meters,
          notes: s.notes,
        })
        position += 1
      }
    }
    return out
  }

  function validate(): string | null {
    if (name.trim().length === 0) return "Ponle un nombre a la sesión."
    if (!discipline) return "Selecciona una disciplina."
    const payload = buildPayloadSegments()
    if (payload.length === 0) {
      return "Añade al menos un bloque con contenido."
    }
    return null
  }

  async function handleSave() {
    const err = validate()
    if (err) {
      toast.error(err)
      return
    }
    const discId = discipline ? disciplineIdByCode.get(discipline) : null
    if (!discId) {
      toast.error("Disciplina inválida.")
      return
    }
    const lvlId = levelN != null ? (levelIdByN.get(levelN) ?? null) : null

    setPending("save")
    const res = await createSession({
      name: name.trim(),
      discipline_id: discId,
      level_id: lvlId,
      notes: null,
      segments: buildPayloadSegments(),
    })
    setPending(null)

    if (!res.ok) {
      toast.error(res.error)
      return
    }
    toast.success("Sesión guardada.")
    router.push("/library")
  }

  /* ---------- render ------------------------------------------------------ */

  const segmentIds = segments.map((s) => s.id)

  return (
    <DndContext
      // `id` estable entre servidor y cliente: sin él dnd-kit numera el
      // `aria-describedby` con un contador global y la hidratación no casa.
      id={dndId}
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
        {/* Side panel */}
        <div className="sticky top-[var(--mobile-bar-height)] h-[calc(100svh-var(--mobile-bar-height)-1rem)] min-h-[400px]">
          <WorkoutsSidePanel
            athleteLevels={sidePanelAthletelevels}
            selectedDiscipline={sidePanelDisc}
            onSelectDiscipline={setSidePanelDisc}
          />
        </div>

        {/* Builder */}
        <div className="flex min-w-0 flex-col gap-3 pb-24">
          {/* Header (nombre + disciplina + duración) */}
          <section className="flex flex-col gap-3 rounded-md border border-border bg-card p-3">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="session-name"
                className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                Nombre de la sesión
              </label>
              <Input
                id="session-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Sesión Z4 carrera lunes"
                maxLength={120}
                className="h-9 pointer-coarse:h-11"
              />
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <fieldset className="flex flex-col gap-1">
                <legend className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Disciplina
                </legend>
                <div className="flex flex-wrap gap-1">
                  {(["natacion", "ciclismo", "carrera"] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setDiscipline(code)}
                      className={cn(
                        "rounded-md border border-border bg-background px-1 py-0.5 transition-colors pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2",
                        discipline === code
                          ? "ring-2 ring-accent"
                          : "opacity-70 hover:opacity-100",
                      )}
                      aria-pressed={discipline === code}
                    >
                      <DisciplineBadge code={code} size="sm" />
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Nivel
                </span>
                <Select
                  value={levelN != null ? String(levelN) : ""}
                  onValueChange={(v) => {
                    if (typeof v !== "string" || v === "") {
                      setLevelN(null)
                      return
                    }
                    const n = Number.parseInt(v, 10)
                    setLevelN(Number.isFinite(n) ? n : null)
                  }}
                >
                  <SelectTrigger size="sm" className="h-7 min-w-24 text-[11px]">
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {levels.map((l) => (
                      <SelectItem key={l.id} value={String(l.n)}>
                        N{l.n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ml-auto inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground">
                <span className="font-medium">Duración total</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatSessionDuration(totalDuration)}
                </span>
              </div>
            </div>
          </section>

          {/* Lista de segmentos */}
          <SortableContext items={segmentIds} strategy={verticalListSortingStrategy}>
            <div className="flex flex-col gap-3">
              {segments.map((seg, idx) => (
                <SessionSegmentRow
                  key={seg.id}
                  id={seg.id}
                  index={idx}
                  total={segments.length}
                  kind={seg.kind}
                  state={seg.state}
                  disciplineCode={discipline}
                  level={seg.level}
                  onLevelChange={(l) => changeSegmentLevel(seg.id, l)}
                  sortable={true}
                  catalog={catalog}
                  onKindChange={(k) => changeSegmentKind(seg.id, k)}
                  onSetFreeText={(t) => updateSegment(seg.id, { mode: "free", free_text: t })}
                  onSetDurationSeconds={(s) => updateSegment(seg.id, { duration_seconds: s })}
                  onSetVolumeMeters={(m) => updateSegment(seg.id, { volume_meters: m })}
                  onClear={() => clearSegment(seg.id)}
                  onToggleFreeText={() => toggleFreeText(seg.id)}
                  onRemove={() => removeSegment(seg.id)}
                  onMoveUp={() => moveSegment(seg.id, "up")}
                  onMoveDown={() => moveSegment(seg.id, "down")}
                />
              ))}
            </div>
          </SortableContext>

          {/* Botón Añadir bloque */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1 self-start pointer-coarse:h-11"
            onClick={addSegment}
          >
            <PlusCircle className="size-4" aria-hidden="true" />
            Añadir bloque
          </Button>
        </div>
      </div>

      {/* Footer fijo */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between gap-3 px-6 py-3">
          <div className="text-[11px] text-muted-foreground">
            {name.trim() || "Sin título"} ·{" "}
            <span className="font-mono tabular-nums text-foreground">
              {formatSessionDuration(totalDuration)}
            </span>
            {segments.length > 0 ? (
              <span className="ml-2">
                {segments.length}{" "}
                {segments.length === 1 ? "bloque" : "bloques"}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setAssignOpen(true)}
              disabled={pending !== null}
            >
              <Calendar aria-hidden="true" />
              Guardar y asignar…
            </Button>
            <Button
              type="button"
              size="sm"
              className="pointer-coarse:h-11"
              onClick={handleSave}
              disabled={pending !== null}
            >
              {pending === "save" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Save aria-hidden="true" />
              )}
              Guardar sesión
            </Button>
          </div>
        </div>
      </div>

      {/* DragOverlay */}
      <DragOverlay dropAnimation={null} zIndex={9999}>
        {activeWorkout ? (
          <div className="w-64 max-w-xs">
            <WorkoutItemPreview workout={activeWorkout} isOverlay />
          </div>
        ) : null}
      </DragOverlay>

      {/* Sheet de asignación */}
      <AssignSheet
        open={assignOpen}
        onOpenChange={setAssignOpen}
        athletes={athletes}
        pending={pending === "assign"}
        onSubmit={async ({ microcycle_id, scheduled_date }) => {
          const err = validate()
          if (err) {
            toast.error(err)
            return
          }
          const discId = discipline ? disciplineIdByCode.get(discipline) : null
          if (!discId) {
            toast.error("Disciplina inválida.")
            return
          }
          const lvlId = levelN != null ? (levelIdByN.get(levelN) ?? null) : null

          setPending("assign")
          const res = await createAndAssignSession({
            name: name.trim(),
            discipline_id: discId,
            level_id: lvlId,
            notes: null,
            segments: buildPayloadSegments(),
            microcycle_id,
            scheduled_date,
          })
          setPending(null)
          if (!res.ok) {
            toast.error(res.error)
            return
          }
          toast.success("Sesión asignada al calendario.")
          setAssignOpen(false)
          router.push("/library")
        }}
      />
    </DndContext>
  )
}

/* -------------------------------------------------------------------------- */
/* AssignSheet                                                                */
/* -------------------------------------------------------------------------- */

interface AssignSheetProps {
  open: boolean
  onOpenChange: (o: boolean) => void
  athletes: Array<{ id: string; first_name: string; last_name: string }>
  pending: boolean
  onSubmit: (payload: {
    microcycle_id: string
    scheduled_date: string
  }) => Promise<void>
}

/** Formats a week_start ISO date as a short Spanish range, e.g. "12–18 may". */
function formatWeekRange(weekStart: string): string {
  const start = new Date(`${weekStart}T00:00:00`)
  const end = new Date(start)
  end.setDate(end.getDate() + 6)
  const fmt = (d: Date) =>
    d.toLocaleDateString("es-ES", { day: "numeric", month: "short" })
  return `${fmt(start)} – ${fmt(end)}`
}

/**
 * Modal de "Guardar y asignar". Flujo en cascada:
 *   1. Selecciona atleta (lista precargada desde el servidor).
 *   2. Selecciona periodización (carga lazy al elegir atleta).
 *   3. Selecciona semana/microciclo (filtra según la periodización elegida).
 *   4. Elige fecha del calendario.
 *
 * El `microcycle_id` (UUID) se resuelve internamente; el coach nunca lo ve.
 */
function AssignSheet({
  open,
  onOpenChange,
  athletes,
  pending,
  onSubmit,
}: AssignSheetProps) {
  const [athleteId, setAthleteId] = React.useState<string>("")
  const [periodizationId, setPeriodizationId] = React.useState<string>("")
  const [microcycleId, setMicrocycleId] = React.useState<string>("")
  const [date, setDate] = React.useState<string>("")

  // Periodizations fetched lazily when an athlete is selected.
  const [periodizations, setPeriodizations] = React.useState<PeriodizationOption[]>([])
  const [loadingPeriodizations, setLoadingPeriodizations] = React.useState(false)

  // Reset all cascading state when the sheet closes.
  React.useEffect(() => {
    if (!open) {
      setAthleteId("")
      setPeriodizationId("")
      setMicrocycleId("")
      setDate("")
      setPeriodizations([])
    }
  }, [open])

  // Fetch periodizations when athlete changes.
  React.useEffect(() => {
    if (!athleteId) {
      setPeriodizations([])
      setPeriodizationId("")
      setMicrocycleId("")
      return
    }
    let cancelled = false
    setLoadingPeriodizations(true)
    setPeriodizationId("")
    setMicrocycleId("")
    getPeriodizationsForAthlete(athleteId)
      .then((data) => {
        if (!cancelled) setPeriodizations(data)
      })
      .catch(() => {
        if (!cancelled) setPeriodizations([])
      })
      .finally(() => {
        if (!cancelled) setLoadingPeriodizations(false)
      })
    return () => { cancelled = true }
  }, [athleteId])

  // Reset microcycle when periodization changes.
  React.useEffect(() => {
    setMicrocycleId("")
  }, [periodizationId])

  const selectedPeriodization = periodizations.find((p) => p.id === periodizationId)

  // Flatten mesocycles → microcycles for the selected periodization.
  const microcycleOptions = React.useMemo<Array<{ id: string; label: string }>>(() => {
    if (!selectedPeriodization) return []
    return selectedPeriodization.mesocycles.flatMap((meso) =>
      meso.microcycles.map((mc) => ({
        id: mc.id,
        label: `Semana ${formatWeekRange(mc.week_start)} · ${meso.phase_name}`,
      })),
    )
  }, [selectedPeriodization])

  const canSubmit = Boolean(microcycleId && date)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col gap-4">
        <SheetHeader>
          <SheetTitle>Asignar sesión al calendario</SheetTitle>
          <SheetDescription>
            Guarda esta sesión y crea una asignación para el atleta en la fecha
            indicada.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3">
          {/* ── 1. Atleta ── */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="assign-athlete"
              className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Atleta
            </label>
            <Select
              value={athleteId}
              onValueChange={(v) => setAthleteId(typeof v === "string" ? v : "")}
            >
              <SelectTrigger id="assign-athlete" className="h-9">
                <SelectValue placeholder="Selecciona un atleta" />
              </SelectTrigger>
              <SelectContent>
                {athletes.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.first_name} {a.last_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* ── 2. Periodización ── */}
          {athleteId && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="assign-periodization"
                className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                Periodización
              </label>
              {loadingPeriodizations ? (
                <div
                  className="flex h-9 items-center gap-2 rounded-md border px-3 text-xs text-muted-foreground"
                  aria-busy="true"
                >
                  <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  Cargando…
                </div>
              ) : periodizations.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  Este atleta no tiene periodizaciones activas.
                </p>
              ) : (
                <Select
                  value={periodizationId}
                  onValueChange={(v) =>
                    setPeriodizationId(typeof v === "string" ? v : "")
                  }
                >
                  <SelectTrigger id="assign-periodization" className="h-9">
                    <SelectValue placeholder="Selecciona una periodización" />
                  </SelectTrigger>
                  <SelectContent>
                    {periodizations.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          {/* ── 3. Semana (microciclo) ── */}
          {periodizationId && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="assign-microcycle"
                className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                Semana
              </label>
              {microcycleOptions.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  Esta periodización no tiene semanas definidas.
                </p>
              ) : (
                <Select
                  value={microcycleId}
                  onValueChange={(v) =>
                    setMicrocycleId(typeof v === "string" ? v : "")
                  }
                >
                  <SelectTrigger id="assign-microcycle" className="h-9">
                    <SelectValue placeholder="Selecciona una semana" />
                  </SelectTrigger>
                  <SelectContent>
                    {microcycleOptions.map((mc) => (
                      <SelectItem key={mc.id} value={mc.id}>
                        {mc.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          {/* ── 4. Fecha ── */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="assign-date"
              className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Fecha
            </label>
            <Input
              id="assign-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9"
            />
          </div>
        </div>
        <div className="mt-auto flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (!canSubmit) return
              void onSubmit({ microcycle_id: microcycleId, scheduled_date: date })
            }}
            disabled={pending || !canSubmit}
          >
            {pending ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Save aria-hidden="true" />
            )}
            Guardar y asignar
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
