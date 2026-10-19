"use client";

/**
 * gym-exercise-sheet.tsx — La ficha de UN ejercicio de gimnasio.
 *
 * Sustituye al editor en línea que reemplazaba a la tarjeta: era imposible
 * seguir viendo lo que estabas editando. Aquí el panel entra por el lado y la
 * tabla se queda debajo.
 *
 * Tres cosas que la pantalla de antes no decía y esta sí:
 *
 *   1. QUÉ ENSEÑA LA FOTO DE VERDAD. Seis de las 36 son «el vecino más
 *      parecido del dataset», no el ejercicio (`scripts/seed-strength-media.ts` (archivo 2026-10-11-scripts-versionados)
 *      lo dice por escrito y exige el OK del entrenador). La del CMJ enseña a
 *      alguien parado en el fondo de una sentadilla. En pantalla no las
 *      distinguía nada.
 *   2. DÓNDE SE ESTÁ USANDO, contado — y cuando no se ha podido contar, que no
 *      se ha podido, en vez de un cero.
 *   3. QUE LO QUE EDITES SE PIERDE SI SE RESIEMBRA EL CATÁLOGO. Está escrito en
 *      la propia migración (`20260807065810`, `on conflict (code) do update set
 *      name, note, regimen`) y la pantalla no lo mencionaba en ningún sitio.
 *
 * Y antes de escribir, un cartel que dice a quién afecta, qué se rompe
 * (contado, no supuesto) y si se puede deshacer — el tono de `/library/reparto`.
 */

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Dumbbell,
  Info,
  Loader2,
  Lock,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
  STRENGTH_PATTERN_LABELS,
  STRENGTH_PHASE_LABELS,
  STRENGTH_REGIMENS,
  STRENGTH_REGIMEN_LABELS,
  type StrengthPattern,
  type StrengthPhase,
  type StrengthRegimen,
} from "@/lib/strength/catalog";
import {
  GYM_MEDIA_PROCEDENCIA,
  quienElige,
  type Divergencia,
  type FilaGimnasio,
} from "@/lib/strength/gym-screen";
import { GymExerciseDb } from "@/components/library/gym-exercisedb";
import { GYM_EQUIPMENT_FLAGS } from "@/lib/athletes/injuries";
import {
  removeGymExerciseMedia,
  updateGymExercise,
  uploadGymExerciseMedia,
  type Contado,
  type GymExerciseRow,
  type GymUso,
} from "@/app/(app)/library/gym-catalog-actions";

const EQUIPMENT_LABEL: Record<string, string> = {
  ninguno: "Peso corporal",
  ...Object.fromEntries(GYM_EQUIPMENT_FLAGS.map((f) => [f.key, f.label])),
};

const VIDEO_EXT_RE = /\.(mp4|webm|mov)(\?.*)?$/i;
const ACCEPTED_MEDIA_MIME =
  "image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime";
const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

/* -------------------------------------------------------------------------- */
/* Media                                                                       */
/* -------------------------------------------------------------------------- */

export function GymMediaThumb({
  url,
  name,
  size = "sm",
  aviso,
}: {
  url: string | null;
  name: string;
  size?: "sm" | "lg";
  /** `true` pinta la marca de «esta foto no es de este ejercicio». */
  aviso?: boolean;
}) {
  const box = size === "lg" ? "h-40 w-full" : "size-10";
  if (!url) {
    return (
      <div
        className={`flex ${box} shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-muted/40 text-muted-foreground`}
        title={`${name} — sin foto`}
      >
        <Dumbbell className={size === "lg" ? "size-8" : "size-4"} aria-hidden="true" />
      </div>
    );
  }
  const isVideo = VIDEO_EXT_RE.test(url);
  return (
    <div className={`relative ${box} shrink-0`}>
      <div
        className={`flex size-full items-center justify-center overflow-hidden rounded-md border bg-muted ${
          aviso ? "border-amber-500/60" : "border-border"
        }`}
      >
        {isVideo ? (
          <video src={url} muted playsInline className="size-full object-cover" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- bucket público de Storage; next/image no está configurado en este proyecto.
          <img src={url} alt="" className="size-full object-cover" />
        )}
      </div>
      {aviso ? (
        <span
          className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-black"
          title="Esta foto no es de este ejercicio"
          aria-label="Esta foto no es de este ejercicio"
        >
          ?
        </span>
      ) : null}
    </div>
  );
}

