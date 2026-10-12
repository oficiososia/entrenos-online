"use client";

import * as React from "react";
import {
  CalendarDays,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  createCoachGoalEvent,
  createCoachGoalEventForAthletes,
  deleteCoachGoalEvent,
  updateCoachGoalEvent,
} from "@/lib/periodization/goal-events-actions";
import type {
  CoachGoalEvent,
  GoalDistance,
  GoalPriority,
  GoalSport,
} from "@/lib/periodization/goal-events-queries";
import { todayIso } from "@/lib/periodization/utils";

/** Lo que la tarjeta necesita de una carrera — vale igual para las de un
 *  atleta que para las de un GRUPO (misma tabla, mismo formulario). */
export type GoalEventLike = Pick<
  CoachGoalEvent,
  | "id"
  | "name"
  | "event_date"
  | "priority"
  | "sport"
  | "distance"
  | "notes"
  | "target_ctl"
  | "tsb_target_race_day"
>;

type ResultadoAccion = { ok: true } | { ok: false; error: string };

/**
 * Escrituras de la tarjeta. Por defecto, las del ATLETA
 * (`goal-events-actions.ts`); la ficha de un grupo pasa las suyas
 * (`grupos-actions.ts`) y reutiliza el mismo formulario.
 */
export interface AccionesDeCarreras {
  crear: (formData: FormData) => Promise<ResultadoAccion>;
  actualizar: (id: string, formData: FormData) => Promise<ResultadoAccion>;
  borrar: (id: string) => Promise<ResultadoAccion>;
}

interface AthleteGoalEventsCardProps {
  athleteId: string;
  events: GoalEventLike[];
  /** Los demás atletas del entrenador, para «Añadir también a…» al crear. */
  otrosAtletas?: Array<{ id: string; nombre: string; esPrueba: boolean }>;
  /** Escrituras propias (grupo). Sin ellas, las del atleta `athleteId`. */
  acciones?: AccionesDeCarreras;
  /** A quién se le habla en el diálogo («El atleta lo verá en su app.»). */
  avisoDelDialogo?: string;
  /** Solo lectura: sin botones de alta, edición ni borrado. */
  soloLectura?: boolean;
}

const PRIORITIES: GoalPriority[] = ["A", "B", "C"];

const PRIORITY_CLASS: Record<GoalPriority, string> = {
  A: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  B: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  C: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
};

const SPORT_OPTIONS: Array<{ value: GoalSport; label: string }> = [
  { value: "triathlon", label: "Triatlón" },
  { value: "run", label: "Carrera a pie" },
  { value: "bike", label: "Ciclismo" },
  { value: "swim", label: "Natación" },
  { value: "duathlon", label: "Duatlón" },
  { value: "other", label: "Otro" },
];

const SPORT_LABEL: Record<GoalSport, string> = Object.fromEntries(
  SPORT_OPTIONS.map((s) => [s.value, s.label]),
) as Record<GoalSport, string>;

const SPORT_CLEAR = "__none__";

const DISTANCE_CLEAR = "__none__";

interface DistanceOption {
  value: GoalDistance;
  label: string;
  sports: GoalSport[];
}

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

const DISTANCE_LABEL: Record<GoalDistance, string> = Object.fromEntries(
  ALL_DISTANCE_OPTIONS.map((d) => [d.value, d.label]),
) as Record<GoalDistance, string>;

const MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

