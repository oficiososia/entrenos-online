"use client"

import * as React from "react"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  Activity,
  ChevronRight,
  GripVertical,
  Repeat,
  Timer,
  Trash2,
  TrendingUp,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge"
import type { Step, Target } from "@/lib/workouts/structure"
import type { DisciplineCode } from "@/components/sessions/session-builder-types"
import { isZoneCode } from "@/lib/workouts/codigos"

/* -------------------------------------------------------------------------- */
/* Constantes y helpers de formato local                                      */
/* -------------------------------------------------------------------------- */

export const ZONE_CODES: ZoneCode[] = [
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]

/** mm:ss → segundos. Acepta "90", "1:30", "1:30". */
export function parseMmss(raw: string): number | null {
  const v = raw.trim()
  if (v === "") return null
  if (v.includes(":")) {
    const [m, s] = v.split(":")
    const mm = Number.parseInt(m, 10)
    const ss = Number.parseInt(s, 10)
    if (!Number.isFinite(mm) || !Number.isFinite(ss) || ss < 0 || ss > 59) {
      return null
    }
    return mm * 60 + ss
  }
  const n = Number.parseInt(v, 10)
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

/** segundos → "mm:ss". */
export function formatMmss(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return ""
  const s = Math.round(seconds)
  const mm = Math.floor(s / 60)
  const ss = s % 60
  return `${mm}:${String(ss).padStart(2, "0")}`
}

/* -------------------------------------------------------------------------- */
/* StepRow                                                                    */
/* -------------------------------------------------------------------------- */

export interface StepRowCallbacks {
  /** Patch parcial inmutable del step en esta ruta. */
  onPatch: (path: number[], patch: Partial<Step>) => void
  onPatchTarget: (path: number[], target: Target | undefined) => void
  onPatchRamp: (
    path: number[],
    which: "ramp_from" | "ramp_to",
    target: Target,
  ) => void
  onRemove: (path: number[]) => void
  /** Mueve un step a la serie (repeat) anterior hermana, si existe. */
  onMoveIntoRepeat: (path: number[]) => void
  /** Saca un step de su repeat al nivel padre. */
  onMoveOutOfRepeat: (path: number[]) => void
  /** Añadir un hijo a un repeat (con su tipo). */
  onAddChild: (path: number[], type: Step["type"]) => void
}

interface StepRowProps extends StepRowCallbacks {
  step: Step
  /** Ruta de índices desde la raíz (p.ej. [0], [1,0]). */
  path: number[]
  /** Id único estable para dnd-kit (string del path). */
  id: string
  disciplineCode: DisciplineCode
  /** ¿Tiene un repeat hermano anterior al que se pueda mover? */
  canMoveIntoRepeat: boolean
  /** ¿Está dentro de un repeat (puede salir)? */
  canMoveOutOfRepeat: boolean
  /** Render recursivo de hijos (lo provee el editor con su SortableContext). */
  renderChildren?: (parentPath: number[]) => React.ReactNode
}

const TYPE_META: Record<
  Step["type"],
  { icon: typeof Timer; label: string }
> = {
  interval: { icon: Activity, label: "Intervalo" },
  rest: { icon: Timer, label: "Recuperación" },
  repeat: { icon: Repeat, label: "Serie" },
  ramp: { icon: TrendingUp, label: "Rampa" },
}

export function StepRow({
  step,
  path,
  id,
  disciplineCode,
  canMoveIntoRepeat,
  canMoveOutOfRepeat,
  renderChildren,
  onPatch,
  onPatchTarget,
  onPatchRamp,
  onRemove,
  onMoveIntoRepeat,
  onMoveOutOfRepeat,
  onAddChild,
}: StepRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })

  const [confirmDelete, setConfirmDelete] = React.useState(false)

  const meta = TYPE_META[step.type]
  const Icon = meta.icon

  const isRepeat = step.type === "repeat"

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        "list-none",
        isDragging && "opacity-40",
      )}
    >
      <div
        className={cn(
          "flex flex-col gap-2 rounded-md border border-border bg-card p-2",
          isRepeat && "border-l-2 border-l-accent",
        )}
      >
        <div className="flex items-start gap-2">
          {/* Handle */}
          <button
            type="button"
            className="touch-target mt-0.5 cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing"
            aria-label="Mover paso"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </button>

          {/* Icono + etiqueta tipo */}
          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <Icon className="size-3.5" aria-hidden="true" />
            {meta.label}
          </span>

          {/* Campos editables según tipo */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {isRepeat ? (
              <RepeatFields step={step} path={path} onPatch={onPatch} />
            ) : step.type === "ramp" ? (
              <RampFields step={step} path={path} onPatchRamp={onPatchRamp} />
            ) : (
              <EffortFields
                step={step}
                path={path}
                disciplineCode={disciplineCode}
                onPatch={onPatch}
                onPatchTarget={onPatchTarget}
              />
            )}
          </div>

          {/* Acciones */}
          <div className="flex items-center gap-1">
            {canMoveOutOfRepeat ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="pointer-coarse:size-11"
                aria-label="Sacar de la serie"
                title="Sacar de la serie"
                onClick={() => onMoveOutOfRepeat(path)}
              >
                <ChevronRight
                  className="size-3 rotate-180"
                  aria-hidden="true"
                />
              </Button>
            ) : null}
            {canMoveIntoRepeat ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="pointer-coarse:size-11"
                aria-label="Mover a la serie anterior"
                title="Mover a la serie anterior"
                onClick={() => onMoveIntoRepeat(path)}
              >
                <ChevronRight className="size-3" aria-hidden="true" />
              </Button>
            ) : null}
            {confirmDelete ? (
              <Button
                type="button"
                variant="destructive"
                size="xs"
                className="pointer-coarse:h-11"
                onClick={() => onRemove(path)}
                onBlur={() => setConfirmDelete(false)}
              >
                Confirmar
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="pointer-coarse:size-11"
                aria-label="Eliminar paso"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="size-3" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>

        {/* Note inline para interval/rest */}
        {(step.type === "interval" || step.type === "rest") ? (
          <Input
            value={step.note ?? ""}
            onChange={(e) => {
              const v = e.target.value
              onPatch(path, { note: v.trim() === "" ? undefined : v })
            }}
            placeholder="Nota (opcional)"
            className="h-7 pointer-coarse:h-11 text-xs"
            maxLength={120}
          />
        ) : null}

        {/* Hijos del repeat */}
        {isRepeat && renderChildren ? (
          <div className="ml-4 flex flex-col gap-2 border-l border-dashed border-border pl-3">
            {renderChildren(path)}
            <div className="flex flex-wrap gap-1">
              <AddChildButton
                label="+ Intervalo"
                onClick={() => onAddChild(path, "interval")}
              />
              <AddChildButton
                label="+ Recuperación"
                onClick={() => onAddChild(path, "rest")}
              />
              <AddChildButton
                label="+ Rampa"
                onClick={() => onAddChild(path, "ramp")}
              />
            </div>
          </div>
        ) : null}
      </div>
    </li>
  )
}

function AddChildButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      className="text-[11px] pointer-coarse:h-11"
      onClick={onClick}
    >
      {label}
    </Button>
  )
}

/* -------------------------------------------------------------------------- */
/* Campos por tipo                                                            */
/* -------------------------------------------------------------------------- */

function RepeatFields({
  step,
  path,
  onPatch,
}: {
  step: Step
  path: number[]
  onPatch: (path: number[], patch: Partial<Step>) => void
}) {
  return (
    <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      Repeticiones
      <Input
        type="number"
        min={1}
        max={99}
        value={step.reps ?? ""}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value, 10)
          onPatch(path, { reps: Number.isFinite(n) && n >= 1 ? n : undefined })
        }}
        className="h-7 pointer-coarse:h-11 w-16 text-xs"
      />
      <span className="text-[11px]">x</span>
    </label>
  )
}

/** interval/rest: toggle distancia/duración + valor + zona + send_off (natación). */
function EffortFields({
  step,
  path,
  disciplineCode,
  onPatch,
  onPatchTarget,
}: {
  step: Step
  path: number[]
  disciplineCode: DisciplineCode
  onPatch: (path: number[], patch: Partial<Step>) => void
  onPatchTarget: (path: number[], target: Target | undefined) => void
}) {
  const usesDuration = step.duration_s !== undefined
  const usesDistance = step.distance_m !== undefined
  // Modo: si no tiene ninguno aún, distancia por defecto.
  const mode: "distance" | "duration" = usesDuration ? "duration" : "distance"

  const zone = step.target?.zone
  const zoneCode = zone && isZoneCode(zone) ? zone : undefined

  return (
    <>
      {/* Toggle distancia / duración */}
      <div className="inline-flex overflow-hidden rounded-md border border-border">
        <button
          type="button"
          aria-pressed={mode === "distance"}
          onClick={() => {
            // pasar a distancia: limpia duration, set distance default
            onPatch(path, {
              duration_s: undefined,
              distance_m: step.distance_m ?? 100,
            })
          }}
          className={cn(
            "px-2 py-0.5 text-[11px] transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:px-3",
            mode === "distance"
              ? "bg-accent text-accent-foreground"
              : "bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          m
        </button>
        <button
          type="button"
          aria-pressed={mode === "duration"}
          onClick={() => {
            onPatch(path, {
              distance_m: undefined,
              duration_s: step.duration_s ?? 60,
            })
          }}
          className={cn(
            "px-2 py-0.5 text-[11px] transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:px-3",
            mode === "duration"
              ? "bg-accent text-accent-foreground"
              : "bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          mm:ss
        </button>
      </div>

      {/* Valor */}
      {mode === "distance" ? (
        <Input
          type="number"
          min={1}
          max={100_000}
          step={25}
          value={usesDistance ? step.distance_m : ""}
          onChange={(e) => {
            const n = Number.parseInt(e.target.value, 10)
            onPatch(path, {
              distance_m: Number.isFinite(n) && n > 0 ? n : undefined,
            })
          }}
          placeholder="m"
          className="h-7 pointer-coarse:h-11 w-20 text-xs"
        />
      ) : (
        <Input
          type="text"
          inputMode="numeric"
          value={usesDuration ? formatMmss(step.duration_s) : ""}
          onChange={(e) => {
            const secs = parseMmss(e.target.value)
            onPatch(path, { duration_s: secs ?? undefined })
          }}
          placeholder="mm:ss"
          className="h-7 pointer-coarse:h-11 w-20 font-mono text-xs"
        />
      )}

      {/* Zona */}
      <Select
        value={zoneCode ?? ""}
        onValueChange={(v) => {
          if (typeof v !== "string" || v === "") {
            onPatchTarget(path, undefined)
            return
          }
          onPatchTarget(path, { ...step.target, zone: v })
        }}
      >
        <SelectTrigger size="sm" className="h-7 pointer-coarse:h-11 w-20 text-[11px]">
          <SelectValue placeholder="Zona" />
        </SelectTrigger>
        <SelectContent>
          {ZONE_CODES.map((z) => (
            <SelectItem key={z} value={z}>
              <span className="inline-flex items-center gap-1.5">
                <ZoneBadge code={z} size="sm" />
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {zoneCode ? <ZoneBadge code={zoneCode} size="sm" /> : null}

      {/* send_off (natación, solo interval) */}
      {disciplineCode === "natacion" && step.type === "interval" ? (
        <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          Salida c/
          <Input
            type="text"
            inputMode="numeric"
            value={formatMmss(step.send_off_s)}
            onChange={(e) => {
              const secs = parseMmss(e.target.value)
              onPatch(path, { send_off_s: secs ?? undefined })
            }}
            placeholder="mm:ss"
            className="h-7 pointer-coarse:h-11 w-16 font-mono text-xs"
          />
        </label>
      ) : null}
    </>
  )
}

/** ramp: zona desde → hasta. */
function RampFields({
  step,
  path,
  onPatchRamp,
}: {
  step: Step
  path: number[]
  onPatchRamp: (
    path: number[],
    which: "ramp_from" | "ramp_to",
    target: Target,
  ) => void
}) {
  const fromZone =
    step.ramp_from?.zone && isZoneCode(step.ramp_from.zone)
      ? step.ramp_from.zone
      : undefined
  const toZone =
    step.ramp_to?.zone && isZoneCode(step.ramp_to.zone)
      ? step.ramp_to.zone
      : undefined

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-muted-foreground">de</span>
      <RampZoneSelect
        value={fromZone}
        onChange={(z) => onPatchRamp(path, "ramp_from", { zone: z })}
      />
      <ChevronRight className="size-3 text-muted-foreground" aria-hidden="true" />
      <span className="text-[11px] text-muted-foreground">a</span>
      <RampZoneSelect
        value={toZone}
        onChange={(z) => onPatchRamp(path, "ramp_to", { zone: z })}
      />
    </div>
  )
}

function RampZoneSelect({
  value,
  onChange,
}: {
  value: ZoneCode | undefined
  onChange: (zone: string) => void
}) {
  return (
    <Select
      value={value ?? ""}
      onValueChange={(v) => {
        if (typeof v === "string" && v !== "") onChange(v)
      }}
    >
      <SelectTrigger size="sm" className="h-7 pointer-coarse:h-11 w-20 text-[11px]">
        <SelectValue placeholder="Zona" />
      </SelectTrigger>
      <SelectContent>
        {ZONE_CODES.map((z) => (
          <SelectItem key={z} value={z}>
            <ZoneBadge code={z} size="sm" />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