function MediaEditor({
  exercise,
  onMediaChange,
}: {
  exercise: GymExerciseRow;
  onMediaChange: (url: string | null) => void;
}) {
  const [pending, startTransition] = React.useTransition();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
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
      onMediaChange(res.data!.media_url);
      toast.success("Foto o vídeo actualizado.");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_MEDIA_MIME}
        className="sr-only"
        onChange={handleFileChange}
        disabled={pending}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => fileInputRef.current?.click()}
        disabled={pending}
      >
        {pending ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Upload className="size-3.5" aria-hidden="true" />
        )}
        {exercise.media_url ? "Subir la tuya" : "Subir foto o vídeo"}
      </Button>
      {exercise.media_url ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const res = await removeGymExerciseMedia(exercise.id);
              if (!res.ok) {
                toast.error(res.error);
                return;
              }
              onMediaChange(null);
              toast.success("Foto o vídeo quitado.");
            })
          }
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          Quitarla
        </Button>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* La ficha                                                                    */
/* -------------------------------------------------------------------------- */

interface GymExerciseSheetProps {
  fila: FilaGimnasio | null;
  faseLabel: string;
  uso: Contado<GymUso>;
  /** Divergencias de ESTE ejercicio entre la base y `lib/strength/catalog.ts`. */
  divergencias: Divergencia[];
  onClose: () => void;
  onSaved: (id: number, patch: Partial<GymExerciseRow>) => void;
}

