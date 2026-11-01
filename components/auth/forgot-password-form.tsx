"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  requestPasswordReset,
  type RequestPasswordResetState,
} from "@/app/(auth)/forgot-password/actions";

const initialState: RequestPasswordResetState = { status: "idle" };

export function ForgotPasswordForm() {
  // `action={formAction}` (en vez de `onSubmit` + `preventDefault`) garantiza
  // que el envio nativo del navegador — el que ocurre si el usuario pulsa
  // "Enviar" antes de que React hidrate — use POST. El mismo agujero que en
  // login-form.tsx aplicaba aqui: sin `method`/`action` en el <form>, ese
  // envio pre-hidratacion caia a GET y el email quedaba en
  // `/forgot-password?email=...`.
  const [state, formAction, isPending] = React.useActionState(
    requestPasswordReset,
    initialState,
  );

  React.useEffect(() => {
    if (state.status === "error") {
      toast.error(state.error);
    }
  }, [state]);

  if (state.status === "sent") {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <CheckCircle2 className="size-8 text-primary" aria-hidden="true" />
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
          aria-invalid={state.status === "error" ? true : undefined}
          aria-describedby={
            state.status === "error" ? "forgot-password-error" : undefined
          }
        />
      </div>

      {state.status === "error" ? (
        <p
          id="forgot-password-error"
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
            Enviando...
          </>
        ) : (
          "Enviar enlace de recuperación"
        )}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        <Link href="/login" className="touch-target hover:text-primary hover:underline">
          Volver al inicio de sesión
        </Link>
      </p>
    </form>
  );
}
