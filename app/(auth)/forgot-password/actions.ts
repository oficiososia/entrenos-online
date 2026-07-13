"use server";

import { createClient } from "@/lib/supabase/server";
import { forgotPasswordSchema } from "@/lib/schemas";

export type RequestPasswordResetResult = { ok: true } | { ok: false; error: string };

export async function requestPasswordReset(
  formData: FormData,
): Promise<RequestPasswordResetResult> {
  const raw = { email: String(formData.get("email") ?? "") };

  const parsed = forgotPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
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
      ok: false,
      error:
        "No hemos podido enviar el email ahora mismo. Inténtalo de nuevo en unos minutos.",
    };
  }

  return { ok: true };
}
