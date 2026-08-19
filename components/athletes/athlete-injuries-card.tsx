"use client";

import * as React from "react";
import {
  CircleCheck,
  HeartPulse,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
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
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  BODY_ZONES,
  BODY_ZONE_LABEL,
  COACH_RESTRICTION_ALIASES,
  DISCIPLINE_LABEL,
  EVITAR_MAX_LEN,
  INJURY_SEVERITIES,
  INJURY_SEVERITY_LABEL,
  INJURY_SIDES,
  INJURY_SIDE_LABEL,
  INJURY_STATUSES,
  INJURY_STATUS_LABEL,
  RESTRICTION_DISCIPLINES,
  isHardRestriction,
  isValidRestrictionCode,
  restrictionLabel,
  type AthleteInjuryRow,
  type BodyZone,
  type InjurySeverity,
  type InjurySide,
  type InjuryStatus,
  type RestrictionDiscipline,
} from "@/lib/athletes/injuries";
import {
  createAthleteInjury,
  deleteAthleteInjury,
  resolveAthleteInjury,
  updateAthleteInjury,
} from "@/app/(app)/athletes/[id]/injuries-actions";

/**
 * Card «Lesiones y restricciones» de la ficha del atleta (F0 de
 * `docs/specs/ficha-deportiva-adaptador/spec.md`).
 *
 * El coach captura lo que hoy lleva en la cabeza: qué le pasa al atleta, en
 * qué estado está y —lo que hace que esto NO sea decorativo— QUÉ PROHÍBE, con
 * un vocabulario que el motor entiende. El coach elige etiquetas en su idioma
 * ("Sin series de carrera"); los códigos nunca se le enseñan.
 *
 * FAIL-SOFT: con `available = false` (migración sin aplicar) la card se pinta
 * como pista informativa en vez de romper la página del atleta.
 */

interface AthleteInjuriesCardProps {
  athleteId: string;
  injuries: AthleteInjuryRow[];
  /** `false` = la tabla `athlete_injuries` todavía no existe en esta BD. */
  available: boolean;
  /**
   * `true` = la lectura FALLÓ de verdad (timeout, conexión, RLS). Distinto de
   * `available: false`, que es «aún no desplegado» y es fail-soft deliberado.
   * Con esto la tarjeta NO puede anunciar «Sin lesiones activas» sobre una
   * lista que en realidad no se pudo leer.
   */
  readError?: boolean;
}

const STATUS_CLASS: Record<InjuryStatus, string> = {
  activa: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  recuperandose: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  historica: "border-border bg-muted text-muted-foreground",
};

