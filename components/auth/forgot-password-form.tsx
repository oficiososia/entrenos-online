"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestPasswordReset } from "@/app/(auth)/forgot-password/actions";

export function ForgotPasswordForm() {
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);

    startTransition(async () => {
      const result = await requestPasswordReset(formData);
      if (result.ok) {
        setSent(true);
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  }

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <CheckCircle2 className="size-8 text-accent" aria-hidden="true" />
        <p className="text-sm text-foreground">
          Si existe una cuenta con ese email, te hemos enviado un enlace para
          restablecer la contraseña. Revisa tu bandeja de entrada.
        </p>
        <Button
          variant="outline"
          className="w-full"
          render={<Link href="/login">Volver al inicio de sesión</Link>}
        />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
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
          aria-describedby={error ? "forgot-password-error" : undefined}
        />
      </div>

      {error ? (
        <p
          id="forgot-password-error"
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
            Enviando...
          </>
        ) : (
          "Enviar enlace de recuperación"
        )}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        <Link href="/login" className="hover:text-accent hover:underline">
          Volver al inicio de sesión
        </Link>
      </p>
    </form>
  );
}
