"use client"

import * as React from "react"
import { useDroppable } from "@dnd-kit/core"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Flame,
  GripVertical,
  PenLine,
  Shuffle,
  Snowflake,
  Target,
  Text,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react"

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
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge"
import { formatDuration, formatVolume } from "@/lib/format"
import type { SuggestedWorkout } from "@/lib/periodization/queries"
import { formatSessionDuration } from "@/lib/sessions/duration"
import type {
  DisciplineCode,
  SegmentKind,
  SlotState,
} from "@/components/sessions/session-builder-types"
import {
  SaveBlockDialog,
  type CatalogDimensions,
} from "@/components/library/save-block-dialog"
import {
  parseWorkoutDescription,
  type ParseResult,
} from "@/lib/workouts/parser"
import type { Step } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Metadata por tipo de segmento                                               */
/* -------------------------------------------------------------------------- */

export const SEGMENT_KIND_META: Record<
  SegmentKind,
  { label: string; icon: LucideIcon; accent: string; description: string }
> = {
  warmup: {
    label: "Calentamiento",
    icon: Flame,
    accent: "text-amber-600",
    description: "Activación previa al bloque principal.",
  },
  main: {
    label: "Principal",
    icon: Target,
    accent: "text-foreground",
    description: "El bloque clave de la sesión.",
  },
  cooldown: {
    label: "Vuelta a la calma",
    icon: Snowflake,
    accent: "text-sky-600",
    description: "Recuperación al final de la sesión.",
  },
  transition: {
    label: "Transición",
    icon: Shuffle,
    accent: "text-violet-600",
    description: "Cambio de disciplina (triatlón, multi-sport).",
  },
  free: {
    label: "Libre",
    icon: Text,
    accent: "text-muted-foreground",
    description: "Bloque sin tipo específico.",
  },
}

const SEGMENT_KIND_OPTIONS: SegmentKind[] = [
  "warmup",
  "main",
  "transition",
  "cooldown",
  "free",
]

function isZoneCode(s: string): s is ZoneCode {
  return ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(s)
}

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

export interface SessionSegmentRowProps {
  /** Identificador estable del ítem (para dnd-kit). */
  id: string
  /** Índice de posición visual (0-based). */
  index: number
  /** Total de segmentos en la lista (para habilitar/deshabilitar botones de orden). */
  total: number
  kind: SegmentKind
  state: SlotState
  /**
   * Disciplina activa en el builder (para prerellenar el dialog de guardar).
   * Pasado como código, se resuelve a ID dentro del dialog usando catalog.
   */
  disciplineCode: DisciplineCode | null
  /**
   * Nivel por segmento (N1-N10, opcional). null = sin nivel específico.
   * Se usa como prefill del nivel en "Guardar como bloque" para este segmento.
   * No se persiste en DB.
   */
  level?: number | null
  /** Callback para cambiar el nivel de este segmento. */
  onLevelChange?: (level: number | null) => void
  /** Si es `true`, dnd-kit sortable está activo y se muestra el grip. */
  sortable: boolean
  /** Dimensiones del catálogo para el dialog "Guardar como bloque". */
  catalog: CatalogDimensions
  onKindChange: (kind: SegmentKind) => void
  onSetFreeText: (text: string) => void
  onSetDurationSeconds: (seconds: number | null) => void
  onSetVolumeMeters: (meters: number | null) => void
  onClear: () => void
  onToggleFreeText: () => void
  onRemove: () => void
  /** Solo relevante si `sortable === false`. */
  onMoveUp?: () => void
  onMoveDown?: () => void
  /** Modo de entrada del segmento vacío (visual drag-drop o texto estructurado). */
  emptyMode?: "visual" | "text"
  /** Callback al cambiar el modo de entrada en estado vacío. */
  onSetEmptyMode?: (mode: "visual" | "text") => void
}

/* -------------------------------------------------------------------------- */
/* Componente principal                                                        */
/* -------------------------------------------------------------------------- */

