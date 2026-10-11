"use server";

/**
 * Server action de inicio de sesión (signIn): valida las credenciales con zod, entra
 * con Supabase Auth y redirige; devuelve `{ error }` si falla.
 *
 * La llama components/auth/login-form.tsx.
 */

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { signInSchema } from "@/lib/schemas";

export type SignInResult = { error: string } | undefined;

// `prevState` (primer parametro) es la firma que exige React `useActionState`
// para poder usar este Server Action directamente como `<form action={...}>`
// — es lo que hace que el formulario funcione incluso ANTES de hidratar
// (siempre por POST, nunca en la URL). No se usa dentro de la funcion.
export async function signIn(
  _prevState: SignInResult,
  formData: FormData,
): Promise<SignInResult> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };

  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    // Supabase devuelve "Invalid login credentials" cuando el email/contraseña
    // no coinciden. Traducimos mensajes habituales.
    const msg = error.message?.toLowerCase() ?? "";
    if (msg.includes("invalid login")) {
      return { error: "Email o contraseña incorrectos. Vuelve a intentarlo." };
    }
    if (msg.includes("email not confirmed")) {
      return {
        error:
          "Tu email aún no está confirmado. Revisa tu bandeja para activar la cuenta.",
      };
    }
    return {
      error:
        "No hemos podido iniciar sesión. Inténtalo de nuevo en unos minutos.",
    };
  }

  redirect("/dashboard");
}
