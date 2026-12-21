"use client";

import * as React from "react";
import { BloqueDeFecha, Chip, CLASE_DE_PRIORIDAD, CuentaAtras } from "@/components/carreras/piezas-de-carrera";
import {
  CalendarDays,
  ExternalLink,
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
import { distanceLabel, getDistanceOptions } from "@/lib/periodization/distance-options";
import {
  OPCIONES_DEPORTE_EVENTO as SPORT_OPTIONS,
  etiquetaDeporteEvento as sportLabel,
} from "@/lib/periodization/vocabulario-modalidad";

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
> & {
  /** Lo de la carrera compartida (lugar, enlace, con cuántos va). Ausente si no se pudo leer. */
  carrera?: {
    lugar: string | null;
    fecha_fin: string | null;
    enlace: string | null;
    distancia_oficial: string | null;
    por_equipos: boolean;
    participantes: number;
  } | null;
};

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



const SPORT_CLEAR = "__none__";

const DISTANCE_CLEAR = "__none__";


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
  /** La carrera abierta (al tocar su fila): todo lo suyo y sus acciones. */
  const [abierta, setAbierta] = React.useState<GoalEventLike | null>(null);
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
        setAbierta(null);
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
            className="pointer-coarse:min-h-11"
            onClick={() => setOpenForm({ mode: "create" })}
            data-ayuda="carrera-anadir"
          >
            <Plus aria-hidden="true" />
            Añadir evento
          </Button>
        )}
      </div>

      {events.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-2 py-8 text-center">
          <CalendarDays
            className="size-6 text-muted-foreground"
            aria-hidden
          />
          <p className="text-sm font-medium text-foreground">
            Sin eventos planificados todavía.
          </p>
        </div>
      ) : (
        // Cada fila: SOLO el título y su fecha al lado (decisión del entrenador,
        // 14-oct: «quitar el lugar, pon la fecha solamente al lado del título;
        // ya si entramos vemos más cosas»). La fila entera se toca (44 px en
        // iPad) y abre la carrera con todo lo suyo.
        // (21-dic) Con bloque de fecha, prioridad y cuenta atrás, pero sigue
        // sin lugar: lo demás se ve al abrirla.
        <ul className="mt-3 flex flex-col divide-y divide-border overflow-hidden rounded-[16px] bg-card shadow-tarjeta">
          {[...future, ...past].map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => setAbierta(e)}
                aria-haspopup="dialog"
                className={cn(
                  "flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 foco",
                  e.event_date < today && "opacity-55",
                )}
              >
                <BloqueDeFecha fecha={e.event_date} apagado={e.event_date < today} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-sm font-semibold text-foreground">{e.name}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "inline-flex h-5 items-center rounded-full px-2 font-mono text-[11px] font-semibold",
                        CLASE_DE_PRIORIDAD[e.priority],
                      )}
                    >
                      {e.priority}
                    </span>
                    {e.sport ? <Chip tono="marca">{sportLabel(e.sport)}</Chip> : null}
                  </span>
                </span>
                <CuentaAtras fecha={e.event_date} hoy={today} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <DetalleDeCarrera
        event={abierta}
        soloLectura={soloLectura}
        isDeleting={abierta != null && deletingId === abierta.id && isPending}
        onClose={() => setAbierta(null)}
        onEdit={(e) => {
          setAbierta(null);
          setOpenForm({ mode: "edit", event: e });
        }}
        onDelete={handleDelete}
      />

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