export function SessionSegmentRow({
  id,
  index,
  total,
  kind,
  state,
  disciplineCode,
  level = null,
  onLevelChange,
  sortable: useSortableDnd,
  catalog,
  onKindChange,
  onSetFreeText,
  onSetDurationSeconds,
  onSetVolumeMeters,
  onClear,
  onToggleFreeText,
  onRemove,
  onMoveUp,
  onMoveDown,
  emptyMode = "visual",
  onSetEmptyMode,
}: SessionSegmentRowProps) {
  const meta = SEGMENT_KIND_META[kind]
  const Icon = meta.icon

  // dnd-kit: drop target para workouts arrastrados desde el panel lateral.
  const { isOver, setNodeRef: setDropRef } = useDroppable({
    id: `segment-drop:${id}`,
    data: { segmentId: id },
  })

  // dnd-kit: sortable para reordenar filas.
  const {
    attributes,
    listeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  const isEmpty =
    state.mode === "empty" ||
    (state.mode === "workout" && !state.workout) ||
    (state.mode === "free" && !state.free_text?.trim())

  const summaryDuration = state.duration_seconds
    ? formatSessionDuration(state.duration_seconds)
    : state.mode === "workout" && state.workout?.target_duration_seconds
      ? formatSessionDuration(state.workout.target_duration_seconds)
      : null

  // Resolver discipline_id desde el código para el dialog
  const defaultDisciplineId =
    disciplineCode != null
      ? (catalog.disciplines.find((d) => d.code === disciplineCode)?.id ?? null)
      : null

  // Resolver level_id desde el nivel por segmento para prefill del dialog
  const defaultLevelId = React.useMemo(
    () =>
      level != null
        ? (catalog.levelRows.find((l) => l.n === level)?.id ?? null)
        : null,
    [level, catalog.levelRows],
  )

  // Construir el contenido del segmento para el dialog
  const segmentContent = React.useMemo(() => {
    if (state.mode === "workout" && state.workout) {
      return {
        kind: "workout" as const,
        workout: state.workout,
      }
    }
    if (state.mode === "free" && state.free_text?.trim()) {
      return {
        kind: "free_text" as const,
        description: state.free_text.trim(),
        disciplineCode: disciplineCode ?? "natacion",
      }
    }
    return null
  }, [state, disciplineCode])

  return (
    <section
      ref={setSortableRef}
      style={style}
      className={cn(
        "flex flex-col gap-2 rounded-md border border-border bg-card p-3 transition-colors",
        isDragging && "z-50 shadow-lg",
      )}
      aria-label={`Segmento ${index + 1}: ${meta.label}`}
    >
      {/* Header */}
      <header className="flex flex-wrap items-center gap-2">
        {/* Grip para sortable */}
        {useSortableDnd ? (
          <button
            type="button"
            className="cursor-grab touch-none text-muted-foreground/50 hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Arrastrar para reordenar"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </button>
        ) : (
          /* Botones arriba/abajo cuando sortable no está disponible */
          <div className="flex flex-col">
            <button
              type="button"
              disabled={index === 0}
              onClick={onMoveUp}
              className="text-muted-foreground/50 hover:text-muted-foreground disabled:pointer-events-none disabled:opacity-30"
              aria-label="Mover segmento hacia arriba"
            >
              <ChevronUp className="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={index === total - 1}
              onClick={onMoveDown}
              className="text-muted-foreground/50 hover:text-muted-foreground disabled:pointer-events-none disabled:opacity-30"
              aria-label="Mover segmento hacia abajo"
            >
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Número de posición */}
        <span className="shrink-0 text-[10px] font-mono text-muted-foreground/60 tabular-nums w-4 text-right">
          {index + 1}
        </span>

        {/* Icono del tipo actual */}
        <span
          className={cn(
            "inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted",
            meta.accent,
          )}
          aria-hidden="true"
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>

        {/* Selector de tipo */}
        <Select
          value={kind}
          onValueChange={(v) => {
            if (SEGMENT_KIND_OPTIONS.includes(v as SegmentKind)) {
              onKindChange(v as SegmentKind)
            }
          }}
        >
          <SelectTrigger
            size="sm"
            className="h-7 w-36 text-[11px]"
            aria-label="Tipo de segmento"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SEGMENT_KIND_OPTIONS.map((k) => {
              const m = SEGMENT_KIND_META[k]
              const KIcon = m.icon
              return (
                <SelectItem key={k} value={k}>
                  <span className="flex items-center gap-1.5">
                    <KIcon
                      className={cn("size-3.5", m.accent)}
                      aria-hidden="true"
                    />
                    {m.label}
                  </span>
                </SelectItem>
              )
            })}
          </SelectContent>
        </Select>

        {/* Selector de nivel por segmento (N1-N10, opcional) */}
        <Select
          value={level != null ? String(level) : ""}
          onValueChange={(v) => {
            if (!onLevelChange) return
            if (typeof v !== "string" || v === "") {
              onLevelChange(null)
              return
            }
            const n = Number.parseInt(v, 10)
            onLevelChange(Number.isFinite(n) ? n : null)
          }}
        >
          <SelectTrigger
            size="sm"
            className="h-7 w-20 text-[11px] text-muted-foreground"
            aria-label="Nivel de este segmento"
            disabled={!onLevelChange}
          >
            <SelectValue placeholder="Nivel" />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <SelectItem key={n} value={String(n)}>
                N{n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Duración resumida */}
        {summaryDuration ? (
          <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground">
            {summaryDuration}
          </span>
        ) : (
          <span className="ml-auto" />
        )}

        {/* Botón quitar contenido */}
        {!isEmpty ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px] text-muted-foreground"
            onClick={onClear}
            aria-label="Quitar contenido del segmento"
          >
            <X className="size-3" aria-hidden="true" />
            Quitar
          </Button>
        ) : null}

        {/* Botón eliminar fila */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-muted-foreground hover:text-destructive"
          onClick={onRemove}
          aria-label="Eliminar este segmento"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </Button>
      </header>

      {/* Zona de drop / contenido */}
      <div
        ref={setDropRef}
        className={cn(
          "flex min-h-20 flex-col gap-2 rounded-md border border-dashed border-border bg-background/60 p-3 transition-colors",
          isEmpty && "items-stretch",
          isOver && "border-accent bg-accent/5 ring-2 ring-accent ring-offset-1",
        )}
      >
        {isEmpty ? (
          <SegmentEmptyState
            mode={emptyMode}
            onSwitchToFreeText={() => {
              onSetEmptyMode?.("text")
              onToggleFreeText()
            }}
            onSwitchToVisual={() => {
              onSetEmptyMode?.("visual")
            }}
          />
        ) : state.mode === "workout" && state.workout ? (
          <WorkoutPreview workout={state.workout} />
        ) : state.mode === "free" ? (
          <FreeTextEditor
            value={state.free_text ?? ""}
            durationSeconds={state.duration_seconds ?? null}
            volumeMeters={state.volume_meters ?? null}
            disciplineCode={disciplineCode ?? "natacion"}
            onChangeText={onSetFreeText}
            onChangeDurationSeconds={onSetDurationSeconds}
            onChangeVolumeMeters={onSetVolumeMeters}
          />
        ) : null}
      </div>

      {/* Controles inferiores cuando hay contenido */}
      {!isEmpty ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {state.mode === "workout" ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={onToggleFreeText}
              >
                Convertir a texto libre
              </Button>
            ) : null}

            {/* Botón "Guardar como bloque" — solo cuando hay contenido */}
            {segmentContent != null ? (
              <SaveBlockDialog
                content={segmentContent}
                defaultDisciplineId={defaultDisciplineId}
                defaultLevelId={defaultLevelId}
                catalog={catalog}
              />
            ) : null}
          </div>

          {state.mode === "workout" ? (
            <DurationInput
              value={state.duration_seconds ?? null}
              onChange={onSetDurationSeconds}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* Sub-componentes internos                                                    */
/* -------------------------------------------------------------------------- */

function SegmentEmptyState({
  mode,
  onSwitchToFreeText,
  onSwitchToVisual,
}: {
  mode: "visual" | "text"
  onSwitchToFreeText: () => void
  onSwitchToVisual: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-2 text-center">
      {/* Toggle visual / texto */}
      <div
        role="group"
        aria-label="Modo de entrada del segmento"
        className="inline-flex rounded-md border border-border bg-muted p-0.5 gap-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "visual"}
          onClick={onSwitchToVisual}
          className={cn(
            "inline-flex items-center gap-1.5 rounded px-3 py-1 text-[11px] font-medium transition-colors",
            mode === "visual"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Dumbbell className="size-3" aria-hidden="true" />
          Arrastrar workout
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "text"}
          onClick={onSwitchToFreeText}
          className={cn(
            "inline-flex items-center gap-1.5 rounded px-3 py-1 text-[11px] font-medium transition-colors",
            mode === "text"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <PenLine className="size-3" aria-hidden="true" />
          Escribir notación
        </button>
      </div>

      {/* Instrucción contextual */}
      {mode === "visual" ? (
        <p className="text-[11px] text-muted-foreground">
          Arrastra un workout desde la biblioteca.
        </p>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Escribe la notación y pulsa el botón para activar el editor.
        </p>
      )}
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
  disciplineCode,
  onChangeText,
  onChangeDurationSeconds,
  onChangeVolumeMeters,
}: {
  value: string
  durationSeconds: number | null
  volumeMeters: number | null
  disciplineCode: DisciplineCode
  onChangeText: (t: string) => void
  onChangeDurationSeconds: (s: number | null) => void
  onChangeVolumeMeters: (m: number | null) => void
}) {
  // Parseo en tiempo real: se dispara en cada cambio del textarea.
  const parseResult = React.useMemo<ParseResult | null>(() => {
    const trimmed = value.trim()
    if (!trimmed) return null
    return parseWorkoutDescription(trimmed, disciplineCode)
  }, [value, disciplineCode])

  const isUnparsed = parseResult != null && parseResult.status === "unparsed"

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        value={value}
        onChange={(e) => onChangeText(e.target.value)}
        placeholder={`Notación del coach: 4x4'Z4 r=1'Z1, 10' progresivo Z1-Z3…`}
        className={cn(
          "min-h-20 font-mono text-xs",
          isUnparsed && value.trim() ? "border-destructive ring-1 ring-destructive" : "",
        )}
        rows={3}
        aria-label="Descripción del bloque en notación estructurada"
        aria-describedby={parseResult ? "parse-preview" : undefined}
      />

      {/* Vista previa estructurada en tiempo real */}
      {parseResult != null ? (
        <ParsePreview id="parse-preview" parseResult={parseResult} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <DurationInput
          value={durationSeconds}
          onChange={onChangeDurationSeconds}
        />
        <VolumeInput value={volumeMeters} onChange={onChangeVolumeMeters} />
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* ParsePreview — vista previa de la estructura parseada                       */
/* -------------------------------------------------------------------------- */

/**
 * Formatea un Step (y sus hijos) en líneas legibles para el coach.
 * Devuelve un array de nodos React.
 */
function formatStep(step: Step, key: string): React.ReactNode {
  const zone = step.target?.zone ?? step.ramp_from?.zone

  function fmtDist(m?: number) {
    if (!m) return ""
    return m >= 1000 ? `${(m / 1000).toFixed(1).replace(".0", "")} km` : `${m} m`
  }
  function fmtTime(s?: number) {
    if (!s) return ""
    if (s < 60) return `${s}"`
    const min = Math.floor(s / 60)
    const sec = s % 60
    return sec ? `${min}'${sec}"` : `${min}'`
  }
  function fmtMeasure(step: Step) {
    if (step.distance_m) return fmtDist(step.distance_m)
    if (step.duration_s) return fmtTime(step.duration_s)
    return ""
  }

  if (step.type === "repeat" && step.children) {
    return (
      <li key={key} className="flex flex-col gap-0.5">
        <span className="font-medium text-foreground">
          × {step.reps}
        </span>
        <ul className="ml-3 flex flex-col gap-0.5 border-l border-border pl-2">
          {step.children.map((child, i) => formatStep(child, `${key}-${i}`))}
        </ul>
      </li>
    )
  }

  if (step.type === "rest") {
    return (
      <li key={key} className="text-muted-foreground">
        <span className="mr-1 font-mono">↩</span>
        Recupero{" "}
        {fmtMeasure(step)}
        {zone ? <span className="ml-1 font-mono text-[10px]">{zone}</span> : null}
        {step.note ? (
          <span className="ml-1 text-[10px] text-muted-foreground/60">
            ({step.note})
          </span>
        ) : null}
      </li>
    )
  }

  if (step.type === "ramp") {
    return (
      <li key={key}>
        <span className="mr-1">↗</span>
        Rampa {step.ramp_from?.zone ?? "?"} → {step.ramp_to?.zone ?? "?"}
        {step.duration_s ? (
          <span className="ml-1 text-muted-foreground">{fmtTime(step.duration_s)}</span>
        ) : null}
      </li>
    )
  }

  // interval (default)
  return (
    <li key={key}>
      {fmtMeasure(step)}
      {zone ? (
        <span className="ml-1 inline-block rounded bg-muted px-1 font-mono text-[10px]">
          {zone}
        </span>
      ) : null}
      {step.note ? (
        <span className="ml-1 text-[10px] text-amber-600">({step.note})</span>
      ) : null}
      {step.send_off_s ? (
        <span className="ml-1 text-[10px] text-muted-foreground">
          c/{step.send_off_s}&quot;
        </span>
      ) : null}
    </li>
  )
}

/** Calcula la duración total estimada en segundos sumando steps recursivamente. */
function estimateTotalSeconds(steps: Step[]): number {
  let total = 0
  for (const step of steps) {
    if (step.type === "repeat" && step.children && step.reps) {
      total += step.reps * estimateTotalSeconds(step.children)
    } else if (step.type === "rest" || step.type === "interval") {
      total += step.duration_s ?? 0
    } else if (step.type === "ramp") {
      total += step.duration_s ?? 0
    }
  }
  return total
}

function ParsePreview({
  id,
  parseResult,
}: {
  id?: string
  parseResult: ParseResult
}) {
  const { status, structure, unparsedRemainder, warnings } = parseResult

  if (status === "unparsed") {
    return (
      <div
        id={id}
        role="alert"
        className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/5 px-3 py-2 text-[11px] text-destructive"
        aria-live="polite"
      >
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium">Notación no reconocida</p>
          {unparsedRemainder ? (
            <p className="mt-0.5 font-mono text-[10px] opacity-80 break-all">
              {unparsedRemainder}
            </p>
          ) : null}
          {warnings.length > 0 ? (
            <p className="mt-0.5 text-[10px] opacity-70">{warnings[0]}</p>
          ) : null}
          <p className="mt-1 text-[10px] opacity-60">
            El texto se guardará como descripción libre.
          </p>
        </div>
      </div>
    )
  }

  if (!structure) return null

  const totalSeconds = estimateTotalSeconds(structure.steps)
  const totalMin = totalSeconds > 0 ? Math.round(totalSeconds / 60) : null

  return (
    <div
      id={id}
      aria-live="polite"
      className={cn(
        "rounded-md border px-3 py-2 text-[11px]",
        status === "parsed"
          ? "border-border bg-muted/40"
          : "border-amber-400/50 bg-amber-50/40 dark:bg-amber-950/20",
      )}
    >
      {/* Cabecera de estado */}
      <div className="mb-1.5 flex items-center gap-1.5">
        {status === "parsed" ? (
          <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
            ✓ Estructura reconocida
          </span>
        ) : (
          <>
            <AlertCircle
              className="size-3 text-amber-500"
              aria-hidden="true"
            />
            <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
              Reconocido parcialmente
            </span>
          </>
        )}
        {totalMin != null && totalMin > 0 ? (
          <span className="ml-auto font-mono text-[10px] text-muted-foreground">
            ~{totalMin} min
          </span>
        ) : null}
      </div>

      {/* Lista de pasos */}
      <ul className="flex flex-col gap-0.5 text-foreground">
        {structure.steps.map((step, i) => formatStep(step, String(i)))}
      </ul>

      {/* Advertencias (partial) */}
      {status === "partial" && warnings.length > 0 ? (
        <div className="mt-2 border-t border-amber-300/50 pt-1.5">
          {unparsedRemainder ? (
            <p className="font-mono text-[10px] text-destructive break-all">
              No reconocido:{" "}
              <span className="bg-destructive/10 px-0.5 rounded">
                {unparsedRemainder}
              </span>
            </p>
          ) : null}
          {warnings.map((w, i) => (
            <p key={i} className="text-[10px] text-amber-700 dark:text-amber-400">
              ⚠ {w}
            </p>
          ))}
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            El texto se guardará como está.
          </p>
        </div>
      ) : null}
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
