"use client";

import * as React from "react";
import { Plus, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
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
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";

import {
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

interface NewWorkoutDialogProps {
  catalog: NewWorkoutCatalog;
}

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

export function NewWorkoutDialog({ catalog }: NewWorkoutDialogProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Nuevo workout
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Nuevo entrenamiento</DialogTitle>
            <DialogDescription>
              Crea una variación dentro de un bloque (disciplina · zona ·
              objetivo · nivel). Si el bloque no existe, lo creamos por ti.
            </DialogDescription>
          </DialogHeader>
          <NewWorkoutForm
            catalog={catalog}
            onClose={() => setOpen(false)}
            key={open ? "open" : "closed"}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

interface NewWorkoutFormProps {
  catalog: NewWorkoutCatalog;
  onClose: () => void;
}

function NewWorkoutForm({ catalog, onClose }: NewWorkoutFormProps) {
  const [disciplineId, setDisciplineId] = React.useState<number | null>(null);
  const [zoneId, setZoneId] = React.useState<number | null>(null);
  const [objectiveId, setObjectiveId] = React.useState<number | null>(null);
  const [levelId, setLevelId] = React.useState<number | null>(null);
  const [description, setDescription] = React.useState("");
  const [targetDurationMin, setTargetDurationMin] = React.useState("");
  const [targetVolumeMeters, setTargetVolumeMeters] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [targetsOpen, setTargetsOpen] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);

  // Live block lookup as the 4-tuple changes.
  const [blockProbe, setBlockProbe] = React.useState<BlockLookupResult | null>(
    null,
  );
  const [probing, setProbing] = React.useState(false);

  // Zones depend on the selected discipline.
  const disciplineCode = React.useMemo(
    () => catalog.disciplines.find((d) => d.id === disciplineId)?.code ?? null,
    [catalog.disciplines, disciplineId],
  );
  const zones = React.useMemo(
    () => (disciplineCode ? (catalog.zonesByDiscipline[disciplineCode] ?? []) : []),
    [catalog.zonesByDiscipline, disciplineCode],
  );

  // Reset zone when discipline changes.
  const [lastDiscipline, setLastDiscipline] = React.useState<number | null>(
    null,
  );
  if (disciplineId !== lastDiscipline) {
    setLastDiscipline(disciplineId);
    setZoneId(null);
    setBlockProbe(null);
  }

  React.useEffect(() => {
    if (
      disciplineId == null ||
      zoneId == null ||
      objectiveId == null ||
      levelId == null
    ) {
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
        // Pre-fill targets if the block already exists.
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

    if (
      disciplineId == null ||
      zoneId == null ||
      objectiveId == null ||
      levelId == null
    ) {
      toast.error("Selecciona disciplina, zona, objetivo y nivel.");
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

    // Only send targets/notes when creating a new block (ignored otherwise).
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
      {/* Row 1: discipline + zone */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="newworkout-discipline">Disciplina</Label>
          <Select
            value={disciplineId != null ? String(disciplineId) : undefined}
            onValueChange={(v) =>
              setDisciplineId(v ? Number.parseInt(String(v), 10) : null)
            }
          >
            <SelectTrigger id="newworkout-discipline" className="w-full">
              <SelectValue placeholder="Selecciona…" />
            </SelectTrigger>
            <SelectContent>
              {catalog.disciplines.map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {isDisciplineCode(d.code) ? (
                    <DisciplineBadge code={d.code} size="sm" />
                  ) : null}
                  <span>{d.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="newworkout-zone">Zona</Label>
          <Select
            value={zoneId != null ? String(zoneId) : undefined}
            onValueChange={(v) =>
              setZoneId(v ? Number.parseInt(String(v), 10) : null)
            }
            disabled={disciplineId == null}
          >
            <SelectTrigger id="newworkout-zone" className="w-full">
              <SelectValue
                placeholder={
                  disciplineId == null ? "Elige disciplina antes" : "Selecciona…"
                }
              />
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
      </div>

      {/* Row 2: objective + level */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="newworkout-objective">Objetivo</Label>
          <Select
            value={objectiveId != null ? String(objectiveId) : undefined}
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
            value={levelId != null ? String(levelId) : undefined}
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

      {/* Block-existence hint */}
      <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        {probing ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2
              aria-hidden="true"
              className="size-3 animate-spin"
            />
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
          "Selecciona los 4 campos de arriba para ver si el bloque ya existe."
        )}
      </div>

      {/* Description */}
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

      {/* Block targets — collapsible. Disabled when block exists. */}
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
              variaciones. Para modificarlos, edita el bloque desde el detalle
              de cualquier variación.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="newworkout-duration">
                    Duración (min)
                  </Label>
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
                  placeholder="Notas que aplican a todas las variaciones del bloque…"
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
          onClick={onClose}
          disabled={submitting}
        >
          Cancelar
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
