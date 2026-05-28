"use client"

import * as React from "react"
import { useDroppable } from "@dnd-kit/core"
import { ChevronDown, Flame, Snowflake, Target, X, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge"
import { formatDuration, formatVolume } from "@/lib/format"
import type { SuggestedWorkout } from "@/lib/periodization/queries"
import type { SystemTemplateRow } from "@/lib/sessions/template-queries"
import { formatSessionDuration } from "@/lib/sessions/duration"
import type { WorkoutStructure } from "@/lib/workouts/structure"
import { StepEditor } from "@/components/workouts/step-editor"
import type {
  SlotState,
  SessionSlotKind,
  DisciplineCode,
} from "@/components/sessions/session-builder-types"

interface SessionSlotProps {
  kind: SessionSlotKind
  state: SlotState
  /** Plantillas filtradas (por disciplina + segment_kind) o `null` si no
   *  aplica (slot main). */
  templates: SystemTemplateRow[] | null
  /** Disciplina actualmente seleccionada (para nombre del slot, no se usa para
   *  drop). */
  discipline: DisciplineCode | null
  onApplyWorkout: (workout: SuggestedWorkout) => void
  onApplyTemplate: (tpl: SystemTemplateRow) => void
  onSetFreeText: (text: string) => void
  onSetDurationSeconds: (seconds: number | null) => void
  onSetVolumeMeters: (meters: number | null) => void
  onClear: () => void
  onToggleFreeText: () => void
  /** E6: estructura de pasos (solo slot `main`). `null` si no aplica. */
  structure?: WorkoutStructure | null
  onStructureChange?: (next: WorkoutStructure) => void
  /** Disciplina para el editor de pasos (fallback natación). */
  disciplineForStructure?: DisciplineCode | null
}

const SLOT_META: Record<
  SessionSlotKind,
  {
    title: string
    icon: LucideIcon
    accent: string
    description: string
  }
> = {
  warmup: {
    title: "Calentamiento",
    icon: Flame,
    accent: "text-amber-600",
    description: "Activación previa al bloque principal.",
  },
  main: {
    title: "Bloque principal",
    icon: Target,
    accent: "text-foreground",
    description: "El bloque clave de la sesión.",
  },
  cooldown: {
    title: "Vuelta a la calma",
    icon: Snowflake,
    accent: "text-sky-600",
    description: "Recuperación al final de la sesión.",
  },
}

function isZoneCode(s: string): s is ZoneCode {
  return ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(s)
}

export function SessionSlot({
  kind,
  state,
  templates,
  discipline,
  onApplyWorkout,
  onApplyTemplate,
  onSetFreeText,
  onSetDurationSeconds,
  onSetVolumeMeters,
  onClear,
  onToggleFreeText,
  structure = null,
  onStructureChange,
  disciplineForStructure = null,
}: SessionSlotProps) {
  const meta = SLOT_META[kind]
  const Icon = meta.icon

  const { isOver, setNodeRef } = useDroppable({
    id: `slot:${kind}`,
    data: { slotKind: kind },
  })

  // E6: el slot principal ofrece pestaña "Construir pasos" (editor visual).
  const supportsStructure = kind === "main" && onStructureChange != null
  const [mainTab, setMainTab] = React.useState<string>("catalog")

  const filteredTemplates = React.useMemo(() => {
    if (!templates || templates.length === 0) return []
    if (!discipline) return templates
    return templates.filter((t) => t.disc_code === discipline)
  }, [templates, discipline])

  const summaryDuration = state.duration_seconds
    ? formatSessionDuration(state.duration_seconds)
    : null

  const isEmpty =
    state.mode === "empty" ||
    (state.mode === "workout" && !state.workout) ||
    (state.mode === "free" && !state.free_text?.trim())

  return (
    <section
      className={cn(
        "flex flex-col gap-2 rounded-md border border-border bg-card p-3 transition-colors",
        isOver && "ring-2 ring-accent ring-offset-1",
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-full bg-muted",
              meta.accent,
            )}
            aria-hidden="true"
          >
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-foreground">
              {meta.title}
              {kind === "main" ? (
                <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                  (obligatorio)
                </span>
              ) : null}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {meta.description}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {summaryDuration ? (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {summaryDuration}
            </span>
          ) : null}
          {!isEmpty ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px] text-muted-foreground"
              onClick={onClear}
            >
              <X className="size-3" aria-hidden="true" />
              Quitar
            </Button>
          ) : null}
        </div>
      </header>

      {supportsStructure && onStructureChange ? (
        <Tabs value={mainTab} onValueChange={(v) => setMainTab(v ?? "catalog")}>
          <TabsList variant="line" className="self-start">
            <TabsTrigger value="catalog">Workout del catálogo</TabsTrigger>
            <TabsTrigger value="structure">Construir pasos</TabsTrigger>
          </TabsList>
          <TabsContent value="catalog">
            <div
              ref={setNodeRef}
              className={cn(
                "flex min-h-24 flex-col gap-2 rounded-md border border-dashed border-border bg-background/60 p-3",
                isEmpty && "items-stretch",
                isOver && "border-accent bg-accent/5",
              )}
            >
              {isEmpty ? (
                <SlotEmptyState
                  kind={kind}
                  templates={filteredTemplates}
                  onApplyTemplate={onApplyTemplate}
                  onSwitchToFreeText={onToggleFreeText}
                />
              ) : state.mode === "workout" && state.workout ? (
                <WorkoutPreview workout={state.workout} />
              ) : state.mode === "free" ? (
                <FreeTextEditor
                  value={state.free_text ?? ""}
                  durationSeconds={state.duration_seconds ?? null}
                  volumeMeters={state.volume_meters ?? null}
                  onChangeText={onSetFreeText}
                  onChangeDurationSeconds={onSetDurationSeconds}
                  onChangeVolumeMeters={onSetVolumeMeters}
                />
              ) : null}
            </div>
          </TabsContent>
          <TabsContent value="structure">
            <StepEditor
              value={structure ?? { version: 1, steps: [] }}
              onChange={onStructureChange}
              disciplineCode={disciplineForStructure ?? "natacion"}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <div
          ref={setNodeRef}
          className={cn(
            "flex min-h-24 flex-col gap-2 rounded-md border border-dashed border-border bg-background/60 p-3",
            isEmpty && "items-stretch",
            isOver && "border-accent bg-accent/5",
          )}
        >
          {isEmpty ? (
            <SlotEmptyState
              kind={kind}
              templates={filteredTemplates}
              onApplyTemplate={onApplyTemplate}
              onSwitchToFreeText={onToggleFreeText}
            />
          ) : state.mode === "workout" && state.workout ? (
            <WorkoutPreview workout={state.workout} />
          ) : state.mode === "free" ? (
            <FreeTextEditor
              value={state.free_text ?? ""}
              durationSeconds={state.duration_seconds ?? null}
              volumeMeters={state.volume_meters ?? null}
              onChangeText={onSetFreeText}
              onChangeDurationSeconds={onSetDurationSeconds}
              onChangeVolumeMeters={onSetVolumeMeters}
            />
          ) : null}
        </div>
      )}

      {!isEmpty && state.mode === "workout" ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            onClick={onToggleFreeText}
          >
            Convertir a texto libre
          </Button>
          <div className="flex items-center gap-2">
            <DurationInput
              value={state.duration_seconds ?? null}
              onChange={onSetDurationSeconds}
            />
          </div>
        </div>
      ) : null}

      {!isEmpty && state.mode === "free" ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {kind !== "main" && filteredTemplates.length > 0 ? (
            <TemplatePicker
              templates={filteredTemplates}
              onApply={onApplyTemplate}
              compact
            />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

/* -------------------------------------------------------------------------- */

function SlotEmptyState({
  kind,
  templates,
  onApplyTemplate,
  onSwitchToFreeText,
}: {
  kind: SessionSlotKind
  templates: SystemTemplateRow[]
  onApplyTemplate: (tpl: SystemTemplateRow) => void
  onSwitchToFreeText: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-2 text-center">
      <p className="text-[11px] text-muted-foreground">
        Arrastra un workout aquí.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {kind !== "main" && templates.length > 0 ? (
          <TemplatePicker templates={templates} onApply={onApplyTemplate} />
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-[11px]"
          onClick={onSwitchToFreeText}
        >
          Texto libre
        </Button>
      </div>
    </div>
  )
}

function WorkoutPreview({ workout }: { workout: SuggestedWorkout }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {isZoneCode(workout.zone_code) ? (
          <ZoneBadge code={workout.zone_code} size="sm" />
        ) : null}
        <span className="text-[11px] text-muted-foreground">
          {workout.obj_name}
        </span>
        <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
          {workout.target_volume_meters
            ? formatVolume(workout.target_volume_meters)
            : formatDuration(workout.target_duration_seconds)}
        </span>
      </div>
      <p className="font-mono text-[11px] leading-snug text-foreground">
        {workout.description}
      </p>
    </div>
  )
}

function FreeTextEditor({
  value,
  durationSeconds,
  volumeMeters,
  onChangeText,
  onChangeDurationSeconds,
  onChangeVolumeMeters,
}: {
  value: string
  durationSeconds: number | null
  volumeMeters: number | null
  onChangeText: (t: string) => void
  onChangeDurationSeconds: (s: number | null) => void
  onChangeVolumeMeters: (m: number | null) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <Textarea
        value={value}
        onChange={(e) => onChangeText(e.target.value)}
        placeholder="Describe libremente el bloque…"
        className="min-h-24 text-xs"
        rows={3}
      />
      <div className="flex flex-wrap items-center gap-2">
        <DurationInput value={durationSeconds} onChange={onChangeDurationSeconds} />
        <VolumeInput value={volumeMeters} onChange={onChangeVolumeMeters} />
      </div>
    </div>
  )
}

function DurationInput({
  value,
  onChange,
}: {
  value: number | null
  onChange: (s: number | null) => void
}) {
  // value en segundos; mostramos en minutos para Borja.
  const minutes = value != null ? Math.round(value / 60) : ""
  return (
    <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      Duración
      <Input
        type="number"
        min={0}
        max={600}
        value={minutes}
        onChange={(e) => {
          const v = e.target.value.trim()
          if (v === "") {
            onChange(null)
            return
          }
          const n = Number.parseInt(v, 10)
          if (!Number.isFinite(n) || n < 0) {
            onChange(null)
            return
          }
          onChange(n * 60)
        }}
        className="h-7 w-16 text-xs"
      />
      <span className="text-[11px]">min</span>
    </label>
  )
}

function VolumeInput({
  value,
  onChange,
}: {
  value: number | null
  onChange: (m: number | null) => void
}) {
  return (
    <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      Volumen
      <Input
        type="number"
        min={0}
        max={200_000}
        step={50}
        value={value ?? ""}
        onChange={(e) => {
          const v = e.target.value.trim()
          if (v === "") {
            onChange(null)
            return
          }
          const n = Number.parseInt(v, 10)
          if (!Number.isFinite(n) || n < 0) {
            onChange(null)
            return
          }
          onChange(n)
        }}
        className="h-7 w-20 text-xs"
      />
      <span className="text-[11px]">m</span>
    </label>
  )
}

function TemplatePicker({
  templates,
  onApply,
  compact = false,
}: {
  templates: SystemTemplateRow[]
  onApply: (tpl: SystemTemplateRow) => void
  compact?: boolean
}) {
  const [value, setValue] = React.useState<string>("")

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (typeof v !== "string" || v === "") return
        setValue(v)
        const tpl = templates.find((t) => t.session_id === v)
        if (tpl) onApply(tpl)
        // reset el valor (es un picker, no estado).
        setTimeout(() => setValue(""), 0)
      }}
    >
      <SelectTrigger
        size={compact ? "sm" : "default"}
        className="h-7 text-[11px]"
      >
        <SelectValue placeholder="Usar plantilla" />
        <ChevronDown className="size-3" aria-hidden="true" />
      </SelectTrigger>
      <SelectContent>
        {templates.map((t) => (
          <SelectItem key={t.session_id} value={t.session_id}>
            {t.name}
            {t.total_duration_estimate_s ? (
              <span className="ml-2 font-mono text-[10px] text-muted-foreground">
                {formatSessionDuration(t.total_duration_estimate_s)}
              </span>
            ) : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
