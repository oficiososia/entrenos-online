"use client"

import * as React from "react"
import { createPortal } from "react-dom"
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
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { Activity, Repeat, Timer, TrendingUp } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { type ZoneCode } from "@/components/domain/zone-badge"
import {
  isValidStructure,
  workoutStructureSchema,
  type Step,
  type Target,
  type WorkoutStructure,
} from "@/lib/workouts/structure"
import type { DisciplineCode } from "@/components/sessions/session-builder-types"
import { StepRow, ZONE_CODES, formatMmss } from "./step-row"
import { formatVolume } from "@/lib/format"

/* -------------------------------------------------------------------------- */
/* Props                                                                      */
/* -------------------------------------------------------------------------- */

interface StepEditorProps {
  value: WorkoutStructure
  onChange: (next: WorkoutStructure) => void
  disciplineCode: DisciplineCode
}

/* -------------------------------------------------------------------------- */
/* Validación en palabras del entrenador                                      */
/*                                                                            */
/* `lib/workouts/structure.ts` habla en columnas y tipos ("repeat requiere    */
/* reps >= 1"): correcto para el esquema, ilegible para quien escribe el      */
/* entreno. Los mensajes de allí NO se tocan (otros módulos los consumen);    */
/* se traducen aquí, en el único sitio donde los lee una persona.            */
/* -------------------------------------------------------------------------- */

const COACH_VALIDATION_TEXT: Record<string, string> = {
  "interval/rest requiere distance_m XOR duration_s (exactamente uno)":
    "Pon metros o tiempo, uno de los dos.",
  "rest no puede traer distance_m y duration_s a la vez":
    "En la recuperación, pon metros o tiempo, no los dos.",
  "repeat requiere reps >= 1": "Pon cuántas repeticiones.",
  "repeat requiere children no vacío":
    "La serie está vacía: añade algún paso dentro.",
  "ramp requiere ramp_from":
    "A la rampa le falta la zona de inicio o la de final.",
  "ramp requiere ramp_to":
    "A la rampa le falta la zona de inicio o la de final.",
  "progression solo tiene sentido en un repeat":
    "La progresión solo vale dentro de una serie.",
}

/** Traduce un mensaje del validador; cualquier otro cae en una línea genérica. */
export function coachValidationText(raw: string | undefined): string {
  return (raw ? COACH_VALIDATION_TEXT[raw] : undefined) ?? "Falta algún dato en este paso."
}

/* -------------------------------------------------------------------------- */
/* Helpers de mutación inmutable sobre el árbol                               */
/*                                                                            */
/* `path` es un array de índices: [0] = primer step de raíz,                  */
/* [1, 0] = primer hijo del repeat en posición 1.                            */
/* -------------------------------------------------------------------------- */

/** Devuelve el array de hermanos que contiene la ruta dada (la lista padre). */
function getContainer(steps: Step[], parentPath: number[]): Step[] | null {
  let current = steps
  for (const idx of parentPath) {
    const node = current[idx]
    if (!node || !node.children) return null
    current = node.children
  }
  return current
}

/** Crea un nuevo step por tipo con defaults razonables. */
function makeStep(type: Step["type"]): Step {
  switch (type) {
    case "interval":
      return { type: "interval", distance_m: 100, target: { zone: "Z4" } }
    case "rest":
      return { type: "rest", duration_s: 30, target: { zone: "Z1" } }
    case "repeat":
      return {
        type: "repeat",
        reps: 4,
        children: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }],
      }
    case "ramp":
      return {
        type: "ramp",
        ramp_from: { zone: "Z2" },
        ramp_to: { zone: "Z5" },
      }
  }
}

/** Aplica una transformación inmutable a la lista de hermanos en parentPath. */
function withContainer(
  steps: Step[],
  parentPath: number[],
  fn: (siblings: Step[]) => Step[],
): Step[] {
  if (parentPath.length === 0) return fn(steps)
  const [head, ...rest] = parentPath
  return steps.map((s, i) => {
    if (i !== head) return s
    if (!s.children) return s
    return { ...s, children: withContainer(s.children, rest, fn) }
  })
}

