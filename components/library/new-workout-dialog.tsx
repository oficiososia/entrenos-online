"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flame,
  Loader2,
  Plus,
  Snowflake,
  Sparkles,
  Target,
  type LucideIcon,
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
import { cn } from "@/lib/utils";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";

import {
  createWarmupCooldownSession,
  createWorkout,
  lookupBlock,
  type BlockLookupResult,
} from "@/app/(app)/library/actions";

export interface NewWorkoutCatalog {
  disciplines: Array<{ id: number; code: string; name: string }>;
  zonesByDiscipline: Record<
    string,
    Array<{ id: number; code: string; order_index: number }>
  >;
  objectives: Array<{ id: number; code: string; name: string }>;
  levels: Array<{ id: number; n: number }>;
}

/**
 * Plantilla del sistema (warmup|cooldown) tal y como la consume el dialog.
 * Subset minimal de `SystemTemplateRow` para no acoplar el dialog al server.
 */
export interface NewWorkoutTemplate {
  session_id: string;
  name: string;
  segment_kind: "warmup" | "cooldown";
  disc_code: string;
  total_duration_estimate_s: number | null;
  custom_description: string | null;
  duration_seconds: number | null;
}

interface NewWorkoutDialogProps {
  catalog: NewWorkoutCatalog;
  /** Plantillas del sistema cargadas en el servidor (warmup + cooldown). */
  templates: NewWorkoutTemplate[];
}

type WorkoutKind = "main" | "warmup" | "cooldown";

const KIND_META: Record<
  WorkoutKind,
  { label: string; icon: LucideIcon; description: string }
> = {
  main: {
    label: "Principal",
    icon: Target,
    description: "Bloque principal de la sesión (zona, objetivo, nivel).",
  },
  warmup: {
    label: "Calentamiento",
    icon: Flame,
    description: "Calentamiento personalizado, opcionalmente desde plantilla.",
  },
  cooldown: {
    label: "Suave",
    icon: Snowflake,
    description: "Vuelta a la calma personalizada, opcional desde plantilla.",
  },
};

const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
const KNOWN_ZONE_CODES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]);
function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}
function isZoneCode(value: string): value is ZoneCode {
  return KNOWN_ZONE_CODES.has(value as ZoneCode);
}

