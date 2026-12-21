"use client";

import * as React from "react";
import { Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import {
  removeAthletePhoto,
  uploadAthletePhoto,
} from "@/app/(app)/athletes/actions";

interface AthletePhotoUploaderProps {
  /** Sobre la cabecera de marca: «Quitar foto» en blanco (el rojo no da contraste en el degradado). */
  sobreOscuro?: boolean;
  athleteId: string;
  firstName: string;
  lastName: string;
  initialPhotoUrl: string | null;
  /** Lo que va entre el avatar y los botones (en la cabecera: nombre y datos). */
  children?: React.ReactNode;
}

const ACCEPTED_MIME = "image/jpeg,image/png,image/webp,image/avif";
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * El avatar del atleta en la cabecera de su ficha (`app/(app)/athletes/[id]/page.tsx`)
 * con «Subir foto» / «Cambiar foto» y «Quitar foto» a la vista, junto a él.
 * Es el ÚNICO avatar de la ficha: antes había otro, más pequeño, repetido en
 * la tarjeta «Datos» solo para colgarle estos botones.
 */
export function AthletePhotoUploader({
  athleteId,
  firstName,
  lastName,
  initialPhotoUrl,
  children,
  sobreOscuro = false,
}: AthletePhotoUploaderProps) {
  const [photoUrl, setPhotoUrl] = React.useState<string | null>(
    initialPhotoUrl,
  );
  const [cacheBuster, setCacheBuster] = React.useState<number>(() =>
    initialPhotoUrl ? Date.now() : 0,
  );
  const [isPending, startTransition] = React.useTransition();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // URL final que se pinta — con cache buster para evitar mostrar la foto
  // antigua tras un cambio.
  const displayedUrl = React.useMemo(() => {
    if (!photoUrl) return null;
    if (cacheBuster === 0) return photoUrl;
    const sep = photoUrl.includes("?") ? "&" : "?";
    return `${photoUrl}${sep}t=${cacheBuster}`;
  }, [photoUrl, cacheBuster]);

  function handlePick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reseteamos el input para poder subir el mismo archivo dos veces seguidas
    // (por ejemplo tras un error). Lo hacemos antes del await para no perder
    // el evento.
    event.target.value = "";

    if (!file) return;

    if (!ACCEPTED_MIME.split(",").includes(file.type)) {
      toast.error("Formato no soportado. Usa JPG, PNG, WEBP o AVIF.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("La imagen supera el límite de 5 MB.");
      return;
    }

    const formData = new FormData();
    formData.append("photo", file);

    startTransition(async () => {
      const result = await uploadAthletePhoto(athleteId, formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      // Construimos la URL pública en cliente desde el path conocido — pero
      // la action revalida la página, así que el server traerá la URL fresca.
      // Para feedback inmediato usamos un object URL local con cache buster.
      const localPreview = URL.createObjectURL(file);
      setPhotoUrl(localPreview);
      setCacheBuster(Date.now());
      toast.success("Foto actualizada.");
    });
  }

  function handleRemove() {
    startTransition(async () => {
      const result = await removeAthletePhoto(athleteId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setPhotoUrl(null);
      setCacheBuster(0);
      toast.success("Foto eliminada.");
    });
  }

  return (
    // En el móvil, rejilla: el avatar a la izquierda del nombre y los botones
    // debajo del nombre (antes el `flex-wrap` subía el avatar encima, QA ENT-20).
    <div className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1 sm:flex sm:flex-wrap">
      <div className="relative row-span-2 shrink-0">
        <AthleteAvatar
          firstName={firstName}
          lastName={lastName}
          size="lg"
          photoUrl={displayedUrl}
        />
        {isPending ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
            <Loader2
              className="size-4 animate-spin text-foreground"
              aria-hidden="true"
            />
          </div>
        ) : null}
      </div>
      {children}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_MIME}
        className="sr-only"
        aria-label="Foto del atleta"
        tabIndex={-1}
        onChange={handleFileChange}
        disabled={isPending}
      />
      <div className="col-start-2 flex shrink-0 items-center gap-1">
        {/* El formato admitido va en el `title`: si el archivo no vale, el
            aviso lo dice con las mismas palabras. */}
        {/* Sobre la cabecera de marca, la pastilla blanca de la isla de
            acciones: el outline translúcido apenas se leía (pulido 21-dic). */}
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={handlePick}
          disabled={isPending}
          title="JPG, PNG, WEBP o AVIF. Máx 5 MB."
          className={
            sobreOscuro
              ? "border-transparent bg-card text-foreground shadow-[0_2px_8px_rgb(15_46_44/0.25)] hover:bg-card/90 dark:bg-card dark:hover:bg-card/90 pointer-coarse:min-h-11"
              : undefined
          }
        >
          <Upload aria-hidden="true" />
          {photoUrl ? "Cambiar foto" : "Subir foto"}
        </Button>
        {photoUrl ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleRemove}
            disabled={isPending}
            className={
              sobreOscuro
                ? "text-white hover:bg-white/15 hover:text-white"
                : "text-destructive hover:text-destructive"
            }
          >
            <Trash2 aria-hidden="true" />
            Quitar foto
          </Button>
        ) : null}
      </div>
    </div>
  );
}

interface AthletePhotoPlaceholderProps {
  firstName: string;
  lastName: string;
}

/**
 * Variante para el dialog de creación: no podemos subir la foto hasta que el
 * atleta existe (necesitamos su id), así que mostramos un placeholder con un
 * mensaje informativo.
 */
export function AthletePhotoPlaceholder({
  firstName,
  lastName,
}: AthletePhotoPlaceholderProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="opacity-60">
        <AthleteAvatar
          firstName={firstName || "·"}
          lastName={lastName || "·"}
          size="lg"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Guarda primero el atleta y luego sube su foto desde el perfil.
      </p>
    </div>
  );
}
