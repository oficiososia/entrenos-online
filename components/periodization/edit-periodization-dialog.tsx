"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deletePeriodization,
  updatePeriodization,
} from "@/app/(app)/periodization/actions";
import { upsertPeriodizationGoalEvent } from "@/lib/periodization/goal-events-actions";
import type { MethodologyListItem } from "@/lib/methodologies/queries";
import type { GoalPriority, GoalDistance, GoalSport } from "@/lib/periodization/goal-events-queries";

const PRIORITY_OPTIONS: Array<{ value: GoalPriority; label: string; description: string }> = [
  { value: "A", label: "A — Principal", description: "Evento objetivo de la temporada. Taper completo." },
  { value: "B", label: "B — Secundario", description: "Evento de preparación. Taper parcial." },
  { value: "C", label: "C — Auxiliar", description: "Carrera de entrenamiento. Sin taper." },
];

const SPORT_OPTIONS: Array<{ value: GoalSport; label: string }> = [
  { value: "triathlon", label: "Triatlón" },
  { value: "run", label: "Carrera a pie" },
  { value: "bike", label: "Ciclismo" },
  { value: "swim", label: "Natación" },
  { value: "duathlon", label: "Duatlón" },
  { value: "other", label: "Otro" },
];

interface DistanceOption { value: GoalDistance; label: string; sports: GoalSport[] }

const ALL_DISTANCE_OPTIONS: DistanceOption[] = [
  { value: "sprint",        label: "Sprint",                sports: ["triathlon", "duathlon"] },
  { value: "olympic",       label: "Olímpico",              sports: ["triathlon", "duathlon"] },
  { value: "70.3",          label: "Medio Ironman (70.3)",  sports: ["triathlon"] },
  { value: "ironman",       label: "Ironman",               sports: ["triathlon"] },
  { value: "5k",            label: "5K",                    sports: ["run"] },
  { value: "10k",           label: "10K",                   sports: ["run"] },
  { value: "half_marathon", label: "Media maratón",         sports: ["run"] },
  { value: "marathon",      label: "Maratón",               sports: ["run"] },
  { value: "ultra",         label: "Ultra",                 sports: ["run"] },
  { value: "custom",        label: "Personalizada",         sports: [] },
];

function getDistanceOptions(sport: GoalSport | ""): DistanceOption[] {
  if (!sport) return ALL_DISTANCE_OPTIONS;
  return ALL_DISTANCE_OPTIONS.filter(
    (opt) => opt.sports.length === 0 || opt.sports.includes(sport as GoalSport),
  );
}

/**
 * Etiquetas legibles para los triggers de <Select>: @base-ui <SelectValue> sin
 * children pinta el `value` CRUDO en el estado cerrado (aquí, la sentinela
 * "__none__" que se usa porque no acepta `value=""`).
 */
function sportLabel(sport: GoalSport): string {
  return SPORT_OPTIONS.find((s) => s.value === sport)?.label ?? sport;
}

function distanceLabel(distance: GoalDistance): string {
  return ALL_DISTANCE_OPTIONS.find((d) => d.value === distance)?.label ?? distance;
}

interface EditPeriodizationDialogProps {
  id: string;
  athleteId: string;
  /**
   * Lo que el diálogo edita del PLAN. Aquí no hay nada del evento objetivo:
   * `periodizations.{target_event,event_type,event_date}` son columnas
   * ELIMINADAS (commit cd6c98e, 2026-06-13 — `athlete_goal_events` es la
   * fuente única desde entonces), y los dos únicos llamantes ya las pasaban
   * como `null` fijo. El evento entra y sale por `linkedGoalEvent`.
   */
  defaultValues: {
    name: string;
    start_date: string;
    end_date: string;
    notes: string | null;
    /**
     * Preferencias/restricciones que alimentan el prompt de la IA
     * (periodizations.preferences_text, migración
     * 20260809125251_periodization_preferences_text.sql) — DISTINTO de
     * `notes`. Opcional: los llamantes que aún no seleccionen esta columna
     * (p. ej. si su SELECT no la incluye todavía) siguen siendo válidos sin
     * tocarlos — el campo simplemente sale vacío hasta que la incluyan.
     */
    preferences_text?: string | null;
    methodology_id?: string | null;
  };
  /** Current goal event linked to this periodization (from athlete_goal_events). */
  linkedGoalEvent?: {
    event_date: string;
    name: string;
    priority: GoalPriority;
    sport: GoalSport | null;
    distance: GoalDistance | null;
  } | null;
  methodologies?: MethodologyListItem[];
  /** Controlled open state. When provided, the dialog is fully controlled. */
  open?: boolean;
  /** Called when the dialog requests an open/close change. */
  onOpenChange?: (open: boolean) => void;
}