/** La carrera abierta: prioridad, deporte y distancia, lo de la carrera compartida (lugar, fin, formato, web), notas y acciones. */
function DetalleDeCarrera({
  event,
  soloLectura,
  isDeleting,
  onClose,
  onEdit,
  onDelete,
}: {
  event: GoalEventLike | null;
  soloLectura: boolean;
  isDeleting: boolean;
  onClose: () => void;
  onEdit: (e: GoalEventLike) => void;
  onDelete: (e: GoalEventLike) => void;
}) {
  const c = event?.carrera ?? null;
  const filas: Array<[string, React.ReactNode]> = event
    ? [
        ["Prioridad", <Badge key="p" variant="outline" className={cn("font-mono", PRIORITY_CLASS[event.priority])}>{event.priority}</Badge>],
        ["Fecha", `${formatDate(event.event_date)}${c?.fecha_fin ? ` – ${formatDate(c.fecha_fin)}` : ""}`],
        ...(c?.lugar ? ([["Lugar", c.lugar]] as Array<[string, React.ReactNode]>) : []),
        ["Deporte", event.sport ? sportLabel(event.sport) : "—"],
        [
          "Distancia",
          c?.distancia_oficial
            ? `${c.distancia_oficial}${event.distance ? ` (${distanceLabel(event.distance)})` : ""}`
            : event.distance
              ? distanceLabel(event.distance)
              : "—",
        ],
        ...(c?.por_equipos ? ([["Formato", "Por equipos / relevos"]] as Array<[string, React.ReactNode]>) : []),
        ...(c && c.participantes > 1 ? ([["Compartida", `la comparten ${c.participantes} (quién va, en Carreras)`]] as Array<[string, React.ReactNode]>) : []),
      ]
    : [];
  return (
    <Dialog open={event != null} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{event?.name}</DialogTitle>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {filas.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-foreground">{v}</dd>
            </React.Fragment>
          ))}
        </dl>
        {c?.enlace ? (
          <a
            href={c.enlace}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm underline underline-offset-2 hover:text-foreground"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            Página de la carrera
          </a>
        ) : null}
        {event?.notes ? (
          <p className="whitespace-pre-wrap rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{event.notes}</p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="pointer-coarse:min-h-11">
            Cerrar
          </Button>
          {soloLectura || !event ? null : (
            <>
              <Button
                variant="ghost"
                onClick={() => onDelete(event)}
                disabled={isDeleting}
                className="text-destructive hover:text-destructive pointer-coarse:min-h-11"
              >
                {isDeleting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                Eliminar
              </Button>
              <Button onClick={() => onEdit(event)} disabled={isDeleting} className="pointer-coarse:min-h-11">
                <Pencil className="size-4" aria-hidden="true" />
                Editar
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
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

  const open = state !== null;
  const initial = state?.mode === "edit" ? state.event : null;
  const mode = state?.mode ?? "create";

  // Los campos controlados nacen (y se reinician cada vez que cambia `state`)
  // desde el evento que se edita, o desde los valores de «crear».
  const valoresDe = (s: GoalEventDialogProps["state"]) =>
    s?.mode === "edit"
      ? {
          priority: s.event.priority as GoalPriority,
          sport: s.event.sport ?? "",
          distance: s.event.distance ?? "",
          targetCtl: s.event.target_ctl != null ? String(s.event.target_ctl) : "",
          tsb: String(s.event.tsb_target_race_day ?? 20),
        }
      : { priority: "A" as GoalPriority, sport: "", distance: "", targetCtl: "", tsb: "20" };
  const inicial = valoresDe(state);

  // Priority is controlled so we can render an attractive chip selector.
  const [priority, setPriority] = React.useState<GoalPriority>(inicial.priority);
  // Sport is controlled because shadcn <Select> doesn't post to FormData by
  // itself — we mirror its value through a hidden input.
  const [sport, setSport] = React.useState<string>(inicial.sport);
  // Distance is controlled for the same reason as sport.
  const [distance, setDistance] = React.useState<string>(inicial.distance);
  // Fase 1 copiloto de individualizacion — ancla PMC del evento.
  const [targetCtl, setTargetCtl] = React.useState<string>(inicial.targetCtl);
  const [tsbTargetRaceDay, setTsbTargetRaceDay] = React.useState<string>(inicial.tsb);

  // Cada vez que se (re)abre el diálogo con otro `state`: se limpia el error y
  // se reinician los campos. Ajuste de estado durante el render (patrón de
  // React para «estado que depende de una prop»), sin efecto ni parpadeo.
  const [stateVisto, setStateVisto] = React.useState(state);
  if (state !== stateVisto) {
    setStateVisto(state);
    if (state) setError(null);
    if (state) {
      setPriority(inicial.priority);
      setSport(inicial.sport);
      setDistance(inicial.distance);
      setTargetCtl(inicial.targetCtl);
      setTsbTargetRaceDay(inicial.tsb);
    }
  }

  // Al cambiar el deporte, la distancia se vacía si ya no es válida para él.
  function cambiarDeporte(nuevo: string) {
    setSport(nuevo);
    if (distance) {
      const opts = getDistanceOptions(nuevo as GoalSport | "");
      if (!opts.some((o) => o.value === distance)) setDistance("");
    }
  }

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
          {aviso ? <DialogDescription>{aviso}</DialogDescription> : null}
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="goal-event-name">Nombre</Label>
            <Input
              id="goal-event-name"
              data-ayuda="carrera-nombre"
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
                data-ayuda="carrera-fecha"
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
                  cambiarDeporte(!v || v === SPORT_CLEAR ? "" : v)
                }
                disabled={isPending}
              >
                <SelectTrigger id="goal-event-sport" className="w-full">
                  {/* Sin children explícitos, <SelectValue> pinta el `value`
                      CRUDO (la sentinela "__none__") en el estado cerrado.
                      Mismo gotcha que en athlete-levels-editor.tsx. */}
                  <SelectValue placeholder="Sin especificar">
                    {sport ? (
                      sportLabel(sport)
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
                    distanceLabel(distance as GoalDistance)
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
              data-ayuda="carrera-prioridad"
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
                      "inline-flex h-9 min-w-12 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors outline-none pointer-coarse:h-11 foco",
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
                title="Por defecto +20 · B: 0 a 10 · C: −10 a 0"
                value={tsbTargetRaceDay}
                onChange={(e) => setTsbTargetRaceDay(e.target.value)}
                disabled={isPending}
              />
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
                  <label key={a.id} className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm">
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
                    {a.esPrueba && !/\(prueba\)/i.test(a.nombre) ? <span className="text-xs text-muted-foreground">(prueba)</span> : null}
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
            <Button type="submit" className="pointer-coarse:min-h-11" disabled={isPending} data-ayuda="carrera-guardar">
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
