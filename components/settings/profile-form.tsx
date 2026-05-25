"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfile } from "@/app/(app)/settings/actions";

interface ProfileFormProps {
  initialDisplayName: string;
  email: string;
}

export function ProfileForm({ initialDisplayName, email }: ProfileFormProps) {
  const [isPending, startTransition] = React.useTransition();
  const [displayName, setDisplayName] = React.useState(initialDisplayName);
  const [error, setError] = React.useState<string | null>(null);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateProfile(formData);
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Perfil actualizado");
    });
  }

  const isDirty = displayName.trim() !== initialDisplayName.trim();

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="display_name">Nombre</Label>
        <Input
          id="display_name"
          name="display_name"
          type="text"
          autoComplete="name"
          minLength={2}
          maxLength={80}
          required
          disabled={isPending}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Este es el nombre que verán los atletas y aparece en la barra lateral.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          value={email}
          readOnly
          disabled
          className="cursor-not-allowed"
        />
        <p className="text-xs text-muted-foreground">
          Para cambiar tu email contacta con el administrador.
        </p>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending || !isDirty}>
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
  );
}
