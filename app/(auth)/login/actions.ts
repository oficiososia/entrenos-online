"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { signInSchema } from "@/lib/schemas";

export type SignInResult = { error: string } | undefined;

export async function signIn(formData: FormData): Promise<SignInResult> {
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
