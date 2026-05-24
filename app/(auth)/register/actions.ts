"use server";

import { createClient } from "@/lib/supabase/server";
import { signUpSchema } from "@/lib/schemas";

export type SignUpResult =
  | { error: string }
  | { ok: true; email: string };

export async function signUp(formData: FormData): Promise<SignUpResult> {
  const raw = {
    display_name: String(formData.get("display_name") ?? ""),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };

  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.display_name },
    },
  });

  if (error) {
    const msg = error.message?.toLowerCase() ?? "";
    if (msg.includes("already registered") || msg.includes("already been")) {
      return {
        error:
          "Ya existe una cuenta con ese email. Prueba a iniciar sesión.",
      };
    }
    if (msg.includes("password")) {
      return {
        error: "La contraseña no cumple los requisitos mínimos.",
      };
    }
    return {
      error:
        "No hemos podido crear la cuenta. Inténtalo de nuevo en unos minutos.",
    };
  }

  return { ok: true, email: parsed.data.email };
}
