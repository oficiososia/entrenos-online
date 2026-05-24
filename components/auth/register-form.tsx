"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signUp } from "@/app/(auth)/register/actions";

export function RegisterForm() {
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [successEmail, setSuccessEmail] = React.useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);

    startTransition(async () => {
      const result = await signUp(formData);
      if ("error" in result) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      setSuccessEmail(result.email);
      toast.success("Cuenta creada. Revisa tu email para confirmarla.");
    });
  }

  if (successEmail) {
    return (
      <div
        role="status"
        className="flex flex-col gap-3 rounded-md border border-border bg-muted/30 p-4 text-sm"
      >
        <div className="flex items-center gap-2 text-foreground">
          <CheckCircle2 className="size-4 text-accent" aria-hidden />
          <span className="font-medium">Te enviamos un email de confirmación</span>
        </div>
        <p className="text-muted-foreground">
          Hemos enviado un enlace de activación a{" "}
          <span className="font-medium text-foreground">{successEmail}</span>.
          Revisa tu bandeja (y la carpeta de spam) para confirmar tu cuenta.
        </p>
        <p className="text-muted-foreground">
          Una vez confirmada, podrás{" "}
          <Link
            href="/login"
            className="font-medium text-foreground hover:text-accent hover:underline"
          >
            iniciar sesión
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="display_name">Nombre</Label>
        <Input
          id="display_name"
          name="display_name"
          type="text"
          autoComplete="name"
          required
          minLength={2}
          disabled={isPending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "register-error" : undefined}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isPending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "register-error" : undefined}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Contraseña</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          disabled={isPending}
          aria-invalid={error ? true : undefined}
          aria-describedby="password-hint register-error"
        />
        <p id="password-hint" className="text-xs text-muted-foreground">
          Mínimo 8 caracteres.
        </p>
      </div>

      {error ? (
        <p
          id="register-error"
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Creando cuenta...
          </>
        ) : (
          "Crear cuenta"
        )}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link
          href="/login"
          className="font-medium text-foreground hover:text-accent hover:underline"
        >
          Iniciar sesión
        </Link>
      </p>
    </form>
  );
}