/** Patch parcial del step en `path`. */
function patchAt(
  steps: Step[],
  path: number[],
  patch: Partial<Step>,
): Step[] {
  const parentPath = path.slice(0, -1)
  const idx = path[path.length - 1]
  return withContainer(steps, parentPath, (siblings) =>
    siblings.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
  )
}

/** Elimina el step en `path`. */
function removeAt(steps: Step[], path: number[]): Step[] {
  const parentPath = path.slice(0, -1)
  const idx = path[path.length - 1]
  return withContainer(steps, parentPath, (siblings) =>
    siblings.filter((_, i) => i !== idx),
  )
}

/** Añade un step al final de la lista en `parentPath`. */
function appendAt(steps: Step[], parentPath: number[], step: Step): Step[] {
  return withContainer(steps, parentPath, (siblings) => [...siblings, step])
}

/** Reordena hermanos dentro del contenedor `parentPath`. */
function reorderAt(
  steps: Step[],
  parentPath: number[],
  from: number,
  to: number,
): Step[] {
  return withContainer(steps, parentPath, (siblings) =>
    arrayMove(siblings, from, to),
  )
}

/* -------------------------------------------------------------------------- */
/* path <-> id (string) para dnd-kit                                          */
/* -------------------------------------------------------------------------- */

function pathToId(path: number[]): string {
  return `step:${path.join(".")}`
}

function idToPath(id: string): number[] {
  const raw = id.replace(/^step:/, "")
  if (raw === "") return []
  return raw.split(".").map((n) => Number.parseInt(n, 10))
}

