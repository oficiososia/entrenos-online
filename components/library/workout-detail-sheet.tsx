"use client";

import * as React from "react";
import { Pencil, Trash2, X, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { formatDuration, formatVolume } from "@/lib/format";

import { deleteWorkout, updateWorkout } from "@/app/(app)/library/actions";

export interface WorkoutDetail {
  id: number;
  variation_index: number;
  description: string;
  block_id: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  notes: string | null;
  disc_code: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
  /** Total number of variations within this block (optional). */
  variation_total?: number;
}

interface WorkoutDetailSheetProps {
  workout: WorkoutDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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

export function WorkoutDetailSheet({
  workout,
  open,
  onOpenChange,
}: WorkoutDetailSheetProps) {
  const [editMode, setEditMode] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  // Edit-form state — reset whenever the workout changes or we enter edit mode.
  const [draftDescription, setDraftDescription] = React.useState("");
  const [draftDurationMin, setDraftDurationMin] = React.useState("");
  const [draftVolumeMeters, setDraftVolumeMeters] = React.useState("");
  const [draftNotes, setDraftNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const workoutKey = workout?.id ?? null;
  const [lastWorkoutKey, setLastWorkoutKey] = React.useState<number | null>(
    null,
  );
  if (workoutKey !== lastWorkoutKey) {
    setLastWorkoutKey(workoutKey);
    setEditMode(false);
    setConfirmDelete(false);
  }

  // Sync drafts when entering edit mode or workout changes.
  React.useEffect(() => {
    if (!workout) return;
    if (editMode) {
      setDraftDescription(workout.description);
      setDraftDurationMin(
        workout.target_duration_seconds != null
          ? String(Math.round(workout.target_duration_seconds / 60))
          : "",
      );
      setDraftVolumeMeters(
        workout.target_volume_meters != null
          ? String(workout.target_volume_meters)
          : "",
      );
      setDraftNotes(workout.notes ?? "");
    }
  }, [editMode, workout]);

  async function handleSave() {
    if (!workout || submitting) return;
    if (draftDescription.trim().length === 0) {
      toast.error("La descripción no puede estar vacía.");
      return;
    }

    const fd = new FormData();
    fd.set("description", draftDescription);
    const durationMin = Number.parseInt(draftDurationMin, 10);
    if (Number.isFinite(durationMin) && durationMin > 0) {
      fd.set("target_duration_seconds", String(Math.round(durationMin * 60)));
    }
    const volumeMeters = Number.parseInt(draftVolumeMeters, 10);
    if (Number.isFinite(volumeMeters) && volumeMeters > 0) {
      fd.set("target_volume_meters", String(volumeMeters));
    }
    if (draftNotes.trim().length > 0) {
      fd.set("notes", draftNotes);
    }

    setSubmitting(true);
    try {
      const res = await updateWorkout(workout.id, fd);
      if (res.ok) {
        toast.success("Cambios guardados.");
        setEditMode(false);
        onOpenChange(false);
      } else {
        toast.error(res.error);
      }
    } catch (err) {
      console.error("[WorkoutDetailSheet] save error:", err);
      toast.error("Error inesperado al guardar.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!workout || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteWorkout(workout.id);
      if (res.ok) {
        toast.success("Entrenamiento eliminado.");
        setConfirmDelete(false);
        onOpenChange(false);
      } else {
        toast.error(res.error);
      }
    } catch (err) {
      console.error("[WorkoutDetailSheet] delete error:", err);
      toast.error("Error inesperado al eliminar.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-md md:max-w-lg lg:max-w-xl"
        >
          {workout ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  {isDisciplineCode(workout.disc_code) ? (
                    <DisciplineBadge code={workout.disc_code} size="sm" />
                  ) : null}
                  {isZoneCode(workout.zone_code) ? (
                    <ZoneBadge code={workout.zone_code} size="sm" />
                  ) : null}
                  <LevelBadge n={workout.level_n} size="sm" />
                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {workout.obj_name}
                  </span>
                </div>
                <SheetTitle>
                  Variación #{workout.variation_index}
                  {workout.variation_total ? (
                    <span className="ml-1 font-mono text-sm tabular-nums text-muted-foreground">
                      de {workout.variation_total}
                    </span>
                  ) : null}
                </SheetTitle>
                <SheetDescription>
                  Workout #{workout.id} · bloque #{workout.block_id}
                </SheetDescription>
              </SheetHeader>

              <div className="flex flex-col gap-4 px-4">
                <Separator />

                {/* Description */}
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Descripción
                  </h3>
                  {editMode ? (
                    <Textarea
                      value={draftDescription}
                      onChange={(e) => setDraftDescription(e.target.value)}
                      rows={6}
                      className="font-mono text-[13px] leading-relaxed"
                    />
                  ) : (
                    <pre className="whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-foreground">
                      {workout.description}
                    </pre>
                  )}
                </section>

                {/* Block targets */}
                <section className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Bloque
                  </h3>
                  {editMode ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="edit-duration">Duración (min)</Label>
                        <Input
                          id="edit-duration"
                          type="number"
                          inputMode="numeric"
                          min="1"
                          step="1"
                          value={draftDurationMin}
                          onChange={(e) => setDraftDurationMin(e.target.value)}
                          placeholder="Sin objetivo"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="edit-volume">Volumen (m)</Label>
                        <Input
                          id="edit-volume"
                          type="number"
                          inputMode="numeric"
                          min="1"
                          step="1"
                          value={draftVolumeMeters}
                          onChange={(e) => setDraftVolumeMeters(e.target.value)}
                          placeholder="Sin objetivo"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1 rounded-md border border-border bg-card p-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                          Duración objetivo
                        </span>
                        <span className="font-mono text-lg tabular-nums text-foreground">
                          {formatDuration(workout.target_duration_seconds)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 rounded-md border border-border bg-card p-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                          Volumen objetivo
                        </span>
                        <span className="font-mono text-lg tabular-nums text-foreground">
                          {formatVolume(workout.target_volume_meters)}
                        </span>
                      </div>
                    </div>
                  )}
                  {editMode ? (
                    <p className="text-[11px] text-muted-foreground">
                      Los targets se aplican a todas las variaciones del bloque.
                    </p>
                  ) : null}
                </section>

                {/* Notes */}
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Notas del bloque
                  </h3>
                  {editMode ? (
                    <Textarea
                      value={draftNotes}
                      onChange={(e) => setDraftNotes(e.target.value)}
                      rows={2}
                      placeholder="Notas que aplican a todas las variaciones…"
                    />
                  ) : workout.notes ? (
                    <p className="text-sm text-foreground">{workout.notes}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">Sin notas.</p>
                  )}
                </section>
              </div>

              <SheetFooter>
                <div className="flex flex-wrap items-center gap-2">
                  {editMode ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditMode(false)}
                        disabled={submitting}
                      >
                        <X aria-hidden="true" />
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleSave}
                        disabled={submitting}
                      >
                        {submitting ? (
                          <Loader2
                            aria-hidden="true"
                            className="animate-spin"
                          />
                        ) : (
                          <Save aria-hidden="true" />
                        )}
                        Guardar
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditMode(true)}
                      >
                        <Pencil aria-hidden="true" />
                        Editar
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 aria-hidden="true" />
                        Eliminar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenChange(false)}
                        className="ml-auto"
                      >
                        Cerrar
                      </Button>
                    </>
                  )}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este entrenamiento?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. El bloque y el resto de
              variaciones se mantendrán.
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
                <Loader2 aria-hidden="true" className="animate-spin" />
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
