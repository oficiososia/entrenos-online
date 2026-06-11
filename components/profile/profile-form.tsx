"use client"

import * as React from "react"
import { toast } from "sonner"

import { upsertAthleteField } from "@/lib/athletes/field-actions"
import type { AthleteEditableField } from "@/lib/athletes/editable-fields"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/format"

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

interface AthleteInitial {
  modality?: string | null
  includes_gym?: boolean | null
  weekly_hours_target?: number | null
  min_weekly_hours?: number | null
  max_weekly_hours?: number | null
  current_fitness_level?: string | null
  recovery_cycle_weeks?: number | null
  available_days?: number[] | null
  birthdate?: string | null
}

interface ProfileFormProps {
  athleteId: string
  /** Valores actuales del atleta (de `fetchAthleteWithFieldOrigins`). */
  initial: Record<string, unknown> | null | undefined
}

/* -------------------------------------------------------------------------- */
/* Catálogos                                                                   */
/* -------------------------------------------------------------------------- */

const MODALITY_OPTIONS: Array<{ value: string; label: string; hint: string }> =
  [
    {
      value: "triathlon",
      label: "Triatlón",
      hint: "Natación + ciclismo + carrera",
    },
    { value: "running_only", label: "Solo running", hint: "Carrera a pie" },
    { value: "cycling_only", label: "Solo ciclismo", hint: "Bici" },
    { value: "swimming_only", label: "Solo natación", hint: "Piscina" },
  ]

const FITNESS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "weak", label: "Sin base sólida" },
  { value: "strong", label: "Con base aeróbica sólida" },
]

const RECOVERY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "3", label: "Cada 3 semanas (recuperación rápida)" },
  { value: "4", label: "Cada 4 semanas (estándar)" },
]

/* -------------------------------------------------------------------------- */
/* Componente principal                                                        */
/* -------------------------------------------------------------------------- */

export function ProfileForm({ athleteId, initial }: ProfileFormProps) {
  const safe = (initial ?? {}) as AthleteInitial

  return (
    <div className="flex flex-col gap-4">
      <ModalitySection
        athleteId={athleteId}
        value={safe.modality ?? ""}
      />

      <GeneralSection
        athleteId={athleteId}
        includesGym={Boolean(safe.includes_gym)}
        birthdate={safe.birthdate ?? ""}
        availableDays={safe.available_days ?? []}
      />

      <AtpSection
        athleteId={athleteId}
        weeklyHoursTarget={safe.weekly_hours_target ?? null}
        minWeeklyHours={safe.min_weekly_hours ?? null}
        maxWeeklyHours={safe.max_weekly_hours ?? null}
      />

      <FormSection
        athleteId={athleteId}
        currentFitnessLevel={safe.current_fitness_level ?? ""}
        recoveryCycleWeeks={
          safe.recovery_cycle_weeks != null
            ? String(safe.recovery_cycle_weeks)
            : ""
        }
      />
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Helpers comunes                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Guarda un campo y muestra feedback. Encapsula useTransition + try/catch para
 * que cada sección sólo se preocupe del valor.
 */
function useFieldSaver(athleteId: string) {
  const [isPending, startTransition] = React.useTransition()

  const save = React.useCallback(
    (field: AthleteEditableField, value: unknown, label: string) => {
      startTransition(async () => {
        try {
          const res = await upsertAthleteField({ athleteId, field, value })
          if (!res.ok) {
            toast.error(`No se pudo guardar ${label}: ${res.error}`)
          } else {
            toast.success(`${label} guardado.`)
          }
        } catch (err) {
          console.error("[profile-form save]", err)
          toast.error(`Error guardando ${label}.`)
        }
      })
    },
    [athleteId],
  )

  return { save, isPending }
}

/** Debounce simple para inputs numéricos. */
function useDebouncedSave(
  athleteId: string,
  delayMs = 500,
): {
  scheduleSave: (
    field: AthleteEditableField,
    value: unknown,
    label: string,
  ) => void
  isPending: boolean
} {
  const { save, isPending } = useFieldSaver(athleteId)
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const scheduleSave = React.useCallback(
    (field: AthleteEditableField, value: unknown, label: string) => {
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        save(field, value, label)
      }, delayMs)
    },
    [save, delayMs],
  )

  return { scheduleSave, isPending }
}

