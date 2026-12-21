"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilaDeLista, ListaAgrupada } from "@/components/ui/lista-agrupada";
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
      {/* La lista agrupada de iOS (pulido 21-dic-2026), como Cuenta: antes
          eran dos campos sueltos con su etiqueta encima. */}
      <ListaAgrupada titulo="Perfil" pie="Para cambiar tu email, contacta con el administrador.">
        <FilaDeLista etiqueta={<label htmlFor="display_name">Nombre</label>}>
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
            className="h-11 max-w-[60%] flex-[2] border-0 bg-transparent px-0 text-right text-[15px] shadow-none sm:max-w-xs dark:bg-transparent"
          />
        </FilaDeLista>
        <FilaDeLista etiqueta="Email">
          <span id="email" className="min-w-0 max-w-[65%] truncate text-right text-[15px] text-muted-foreground" title={email}>
            {email}
          </span>
        </FilaDeLista>
      </ListaAgrupada>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" className="min-h-11 px-5" disabled={isPending || !isDirty}>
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
