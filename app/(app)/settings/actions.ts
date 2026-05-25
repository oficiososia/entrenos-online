"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { profileUpdateSchema } from "@/lib/schemas";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

function firstZodMessage(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? "Datos del formulario no válidos.";
}

export async function updateProfile(
  formData: FormData,
): Promise<ActionResult> {
  const raw = {
    display_name: String(formData.get("display_name") ?? ""),
  };

  const parsed = profileUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.display_name })
    .eq("id", user.id);

  if (error) {
    console.error("[updateProfile]", error);
    return {
      ok: false,
      error: "No hemos podido guardar los cambios. Inténtalo de nuevo.",
    };
  }

  revalidatePath("/settings");
  revalidatePath("/", "layout");
  return { ok: true };
}
