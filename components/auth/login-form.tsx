"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn } from "@/app/(auth)/login/actions";

export function LoginForm() {
  // `action={formAction}` (en vez de `onSubmit` + `preventDefault`) es lo que
  // hace que el <form> siempre envie por POST, incluso si el usuario pulsa
  // "Entrar" antes de que React termine de hidratar: Next.js incrusta la
  // referencia al Server Action en el propio HTML servido, asi que el envio
  // nativo del navegador (el que ocurre pre-hidratacion) ya sabe hacer POST
  // en vez de caer al GET por defecto. Con `onSubmit`, ese envio nativo
  // ocurria ANTES de que el handler existiera — de ahi que email/password
  // acabasen en la query string (`/login?email=...&password=...`).
  const [state, formAction, isPending] = React.useActionState(
    signIn,
    undefined,
  );

  React.useEffect(() => {
    if (state?.error) {
      toast.error(state.error);
    }
  }, [state]);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isPending}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? "login-error" : undefined}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Contraseña</Label>
          <Link
            href="/forgot-password"
            className="touch-target text-xs text-muted-foreground hover:text-primary hover:underline"
          >
            Olvidé mi contraseña
          </Link>
        </div>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={6}
          disabled={isPending}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? "login-error" : undefined}
        />
      </div>

      {state?.error ? (
        <p
          id="login-error"
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Entrando...
          </>
        ) : (
          "Entrar"
        )}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        El acceso es por invitación. Si necesitas una cuenta, contacta con el
        administrador.
      </p>
    </form>
  );
}
