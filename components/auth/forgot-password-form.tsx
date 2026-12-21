"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { claseBotonDeAcceso, claseCampoDeAcceso } from "@/components/auth/panel-de-acceso";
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
          className="boton-lupa h-12 w-full rounded-full text-[15px] font-semibold"
          render={<Link href="/login">Volver al inicio de sesión</Link>}
        />
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email" className="text-[15px]">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          className={claseCampoDeAcceso}
          autoComplete="email"
          spellCheck={false}
          autoCapitalize="none"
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
          className="rounded-[14px] border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <Button type="submit" className={claseBotonDeAcceso} disabled={isPending}>
        {isPending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Enviando…
          </>
        ) : (
          <>
            Enviar enlace de recuperación
            <ArrowRight className="boton-lupa-icono size-4" aria-hidden="true" />
          </>
        )}
      </Button>

      <p className="m-0 text-center text-[13px]">
        <Link href="/login" className="touch-target font-medium text-acento hover:underline">
          Volver al inicio de sesión
        </Link>
      </p>
    </form>
  );
}
