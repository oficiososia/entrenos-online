"use client"

import * as React from "react"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import { useRouter } from "next/navigation"
import { Calendar, Loader2, Save } from "lucide-react"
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
import type { SuggestedWorkout } from "@/lib/periodization/queries"
import type { SystemTemplateRow } from "@/lib/sessions/template-queries"
import { formatSessionDuration, totalDurationSeconds } from "@/lib/sessions/duration"
import { cn } from "@/lib/utils"
import {
  createAndAssignSession,
  createSession,
} from "@/app/(app)/sessions/actions"
import { emptyStructure, type WorkoutStructure } from "@/lib/workouts/structure"
import { SessionSlot } from "./session-slot"
import {
  emptySlot,
  type DisciplineCode,
  type SessionSlotKind,
  type SlotState,
} from "./session-builder-types"

interface SessionBuilderProps {
  disciplines: Array<{
    id: number
    code: string
    name: string
    order_index: number
  }>
  levels: Array<{ id: number; n: number }>
  templates: SystemTemplateRow[]
  athletes: Array<{ id: string; first_name: string; last_name: string }>
}

const SLOT_ORDER: SessionSlotKind[] = ["warmup", "main", "cooldown"]

function isDisciplineCode(s: string): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera"
}

export function SessionBuilder({
  disciplines,
  levels,
  templates,
  athletes,
}: SessionBuilderProps) {
  const router = useRouter()

  const [name, setName] = React.useState<string>("")
  const [discipline, setDiscipline] = React.useState<DisciplineCode | null>(null)
  const [levelN, setLevelN] = React.useState<number | null>(null)
  const [slots, setSlots] = React.useState<Record<SessionSlotKind, SlotState>>({
    warmup: emptySlot(),
    main: emptySlot(),
    cooldown: emptySlot(),
  })

  // Estado UI: drag overlay, save pending, modal de asignación.
  const [activeWorkout, setActiveWorkout] = React.useState<SuggestedWorkout | null>(
    null,
  )
  const [pending, setPending] = React.useState<"save" | "assign" | null>(null)
  const [assignOpen, setAssignOpen] = React.useState(false)

  // Filtro del panel izquierdo
  const [sidePanelDisc, setSidePanelDisc] = React.useState<DiscCode | "all">(
    "all",
  )

  // E6: estructura de pasos del bloque principal (editor visual).
  // NOTA: el guardado a DB (workouts.structure jsonb) queda PENDIENTE — esta
  // estructura vive solo en estado local; conectar a una server action es una
  // iteración posterior (no es boundary de E6).
  const [mainStructure, setMainStructure] = React.useState<WorkoutStructure>(
    emptyStructure(),
  )

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor),
  )

  // Mapeo code → id de disciplina
  const disciplineIdByCode = React.useMemo(() => {
    const m = new Map<string, number>()
    for (const d of disciplines) m.set(d.code, d.id)
    return m
  }, [disciplines])
  // Mapeo n → id de nivel
  const levelIdByN = React.useMemo(() => {
    const m = new Map<number, number>()
    for (const l of levels) m.set(l.n, l.id)
    return m
  }, [levels])

  // Cálculos derivados
  const totalDuration = totalDurationSeconds([
    {
      duration_seconds:
        slots.warmup.duration_seconds ??
        slots.warmup.workout?.target_duration_seconds ??
        null,
    },
    {
      duration_seconds:
        slots.main.duration_seconds ??
        slots.main.workout?.target_duration_seconds ??
        null,
    },
    {
      duration_seconds:
        slots.cooldown.duration_seconds ??
        slots.cooldown.workout?.target_duration_seconds ??
        null,
    },
  ])

  // athleteLevels for the side panel: if user selected a discipline + level,
  // pass it so the panel fetches level-filtered workouts.
  const sidePanelAthletelevels = React.useMemo<Record<string, number>>(() => {
    if (sidePanelDisc !== "all" && levelN != null) {
      return { [sidePanelDisc]: levelN }
    }
    return {}
  }, [sidePanelDisc, levelN])

  /* ---------- mutadores ----------------------------------------------------*/

  function updateSlot(kind: SessionSlotKind, patch: Partial<SlotState>) {
    setSlots((prev) => ({ ...prev, [kind]: { ...prev[kind], ...patch } }))
  }

  function applyWorkoutToSlot(kind: SessionSlotKind, workout: SuggestedWorkout) {
    setSlots((prev) => ({
      ...prev,
      [kind]: {
        mode: "workout",
        workout,
        free_text: "",
        duration_seconds: workout.target_duration_seconds,
        volume_meters: workout.target_volume_meters,
        notes: null,
      },
    }))
    // Heurística: si aún no hay disciplina seleccionada y el slot es `main`,
    // adopta la del workout.
    if (kind === "main" && !discipline && isDisciplineCode(workout.disc_code)) {
      setDiscipline(workout.disc_code)
      if (typeof workout.level_n === "number") setLevelN(workout.level_n)
    }
  }

  function applyTemplateToSlot(
    kind: SessionSlotKind,
    tpl: SystemTemplateRow,
  ) {
    if (kind === "main") return // las plantillas son warmup/cooldown
    setSlots((prev) => ({
      ...prev,
      [kind]: {
        mode: "free",
        workout: null,
        free_text: tpl.custom_description ?? "",
        duration_seconds: tpl.duration_seconds,
        volume_meters: tpl.volume_meters,
        notes: null,
      },
    }))
    if (!discipline && isDisciplineCode(tpl.disc_code)) {
      setDiscipline(tpl.disc_code)
    }
  }

  function clearSlot(kind: SessionSlotKind) {
    setSlots((prev) => ({ ...prev, [kind]: emptySlot() }))
  }

  function toggleFreeText(kind: SessionSlotKind) {
    setSlots((prev) => {
      const current = prev[kind]
      if (current.mode === "free") {
        return { ...prev, [kind]: emptySlot() }
      }
      // workout → free preservando descripción y duración
      if (current.mode === "workout" && current.workout) {
        return {
          ...prev,
          [kind]: {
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
      // empty → free
      return {
        ...prev,
        [kind]: {
          mode: "free",
          workout: null,
          free_text: "",
          duration_seconds: null,
          volume_meters: null,
          notes: null,
        },
      }
    })
  }

  /* ---------- DnD --------------------------------------------------------- */

  function handleDragStart(event: DragStartEvent) {
    const data = event.active.data.current as
      | { workoutId: number; workout: SuggestedWorkout }
      | undefined
    setActiveWorkout(data?.workout ?? null)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setActiveWorkout(null)
    if (!over) return
    const slotKind = (over.data.current as { slotKind?: SessionSlotKind } | undefined)
      ?.slotKind
    const workout = (
      active.data.current as
        | { workoutId: number; workout: SuggestedWorkout }
        | undefined
    )?.workout
    if (!slotKind || !workout) return
    applyWorkoutToSlot(slotKind, workout)
  }

  function handleDragCancel() {
    setActiveWorkout(null)
  }

  /* ---------- validación y submit ----------------------------------------- */

  function buildPayloadSegments(): Array<{
    position: number
    segment_kind: "warmup" | "main" | "cooldown"
    workout_id: number | null
    custom_description: string | null
    duration_seconds: number | null
    volume_meters: number | null
    notes: string | null
  }> {
    const out: ReturnType<typeof buildPayloadSegments> = []
    let position = 0
    for (const kind of SLOT_ORDER) {
      const s = slots[kind]
      if (s.mode === "empty") continue
      if (s.mode === "workout" && s.workout) {
        out.push({
          position,
          segment_kind: kind,
          workout_id: s.workout.id,
          custom_description: null,
          duration_seconds:
            s.duration_seconds ?? s.workout.target_duration_seconds,
          volume_meters: s.volume_meters ?? s.workout.target_volume_meters,
          notes: s.notes,
        })
        position += 1
        continue
      }
      if (s.mode === "free" && s.free_text.trim().length > 0) {
        out.push({
          position,
          segment_kind: kind,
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
    if (
      slots.main.mode === "empty" ||
      (slots.main.mode === "workout" && !slots.main.workout) ||
      (slots.main.mode === "free" && !slots.main.free_text.trim())
    ) {
      return "La sesión necesita al menos un bloque principal."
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

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
        {/* Side panel */}
        <div className="sticky top-[var(--header-height,56px)] h-[calc(100svh-var(--header-height,56px)-1rem)] min-h-[400px]">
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
                className="h-9"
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
                        "rounded-md border border-border bg-background px-1 py-0.5 transition-colors",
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

          {/* Slots */}
          <div className="flex flex-col gap-3">
            {SLOT_ORDER.map((kind) => (
              <SessionSlot
                key={kind}
                kind={kind}
                state={slots[kind]}
                templates={
                  kind === "main"
                    ? null
                    : templates.filter((t) => t.segment_kind === kind)
                }
                discipline={discipline}
                onApplyWorkout={(w) => applyWorkoutToSlot(kind, w)}
                onApplyTemplate={(t) => applyTemplateToSlot(kind, t)}
                onSetFreeText={(text) =>
                  updateSlot(kind, { mode: "free", free_text: text })
                }
                onSetDurationSeconds={(s) =>
                  updateSlot(kind, { duration_seconds: s })
                }
                onSetVolumeMeters={(m) => updateSlot(kind, { volume_meters: m })}
                onClear={() => clearSlot(kind)}
                onToggleFreeText={() => toggleFreeText(kind)}
                structure={kind === "main" ? mainStructure : null}
                onStructureChange={
                  kind === "main" ? setMainStructure : undefined
                }
                disciplineForStructure={discipline}
              />
            ))}
          </div>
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
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAssignOpen(true)}
              disabled={pending !== null}
            >
              <Calendar aria-hidden="true" />
              Guardar y asignar…
            </Button>
            <Button
              type="button"
              size="sm"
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

/**
 * Modal de "Guardar y asignar". Selección de atleta → carga sus
 * periodizaciones activas → microciclos disponibles → fecha.
 *
 * Para mantener G3 acotado, la selección se hace introduciendo manualmente el
 * `microcycle_id` (UUID) y la fecha. Una iteración posterior conectará con
 * un selector visual; por ahora basta para validar el flow.
 */
function AssignSheet({
  open,
  onOpenChange,
  athletes,
  pending,
  onSubmit,
}: AssignSheetProps) {
  const [athleteId, setAthleteId] = React.useState<string>("")
  const [microcycleId, setMicrocycleId] = React.useState<string>("")
  const [date, setDate] = React.useState<string>("")

  React.useEffect(() => {
    if (!open) {
      setAthleteId("")
      setMicrocycleId("")
      setDate("")
    }
  }, [open])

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
          <div className="flex flex-col gap-1">
            <label
              htmlFor="assign-athlete"
              className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Atleta
            </label>
            <Select
              value={athleteId}
              onValueChange={(v) =>
                setAthleteId(typeof v === "string" ? v : "")
              }
            >
              <SelectTrigger className="h-9">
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

          <div className="flex flex-col gap-1">
            <label
              htmlFor="assign-microcycle"
              className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Microciclo (UUID)
            </label>
            <Input
              id="assign-microcycle"
              value={microcycleId}
              onChange={(e) => setMicrocycleId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className="h-9 font-mono text-xs"
            />
            <p className="text-[10px] text-muted-foreground">
              Cópialo desde la periodización del atleta. Se conectará a un
              selector visual en una iteración posterior.
            </p>
          </div>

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
              if (!microcycleId || !date) {
                return
              }
              void onSubmit({ microcycle_id: microcycleId, scheduled_date: date })
            }}
            disabled={pending || !microcycleId || !date}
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