export function EditPeriodizationDialog({
  id,
  athleteId,
  defaultValues,
  linkedGoalEvent,
  methodologies = [],
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: EditPeriodizationDialogProps) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = React.useState(false);

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = React.useCallback(
    (v: boolean) => {
      if (isControlled) {
        controlledOnOpenChange?.(v);
      } else {
        setInternalOpen(v);
      }
    },
    [isControlled, controlledOnOpenChange],
  );
  const [pending, startTransition] = React.useTransition();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [startDate, setStartDate] = React.useState(defaultValues.start_date);
  const [endDate, setEndDate] = React.useState(defaultValues.end_date);
  // Campos del evento: SOLO de `athlete_goal_events` (vía `linkedGoalEvent`).
  // El fallback a las "columnas legacy de periodizations" ya no existe porque
  // esas columnas no existen desde cd6c98e.
  const [eventDate, setEventDate] = React.useState(
    linkedGoalEvent?.event_date ?? "",
  );
  const [eventName, setEventName] = React.useState(linkedGoalEvent?.name ?? "");
  const [eventPriority, setEventPriority] = React.useState<GoalPriority>(
    linkedGoalEvent?.priority ?? "A",
  );
  const [eventSport, setEventSport] = React.useState<GoalSport | "">(
    linkedGoalEvent?.sport ?? "",
  );
  const [eventDistance, setEventDistance] = React.useState<GoalDistance | "">(
    linkedGoalEvent?.distance ?? "",
  );
  const [methodologyId, setMethodologyId] = React.useState<string>(
    defaultValues.methodology_id ?? "",
  );
  const [preferencesText, setPreferencesText] = React.useState(
    defaultValues.preferences_text ?? "",
  );

  const eventDateOutOfRange =
    !!eventDate && (eventDate < startDate || eventDate > endDate);

  /**
   * El evento ENTERO cuelga de su fecha: `athlete_goal_events` la exige, así
   * que sin fecha no hay fila donde escribir el nombre, la prioridad, el
   * deporte ni la distancia. Hasta ahora eso pasaba en SILENCIO — se rellenaba
   * "Prioridad A · Triatlón · Ironman", se pulsaba Guardar, salía "Cambios
   * guardados." y al reabrir el diálogo estaba todo vacío otra vez. Se dice
   * antes (aviso bajo la fecha) y se vuelve a decir al guardar.
   */
  const eventFieldsFilled =
    eventName.trim() !== "" ||
    eventSport !== "" ||
    eventDistance !== "" ||
    eventPriority !== (linkedGoalEvent?.priority ?? "A");
  const eventNeedsDate = eventFieldsFilled && !eventDate;

  // When sport changes, clear distance if it no longer applies.
  function handleSportChange(val: string | null) {
    const sport = !val || val === "__none__" ? "" : (val as GoalSport);
    setEventSport(sport);
    if (sport && eventDistance) {
      const opts = getDistanceOptions(sport);
      if (!opts.some((o) => o.value === eventDistance)) {
        setEventDistance("");
      }
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (eventDateOutOfRange) {
      toast.error(
        "La fecha del evento debe estar dentro del rango de la periodización.",
      );
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await updatePeriodization(id, formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      // El evento vive en `athlete_goal_events` y su fecha es obligatoria.
      if (eventDate) {
        const evRes = await upsertPeriodizationGoalEvent(id, athleteId, {
          name: eventName || defaultValues.name,
          event_date: eventDate,
          priority: eventPriority,
          sport: eventSport || null,
          distance: eventDistance || null,
          notes: null,
        });
        if (!evRes.ok) {
          toast.error(`El plan se guardó, pero el evento objetivo no: ${evRes.error}`);
        }
      } else if (eventNeedsDate) {
        // Lo del plan SÍ se guardó; lo del evento, no. Antes esto era el mismo
        // "Cambios guardados." de siempre y el coach no tenía forma de saber
        // que nombre/prioridad/deporte/distancia se habían perdido.
        toast.warning(
          "El plan se ha guardado. El evento objetivo NO: necesita fecha para poder guardar nombre, prioridad, deporte y distancia.",
        );
        router.refresh();
        setOpen(false);
        return;
      }
      toast.success("Cambios guardados.");
      router.refresh();
      setOpen(false);
    });
  }

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await deletePeriodization(id);
      if (res && !res.ok) {
        toast.error(res.error);
      } else {
        toast.success("Periodización eliminada.");
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        {!isControlled ? (
          <DialogTrigger
            render={
              <Button variant="outline" size="sm">
                <Pencil aria-hidden="true" />
                Editar
              </Button>
            }
          />
        ) : null}
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar periodización</DialogTitle>
            <DialogDescription>
              Actualiza los datos básicos del plan. Los mesociclos no se
              modifican desde aquí.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-name">Nombre</Label>
              <Input
                id="ep-name"
                name="name"
                defaultValue={defaultValues.name}
                required
                maxLength={120}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-start">Inicio</Label>
                <Input
                  id="ep-start"
                  name="start_date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-end">Fin</Label>
                <Input
                  id="ep-end"
                  name="end_date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>
            </div>
            {/* EVENTO OBJETIVO. Estos cinco controles NO viajan en el
                FormData: no hay `name=`. Lo tenían (`target_event`,
                `event_date`) apuntando a columnas de `periodizations` que ya
                no existen — se eliminaron en cd6c98e junto con `event_type` —
                y `updatePeriodization` ni siquiera las leía. El evento se
                guarda entero por `upsertPeriodizationGoalEvent`, con el estado
                de React, en `athlete_goal_events`. */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-event-name">Nombre del evento</Label>
                <Input
                  id="ep-event-name"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="Ej. Ironman Lanzarote"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-event-date">Fecha del evento</Label>
                <Input
                  id="ep-event-date"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  min={startDate || undefined}
                  max={endDate || undefined}
                />
                {eventDateOutOfRange ? (
                  <span className="text-xs text-destructive">
                    La fecha debe estar dentro del rango.
                  </span>
                ) : null}
              </div>
            </div>
            {eventNeedsDate ? (
              <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs leading-snug text-amber-700 dark:text-amber-300">
                Ponle fecha al evento: sin ella no se guardan ni su nombre, ni
                la prioridad, ni el deporte, ni la distancia.
              </p>
            ) : null}
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-event-priority">Prioridad</Label>
                <Select
                  value={eventPriority}
                  onValueChange={(v) => setEventPriority(v as GoalPriority)}
                >
                  <SelectTrigger id="ep-event-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITY_OPTIONS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-event-sport">Deporte</Label>
                <Select
                  value={eventSport || "__none__"}
                  onValueChange={handleSportChange}
                >
                  <SelectTrigger id="ep-event-sport">
                    <SelectValue placeholder="Sin especificar">
                      {eventSport ? (
                        sportLabel(eventSport)
                      ) : (
                        <span className="text-muted-foreground">Sin especificar</span>
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin especificar</SelectItem>
                    {SPORT_OPTIONS.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-event-distance">Distancia</Label>
                <Select
                  value={eventDistance || "__none__"}
                  onValueChange={(v) =>
                    setEventDistance(v === "__none__" ? "" : (v as GoalDistance))
                  }
                >
                  <SelectTrigger id="ep-event-distance">
                    <SelectValue placeholder="Sin especificar">
                      {eventDistance ? (
                        distanceLabel(eventDistance)
                      ) : (
                        <span className="text-muted-foreground">Sin especificar</span>
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin especificar</SelectItem>
                    {getDistanceOptions(eventSport).map((d) => (
                      <SelectItem key={d.value} value={d.value}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {methodologies.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ep-methodology">Metodología</Label>
                <Select
                  value={methodologyId || "__none__"}
                  onValueChange={(v) =>
                    setMethodologyId(v === "__none__" ? "" : (v ?? ""))
                  }
                >
                  <SelectTrigger id="ep-methodology">
                    <SelectValue placeholder="Sin metodología">
                      {methodologyId
                        ? (methodologies.find((m) => m.id === methodologyId)?.name ?? methodologyId)
                        : "Sin metodología"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin metodología</SelectItem>
                    {methodologies.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {/* Hidden input so FormData contains methodology_id */}
                <input
                  type="hidden"
                  name="methodology_id"
                  value={methodologyId || "__none__"}
                />
              </div>
            ) : (
              /* Always send methodology_id (even if empty) so updatePeriodization reads it */
              <input type="hidden" name="methodology_id" value={methodologyId || "__none__"} />
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-preferences">Preferencias del plan (guían a la IA)</Label>
              <Textarea
                id="ep-preferences"
                name="preferences_text"
                value={preferencesText}
                onChange={(e) => setPreferencesText(e.target.value)}
                placeholder="P. ej. poco tiempo entre semana, priorizar rodillo"
                rows={2}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-notes">Notas del plan (opcional — la IA no las usa)</Label>
              <Textarea
                id="ep-notes"
                name="notes"
                defaultValue={defaultValues.notes ?? ""}
                rows={2}
              />
            </div>
            <DialogFooter className="mt-2 flex-row items-center">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmDelete(true)}
                disabled={pending}
              >
                <Trash2 aria-hidden="true" />
                Eliminar
              </Button>
              <div className="ml-auto flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  disabled={pending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={pending || eventDateOutOfRange}>
                  {pending ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  Guardar
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta periodización?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borrarán también todos sus mesociclos, microciclos y
              asignaciones. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 aria-hidden="true" />
              )}
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
