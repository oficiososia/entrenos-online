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
  athleteId: string;
  firstName: string;
  lastName: string;
  initialPhotoUrl: string | null;
}

const ACCEPTED_MIME = "image/jpeg,image/png,image/webp,image/avif";
const MAX_BYTES = 5 * 1024 * 1024;

export function AthletePhotoUploader({
  athleteId,
  firstName,
  lastName,
  initialPhotoUrl,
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
    <div className="flex flex-col gap-2 rounded-md border border-border bg-card/50 p-3">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Foto de perfil
      </span>
      <div className="flex items-center gap-4">
        <div className="relative">
          <div className="size-24 overflow-hidden rounded-full">
            <AthleteAvatar
              firstName={firstName}
              lastName={lastName}
              size="lg"
              photoUrl={displayedUrl}
              className="size-24 [&_[data-slot=avatar-fallback]]:text-2xl"
            />
          </div>
          {isPending ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
              <Loader2
                className="size-5 animate-spin text-foreground"
                aria-hidden="true"
              />
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_MIME}
            className="sr-only"
            onChange={handleFileChange}
            disabled={isPending}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePick}
              disabled={isPending}
            >
              <Upload aria-hidden="true" />
              {photoUrl ? "Cambiar foto" : "Subir foto"}
            </Button>
            {photoUrl ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleRemove}
                disabled={isPending}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 aria-hidden="true" />
                Quitar foto
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            JPG, PNG, WEBP o AVIF. Máx 5 MB.
          </p>
        </div>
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
    <div className="flex flex-col gap-2 rounded-md border border-border bg-card/50 p-3">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Foto de perfil
      </span>
      <div className="flex items-center gap-4">
        <div className="size-24 overflow-hidden rounded-full opacity-60">
          <AthleteAvatar
            firstName={firstName || "·"}
            lastName={lastName || "·"}
            size="lg"
            className="size-24 [&_[data-slot=avatar-fallback]]:text-2xl"
          />
        </div>
        <p className="max-w-xs text-xs text-muted-foreground">
          Guarda primero el atleta y luego sube su foto desde el perfil.
        </p>
      </div>
    </div>
  );
}