/* -------------------------------------------------------------------------- */
/* Sección: Modalidad                                                          */
/* -------------------------------------------------------------------------- */

function ModalitySection({
  athleteId,
  value,
}: {
  athleteId: string
  value: string
}) {
  const [selected, setSelected] = React.useState<string>(value)
  const { save } = useFieldSaver(athleteId)

  const handleSelect = (next: string) => {
    if (next === selected) return
    setSelected(next)
    save("modality", next, "Modalidad")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tu modalidad</CardTitle>
        <CardDescription>
          Define qué deportes practicas. Tu entrenador lo verá al instante.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          role="radiogroup"
          aria-label="Modalidad"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {MODALITY_OPTIONS.map((opt) => {
            const isSelected = selected === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleSelect(opt.value)}
                className={cn(
                  "flex flex-col items-start gap-0.5 rounded-md border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "border-foreground/30 bg-foreground text-background"
                    : "border-border bg-background text-foreground hover:bg-accent",
                )}
              >
                <span className="text-sm font-medium">{opt.label}</span>
                <span
                  className={cn(
                    "text-[11px]",
                    isSelected
                      ? "text-background/80"
                      : "text-muted-foreground",
                  )}
                >
                  {opt.hint}
                </span>
              </button>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* Sección: Configuración general                                              */
/* -------------------------------------------------------------------------- */

function GeneralSection({
  athleteId,
  includesGym,
  birthdate,
  availableDays,
}: {
  athleteId: string
  includesGym: boolean
  birthdate: string
  availableDays: number[]
}) {
  const [gym, setGym] = React.useState<boolean>(includesGym)
  const [bdate, setBdate] = React.useState<string>(birthdate)
  const [days, setDays] = React.useState<number[]>(availableDays)
  const { save } = useFieldSaver(athleteId)

  const handleGym = (next: boolean) => {
    setGym(next)
    save("includes_gym", next, "Gimnasio")
  }

  const handleBdate = (next: string) => {
    setBdate(next)
    save("birthdate", next || null, "Fecha de nacimiento")
  }

  const toggleDay = (d: number) => {
    setDays((curr) => {
      const next = curr.includes(d)
        ? curr.filter((x) => x !== d)
        : [...curr, d].sort()
      save("available_days", next, "Días disponibles")
      return next
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Configuración general</CardTitle>
        <CardDescription>
          Ajustes que afectan a todo tu plan.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-card/50 p-3">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="profile-includes-gym" className="text-sm">
              Incluyo entrenamiento de fuerza/gimnasio
            </Label>
            <p className="text-[11px] text-muted-foreground">
              Si lo activas, podremos planificar sesiones de gym.
            </p>
          </div>
          <Switch
            id="profile-includes-gym"
            checked={gym}
            onCheckedChange={handleGym}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="profile-birthdate">Fecha de nacimiento</Label>
          <Input
            id="profile-birthdate"
            type="date"
            value={bdate}
            onChange={(e) => handleBdate(e.target.value)}
            className="max-w-xs"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Días disponibles para entrenar</Label>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Días disponibles"
          >
            {WEEKDAYS.map((d) => {
              const selected = days.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleDay(d)}
                  className={cn(
                    "inline-flex h-9 w-9 items-center justify-center rounded-md border text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "border-foreground/30 bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {WEEKDAY_LABELS[d - 1]}
                </button>
              )
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Selecciona los días en los que puedes entrenar habitualmente.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* Sección: Curva de volumen (ATP)                                             */
/* -------------------------------------------------------------------------- */

function AtpSection({
  athleteId,
  weeklyHoursTarget,
  minWeeklyHours,
  maxWeeklyHours,
}: {
  athleteId: string
  weeklyHoursTarget: number | null
  minWeeklyHours: number | null
  maxWeeklyHours: number | null
}) {
  const [target, setTarget] = React.useState<string>(
    weeklyHoursTarget != null ? String(weeklyHoursTarget) : "",
  )
  const [minH, setMinH] = React.useState<string>(
    minWeeklyHours != null ? String(minWeeklyHours) : "",
  )
  const [maxH, setMaxH] = React.useState<string>(
    maxWeeklyHours != null ? String(maxWeeklyHours) : "",
  )

  const targetSaver = useDebouncedSave(athleteId, 500)
  const minSaver = useDebouncedSave(athleteId, 500)
  const maxSaver = useDebouncedSave(athleteId, 500)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Curva de volumen (ATP)</CardTitle>
        <CardDescription>
          Horas semanales de entrenamiento que manejas. Estos valores guían el
          plan anual.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="profile-weekly-target">Horas semanales objetivo</Label>
            <Input
              id="profile-weekly-target"
              type="number"
              inputMode="decimal"
              min={0}
              max={40}
              step={0.5}
              value={target}
              onChange={(e) => {
                const v = e.target.value
                setTarget(v)
                const parsed = parseFloatOrNull(v)
                targetSaver.scheduleSave(
                  "weekly_hours_target",
                  parsed,
                  "Horas objetivo",
                )
              }}
              placeholder="p.ej. 8"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="profile-min-hours">Mínimo (recovery week)</Label>
            <Input
              id="profile-min-hours"
              type="number"
              inputMode="decimal"
              min={0}
              max={40}
              step={0.5}
              value={minH}
              onChange={(e) => {
                const v = e.target.value
                setMinH(v)
                const parsed = parseFloatOrNull(v)
                minSaver.scheduleSave(
                  "min_weekly_hours",
                  parsed,
                  "Mínimo semanal",
                )
              }}
              placeholder="p.ej. 4"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="profile-max-hours">Máximo (peak week)</Label>
            <Input
              id="profile-max-hours"
              type="number"
              inputMode="decimal"
              min={0}
              max={40}
              step={0.5}
              value={maxH}
              onChange={(e) => {
                const v = e.target.value
                setMaxH(v)
                const parsed = parseFloatOrNull(v)
                maxSaver.scheduleSave(
                  "max_weekly_hours",
                  parsed,
                  "Máximo semanal",
                )
              }}
              placeholder="p.ej. 10"
            />
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Los cambios se guardan automáticamente al dejar de escribir.
        </p>
      </CardContent>
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* Sección: Forma actual                                                       */
/* -------------------------------------------------------------------------- */

function FormSection({
  athleteId,
  currentFitnessLevel,
  recoveryCycleWeeks,
}: {
  athleteId: string
  currentFitnessLevel: string
  recoveryCycleWeeks: string
}) {
  const [fitness, setFitness] = React.useState<string>(currentFitnessLevel)
  const [recovery, setRecovery] = React.useState<string>(recoveryCycleWeeks)
  const { save } = useFieldSaver(athleteId)

  const handleFitness = (next: string) => {
    setFitness(next)
    save("current_fitness_level", next, "Forma actual")
  }
  const handleRecovery = (next: string) => {
    setRecovery(next)
    save("recovery_cycle_weeks", Number(next), "Ciclo de recuperación")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tu forma actual</CardTitle>
        <CardDescription>
          Cómo te encuentras hoy. Afecta a la progresión del plan.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label>Nivel de forma actual</Label>
          <div
            role="radiogroup"
            aria-label="Nivel de forma actual"
            className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap"
          >
            {FITNESS_OPTIONS.map((opt) => {
              const isSelected = fitness === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => handleFitness(opt.value)}
                  className={cn(
                    "inline-flex items-center rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "border-foreground/30 bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Ciclo de recuperación</Label>
          <div
            role="radiogroup"
            aria-label="Ciclo de recuperación"
            className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap"
          >
            {RECOVERY_OPTIONS.map((opt) => {
              const isSelected = recovery === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => handleRecovery(opt.value)}
                  className={cn(
                    "inline-flex items-center rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "border-foreground/30 bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Cada cuántas semanas tendrás una semana de descarga.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                  */
/* -------------------------------------------------------------------------- */

function parseFloatOrNull(s: string): number | null {
  if (s == null || s.trim() === "") return null
  const n = Number.parseFloat(s.replace(",", "."))
  return Number.isFinite(n) ? n : null
}