export function AthleteGoalEventsCard({
  athleteId,
  events,
  otrosAtletas = [],
  acciones,
  avisoDelDialogo,
  soloLectura = false,
}: AthleteGoalEventsCardProps) {
  const [openForm, setOpenForm] = React.useState<
    | { mode: "create" }
    | { mode: "edit"; event: GoalEventLike }
    | null
  >(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const today = todayIso();
  const future = events.filter((e) => e.event_date >= today);
  const past = events.filter((e) => e.event_date < today);

  function handleDelete(event: GoalEventLike) {
    if (!window.confirm(`¿Eliminar "${event.name}"?`)) return;
    setDeletingId(event.id);
    startTransition(async () => {
      const r = acciones
        ? await acciones.borrar(event.id)
        : await deleteCoachGoalEvent(event.id, athleteId);
      setDeletingId(null);
      if (!r.ok) {
        toast.error(r.error);
      } else {
        toast.success("Evento eliminado");
      }
    });
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="size-4 text-muted-foreground" aria-hidden />
          <span className="text-sm font-medium text-foreground">
            {future.length} próximo{future.length === 1 ? "" : "s"}
            {past.length > 0 ? ` · ${past.length} pasado${past.length === 1 ? "" : "s"}` : ""}
          </span>
        </div>
        {soloLectura ? null : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpenForm({ mode: "create" })}
          >
            <Plus aria-hidden="true" />
            Añadir evento
          </Button>
        )}
      </div>

      {events.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-md border border-dashed border-border bg-muted/30 py-8 text-center">
          <CalendarDays
            className="size-6 text-muted-foreground"
            aria-hidden
          />
          <p className="text-sm font-medium text-foreground">
            Sin eventos planificados todavía.
          </p>
          <p className="text-xs text-muted-foreground">
            Añade una carrera objetivo o test para enfocar el plan.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[60px]">Prio.</TableHead>
                <TableHead>Evento</TableHead>
                <TableHead className="w-[120px]">Fecha</TableHead>
                <TableHead className="w-[110px]">Deporte</TableHead>
                <TableHead className="w-[150px]">Distancia</TableHead>
                <TableHead className="w-[110px] text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {future.map((e) => (
                <EventRowView
                  key={e.id}
                  event={e}
                  isDeleting={deletingId === e.id && isPending}
                  onEdit={() => setOpenForm({ mode: "edit", event: e })}
                  onDelete={() => handleDelete(e)}
                  soloLectura={soloLectura}
                />
              ))}
              {past.length > 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={6}
                    className="py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Pasados
                  </TableCell>
                </TableRow>
              )}
              {past.map((e) => (
                <EventRowView
                  key={e.id}
                  event={e}
                  isDeleting={deletingId === e.id && isPending}
                  onEdit={() => setOpenForm({ mode: "edit", event: e })}
                  onDelete={() => handleDelete(e)}
                  soloLectura={soloLectura}
                  faded
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <GoalEventDialog
        athleteId={athleteId}
        otrosAtletas={acciones ? [] : otrosAtletas}
        acciones={acciones}
        aviso={avisoDelDialogo}
        state={openForm}
        onClose={() => setOpenForm(null)}
      />
    </>
  );
}

interface EventRowViewProps {
  event: GoalEventLike;
  isDeleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
  faded?: boolean;
  soloLectura?: boolean;
}

function EventRowView({
  event,
  isDeleting,
  onEdit,
  onDelete,
  faded,
  soloLectura = false,
}: EventRowViewProps) {
  return (
    <TableRow className={cn(faded && "opacity-60")}>
      <TableCell>
        <Badge
          variant="outline"
          className={cn("font-mono", PRIORITY_CLASS[event.priority])}
        >
          {event.priority}
        </Badge>
      </TableCell>
      <TableCell>
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground">
            {event.name}
          </span>
          {event.notes ? (
            <span className="text-xs text-muted-foreground line-clamp-1">
              {event.notes}
            </span>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="font-mono text-xs tabular-nums text-foreground">
        {formatDate(event.event_date)}
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">
        {event.sport ? SPORT_LABEL[event.sport] : "—"}
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">
        {event.distance ? DISTANCE_LABEL[event.distance] : "—"}
      </TableCell>
      <TableCell className="text-right">
        {soloLectura ? null : (
        <div className="flex justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onEdit}
            disabled={isDeleting}
          >
            <Pencil aria-hidden="true" className="size-3.5" />
            <span className="sr-only">Editar</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDelete}
            disabled={isDeleting}
            className="text-destructive hover:text-destructive"
          >
            {isDeleting ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Trash2 className="size-3.5" aria-hidden />
            )}
            <span className="sr-only">Eliminar</span>
          </Button>
        </div>
        )}
      </TableCell>
    </TableRow>
  );
}

interface GoalEventDialogProps {
  athleteId: string;
  otrosAtletas?: Array<{ id: string; nombre: string; esPrueba: boolean }>;
  acciones?: AccionesDeCarreras;
  aviso?: string;
  state:
    | { mode: "create" }
    | { mode: "edit"; event: GoalEventLike }
    | null;
  onClose: () => void;
}

function GoalEventDialog({ athleteId, otrosAtletas = [], acciones, aviso, state, onClose }: GoalEventDialogProps) {
  const [isPending, startTransition] = React.useTransition();
  /** «Añadir también a…»: la misma carrera para otros atletas (solo al crear). */
  const [tambienPara, setTambienPara] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  // Reset error each time we (re)open the dialog.
  React.useEffect(() => {
    if (state) setError(null);
  }, [state]);

  const open = state !== null;
  const initial = state?.mode === "edit" ? state.event : null;
  const mode = state?.mode ?? "create";

  // Priority is controlled so we can render an attractive chip selector.
  const [priority, setPriority] = React.useState<GoalPriority>("A");
  // Sport is controlled because shadcn <Select> doesn't post to FormData by
  // itself — we mirror its value through a hidden input.
  const [sport, setSport] = React.useState<string>("");
  // Distance is controlled for the same reason as sport.
  const [distance, setDistance] = React.useState<string>("");
  // Fase 1 copiloto de individualizacion — ancla PMC del evento.
  const [targetCtl, setTargetCtl] = React.useState<string>("");
  const [tsbTargetRaceDay, setTsbTargetRaceDay] = React.useState<string>("20");

  React.useEffect(() => {
    if (state?.mode === "edit") {
      setPriority(state.event.priority);
      setSport(state.event.sport ?? "");
      setDistance(state.event.distance ?? "");
      setTargetCtl(
        state.event.target_ctl != null ? String(state.event.target_ctl) : "",
      );
      setTsbTargetRaceDay(String(state.event.tsb_target_race_day ?? 20));
    } else if (state?.mode === "create") {
      setPriority("A");
      setSport("");
      setDistance("");
      setTargetCtl("");
      setTsbTargetRaceDay("20");
    }
  }, [state]);

  // When sport changes, reset distance if the current distance is not valid for the new sport.
  React.useEffect(() => {
    if (!distance) return;
    const opts = getDistanceOptions(sport as GoalSport | "");
    const stillValid = opts.some((o) => o.value === distance);
    if (!stillValid) setDistance("");
  }, [sport]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      // Con otros atletas marcados, una sola alta para todos y un informe.
      if (!initial && tambienPara.length > 0) {
        const r = await createCoachGoalEventForAthletes([athleteId, ...tambienPara], formData);
        if (!r.ok) {
          setError(r.error);
          toast.error(r.error);
          return;
        }
        const nombre = (id: string) =>
          id === athleteId ? "este atleta" : (otrosAtletas.find((a) => a.id === id)?.nombre ?? "Atleta");
        const creadas = r.data.filter((x) => x.estado === "creada").length;
        const yaLaTenian = r.data.filter((x) => x.estado === "ya_la_tenia").map((x) => nombre(x.athleteId));
        const fallos = r.data.filter((x) => x.estado === "error").map((x) => nombre(x.athleteId));
        const msg =
          `Carrera dada de alta para ${creadas} atleta${creadas === 1 ? "" : "s"}.` +
          (yaLaTenian.length > 0 ? ` Ya la tenía${yaLaTenian.length === 1 ? "" : "n"}: ${yaLaTenian.join(", ")}.` : "") +
          (fallos.length > 0 ? ` No se pudo para: ${fallos.join(", ")}.` : "");
        if (fallos.length > 0) toast.warning(msg);
        else toast.success(msg);
        setTambienPara([]);
        onClose();
        return;
      }
      const result = acciones
        ? initial
          ? await acciones.actualizar(initial.id, formData)
          : await acciones.crear(formData)
        : initial
          ? await updateCoachGoalEvent(initial.id, athleteId, formData)
          : await createCoachGoalEvent(athleteId, formData);

      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(initial ? "Evento actualizado" : "Evento creado");
      onClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === "edit" ? "Editar evento" : "Nuevo evento"}
          </DialogTitle>
          <DialogDescription>
            Define la carrera objetivo (prioridad A) o un test/preparación
            (B/C). {aviso ?? "El atleta lo verá en su app."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="goal-event-name">Nombre</Label>
            <Input
              id="goal-event-name"
              name="name"
              type="text"
              required
              maxLength={200}
              defaultValue={initial?.name ?? ""}
              placeholder="Ej. Maratón de Sevilla"
              disabled={isPending}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="goal-event-date">Fecha</Label>
              <Input
                id="goal-event-date"
                name="event_date"
                type="date"
                required
                defaultValue={initial?.event_date ?? ""}
                disabled={isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="goal-event-sport">Deporte</Label>
              <input type="hidden" name="sport" value={sport} />
              <Select
                value={sport === "" ? SPORT_CLEAR : sport}
                onValueChange={(v: string | null) =>
                  setSport(!v || v === SPORT_CLEAR ? "" : v)
                }
                disabled={isPending}
              >
                <SelectTrigger id="goal-event-sport" className="w-full">
                  {/* Sin children explícitos, <SelectValue> pinta el `value`
                      CRUDO (la sentinela "__none__") en el estado cerrado.
                      Mismo gotcha que en athlete-levels-editor.tsx. */}
                  <SelectValue placeholder="Sin especificar">
                    {sport ? (
                      (SPORT_LABEL[sport as GoalSport] ?? sport)
                    ) : (
                      <span className="text-muted-foreground">Sin especificar</span>
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SPORT_CLEAR}>
                    <span className="text-muted-foreground">
                      Sin especificar
                    </span>
                  </SelectItem>
                  {SPORT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="goal-event-distance">Distancia</Label>
            <input type="hidden" name="distance" value={distance} />
            <Select
              value={distance === "" ? DISTANCE_CLEAR : distance}
              onValueChange={(v: string | null) =>
                setDistance(!v || v === DISTANCE_CLEAR ? "" : v)
              }
              disabled={isPending}
            >
              <SelectTrigger id="goal-event-distance" className="w-full">
                <SelectValue placeholder="Sin especificar">
                  {distance ? (
                    (DISTANCE_LABEL[distance as GoalDistance] ?? distance)
                  ) : (
                    <span className="text-muted-foreground">Sin especificar</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DISTANCE_CLEAR}>
                  <span className="text-muted-foreground">Sin especificar</span>
                </SelectItem>
                {getDistanceOptions(sport as GoalSport | "").map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Prioridad</Label>
            <input type="hidden" name="priority" value={priority} />
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label="Prioridad"
            >
              {PRIORITIES.map((p) => {
                const selected = priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={isPending}
                    onClick={() => setPriority(p)}
                    className={cn(
                      "inline-flex h-9 min-w-12 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? PRIORITY_CLASS[p] + " font-semibold"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                      isPending && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <span className="font-mono">{p}</span>
                    <span className="text-xs opacity-80">
                      {p === "A" ? "Objetivo" : p === "B" ? "Importante" : "Test"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="goal-event-target-ctl">CTL objetivo</Label>
              <Input
                id="goal-event-target-ctl"
                name="target_ctl"
                type="number"
                inputMode="decimal"
                min={0}
                max={300}
                step={0.1}
                placeholder="p.ej. 85"
                value={targetCtl}
                onChange={(e) => setTargetCtl(e.target.value)}
                disabled={isPending}
              />
              <p className="text-[11px] text-muted-foreground">
                CTL (forma acumulada) esperado en la fecha del evento.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="goal-event-tsb-target">TSB objetivo (día A)</Label>
              <Input
                id="goal-event-tsb-target"
                name="tsb_target_race_day"
                type="number"
                inputMode="decimal"
                min={-100}
                max={100}
                step={1}
                placeholder="20"
                value={tsbTargetRaceDay}
                onChange={(e) => setTsbTargetRaceDay(e.target.value)}
                disabled={isPending}
              />
              <p className="text-[11px] text-muted-foreground">
                Default +20. Carrera B: 0-10, carrera C: -10-0.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="goal-event-notes">Notas del evento</Label>
            <Textarea
              id="goal-event-notes"
              name="notes"
              rows={3}
              placeholder="Distancia objetivo, tiempo, observaciones…"
              defaultValue={initial?.notes ?? ""}
              disabled={isPending}
            />
          </div>

          {mode === "create" && otrosAtletas.length > 0 ? (
            <fieldset className="flex flex-col gap-1.5" disabled={isPending}>
              <legend className="text-sm font-medium">Añadir también a</legend>
              <div className="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-md border border-border/60 px-2.5 py-2">
                {otrosAtletas.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={tambienPara.includes(a.id)}
                      onChange={(e) =>
                        setTambienPara((prev) =>
                          e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id),
                        )
                      }
                    />
                    {a.nombre}
                    {a.esPrueba ? <span className="text-xs text-muted-foreground">(prueba)</span> : null}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Guardando…
                </>
              ) : initial ? (
                "Guardar cambios"
              ) : (
                "Crear evento"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