function samePath(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

/* -------------------------------------------------------------------------- */
/* Cálculo de carga local (sin depender de E4)                                */
/* -------------------------------------------------------------------------- */

interface Load {
  distance_m: number
  duration_s: number
}

function computeLoad(steps: Step[]): Load {
  let distance = 0
  let duration = 0
  for (const step of steps) {
    if (step.type === "repeat") {
      const reps = step.reps ?? 1
      const child = computeLoad(step.children ?? [])
      distance += child.distance_m * reps
      duration += child.duration_s * reps
    } else if (step.type === "interval" || step.type === "rest") {
      if (step.distance_m !== undefined) distance += step.distance_m
      if (step.duration_s !== undefined) duration += step.duration_s
    }
    // ramp: sin volumen cuantificable → se ignora en el preview
  }
  return { distance_m: distance, duration_s: duration }
}

/** Mismo contrato que `formatVolume` («—» por debajo de 1), ahora sin duplicarlo. */
function formatMeters(m: number): string {
  return formatVolume(m)
}

/* -------------------------------------------------------------------------- */
/* Detección de montaje en cliente (sin setState-in-effect)                   */
/* -------------------------------------------------------------------------- */

const emptySubscribe = () => () => {}

/** `true` en cliente, `false` en SSR — vía useSyncExternalStore. */
function useMountedPortal(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
}

/* -------------------------------------------------------------------------- */
/* StepEditor                                                                 */
/* -------------------------------------------------------------------------- */

export function StepEditor({ value, onChange, disciplineCode }: StepEditorProps) {
  const [activePath, setActivePath] = React.useState<number[] | null>(null)
  // El DragOverlay se portala a document.body, que no existe en SSR; el portal
  // solo debe montarse en cliente. Iniciamos en false y activamos con un layout
  // effect (corre tras el primer commit en cliente, evita mismatch de hidratación).
  const mounted = useMountedPortal()

  const dndId = React.useId()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const setSteps = React.useCallback(
    (next: Step[]) => onChange({ version: 1, steps: next }),
    [onChange],
  )

  /* ---------- callbacks de mutación --------------------------------------- */

  const onPatch = React.useCallback(
    (path: number[], patch: Partial<Step>) =>
      setSteps(patchAt(value.steps, path, patch)),
    [value.steps, setSteps],
  )

  const onPatchTarget = React.useCallback(
    (path: number[], target: Target | undefined) =>
      setSteps(patchAt(value.steps, path, { target })),
    [value.steps, setSteps],
  )

  const onPatchRamp = React.useCallback(
    (path: number[], which: "ramp_from" | "ramp_to", target: Target) =>
      setSteps(patchAt(value.steps, path, { [which]: target })),
    [value.steps, setSteps],
  )

  const onRemove = React.useCallback(
    (path: number[]) => setSteps(removeAt(value.steps, path)),
    [value.steps, setSteps],
  )

  const onAddRoot = React.useCallback(
    (type: Step["type"]) => setSteps(appendAt(value.steps, [], makeStep(type))),
    [value.steps, setSteps],
  )

  const onAddChild = React.useCallback(
    (parentPath: number[], type: Step["type"]) =>
      setSteps(appendAt(value.steps, parentPath, makeStep(type))),
    [value.steps, setSteps],
  )

  /** Mueve el step a la serie (repeat) hermana inmediatamente anterior. */
  const onMoveIntoRepeat = React.useCallback(
    (path: number[]) => {
      const parentPath = path.slice(0, -1)
      const idx = path[path.length - 1]
      const siblings = getContainer(value.steps, parentPath)
      if (!siblings || idx <= 0) return
      const prev = siblings[idx - 1]
      if (prev.type !== "repeat") return
      const moved = siblings[idx]
      // 1) quitar de su sitio; 2) añadir al final de los children del repeat.
      let next = removeAt(value.steps, path)
      // tras remove, el repeat sigue en idx-1 dentro de parentPath.
      next = appendAt(next, [...parentPath, idx - 1], moved)
      setSteps(next)
    },
    [value.steps, setSteps],
  )

  /** Saca el step de su repeat, insertándolo justo después del repeat padre. */
  const onMoveOutOfRepeat = React.useCallback(
    (path: number[]) => {
      if (path.length < 2) return
      const grandParentPath = path.slice(0, -2)
      const repeatIdx = path[path.length - 2]
      const moved = getContainer(value.steps, path.slice(0, -1))?.[
        path[path.length - 1]
      ]
      if (!moved) return
      // 1) quitar del repeat
      let next = removeAt(value.steps, path)
      // 2) insertar después del repeat en el contenedor abuelo
      next = withContainer(next, grandParentPath, (siblings) => {
        const out = [...siblings]
        out.splice(repeatIdx + 1, 0, moved)
        return out
      })
      setSteps(next)
    },
    [value.steps, setSteps],
  )

  /* ---------- DnD --------------------------------------------------------- */

  function handleDragStart(event: DragStartEvent) {
    setActivePath(idToPath(String(event.active.id)))
  }

  function handleDragEnd(event: DragEndEvent) {
    setActivePath(null)
    const { active, over } = event
    if (!over || active.id === over.id) return
    const fromPath = idToPath(String(active.id))
    const toPath = idToPath(String(over.id))
    const fromParent = fromPath.slice(0, -1)
    const toParent = toPath.slice(0, -1)
    // Solo reordenamos hermanos (mismo contenedor). El cruce entre
    // contenedores se hace con los botones "mover a/desde serie".
    if (!samePath(fromParent, toParent)) return
    const from = fromPath[fromPath.length - 1]
    const to = toPath[toPath.length - 1]
    setSteps(reorderAt(value.steps, fromParent, from, to))
  }

  function handleDragCancel() {
    setActivePath(null)
  }

  /* ---------- render recursivo de un contenedor --------------------------- */

  // Función recursiva (no memoizada): depende solo de callbacks estables y se
  // recrea por render — barato y evita el problema de self-reference en
  // useCallback (no se puede referenciar a sí misma antes de declararse).
  function renderContainer(
    siblings: Step[],
    parentPath: number[],
  ): React.ReactNode {
    const ids = siblings.map((_, i) => pathToId([...parentPath, i]))
    return (
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-2">
          {siblings.map((step, i) => {
            const path = [...parentPath, i]
            const prev = i > 0 ? siblings[i - 1] : null
            return (
              <StepRow
                key={pathToId(path)}
                id={pathToId(path)}
                step={step}
                path={path}
                disciplineCode={disciplineCode}
                canMoveIntoRepeat={prev !== null && prev.type === "repeat"}
                canMoveOutOfRepeat={parentPath.length > 0}
                onPatch={onPatch}
                onPatchTarget={onPatchTarget}
                onPatchRamp={onPatchRamp}
                onRemove={onRemove}
                onMoveIntoRepeat={onMoveIntoRepeat}
                onMoveOutOfRepeat={onMoveOutOfRepeat}
                onAddChild={onAddChild}
                renderChildren={
                  step.type === "repeat"
                    ? (pp) => renderContainer(step.children ?? [], pp)
                    : undefined
                }
              />
            )
          })}
        </ul>
      </SortableContext>
    )
  }

  /* ---------- derivados --------------------------------------------------- */

  const load = React.useMemo(() => computeLoad(value.steps), [value.steps])
  const valid = React.useMemo(() => isValidStructure(value), [value])
  const validationMsg = React.useMemo(() => {
    if (value.steps.length === 0) return null
    if (valid) return null
    const res = workoutStructureSchema.safeParse(value)
    if (res.success) return null
    const first = res.error.issues[0]
    return coachValidationText(first?.message)
  }, [value, valid])

  const isEmpty = value.steps.length === 0

  return (
    <div className="flex flex-col gap-3">
      {/* Botones de añadir a nivel raíz */}
      <div className="flex flex-wrap gap-1.5">
        <AddRootButton
          icon={<Activity className="size-3.5" aria-hidden="true" />}
          label="Intervalo"
          onClick={() => onAddRoot("interval")}
        />
        <AddRootButton
          icon={<Timer className="size-3.5" aria-hidden="true" />}
          label="Recuperación"
          onClick={() => onAddRoot("rest")}
        />
        <AddRootButton
          icon={<Repeat className="size-3.5" aria-hidden="true" />}
          label="Serie"
          onClick={() => onAddRoot("repeat")}
        />
        <AddRootButton
          icon={<TrendingUp className="size-3.5" aria-hidden="true" />}
          label="Rampa"
          onClick={() => onAddRoot("ramp")}
        />
      </div>

      {/* Árbol */}
      {isEmpty ? (
        <p className="rounded-md border border-dashed border-border bg-background/60 px-3 py-6 text-center text-[11px] text-muted-foreground">
          Sin pasos todavía. Añade un intervalo, recuperación, serie o rampa.
        </p>
      ) : (
        <DndContext
          // `id` estable entre servidor y cliente: sin él dnd-kit numera el
          // `aria-describedby` con un contador global y la hidratación no casa.
          id={dndId}
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          {renderContainer(value.steps, [])}

          {mounted
            ? createPortal(
                <DragOverlay dropAnimation={null} zIndex={9999}>
                  {activePath ? <DragGhost path={activePath} /> : null}
                </DragOverlay>,
                document.body,
              )
            : null}
        </DndContext>
      )}

      {/* Preview de carga + validación */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
        <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
          <span>
            Distancia:{" "}
            <span className="font-mono tabular-nums text-foreground">
              {formatMeters(load.distance_m)}
            </span>
          </span>
          <span>
            Tiempo:{" "}
            <span className="font-mono tabular-nums text-foreground">
              {load.duration_s > 0 ? formatMmss(load.duration_s) : "—"}
            </span>
          </span>
        </div>
        {validationMsg ? (
          <span className="text-[11px] text-destructive">{validationMsg}</span>
        ) : null}
      </div>
    </div>
  )
}

function AddRootButton({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      {icon}
      {label}
    </Button>
  )
}

/** Ghost simple para el DragOverlay (no necesita ser sortable). */
function DragGhost({ path }: { path: number[] }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md border border-accent bg-card px-3 py-2 shadow-lg",
      )}
    >
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Paso
      </span>
      <span className="font-mono text-[11px] text-foreground">
        {path.join(".")}
      </span>
    </div>
  )
}

export { ZONE_CODES }
export type { ZoneCode }
