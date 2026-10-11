"use server";

/**
 * Server action de «olvidé mi contraseña» (requestPasswordReset): valida el email con
 * zod y llama a Supabase Auth. Devuelve un estado de tres valores para poder
 * alimentar `useActionState`.
 *
 * La llama components/auth/forgot-password-form.tsx.
 */

import { createClient } from "@/lib/supabase/server";
import { forgotPasswordSchema } from "@/lib/schemas";

// Estado con 3 valores (no un booleano `ok`) para poder alimentar
// `useActionState` con un `initialState` explicito ("idle") ademas de los dos
// resultados posibles de la accion.
export type RequestPasswordResetState =
  | { status: "idle" }
  | { status: "sent" }
  | { status: "error"; error: string };

// `prevState` (primer parametro) es la firma que exige React `useActionState`
// para usar este Server Action directamente como `<form action={...}>` — ver
// el comentario equivalente en `app/(auth)/login/actions.ts` sobre por que
// esto importa para seguridad (POST garantizado, incluso pre-hidratacion).
export async function requestPasswordReset(
  _prevState: RequestPasswordResetState,
  formData: FormData,
): Promise<RequestPasswordResetState> {
  const raw = { email: String(formData.get("email") ?? "") };

  const parsed = forgotPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      error: parsed.error.issues[0]?.message ?? "Email no válido.",
    };
  }

  const supabase = await createClient();

  // Build absolute URL — server actions don't get one for free.
  // Prefer NEXT_PUBLIC_SITE_URL, fall back to VERCEL_URL, finally localhost.
  const base =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:3000";

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${base}/login`,
  });

  if (error) {
    // Supabase no distingue "email no existe" de otros fallos por diseño
    // (evita enumeración de cuentas): si llega un error aquí suele ser un
    // problema real (rate limit, servicio caído), no un email inexistente.
    console.error("[requestPasswordReset]", error);
    return {
      status: "error",
      error:
        "No hemos podido enviar el email ahora mismo. Inténtalo de nuevo en unos minutos.",
    };
  }

  return { status: "sent" };
}
