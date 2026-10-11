"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { updateAthlete } from "@/app/(app)/athletes/actions";

import {
  AthleteForm,
  type AthleteExperience,
  type AthleteFieldOrigins,
  type AthleteFormValues,
} from "./athlete-form";

interface AthleteEditCardProps {
  athleteId: string;
  defaultValues: Partial<AthleteFormValues>;
  photoUrl?: string | null;
  /** BD.4 — origen del último cambio por campo, para los badges en el form. */
  fieldOrigins?: AthleteFieldOrigins;
  /** Años por disciplina — se guardan con el mismo «Guardar cambios». */
  experience?: AthleteExperience;
}

/**
 * La ficha del atleta, editable en el sitio.
 *
 * Sustituye al diálogo modal que había antes, por dos motivos que se notan a
 * diario: el formulario es LARGO —disponibilidad, banda de volumen, limitadores
 * por disciplina, ciclo, material— y dentro de una ventana flotante se salía de
 * la pantalla; y obligaba a mantener los mismos datos DOS veces, en solo lectura
 * en el resumen y editables en el modal, que es donde se cuelan las
 * divergencias.
 *
 * Aquí se ve y se edita lo mismo, en un solo sitio.
 */
export function AthleteEditCard({
  athleteId,
  defaultValues,
  photoUrl,
  fieldOrigins,
  experience,
}: AthleteEditCardProps) {
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);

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
      toast.success("Ficha guardada");
      setDirty(false);
    });
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Ficha del atleta</CardTitle>
        <CardDescription>
          Sus datos, su disponibilidad y todo lo que el motor lee para armarle el
          plan. Los niveles por disciplina se ajustan en la tarjeta de al lado.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={handleSubmit}
          onChange={() => setDirty(true)}
          noValidate
        >
          <AthleteForm
            mode="edit"
            formId="edit-athlete-form"
            defaultValues={defaultValues}
            disabled={isPending}
            athleteId={athleteId}
            photoUrl={photoUrl ?? null}
            fieldOrigins={fieldOrigins}
            experience={experience}
          />

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          {/* Pegado abajo al hacer scroll: el formulario es largo y el botón
              tiene que estar a mano sin volver arriba ni bajar del todo. */}
          <div className="sticky bottom-0 z-10 mt-4 flex items-center justify-end gap-3 border-t bg-card/95 py-3 backdrop-blur">
            {dirty && !isPending ? (
              <span className="text-xs text-muted-foreground">
                Hay cambios sin guardar
              </span>
            ) : null}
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
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
