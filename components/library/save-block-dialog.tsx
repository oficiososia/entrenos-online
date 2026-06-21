"use client"

import * as React from "react"
import { BookmarkPlus, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { createBlockFromSegment } from "@/app/(app)/library/save-block-actions"
import type { SuggestedWorkout } from "@/lib/periodization/queries"

/* -------------------------------------------------------------------------- */
/* Tipos de datos de catálogo necesarios para los dropdowns                    */
/* -------------------------------------------------------------------------- */

export interface CatalogDimensions {
  disciplines: Array<{ id: number; code: string; name: string }>
  /** Zonas agrupadas por disciplina (code → lista de zonas). */
  zonesByDiscipline: Record<string, Array<{ id: number; code: string }>>
  objectives: Array<{ id: number; code: string; name: string }>
  levelRows: Array<{ id: number; n: number }>
}

/* -------------------------------------------------------------------------- */
/* Contenido del segmento que se va a guardar                                 */
/* -------------------------------------------------------------------------- */

export type SegmentContent =
  | {
      kind: "workout"
      workout: SuggestedWorkout
    }
  | {
      kind: "free_text"
      description: string
      disciplineCode: string
    }

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

export interface SaveBlockDialogProps {
  /** Contenido del segmento (workout o texto libre). */
  content: SegmentContent
  /** Disciplina por defecto seleccionada en el builder (para prerellenar). */
  defaultDisciplineId?: number | null
  /**
   * Level ID por defecto para prerellenar el selector de nivel.
   * Si se pasa (desde el nivel por segmento del builder), tiene prioridad sobre
   * el nivel inferido del workout. Permite reflejar el nivel elegido en la fila
   * del segmento sin que el coach tenga que volver a seleccionarlo.
   */
  defaultLevelId?: number | null
  /** Dimensiones del catálogo para los selectores. */
  catalog: CatalogDimensions
  /** Texto inicial para el nombre del bloque. */
  defaultName?: string
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/** Convierte un string|null a number o devuelve null si está vacío o no es número finito. */
function parseSelectId(v: string | null): number | null {
  if (!v) return null
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

export function SaveBlockDialog({
  content,
  defaultDisciplineId,
  defaultLevelId,
  catalog,
  defaultName,
}: SaveBlockDialogProps) {
  const [open, setOpen] = React.useState(false)
  const [pending, setPending] = React.useState(false)

  // Prefill desde workout o texto libre
  const prefillName =
    defaultName ??
    (content.kind === "workout"
      ? content.workout.description.slice(0, 80)
      : content.description.slice(0, 80))

  const prefillDisciplineId: number | null = (() => {
    if (defaultDisciplineId != null) return defaultDisciplineId
    if (content.kind === "workout") {
      return (
        catalog.disciplines.find((d) => d.code === content.workout.disc_code)
          ?.id ?? null
      )
    }
    if (content.kind === "free_text" && content.disciplineCode) {
      return (
        catalog.disciplines.find((d) => d.code === content.disciplineCode)
          ?.id ?? null
      )
    }
    return null
  })()

  const prefillZoneId: number | null = (() => {
    if (content.kind !== "workout") return null
    const discCode = content.workout.disc_code
    const zones = catalog.zonesByDiscipline[discCode] ?? []
    return zones.find((z) => z.code === content.workout.zone_code)?.id ?? null
  })()

  const prefillObjectiveId: number | null = (() => {
    if (content.kind !== "workout") return null
    return (
      catalog.objectives.find((o) => o.code === content.workout.obj_code)
        ?.id ?? null
    )
  })()

  const prefillLevelId: number | null = (() => {
    // Nivel por segmento del builder tiene prioridad sobre el nivel del workout
    if (defaultLevelId != null) return defaultLevelId
    if (content.kind !== "workout") return null
    return (
      catalog.levelRows.find((l) => l.n === content.workout.level_n)?.id ?? null
    )
  })()

  const [name, setName] = React.useState("")
  const [disciplineId, setDisciplineId] = React.useState<number | null>(null)
  const [zoneId, setZoneId] = React.useState<number | null>(null)
  const [objectiveId, setObjectiveId] = React.useState<number | null>(null)
  const [levelId, setLevelId] = React.useState<number | null>(null)

  // Al abrir el dialog, prefill todos los campos
  function handleOpen(o: boolean) {
    setOpen(o)
    if (o) {
      setName(prefillName)
      setDisciplineId(prefillDisciplineId)
      setZoneId(prefillZoneId)
      setObjectiveId(prefillObjectiveId)
      setLevelId(prefillLevelId)
    }
  }

  // Zonas disponibles según la disciplina seleccionada
  const selectedDisciplineCode =
    catalog.disciplines.find((d) => d.id === disciplineId)?.code ?? null
  const availableZones = selectedDisciplineCode
    ? (catalog.zonesByDiscipline[selectedDisciplineCode] ?? [])
    : []

  // Si cambia la disciplina, reset la zona si no es válida para la nueva disciplina
  function handleDisciplineChange(v: string | null) {
    const id = parseSelectId(v)
    setDisciplineId(id)
    if (id === null) {
      setZoneId(null)
      return
    }
    const discCode = catalog.disciplines.find((d) => d.id === id)?.code
    const zones = discCode ? (catalog.zonesByDiscipline[discCode] ?? []) : []
    const stillValid = zones.some((z) => z.id === zoneId)
    if (!stillValid) setZoneId(null)
  }

  async function handleSubmit() {
    if (!name.trim()) {
      toast.error("Ponle un nombre al bloque.")
      return
    }
    if (!disciplineId) {
      toast.error("Selecciona una disciplina.")
      return
    }
    if (!zoneId) {
      toast.error("Selecciona una zona.")
      return
    }
    if (!objectiveId) {
      toast.error("Selecciona un objetivo.")
      return
    }
    if (!levelId) {
      toast.error("Selecciona un nivel.")
      return
    }

    const contentPayload =
      content.kind === "workout"
        ? ({ kind: "workout", workout_id: content.workout.id } as const)
        : ({
            kind: "free_text",
            description: content.description,
            discipline_code:
              content.disciplineCode ||
              catalog.disciplines.find((d) => d.id === disciplineId)?.code ||
              "natacion",
          } as const)

    setPending(true)
    try {
      const res = await createBlockFromSegment({
        name: name.trim(),
        discipline_id: disciplineId,
        zone_id: zoneId,
        objective_id: objectiveId,
        level_id: levelId,
        content: contentPayload,
      })

      if (!res.ok) {
        toast.error(res.error)
        return
      }

      toast.success("Bloque guardado en la biblioteca.")
      setOpen(false)
    } finally {
      setPending(false)
    }
  }

  // base-ui DialogTrigger uses render prop (not asChild)
  const triggerButton = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
      aria-label="Guardar este segmento como bloque reutilizable"
    >
      <BookmarkPlus className="size-3.5" aria-hidden="true" />
      Guardar como bloque
    </Button>
  )

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger render={triggerButton} />

      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Guardar como bloque</DialogTitle>
          <DialogDescription>
            Convierte este segmento en un bloque reutilizable del catálogo.
            Rellena los metadatos — los usa tanto la vista de biblioteca como
            el planificador IA.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          {/* Nombre */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="save-block-name" className="text-xs font-medium">
              Nombre del bloque <span className="text-destructive">*</span>
            </Label>
            <Input
              id="save-block-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: 4×8' Z4 umbral natación"
              maxLength={120}
              className="h-8 text-xs"
            />
          </div>

          {/* Disciplina */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium">
              Disciplina <span className="text-destructive">*</span>
            </Label>
            <Select
              value={disciplineId != null ? String(disciplineId) : ""}
              onValueChange={handleDisciplineChange}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Selecciona una disciplina" />
              </SelectTrigger>
              <SelectContent>
                {catalog.disciplines.map((d) => (
                  <SelectItem key={d.id} value={String(d.id)}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Zona */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium">
              Zona de intensidad <span className="text-destructive">*</span>
            </Label>
            <Select
              value={zoneId != null ? String(zoneId) : ""}
              onValueChange={(v: string | null) => setZoneId(parseSelectId(v))}
              disabled={availableZones.length === 0}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue
                  placeholder={
                    disciplineId == null
                      ? "Selecciona primero una disciplina"
                      : "Selecciona una zona"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {availableZones.map((z) => (
                  <SelectItem key={z.id} value={String(z.id)}>
                    {z.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Objetivo */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium">
              Objetivo <span className="text-destructive">*</span>
            </Label>
            <Select
              value={objectiveId != null ? String(objectiveId) : ""}
              onValueChange={(v: string | null) => setObjectiveId(parseSelectId(v))}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Selecciona un objetivo" />
              </SelectTrigger>
              <SelectContent>
                {catalog.objectives.map((o) => (
                  <SelectItem key={o.id} value={String(o.id)}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Nivel */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium">
              Nivel del atleta <span className="text-destructive">*</span>
            </Label>
            <Select
              value={levelId != null ? String(levelId) : ""}
              onValueChange={(v: string | null) => setLevelId(parseSelectId(v))}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Selecciona un nivel" />
              </SelectTrigger>
              <SelectContent>
                {catalog.levelRows.map((l) => (
                  <SelectItem key={l.id} value={String(l.id)}>
                    N{l.n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSubmit()}
            disabled={pending}
          >
            {pending ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <BookmarkPlus aria-hidden="true" />
            )}
            Guardar bloque
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