export function GymExerciseSheet({
  fila,
  faseLabel,
  uso,
  divergencias,
  onClose,
  onSaved,
}: GymExerciseSheetProps) {
  return (
    <Sheet open={fila != null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 data-[side=right]:sm:max-w-[580px]">
        {fila ? (
          <FichaCuerpo
            key={fila.ex.id}
            fila={fila}
            faseLabel={faseLabel}
            uso={uso}
            divergencias={divergencias}
            onClose={onClose}
            onSaved={onSaved}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function FichaCuerpo({
  fila,
  faseLabel,
  uso,
  divergencias,
  onClose,
  onSaved,
}: Omit<GymExerciseSheetProps, "fila"> & { fila: FilaGimnasio }) {
  const ex = fila.ex;
  const [name, setName] = React.useState(ex.name);
  const [note, setNote] = React.useState(ex.note ?? "");
  const [regimen, setRegimen] = React.useState<StrengthRegimen>(ex.regimen);
  const [confirmando, setConfirmando] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const usos = uso.ok ? (uso.valor.porEjercicio[ex.id] ?? 0) : null;
  const quien = quienElige(ex.priority);

  const cambios = React.useMemo(() => {
    const out: Array<{ campo: "name" | "note" | "regimen"; etiqueta: string }> = [];
    if (name.trim() !== ex.name) out.push({ campo: "name", etiqueta: "el nombre" });
    if ((note.trim() || null) !== ex.note) out.push({ campo: "note", etiqueta: "el aviso" });
    if (regimen !== ex.regimen) out.push({ campo: "regimen", etiqueta: "el régimen" });
    return out;
  }, [name, note, regimen, ex]);

  // El régimen NO se puede cambiar si el ejercicio ya tiene sesiones prescritas:
  // dejaría el historial mostrando una dosis sin sentido. El servidor ya lo
  // rechaza; aquí se dice ANTES de dejar tocar el desplegable, no después de
  // guardar. Si no se ha podido contar, no se bloquea a ciegas: se avisa.
  const regimenBloqueado = usos != null && usos > 0;

  const divName = divergencias.find((d) => d.campo === "name");
  const divNote = divergencias.find((d) => d.campo === "note");

  async function guardar() {
    if (saving) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("El nombre no puede estar vacío.");
      return;
    }
    const nextNote = note.trim() ? note.trim() : null;
    const patch: { name?: string; note?: string | null; regimen?: StrengthRegimen } = {};
    if (trimmedName !== ex.name) patch.name = trimmedName;
    if (nextNote !== ex.note) patch.note = nextNote;
    if (regimen !== ex.regimen) patch.regimen = regimen;
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const res = await updateGymExercise(ex.id, patch);
      if (res.ok) {
        toast.success("Guardado en el catálogo.");
        onSaved(ex.id, {
          name: patch.name ?? ex.name,
          note: "note" in patch ? (patch.note ?? null) : ex.note,
          regimen: patch.regimen ?? ex.regimen,
        });
        setConfirmando(false);
        onClose();
      } else {
        // Un fallo de escritura se ve como fallo. Nunca como «guardado».
        toast.error(res.error);
      }
    } finally {
      setSaving(false);
      setConfirmando(false);
    }
  }

  return (
    <>
      <SheetHeader className="border-b px-5 py-4 pr-12">
        <SheetTitle className="text-lg">{ex.name}</SheetTitle>
        <SheetDescription className="text-xs leading-relaxed">
          {STRENGTH_PATTERN_LABELS[ex.pattern as StrengthPattern] ?? ex.pattern} ·{" "}
          {quien.corto.toLowerCase()} · entra en{" "}
          {ex.phases.length === 0
            ? "ninguna fase"
            : ex.phases
                .map((p) => (STRENGTH_PHASE_LABELS[p as StrengthPhase] ?? p).toLowerCase())
                .join(", ")}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-5 px-5 py-5">
        {/* ── CÓMO SE EJECUTA — la media, con su procedencia ────────────── */}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Cómo se ejecuta
          </h3>
          <GymMediaThumb
            url={ex.media_url}
            name={ex.name}
            size="lg"
            aviso={fila.fotoPorConfirmar != null}
          />

          {fila.fotoPorConfirmar ? (
            <div className="rounded-md border border-amber-500/45 bg-amber-500/10 p-3 text-xs leading-relaxed">
              <div className="mb-1 flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                Esta foto no es de este ejercicio
              </div>
              <p className="text-muted-foreground">
                Se sembró el vecino más parecido que había:{" "}
                <span className="text-foreground">{fila.fotoPorConfirmar.real}</span>.{" "}
                {fila.fotoPorConfirmar.diferencia}
              </p>
              <p className="mt-1.5 text-muted-foreground">
                {fila.fotoPorConfirmar.mirada === "no-sirve"
                  ? "Enseña otra cosa: conviene cambiarla."
                  : fila.fotoPorConfirmar.mirada === "parece-fiel"
                    ? "Si te vale, no hay que hacer nada."
                    : "Nadie la ha comparado a ojo todavía."}{" "}
                <span className="text-muted-foreground">
                  Marcarla como revisada no se puede guardar: <code>strength_exercises</code> no
                  tiene ninguna columna para eso.
                </span>
              </p>
            </div>
          ) : null}

          {fila.sinFotoAProposito ? (
            <p className="rounded-md border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
              <span className="text-foreground">Sin foto, y a propósito.</span>{" "}
              {fila.sinFotoAProposito} Se dejó el hueco en vez de poner una que engañara.
            </p>
          ) : null}

          <MediaEditor exercise={ex} onMediaChange={(url) => onSaved(ex.id, { media_url: url })} />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Foto JPG/PNG/WEBP/AVIF hasta 5 MB · vídeo MP4/WEBM/MOV hasta 80 MB.
            <br />
            {GYM_MEDIA_PROCEDENCIA}
          </p>
        </section>

        <GymExerciseDb code={ex.code} name={ex.name} />

        {/* ── DÓNDE SE USA ─────────────────────────────────────────────── */}
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Dónde se está usando
          </h3>
          {uso.ok ? (
            usos === 0 ? (
              <p className="text-sm leading-relaxed text-muted-foreground">
                En <span className="text-foreground">ningún plan</span>, todavía. En toda la base
                hay {uso.valor.total} líneas de sesión de fuerza prescritas, y ninguna cita este
                ejercicio: cambiar algo aquí no toca el entreno de nadie.
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">
                En <span className="text-foreground">{usos}</span>{" "}
                {usos === 1 ? "línea de sesión prescrita" : "líneas de sesión prescritas"}. Lo que
                cambies aquí se verá en {usos === 1 ? "esa" : "todas ellas"}.
              </p>
            )
          ) : (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs leading-relaxed text-destructive">
              No se ha podido contar dónde se usa. {uso.motivo} No es que sea cero: es que no lo
              sabemos, así que trata este ejercicio como si estuviera prescrito.
            </p>
          )}
        </section>

        {/* ── DIVERGENCIA CON EL CÓDIGO ────────────────────────────────── */}
        {divName || divNote ? (
          <section className="rounded-md border border-border bg-muted/30 p-3 text-xs leading-relaxed">
            <div className="mb-1.5 flex items-center gap-1.5 font-medium">
              <Info className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              Lo que hay en la base no es lo que dice el código
            </div>
            {divName ? (
              <p className="text-muted-foreground">
                Nombre — en la base: <span className="text-foreground">{divName.enLaBase}</span> · en{" "}
                <code>lib/strength/catalog.ts</code>:{" "}
                <span className="text-foreground">{divName.enElCodigo}</span>{" "}
                <button
                  type="button"
                  className="underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center hover:text-foreground"
                  onClick={() => setName(divName.enElCodigo)}
                >
                  poner el del código
                </button>
              </p>
            ) : null}
            {divNote ? (
              <p className="mt-1 text-muted-foreground">
                Aviso — en la base: «{divNote.enLaBase}» · en el código: «{divNote.enElCodigo}»{" "}
                <button
                  type="button"
                  className="underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center hover:text-foreground"
                  onClick={() => setNote(divNote.enElCodigo === "—" ? "" : divNote.enElCodigo)}
                >
                  poner el del código
                </button>
              </p>
            ) : null}
          </section>
        ) : null}

        {/* ── LO QUE PUEDES CAMBIAR ───────────────────────────────────── */}
        <section className="flex flex-col gap-3">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Lo que puedes cambiar
          </h3>

          <div className="flex flex-col gap-1">
            <Label htmlFor={`gym-name-${ex.id}`} className="text-xs">
              Cómo se llama
            </Label>
            <Input
              id={`gym-name-${ex.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="h-8 text-sm pointer-coarse:h-11"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor={`gym-note-${ex.id}`} className="text-xs">
              Tu aviso de ejecución
            </Label>
            <Textarea
              id={`gym-note-${ex.id}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              className="text-sm"
              placeholder="Solo cuando aporta algo — no repitas el nombre del ejercicio."
            />
            <p className="text-[11px] text-muted-foreground">
              Es lo que lee el atleta debajo del ejercicio.
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <Label id={`gym-regimen-label-${ex.id}`} className="text-xs">
              Cómo se dosifica
            </Label>
            <Select
              value={regimen}
              onValueChange={(v) => setRegimen(v as StrengthRegimen)}
              disabled={regimenBloqueado}
            >
              <SelectTrigger
                className="h-8 text-xs"
                aria-labelledby={`gym-regimen-label-${ex.id}`}
                aria-describedby={`gym-regimen-hint-${ex.id}`}
              >
                <SelectValue>
                  {(value: unknown) =>
                    STRENGTH_REGIMEN_LABELS[value as StrengthRegimen] ?? String(value)
                  }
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
            <p id={`gym-regimen-hint-${ex.id}`} className="text-[11px] leading-relaxed text-muted-foreground">
              {regimenBloqueado ? (
                <>
                  <Lock className="mr-1 inline size-3" aria-hidden="true" />
                  No se puede cambiar: hay {usos}{" "}
                  {usos === 1 ? "sesión prescrita" : "sesiones prescritas"} con este ejercicio, y
                  cambiar el régimen las dejaría mostrando una dosis sin sentido.
                </>
              ) : !uso.ok ? (
                <>
                  <AlertTriangle className="mr-1 inline size-3 text-destructive" aria-hidden="true" />
                  No hemos podido contar las sesiones prescritas. El servidor volverá a
                  comprobarlo al guardar y rechazará el cambio si las hay.
                </>
              ) : (
                "Cambiarlo cambia la forma de TODA dosis futura de este ejercicio. Hoy no hay ninguna prescrita, así que no rompe nada."
              )}
            </p>
          </div>
        </section>

        {/* ── LO QUE NO SE TOCA ───────────────────────────────────────── */}
        <section className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-3">
          <h3 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <Lock className="size-3.5" aria-hidden="true" />
            Lo que no se toca desde aquí
          </h3>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-xs">
            <dt className="text-muted-foreground">Patrón</dt>
            <dd>{STRENGTH_PATTERN_LABELS[ex.pattern as StrengthPattern] ?? ex.pattern}</dd>
            <dt className="text-muted-foreground">Material</dt>
            <dd>{EQUIPMENT_LABEL[ex.equipment] ?? ex.equipment}</dd>
            <dt className="text-muted-foreground">Quién lo elige</dt>
            <dd>{quien.corto}</dd>
            <dt className="text-muted-foreground">Fases</dt>
            <dd>
              {ex.phases.length === 0
                ? "ninguna"
                : ex.phases
                    .map((p) => STRENGTH_PHASE_LABELS[p as StrengthPhase] ?? p)
                    .join(" · ")}
            </dd>
          </dl>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Esto es la clasificación de la doctrina, no la ficha: decide qué compone cada sesión.
            Vive en <code>lib/strength/catalog.ts</code> y se cambia por migración —{" "}
            <span className="text-foreground">la base lo impide aunque la pantalla se equivoque</span>
            , porque el GRANT de columna solo deja escribir nombre, aviso, régimen y media.
          </p>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const texto = [
                  `Cambio en el catálogo de gimnasio — ${ex.name} (${ex.code})`,
                  `patrón: ${ex.pattern}`,
                  `material: ${ex.equipment}`,
                  `prioridad: ${ex.priority} (${quien.corto})`,
                  `fases: ${ex.phases.join(", ") || "(ninguna)"}`,
                  "",
                  "Qué quiero cambiar: ",
                ].join("\n");
                void navigator.clipboard
                  .writeText(texto)
                  .then(() => toast.success("Copiado. Pégalo donde lo apuntes."))
                  .catch(() => toast.error("No hemos podido copiarlo al portapapeles."));
              }}
            >
              <Copy className="size-3.5" aria-hidden="true" />
              Copiar lo que habría que cambiar
            </Button>
          </div>
        </section>

        {/* ── EL AVISO QUE HOY NO EXISTE ──────────────────────────────── */}
        <section className="rounded-md border border-amber-500/45 bg-amber-500/10 p-3 text-xs leading-relaxed">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            Si se vuelve a sembrar el catálogo, esto se pisa
          </div>
          <p className="text-muted-foreground">
            El nombre, el aviso y el régimen que edites aquí se pierden si se reaplica la migración
            que siembra el catálogo (<code>20260807065810</code>, que hace{" "}
            <code>on conflict (code) do update set name, note, regimen</code>). La foto no: esa
            sobrevive porque no está en esa lista. Nadie ha perdido nada todavía — ninguna de las
            filas se ha editado nunca.
          </p>
        </section>
      </div>

      {/* ── BARRA DE GUARDAR ─────────────────────────────────────────── */}
      <div className="sticky bottom-0 border-t bg-background/95 px-5 py-3 backdrop-blur">
        {cambios.length > 0 ? (
          <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
            Vas a cambiar{" "}
            <span className="text-foreground">
              {cambios.map((c) => c.etiqueta).join(" y ")}
            </span>{" "}
            de este ejercicio. El catálogo es <span className="text-foreground">compartido</span>:
            lo verá cualquier entrenador de esta app, y el atleta en su ficha.
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button size="sm" disabled={saving || cambios.length === 0} onClick={() => setConfirmando(true)}>
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-3.5" aria-hidden="true" />
            )}
            Guardar
          </Button>
        </div>
      </div>

      {/* ── EL CARTEL. Quién lo ve, qué se rompe (contado), si se deshace ─ */}
      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {cambios.length === 1
                ? `Cambiar ${cambios[0]!.etiqueta} de «${ex.name}»`
                : `Cambiar ${cambios.map((c) => c.etiqueta).join(" y ")} de «${ex.name}»`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              El catálogo es compartido: esto lo verá cualquier entrenador de esta app, y el atleta
              en su ficha del ejercicio.{" "}
              {uso.ok
                ? usos === 0
                  ? "Ahora mismo no hay ninguna sesión prescrita con él, así que no cambia ningún entreno ya entregado."
                  : `Hay ${usos} ${usos === 1 ? "línea de sesión prescrita" : "líneas de sesión prescritas"} con él: las verás cambiadas.`
                : "No hemos podido contar las sesiones prescritas con él, así que no podemos decirte a cuántas afecta."}{" "}
              Para deshacerlo tendrías que volver a escribirlo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              onClick={(e) => {
                e.preventDefault();
                void guardar();
              }}
            >
              {saving ? "Guardando…" : "Sí, cambiarlo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export { EQUIPMENT_LABEL as GYM_EQUIPMENT_LABEL };
