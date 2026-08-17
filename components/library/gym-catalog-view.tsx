"use client";

/**
 * GymCatalogView — Biblioteca > Gimnasio (decisión del entrenador,
 * 2026-08-11: "gimnasio es disciplina de verdad, le falta la superficie").
 *
 * A diferencia de Natación/Bici/Carrera, gimnasio NO tiene escalera de
 * niveles (zona × objetivo × 10 peldaños) — su catálogo son 39 ejercicios con
 * patrón/material/fases/régimen (`lib/strength/catalog.ts`), así que esta
 * pantalla NO reutiliza CatalogMap/CatalogSheet/CellLevelsScreen: es una
 * superficie propia, agrupada por PATRÓN de movimiento (el eje real del
 * catálogo — un ejercicio por patrón compone una sesión).
 *
 * Alcance de edición — a propósito limitado, ver gym-catalog-actions.ts:
 * nombre, aviso de ejecución, régimen y media (foto/vídeo). Patrón, material,
 * prioridad y fases son la clasificación doctrinal del catálogo y NO se
 * editan desde aquí — ni los 39 ejercicios son una lista abierta (alta/baja
 * sigue siendo cosa de script/migración).
 *
 * `régimen` es editable (pedido explícito del entrenador: la pantalla no se
 * cierra alrededor de series×reps a %1RM — el catálogo YA distingue
 * carga/reps/tiempo/contactos, ver STRENGTH_REGIMENS) pero el servidor
 * rechaza el cambio si el ejercicio ya tiene sesiones prescritas, para no
 * dejar historial mostrando una dosis sin sentido.
 */

import * as React from "react";
import { Check, Dumbbell, Loader2, Pencil, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  STRENGTH_PATTERNS,
  STRENGTH_PATTERN_LABELS,
  STRENGTH_PHASE_LABELS,
  STRENGTH_REGIMENS,
  STRENGTH_REGIMEN_LABELS,
  type StrengthPhase,
  type StrengthRegimen,
} from "@/lib/strength/catalog";
import { GYM_EQUIPMENT_FLAGS } from "@/lib/athletes/injuries";
import {
  removeGymExerciseMedia,
  updateGymExercise,
  uploadGymExerciseMedia,
  type GymExerciseRow,
} from "@/app/(app)/library/gym-catalog-actions";

const EQUIPMENT_LABEL: Record<string, string> = {
  ninguno: "Peso corporal",
  ...Object.fromEntries(GYM_EQUIPMENT_FLAGS.map((f) => [f.key, f.label])),
};

const PRIORITY_LABEL: Record<number, string> = {
  1: "P1 · núcleo",
  2: "P2 · complemento",
  3: "P3 · accesorio",
};

const VIDEO_EXT_RE = /\.(mp4|webm|mov)(\?.*)?$/i;

/* -------------------------------------------------------------------------- */
/* GymCatalogView                                                              */
/* -------------------------------------------------------------------------- */

interface GymCatalogViewProps {
  initialExercises: GymExerciseRow[];
}