export function NewWorkoutDialog({
  catalog,
  templates,
}: NewWorkoutDialogProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Nuevo workout
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg sm:max-w-2xl">
          <NewWorkoutWizard
            catalog={catalog}
            templates={templates}
            onClose={() => setOpen(false)}
            key={open ? "open" : "closed"}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

interface NewWorkoutWizardProps {
  catalog: NewWorkoutCatalog;
  templates: NewWorkoutTemplate[];
  onClose: () => void;
}

function NewWorkoutWizard({
  catalog,
  templates,
  onClose,
}: NewWorkoutWizardProps) {
  const [step, setStep] = React.useState<1 | 2>(1);
  const [kind, setKind] = React.useState<WorkoutKind>("main");
  const [disciplineId, setDisciplineId] = React.useState<number | null>(null);

  const disciplineCode = React.useMemo(
    () => catalog.disciplines.find((d) => d.id === disciplineId)?.code ?? null,
    [catalog.disciplines, disciplineId],
  );

  function handleNext() {
    if (disciplineId == null) {
      toast.error("Selecciona una disciplina.");
      return;
    }
    setStep(2);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {step === 1 ? "¿Qué quieres crear?" : "Detalles"}
        </DialogTitle>
        <DialogDescription>
          {step === 1
            ? "Elige el tipo de contenido y la disciplina."
            : kind === "main"
              ? "Crea una variación dentro de un bloque principal."
              : kind === "warmup"
                ? "Configura un calentamiento personalizado (puedes partir de una plantilla)."
                : "Configura una vuelta a la calma personalizada."}
        </DialogDescription>
      </DialogHeader>

      {step === 1 ? (
        <StepOne
          kind={kind}
          disciplineId={disciplineId}
          catalog={catalog}
          onKindChange={setKind}
          onDisciplineChange={setDisciplineId}
        />
      ) : kind === "main" ? (
        <StepTwoMain
          catalog={catalog}
          disciplineId={disciplineId!}
          onClose={onClose}
          onBack={() => setStep(1)}
        />
      ) : (
        <StepTwoWarmupCooldown
          kind={kind}
          disciplineId={disciplineId!}
          disciplineCode={disciplineCode}
          templates={templates.filter(
            (t) =>
              t.segment_kind === kind &&
              (!disciplineCode || t.disc_code === disciplineCode),
          )}
          onClose={onClose}
          onBack={() => setStep(1)}
        />
      )}

      {step === 1 ? (
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleNext}>
            Siguiente
            <ChevronRight aria-hidden="true" />
          </Button>
        </DialogFooter>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 1: Kind + Discipline                                                  */
/* -------------------------------------------------------------------------- */

function StepOne({
  kind,
  disciplineId,
  catalog,
  onKindChange,
  onDisciplineChange,
}: {
  kind: WorkoutKind;
  disciplineId: number | null;
  catalog: NewWorkoutCatalog;
  onKindChange: (k: WorkoutKind) => void;
  onDisciplineChange: (id: number | null) => void;
}) {
  const kinds: WorkoutKind[] = ["main", "warmup", "cooldown"];
  return (
    <div className="flex flex-col gap-5 py-2">
      <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {kinds.map((k) => {
          const meta = KIND_META[k];
          const Icon = meta.icon;
          const active = k === kind;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onKindChange(k)}
              className={cn(
                "flex flex-col items-start gap-2 rounded-lg border p-4 text-left transition-all",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                active
                  ? "border-accent bg-accent/5 ring-2 ring-accent/40"
                  : "border-border hover:bg-muted/30",
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "size-5",
                  active ? "text-accent" : "text-muted-foreground",
                )}
              />
              <span className="text-sm font-semibold text-foreground">
                {meta.label}
              </span>
              <span className="text-xs text-muted-foreground">
                {meta.description}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2">
        <Label className="text-xs uppercase tracking-wider text-muted-foreground">
          Disciplina
        </Label>
        <div role="radiogroup" aria-label="Disciplina" className="flex flex-wrap gap-2">
          {catalog.disciplines.map((d) => {
            const active = disciplineId === d.id;
            const code: string = d.code;
            return (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onDisciplineChange(d.id)}
                className={cn(
                  "rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  active
                    ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                    : "opacity-80 hover:opacity-100",
                )}
              >
                {isDisciplineCode(code) ? (
                  <DisciplineBadge code={code} size="md" />
                ) : (
                  <span className="rounded-full bg-muted px-3 py-1 text-xs">
                    {d.name}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 2 — Main (bloque principal)                                           */
/* -------------------------------------------------------------------------- */

function StepTwoMain({
  catalog,
  disciplineId,
  onClose,
  onBack,
}: {
  catalog: NewWorkoutCatalog;
  disciplineId: number;
  onClose: () => void;
  onBack: () => void;
}) {
  const [zoneId, setZoneId] = React.useState<number | null>(null);
  const [objectiveId, setObjectiveId] = React.useState<number | null>(null);
  const [levelId, setLevelId] = React.useState<number | null>(null);
  const [description, setDescription] = React.useState("");
  const [targetDurationMin, setTargetDurationMin] = React.useState("");
  const [targetVolumeMeters, setTargetVolumeMeters] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [targetsOpen, setTargetsOpen] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);

  const [blockProbe, setBlockProbe] = React.useState<BlockLookupResult | null>(
    null,
  );
  const [probing, setProbing] = React.useState(false);

  const disciplineCode = React.useMemo(
    () => catalog.disciplines.find((d) => d.id === disciplineId)?.code ?? null,
    [catalog.disciplines, disciplineId],
  );
  const zones = React.useMemo(
    () => (disciplineCode ? catalog.zonesByDiscipline[disciplineCode] ?? [] : []),
    [catalog.zonesByDiscipline, disciplineCode],
  );

  React.useEffect(() => {
    if (zoneId == null || objectiveId == null || levelId == null) {
      setBlockProbe(null);
      return;
    }
    let cancelled = false;
    setProbing(true);
    lookupBlock({
      disciplineId,
      zoneId,
      objectiveId,
      levelId,
    })
      .then((res) => {
        if (cancelled) return;
        setBlockProbe(res);
        if (res.ok && res.exists) {
          setTargetDurationMin(
            res.target_duration_seconds != null
              ? String(Math.round(res.target_duration_seconds / 60))
              : "",
          );
          setTargetVolumeMeters(
            res.target_volume_meters != null
              ? String(res.target_volume_meters)
              : "",
          );
          setNotes(res.notes ?? "");
        }
      })
      .finally(() => {
        if (!cancelled) setProbing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [disciplineId, zoneId, objectiveId, levelId]);

  const blockExists = blockProbe?.ok === true && blockProbe.exists === true;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (zoneId == null || objectiveId == null || levelId == null) {
      toast.error("Selecciona zona, objetivo y nivel.");
      return;
    }
    if (description.trim().length === 0) {
      toast.error("La descripción no puede estar vacía.");
      return;
    }
    const fd = new FormData();
    fd.set("disciplineId", String(disciplineId));
    fd.set("zoneId", String(zoneId));
    fd.set("objectiveId", String(objectiveId));
    fd.set("levelId", String(levelId));
    fd.set("description", description);
    if (!blockExists) {
      const durationMinutes = Number.parseInt(targetDurationMin, 10);
      if (Number.isFinite(durationMinutes) && durationMinutes > 0) {
        fd.set(
          "target_duration_seconds",
          String(Math.round(durationMinutes * 60)),
        );
      }
      const volumeMeters = Number.parseInt(targetVolumeMeters, 10);
      if (Number.isFinite(volumeMeters) && volumeMeters > 0) {
        fd.set("target_volume_meters", String(volumeMeters));
      }
      if (notes.trim().length > 0) {
        fd.set("notes", notes);
      }
    }
    setSubmitting(true);
    try {
      const result = await createWorkout(fd);
      if (result.ok) {
        toast.success(
          blockExists
            ? "Variación creada en el bloque existente."
            : "Entrenamiento creado.",
        );
        onClose();
      } else {
        toast.error(result.error);
      }
    } catch (err) {
      console.error("[NewWorkoutForm] submit error:", err);
      toast.error("Error inesperado al crear el entrenamiento.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="newworkout-zone">Zona</Label>
          <Select
            value={zoneId != null ? String(zoneId) : ""}
            onValueChange={(v) =>
              setZoneId(v ? Number.parseInt(String(v), 10) : null)
            }
          >
            <SelectTrigger id="newworkout-zone" className="w-full">
              <SelectValue placeholder="Selecciona…" />
            </SelectTrigger>
            <SelectContent>
              {zones.map((z) => (
                <SelectItem key={z.id} value={String(z.id)}>
                  {isZoneCode(z.code) ? (
                    <ZoneBadge code={z.code} size="sm" />
                  ) : (
                    <span className="font-mono text-xs">{z.code}</span>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="newworkout-objective">Objetivo</Label>
          <Select
            value={objectiveId != null ? String(objectiveId) : ""}
            onValueChange={(v) =>
              setObjectiveId(v ? Number.parseInt(String(v), 10) : null)
            }
          >
            <SelectTrigger id="newworkout-objective" className="w-full">
              <SelectValue placeholder="Selecciona…" />
            </SelectTrigger>
            <SelectContent>
              {catalog.objectives.map((o) => (
                <SelectItem key={o.id} value={String(o.id)}>
                  <span>{o.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="newworkout-level">Nivel</Label>
          <Select
            value={levelId != null ? String(levelId) : ""}
            onValueChange={(v) =>
              setLevelId(v ? Number.parseInt(String(v), 10) : null)
            }
          >
            <SelectTrigger id="newworkout-level" className="w-full">
              <SelectValue placeholder="Selecciona…" />
            </SelectTrigger>
            <SelectContent>
              {catalog.levels.map((lvl) => (
                <SelectItem key={lvl.id} value={String(lvl.id)}>
                  <LevelBadge n={lvl.n} size="sm" />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        {probing ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 aria-hidden="true" className="size-3 animate-spin" />
            Comprobando bloque…
          </span>
        ) : blockProbe?.ok === true && blockProbe.exists ? (
          <>
            <span className="font-medium text-foreground">Bloque existente.</span>{" "}
            Esta será la variación #
            <span className="font-mono tabular-nums">
              {blockProbe.variationCount + 1}
            </span>
            . Los targets del bloque no se modificarán.
          </>
        ) : blockProbe?.ok === true && !blockProbe.exists ? (
          <>
            <span className="font-medium text-foreground">Bloque nuevo.</span>{" "}
            Se creará un bloque para esta combinación. Esta será la variación{" "}
            <span className="font-mono tabular-nums">#1</span>.
          </>
        ) : (
          "Selecciona zona, objetivo y nivel para ver si el bloque ya existe."
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="newworkout-description">Descripción</Label>
        <Textarea
          id="newworkout-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={6}
          required
          placeholder="Ej: 10×100 a Z2 r:20&quot;"
          className="font-mono text-[13px] leading-relaxed"
        />
      </div>

      <div className="flex flex-col gap-2 rounded-md border border-border p-3">
        <button
          type="button"
          onClick={() => setTargetsOpen((v) => !v)}
          className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground"
        >
          <span>Target del bloque</span>
          {targetsOpen ? (
            <ChevronUp aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronDown aria-hidden="true" className="size-3.5" />
          )}
        </button>
        {targetsOpen ? (
          blockExists ? (
            <p className="text-xs text-muted-foreground">
              El bloque ya existe — sus targets se aplican a todas las
              variaciones.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="newworkout-duration">Duración (min)</Label>
                  <Input
                    id="newworkout-duration"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    value={targetDurationMin}
                    onChange={(e) => setTargetDurationMin(e.target.value)}
                    placeholder="Ej: 60"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="newworkout-volume">Volumen (m)</Label>
                  <Input
                    id="newworkout-volume"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    value={targetVolumeMeters}
                    onChange={(e) => setTargetVolumeMeters(e.target.value)}
                    placeholder="Ej: 3000"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="newworkout-notes">Notas (opcional)</Label>
                <Textarea
                  id="newworkout-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Notas que aplican a todas las variaciones…"
                />
              </div>
            </div>
          )
        ) : null}
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={submitting}
        >
          <ChevronLeft aria-hidden="true" />
          Atrás
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : null}
          Crear entrenamiento
        </Button>
      </DialogFooter>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 2 — Warmup / Cooldown                                                 */
/* -------------------------------------------------------------------------- */

function StepTwoWarmupCooldown({
  kind,
  disciplineId,
  disciplineCode,
  templates,
  onClose,
  onBack,
}: {
  kind: "warmup" | "cooldown";
  disciplineId: number;
  disciplineCode: string | null;
  templates: NewWorkoutTemplate[];
  onClose: () => void;
  onBack: () => void;
}) {
  const [templateId, setTemplateId] = React.useState<string>("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [durationMin, setDurationMin] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!templateId) return;
    const tpl = templates.find((t) => t.session_id === templateId);
    if (!tpl) return;
    setName(tpl.name);
    setDescription(tpl.custom_description ?? "");
    const totalS =
      tpl.duration_seconds ?? tpl.total_duration_estimate_s ?? null;
    setDurationMin(
      totalS != null && totalS > 0 ? String(Math.round(totalS / 60)) : "",
    );
  }, [templateId, templates]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (name.trim().length === 0) {
      toast.error("Ponle un nombre al " + (kind === "warmup" ? "calentamiento" : "suave") + ".");
      return;
    }
    if (description.trim().length === 0) {
      toast.error("La descripción no puede estar vacía.");
      return;
    }
    const fd = new FormData();
    fd.set("disciplineId", String(disciplineId));
    fd.set("segmentKind", kind);
    fd.set("name", name);
    fd.set("description", description);
    const durMin = Number.parseInt(durationMin, 10);
    if (Number.isFinite(durMin) && durMin > 0) {
      fd.set("duration_seconds", String(Math.round(durMin * 60)));
    }
    if (notes.trim().length > 0) {
      fd.set("notes", notes);
    }
    if (templateId) {
      fd.set("template_id", templateId);
    }
    setSubmitting(true);
    try {
      const result = await createWarmupCooldownSession(fd);
      if (result.ok) {
        toast.success(
          kind === "warmup" ? "Calentamiento creado." : "Vuelta a la calma creada.",
        );
        onClose();
      } else {
        toast.error(result.error);
      }
    } catch (err) {
      console.error("[NewWorkoutForm] warmup/cooldown submit:", err);
      toast.error("Error inesperado.");
    } finally {
      setSubmitting(false);
    }
  }

  const KindIcon = kind === "warmup" ? Flame : Snowflake;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {templates.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="newworkout-template">
            <Sparkles aria-hidden="true" className="mr-1 inline size-3.5" />
            Empezar desde plantilla
            {disciplineCode ? (
              <span className="ml-1 text-xs text-muted-foreground">
                ({templates.length} disponibles)
              </span>
            ) : null}
          </Label>
          <Select
            value={templateId}
            onValueChange={(v) => setTemplateId(v ? String(v) : "")}
          >
            <SelectTrigger id="newworkout-template" className="w-full">
              <SelectValue placeholder="(opcional) Selecciona una plantilla…" />
            </SelectTrigger>
            <SelectContent>
              {templates.map((t) => (
                <SelectItem key={t.session_id} value={t.session_id}>
                  <span className="flex items-center gap-2">
                    <KindIcon aria-hidden="true" className="size-3.5" />
                    {t.name}
                    {t.total_duration_estimate_s != null ? (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {Math.round(t.total_duration_estimate_s / 60)}&apos;
                      </span>
                    ) : null}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="newworkout-name">Nombre</Label>
        <Input
          id="newworkout-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={
            kind === "warmup"
              ? "Calentamiento corto, fartlek progresivo…"
              : "Vuelta a la calma suave…"
          }
          required
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="newworkout-wc-duration">Duración (min)</Label>
        <Input
          id="newworkout-wc-duration"
          type="number"
          inputMode="numeric"
          min="1"
          step="1"
          value={durationMin}
          onChange={(e) => setDurationMin(e.target.value)}
          placeholder="Ej: 15"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="newworkout-wc-description">Descripción</Label>
        <Textarea
          id="newworkout-wc-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={6}
          required
          placeholder={
            kind === "warmup"
              ? "Ej: 10' suave + 4×30&quot; progresivos r:30&quot;"
              : "Ej: 10' suave + estiramientos"
          }
          className="font-mono text-[13px] leading-relaxed"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="newworkout-wc-notes">Notas (opcional)</Label>
        <Textarea
          id="newworkout-wc-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="Notas internas…"
        />
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={submitting}
        >
          <ChevronLeft aria-hidden="true" />
          Atrás
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : null}
          Crear {kind === "warmup" ? "calentamiento" : "vuelta a la calma"}
        </Button>
      </DialogFooter>
    </form>
  );
}