const MONTHS_SHORT = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS_SHORT[Number(m[2]) - 1]} ${m[1]}`;
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function AthleteInjuriesCard({
  athleteId,
  injuries,
  available,
  readError = false,
}: AthleteInjuriesCardProps) {
  const [openForm, setOpenForm] = React.useState<
    { mode: "create" } | { mode: "edit"; injury: AthleteInjuryRow } | null
  >(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();

  if (!available) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border bg-muted/30 py-8 text-center">
        <HeartPulse className="size-6 text-muted-foreground" aria-hidden />
        <p className="text-sm font-medium text-foreground">
          Las lesiones todavía no están disponibles.
        </p>
        <p className="max-w-md text-xs text-muted-foreground">
          Falta aplicar la migración de la ficha deportiva en esta base de datos. El
          resto de la ficha funciona con normalidad.
        </p>
      </div>
    );
  }

  // ANTES que cualquier resumen: si la lectura falló, callar el número. Decir
  // «Sin lesiones activas» aquí sería afirmar que el atleta está sano cuando
  // lo único cierto es que no se pudo leer su ficha.
  if (readError) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-2 rounded-md border border-dashed border-amber-500/40 bg-amber-500/5 py-8 text-center"
      >
        <TriangleAlert className="size-6 text-amber-600 dark:text-amber-400" aria-hidden />
        <p className="text-sm font-medium text-foreground">
          No se pudieron leer las lesiones de este atleta.
        </p>
        <p className="max-w-md text-xs text-muted-foreground">
          Esto <strong>no</strong> significa que no tenga ninguna — la consulta falló.
          Vuelve a cargar la página; si sigue igual, revísalo antes de planificarle.
        </p>
      </div>
    );
  }

  const vigentes = injuries.filter((i) => i.status !== "historica");
  const historicas = injuries.filter((i) => i.status === "historica");
  const activas = injuries.filter((i) => i.status === "activa").length;

  function handleResolve(injury: AthleteInjuryRow) {
    setBusyId(injury.id);
    startTransition(async () => {
      const r = await resolveAthleteInjury(injury.id, athleteId, todayIso());
      setBusyId(null);
      if (!r.ok) toast.error(r.error);
      else toast.success("Lesión cerrada. Pasa al historial.");
    });
  }

  function handleDelete(injury: AthleteInjuryRow) {
    const nombre = injury.title || BODY_ZONE_LABEL[injury.body_zone];
    if (!window.confirm(`¿Borrar la lesión "${nombre}"? No se puede deshacer.`)) return;
    setBusyId(injury.id);
    startTransition(async () => {
      const r = await deleteAthleteInjury(injury.id, athleteId);
      setBusyId(null);
      if (!r.ok) toast.error(r.error);
      else toast.success("Lesión borrada");
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {activas > 0 ? (
            <TriangleAlert className="size-4 text-red-500" aria-hidden />
          ) : (
            <HeartPulse className="size-4 text-muted-foreground" aria-hidden />
          )}
          <span className="text-sm font-medium text-foreground">
            {activas > 0
              ? `${activas} lesión${activas === 1 ? "" : "es"} activa${activas === 1 ? "" : "s"}`
              : "Sin lesiones activas"}
            {historicas.length > 0 ? (
              <span className="text-muted-foreground">
                {" "}
                · {historicas.length} en el historial
              </span>
            ) : null}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={() => setOpenForm({ mode: "create" })}>
          <Plus aria-hidden="true" />
          Añadir lesión
        </Button>
      </div>

      {injuries.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-md border border-dashed border-border bg-muted/30 py-8 text-center">
          <HeartPulse className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium text-foreground">Sin lesiones registradas.</p>
          <p className="max-w-md text-xs text-muted-foreground">
            Anota aquí lo que hoy llevas en la cabeza: qué le duele, desde cuándo y qué
            no puede hacer. Lo que declares como restricción viaja al plan.
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-2">
          {vigentes.map((i) => (
            <InjuryRow
              key={i.id}
              injury={i}
              busy={busyId === i.id}
              onEdit={() => setOpenForm({ mode: "edit", injury: i })}
              onResolve={() => handleResolve(i)}
              onDelete={() => handleDelete(i)}
            />
          ))}
          {historicas.length > 0 ? (
            <>
              <p className="mt-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Historial
              </p>
              {historicas.map((i) => (
                <InjuryRow
                  key={i.id}
                  injury={i}
                  busy={busyId === i.id}
                  onEdit={() => setOpenForm({ mode: "edit", injury: i })}
                  onDelete={() => handleDelete(i)}
                  faded
                />
              ))}
            </>
          ) : null}
        </div>
      )}

      <InjuryDialog
        athleteId={athleteId}
        state={openForm}
        onClose={() => setOpenForm(null)}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Fila                                                                        */
/* -------------------------------------------------------------------------- */

interface InjuryRowProps {
  injury: AthleteInjuryRow;
  busy: boolean;
  onEdit: () => void;
  onResolve?: () => void;
  onDelete: () => void;
  faded?: boolean;
}

function InjuryRow({ injury, busy, onEdit, onResolve, onDelete, faded }: InjuryRowProps) {
  const zona = BODY_ZONE_LABEL[injury.body_zone] ?? injury.body_zone;
  const lado = injury.side ? ` · ${INJURY_SIDE_LABEL[injury.side]}` : "";
  const restrictions = injury.restrictions ?? [];

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-md border border-border bg-card p-3",
        faded && "opacity-70",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={STATUS_CLASS[injury.status]}>
              {INJURY_STATUS_LABEL[injury.status]}
            </Badge>
            <span className="text-sm font-medium text-foreground">
              {zona}
              {lado}
            </span>
            {injury.severity ? (
              <span className="text-xs text-muted-foreground">
                ({INJURY_SEVERITY_LABEL[injury.severity].toLowerCase()})
              </span>
            ) : null}
          </div>
          {injury.title ? (
            <span className="text-xs text-foreground">{injury.title}</span>
          ) : null}
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {injury.started_on ? `desde ${formatDate(injury.started_on)}` : "sin fecha de inicio"}
            {injury.resolved_on ? ` · alta ${formatDate(injury.resolved_on)}` : ""}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onResolve ? (
            <Button type="button" variant="ghost" size="sm" onClick={onResolve} disabled={busy}>
              <CircleCheck className="size-3.5" aria-hidden />
              Resolver
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="sm" onClick={onEdit} disabled={busy}>
            <Pencil className="size-3.5" aria-hidden />
            <span className="sr-only">Editar</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDelete}
            disabled={busy}
            className="text-destructive hover:text-destructive"
          >
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Trash2 className="size-3.5" aria-hidden />
            )}
            <span className="sr-only">Borrar</span>
          </Button>
        </div>
      </div>

      {restrictions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {restrictions.map((code) => (
            <Badge
              key={code}
              variant="outline"
              className={cn(
                "font-normal",
                injury.status === "activa" && isHardRestriction(code)
                  ? "border-red-500/30 bg-red-500/5 text-red-600 dark:text-red-400"
                  : "border-border bg-muted/50 text-muted-foreground",
              )}
              title={
                isHardRestriction(code)
                  ? "Restricción dura: el motor podrá imponerla."
                  : "Solo aviso: el catálogo todavía no tiene el dato para imponerla."
              }
            >
              {restrictionLabel(code)}
            </Badge>
          ))}
        </div>
      ) : (
        <span className="text-[11px] text-muted-foreground">
          Sin restricciones: esta lesión no cambia el plan.
        </span>
      )}

      {injury.notes ? (
        <p className="whitespace-pre-wrap text-xs text-muted-foreground">{injury.notes}</p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Diálogo de alta / edición                                                   */
/* -------------------------------------------------------------------------- */

const CUSTOM_KINDS = [
  { value: "tope_zona", label: "Nada por encima de la zona…" },
  { value: "tope_duracion", label: "Sesiones de como mucho… (min)" },
  { value: "tope_bloque", label: "Bloques continuos de como mucho… (min)" },
] as const;

const ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

interface InjuryDialogProps {
  athleteId: string;
  state: { mode: "create" } | { mode: "edit"; injury: AthleteInjuryRow } | null;
  onClose: () => void;
}

function InjuryDialog({ athleteId, state, onClose }: InjuryDialogProps) {
  const editing = state?.mode === "edit" ? state.injury : null;
  return (
    <Dialog open={state !== null} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar lesión" : "Nueva lesión"}</DialogTitle>
          <DialogDescription>
            Lo que marques como restricción viaja al plan: sin disciplina, tope de zona
            y sin gimnasio ya los impone el motor (no verás esas sesiones, o las verás
            en otra zona, marcadas para tu validación); tope de duración, tope de bloque,
            cuestas y rodillo todavía solo avisan. El atleta ve sus lesiones en su app
            (no estas notas de restricción).
          </DialogDescription>
        </DialogHeader>
        {/*
          El formulario se REMONTA con `key` en vez de sincronizar su estado con
          un efecto: es el remedio que recomienda React para "estado derivado de
          props" (you-might-not-need-an-effect) y evita la cascada de renders
          que un `setState` dentro de `useEffect` provoca.
        */}
        {state ? (
          <InjuryForm
            key={editing ? editing.id : "create"}
            athleteId={athleteId}
            injury={editing}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface InjuryFormProps {
  athleteId: string;
  injury: AthleteInjuryRow | null;
  onClose: () => void;
}

function InjuryForm({ athleteId, injury: editing, onClose }: InjuryFormProps) {
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  const [bodyZone, setBodyZone] = React.useState<BodyZone>(editing?.body_zone ?? "rodilla");
  const [side, setSide] = React.useState<InjurySide | "">(editing?.side ?? "");
  const [status, setStatus] = React.useState<InjuryStatus>(editing?.status ?? "activa");
  const [severity, setSeverity] = React.useState<InjurySeverity | "">(editing?.severity ?? "");
  const [title, setTitle] = React.useState(editing?.title ?? "");
  const [notes, setNotes] = React.useState(editing?.notes ?? "");
  const [startedOn, setStartedOn] = React.useState(editing?.started_on ?? (editing ? "" : todayIso()));
  const [resolvedOn, setResolvedOn] = React.useState(editing?.resolved_on ?? "");
  const [codes, setCodes] = React.useState<string[]>([...(editing?.restrictions ?? [])]);

  // Constructor de restricción a medida (lo que ningún alias cubre).
  const [customDisc, setCustomDisc] = React.useState<RestrictionDiscipline>("carrera");
  const [customKind, setCustomKind] = React.useState<(typeof CUSTOM_KINDS)[number]["value"]>("tope_duracion");
  const [customValue, setCustomValue] = React.useState("");
  const [avoidText, setAvoidText] = React.useState("");

  function toggleAlias(aliasCodes: string[]) {
    const allOn = aliasCodes.every((c) => codes.includes(c));
    setCodes((curr) =>
      allOn
        ? curr.filter((c) => !aliasCodes.includes(c))
        : [...new Set([...curr, ...aliasCodes])],
    );
  }

  function addCustom() {
    setError(null);
    if (customKind === "tope_zona") {
      if (!customValue) return setError("Elige la zona del tope.");
      addCode(`tope_zona:${customDisc}:${customValue}`);
      return;
    }
    const n = Number(customValue);
    if (!Number.isInteger(n) || n < 1 || n > 9999) {
      return setError("Escribe los minutos del tope (un entero entre 1 y 9999).");
    }
    addCode(`${customKind}:${customDisc}:${n}`);
  }

  function addAvoid() {
    setError(null);
    const text = avoidText.trim();
    if (text.length === 0) return;
    if (text.length > EVITAR_MAX_LEN) {
      return setError(`El texto de "evitar" no puede pasar de ${EVITAR_MAX_LEN} caracteres.`);
    }
    addCode(`evitar:${text}`);
    setAvoidText("");
  }

  function addCode(code: string) {
    if (!isValidRestrictionCode(code)) {
      setError("Esa restricción no es válida.");
      return;
    }
    setCodes((curr) => (curr.includes(code) ? curr : [...curr, code]));
    setCustomValue("");
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const payload = {
      athleteId,
      body_zone: bodyZone,
      side: side === "" ? null : side,
      status,
      severity: severity === "" ? null : severity,
      title: title.trim() === "" ? null : title.trim(),
      notes: notes.trim() === "" ? null : notes.trim(),
      restrictions: codes,
      started_on: startedOn === "" ? null : startedOn,
      resolved_on: resolvedOn === "" ? null : resolvedOn,
    };

    startTransition(async () => {
      const r = editing
        ? await updateAthleteInjury(editing.id, payload)
        : await createAthleteInjury(payload);
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success(editing ? "Lesión actualizada" : "Lesión registrada");
      onClose();
    });
  }

  // Códigos que no vienen de ningún alias del catálogo: se listan aparte para
  // que el coach pueda quitarlos uno a uno.
  const aliasCodes = new Set(COACH_RESTRICTION_ALIASES.flatMap((a) => a.codes));
  const extraCodes = codes.filter((c) => !aliasCodes.has(c));

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="injury-zone">Zona</Label>
            <Select
              value={bodyZone}
              onValueChange={(v: string | null) => v && setBodyZone(v as BodyZone)}
              disabled={isPending}
            >
              <SelectTrigger id="injury-zone" className="w-full">
                <SelectValue>{BODY_ZONE_LABEL[bodyZone]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {BODY_ZONES.map((z) => (
                  <SelectItem key={z} value={z}>
                    {BODY_ZONE_LABEL[z]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="injury-side">Lado</Label>
            <Select
              value={side === "" ? "__none__" : side}
              onValueChange={(v: string | null) =>
                setSide(!v || v === "__none__" ? "" : (v as InjurySide))
              }
              disabled={isPending}
            >
              <SelectTrigger id="injury-side" className="w-full">
                <SelectValue placeholder="No aplica">
                  {side ? (
                    INJURY_SIDE_LABEL[side]
                  ) : (
                    <span className="text-muted-foreground">No aplica</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">
                  <span className="text-muted-foreground">No aplica</span>
                </SelectItem>
                {INJURY_SIDES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {INJURY_SIDE_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="injury-severity">Gravedad</Label>
            <Select
              value={severity === "" ? "__none__" : severity}
              onValueChange={(v: string | null) =>
                setSeverity(!v || v === "__none__" ? "" : (v as InjurySeverity))
              }
              disabled={isPending}
            >
              <SelectTrigger id="injury-severity" className="w-full">
                <SelectValue placeholder="Sin especificar">
                  {severity ? (
                    INJURY_SEVERITY_LABEL[severity]
                  ) : (
                    <span className="text-muted-foreground">Sin especificar</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">
                  <span className="text-muted-foreground">Sin especificar</span>
                </SelectItem>
                {INJURY_SEVERITIES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {INJURY_SEVERITY_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Estado</Label>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Estado de la lesión">
            {INJURY_STATUSES.map((s) => {
              const selected = status === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isPending}
                  onClick={() => {
                    setStatus(s);
                    if (s === "historica" && !resolvedOn) setResolvedOn(todayIso());
                    if (s !== "historica") setResolvedOn("");
                  }}
                  className={cn(
                    "inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? `${STATUS_CLASS[s]} font-semibold`
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                    isPending && "cursor-not-allowed opacity-50",
                  )}
                >
                  {INJURY_STATUS_LABEL[s]}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {status === "activa"
              ? "Activa: sus restricciones están en vigor."
              : status === "recuperandose"
                ? "Recuperándose: el motor recuerda las restricciones, pero no las impone (estás reintroduciendo carga)."
                : "Histórica: sin efecto en el plan; queda como memoria del atleta."}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-title">Diagnóstico o nombre</Label>
          <Input
            id="injury-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="Ej. Tendinopatía rotuliana"
            disabled={isPending}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="injury-started">Desde</Label>
            <Input
              id="injury-started"
              type="date"
              value={startedOn}
              onChange={(e) => setStartedOn(e.target.value)}
              disabled={isPending}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="injury-resolved">Fecha de alta</Label>
            <Input
              id="injury-resolved"
              type="date"
              value={resolvedOn}
              onChange={(e) => setResolvedOn(e.target.value)}
              disabled={isPending || status !== "historica"}
            />
            <p className="text-[11px] text-muted-foreground">
              Solo para lesiones históricas.
            </p>
          </div>
        </div>

        {/* ----------------------- Restricciones ----------------------- */}
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3">
          <Label>Qué NO puede hacer</Label>
          <p className="text-[11px] text-muted-foreground">
            Elige en tu idioma; el motor lo traduce solo. Sin nada marcado, la lesión
            queda registrada pero no cambia el plan.
          </p>

          <div className="flex flex-wrap gap-2">
            {COACH_RESTRICTION_ALIASES.map((alias) => {
              const selected = alias.codes.every((c) => codes.includes(c));
              return (
                <button
                  key={alias.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={isPending}
                  title={alias.hint}
                  onClick={() => toggleAlias(alias.codes)}
                  className={cn(
                    "inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "border-foreground/30 bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                    isPending && "cursor-not-allowed opacity-50",
                  )}
                >
                  {alias.label}
                </button>
              );
            })}
          </div>

          {extraCodes.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {extraCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  disabled={isPending}
                  onClick={() => setCodes((curr) => curr.filter((c) => c !== code))}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-foreground/30 bg-foreground px-2 text-[11px] font-medium text-background"
                  title="Quitar esta restricción"
                >
                  {restrictionLabel(code)}
                  <span aria-hidden>×</span>
                  <span className="sr-only">Quitar</span>
                </button>
              ))}
            </div>
          ) : null}

          {/* Constructor a medida: lo que ningún alias cubre (topes con número). */}
          <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,90px)_auto]">
            <Select
              value={customDisc}
              onValueChange={(v: string | null) => v && setCustomDisc(v as RestrictionDiscipline)}
              disabled={isPending}
            >
              <SelectTrigger className="w-full" aria-label="Disciplina del tope">
                <SelectValue>{DISCIPLINE_LABEL[customDisc]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {RESTRICTION_DISCIPLINES.map((d) => (
                  <SelectItem key={d} value={d}>
                    {DISCIPLINE_LABEL[d]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={customKind}
              onValueChange={(v: string | null) =>
                v && setCustomKind(v as (typeof CUSTOM_KINDS)[number]["value"])
              }
              disabled={isPending}
            >
              <SelectTrigger className="w-full" aria-label="Tipo de tope">
                <SelectValue>
                  {CUSTOM_KINDS.find((k) => k.value === customKind)?.label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CUSTOM_KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {customKind === "tope_zona" ? (
              <Select
                value={customValue || "Z2"}
                onValueChange={(v: string | null) => v && setCustomValue(v)}
                disabled={isPending}
              >
                <SelectTrigger className="w-full" aria-label="Zona del tope">
                  <SelectValue>{customValue || "Z2"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ZONES.map((z) => (
                    <SelectItem key={z} value={z}>
                      {z}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                type="number"
                min={1}
                max={9999}
                value={customValue}
                onChange={(e) => setCustomValue(e.target.value)}
                placeholder="min"
                aria-label="Minutos del tope"
                disabled={isPending}
              />
            )}

            <Button type="button" variant="outline" size="sm" onClick={addCustom} disabled={isPending}>
              <Plus aria-hidden />
              Añadir
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <Input
              value={avoidText}
              onChange={(e) => setAvoidText(e.target.value)}
              maxLength={EVITAR_MAX_LEN}
              placeholder="Evitar… (texto libre: «bajadas técnicas»)"
              aria-label="Evitar (texto libre)"
              disabled={isPending}
            />
            <Button type="button" variant="outline" size="sm" onClick={addAvoid} disabled={isPending}>
              <Plus aria-hidden />
              Añadir aviso
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-notes">Notas de la lesión</Label>
          <Textarea
            id="injury-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
            placeholder="Diagnóstico, fisio, sensaciones, plan de reintroducción…"
            disabled={isPending}
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Guardando…
              </>
            ) : editing ? (
              "Guardar cambios"
            ) : (
              "Registrar lesión"
            )}
          </Button>
    </DialogFooter>
    </form>
  );
}