export function GymCatalogView({ initialExercises }: GymCatalogViewProps) {
  const [exercises, setExercises] = React.useState(initialExercises);
  const [editingId, setEditingId] = React.useState<number | null>(null);

  const patchExercise = React.useCallback(
    (id: number, patch: Partial<GymExerciseRow>) => {
      setExercises((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    },
    [],
  );

  const groups = React.useMemo(() => {
    return STRENGTH_PATTERNS.map((pattern) => ({
      pattern,
      label: STRENGTH_PATTERN_LABELS[pattern],
      items: exercises.filter((e) => e.pattern === pattern),
    })).filter((g) => g.items.length > 0);
  }, [exercises]);

  const withMedia = exercises.filter((e) => e.media_url).length;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-xs text-muted-foreground">
        {withMedia}/{exercises.length} ejercicios con foto o vídeo.
      </p>
      {groups.map((group) => (
        <section key={group.pattern} className="flex flex-col gap-2">
          <h2 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {group.label}{" "}
            <span className="text-muted-foreground/60">· {group.items.length}</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {group.items.map((ex) =>
              editingId === ex.id ? (
                <GymExerciseEditor
                  key={ex.id}
                  exercise={ex}
                  onClose={() => setEditingId(null)}
                  onSaved={(patch) => patchExercise(ex.id, patch)}
                />
              ) : (
                <GymExerciseCard key={ex.id} exercise={ex} onEdit={() => setEditingId(ex.id)} />
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Card (vista)                                                                */
/* -------------------------------------------------------------------------- */

function GymExerciseCard({
  exercise,
  onEdit,
}: {
  exercise: GymExerciseRow;
  onEdit: () => void;
}) {
  return (
    <li className="flex gap-3 rounded-md border border-border bg-card px-3 py-2.5">
      <MediaThumb url={exercise.media_url} name={exercise.name} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {/* El código interno (`prensa_piernas`) se veía pegado al nombre.
              Es la clave del catálogo, no algo que el entrenador lea: el
              nombre ya identifica el ejercicio. */}
          <span className="text-sm font-medium text-foreground">{exercise.name}</span>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-6 gap-1 px-1.5 text-[11px]"
            onClick={onEdit}
          >
            <Pencil className="size-3" aria-hidden="true" />
            Editar
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="text-[10px]">
            {STRENGTH_REGIMEN_LABELS[exercise.regimen]}
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            {EQUIPMENT_LABEL[exercise.equipment] ?? exercise.equipment}
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            {PRIORITY_LABEL[exercise.priority] ?? `P${exercise.priority}`}
          </Badge>
          <span className="text-[10px] text-muted-foreground">
            {exercise.phases
              .map((p) => STRENGTH_PHASE_LABELS[p as StrengthPhase] ?? p)
              .join(" · ")}
          </span>
        </div>
        {exercise.note ? (
          <p className="text-[11px] text-muted-foreground">{exercise.note}</p>
        ) : null}
      </div>
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/* Editor inline                                                               */
/* -------------------------------------------------------------------------- */

function GymExerciseEditor({
  exercise,
  onClose,
  onSaved,
}: {
  exercise: GymExerciseRow;
  onClose: () => void;
  onSaved: (patch: Partial<GymExerciseRow>) => void;
}) {
  const [name, setName] = React.useState(exercise.name);
  const [note, setNote] = React.useState(exercise.note ?? "");
  const [regimen, setRegimen] = React.useState<StrengthRegimen>(exercise.regimen);
  const [saving, setSaving] = React.useState(false);

  const onSave = React.useCallback(async () => {
    if (saving) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("El nombre no puede estar vacío.");
      return;
    }
    const trimmedNote = note.trim();
    const nextNote = trimmedNote ? trimmedNote : null;

    const patch: { name?: string; note?: string | null; regimen?: StrengthRegimen } = {};
    if (trimmedName !== exercise.name) patch.name = trimmedName;
    if (nextNote !== exercise.note) patch.note = nextNote;
    if (regimen !== exercise.regimen) patch.regimen = regimen;

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      const res = await updateGymExercise(exercise.id, patch);
      if (res.ok) {
        toast.success("Ejercicio actualizado.");
        onSaved({
          name: patch.name ?? exercise.name,
          note: "note" in patch ? (patch.note ?? null) : exercise.note,
          regimen: patch.regimen ?? exercise.regimen,
        });
        onClose();
      } else {
        toast.error(res.error);
      }
    } finally {
      // Pase lo que pase, el botón vuelve a idle — nunca un spinner colgado.
      setSaving(false);
    }
  }, [saving, name, note, regimen, exercise, onSaved, onClose]);

  return (
    <li className="flex flex-col gap-3 rounded-md border border-primary/40 bg-primary/5 px-3 py-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">
          {exercise.name}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-6"
          onClick={onClose}
          disabled={saving}
          aria-label="Cerrar editor"
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
      </div>

      <MediaEditor exercise={exercise} onMediaChange={(url) => onSaved({ media_url: url })} />

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`gym-name-${exercise.id}`} className="text-[11px]">
            Nombre
          </Label>
          <Input
            id={`gym-name-${exercise.id}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-8 text-sm"
            maxLength={120}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label id={`gym-regimen-label-${exercise.id}`} className="text-[11px]">
            Régimen
          </Label>
          <Select value={regimen} onValueChange={(v) => setRegimen(v as StrengthRegimen)}>
            <SelectTrigger
              className="h-8 text-xs"
              aria-labelledby={`gym-regimen-label-${exercise.id}`}
            >
              {/* Base UI's <Select.Value> solo resuelve la etiqueta sola si
                  se le pasa un `items` map al Root o (como aquí) un
                  render-prop: sin esto pinta el value crudo ("carga") en vez
                  de la etiqueta ("Carga (%1RM)") — ver
                  node_modules/@base-ui/react/internals/resolveValueLabel.js. */}
              <SelectValue>
                {(value: unknown) => STRENGTH_REGIMEN_LABELS[value as StrengthRegimen] ?? String(value)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {STRENGTH_REGIMENS.map((r) => (
                <SelectItem key={r} value={r} className="text-xs">
                  {STRENGTH_REGIMEN_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor={`gym-note-${exercise.id}`} className="text-[11px]">
          Aviso de ejecución (opcional)
        </Label>
        <Textarea
          id={`gym-note-${exercise.id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          rows={2}
          className="text-sm"
          placeholder="Solo cuando aporta algo — no repitas el nombre del ejercicio."
        />
      </div>

      <p className="text-[10px] text-muted-foreground">
        Patrón, material, prioridad y fases son la clasificación doctrinal del catálogo — no se
        editan desde aquí.
      </p>

      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-[11px]"
          onClick={onClose}
          disabled={saving}
        >
          Cancelar
        </Button>
        <Button size="sm" className="h-7 text-[11px]" onClick={onSave} disabled={saving}>
          {saving ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-3.5" aria-hidden="true" />
          )}
          Guardar
        </Button>
      </div>
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/* Media — miniatura (vista) y editor (subir / quitar)                        */
/* -------------------------------------------------------------------------- */

function MediaThumb({ url, name }: { url: string | null; name: string }) {
  if (!url) {
    return (
      <div className="flex size-14 shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-muted/40 text-muted-foreground">
        <Dumbbell className="size-5" aria-hidden="true" />
      </div>
    );
  }
  const isVideo = VIDEO_EXT_RE.test(url);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted"
      title={isVideo ? `Ver vídeo — ${name}` : `Ver foto — ${name}`}
    >
      {isVideo ? (
        <video src={url} muted playsInline className="size-full object-cover" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- bucket público de Storage, next/image no está configurado en este proyecto.
        <img src={url} alt="" className="size-full object-cover" />
      )}
    </a>
  );
}

const ACCEPTED_MEDIA_MIME =
  "image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime";
const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 80 * 1024 * 1024; // 80 MB

function MediaEditor({
  exercise,
  onMediaChange,
}: {
  exercise: GymExerciseRow;
  onMediaChange: (url: string | null) => void;
}) {
  const [mediaUrl, setMediaUrl] = React.useState(exercise.media_url);
  const [pending, startTransition] = React.useTransition();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  function handlePick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reseteamos el input para poder subir el mismo archivo dos veces seguidas.
    event.target.value = "";
    if (!file) return;

    const isImage = IMAGE_MIME.has(file.type);
    const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (file.size > maxBytes) {
      toast.error(
        isImage ? "La imagen supera el límite de 5 MB." : "El vídeo supera el límite de 80 MB.",
      );
      return;
    }

    const formData = new FormData();
    formData.append("media", file);

    startTransition(async () => {
      const res = await uploadGymExerciseMedia(exercise.id, formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setMediaUrl(res.data!.media_url);
      onMediaChange(res.data!.media_url);
      toast.success("Media actualizada.");
    });
  }

  function handleRemove() {
    startTransition(async () => {
      const res = await removeGymExerciseMedia(exercise.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setMediaUrl(null);
      onMediaChange(null);
      toast.success("Media eliminada.");
    });
  }

  return (
    <div className="flex items-center gap-3 rounded-md border border-dashed border-border bg-background/50 p-2">
      <MediaThumb url={mediaUrl} name={exercise.name} />
      <div className="flex flex-col gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_MEDIA_MIME}
          className="sr-only"
          onChange={handleFileChange}
          disabled={pending}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-[11px]"
            onClick={handlePick}
            disabled={pending}
          >
            {pending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-3.5" aria-hidden="true" />
            )}
            {mediaUrl ? "Cambiar" : "Subir foto o vídeo"}
          </Button>
          {mediaUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-[11px] text-destructive hover:text-destructive"
              onClick={handleRemove}
              disabled={pending}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Quitar
            </Button>
          ) : null}
        </div>
        <p className="text-[10px] text-muted-foreground">
          Foto: JPG/PNG/WEBP/AVIF, máx 5 MB. Vídeo: MP4/WEBM/MOV, máx 80 MB.
        </p>
      </div>
    </div>
  );
}
