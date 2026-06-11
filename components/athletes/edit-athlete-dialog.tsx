"use client";

import * as React from "react";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { updateAthlete } from "@/app/(app)/athletes/actions";

import {
  AthleteForm,
  type AthleteFieldOrigins,
  type AthleteFormValues,
} from "./athlete-form";

interface EditAthleteDialogProps {
  athleteId: string;
  defaultValues: Partial<AthleteFormValues>;
  photoUrl?: string | null;
  /** BD.4 — origen del último cambio por campo, para los badges en el form. */
  fieldOrigins?: AthleteFieldOrigins;
}

export function EditAthleteDialog({
  athleteId,
  defaultValues,
  photoUrl,
  fieldOrigins,
}: EditAthleteDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateAthlete(athleteId, formData);
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Atleta actualizado");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Pencil aria-hidden="true" />
            Editar
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar atleta</DialogTitle>
          <DialogDescription>
            Actualiza los datos básicos. Los niveles se gestionan desde el
            perfil.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate>
          <AthleteForm
            mode="edit"
            formId="edit-athlete-form"
            defaultValues={defaultValues}
            disabled={isPending}
            athleteId={athleteId}
            photoUrl={photoUrl ?? null}
            fieldOrigins={fieldOrigins}
          />

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Guardando…
                </>
              ) : (
                "Guardar cambios"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
