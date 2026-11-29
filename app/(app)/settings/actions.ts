"use server";

/**
 * Server actions de ajustes: actualizar el perfil del entrenador (updateProfile),
 * su proveedor de voz (updateVoiceProvider) y qué funciones en reserva vuelve a
 * mostrar (updateFuncionEnReserva, lógica en lib/ajustes/), todo sobre `profiles`;
 * y la aceptación del encargo del tratamiento (aceptarEncargoAction, art. 28).
 *
 * Las llaman components/settings/profile-form.tsx, voice-provider-card.tsx y
 * funciones-en-reserva-card.tsx; el tipo VoiceProvider lo importa
 * app/(app)/settings/page.tsx.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { getCurrentCoach, requireCoach } from "@/lib/auth";
import { profileUpdateSchema, firstZodMessage } from "@/lib/schemas";
import {
  esClaveFuncionEnReserva,
  type ClaveFuncionEnReserva,
} from "@/lib/ajustes/funciones-en-reserva";
import { guardarFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { aceptarEncargo } from "@/lib/consentimientos/encargo-queries";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const voiceProviderSchema = z.enum(["server", "browser"]);
export type VoiceProvider = z.infer<typeof voiceProviderSchema>;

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

  const user = await getCurrentCoach();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();
  // `.select("id")` devuelve las filas afectadas: las cuentas de atleta no
  // tienen fila en `profiles`, así que UPDATE devuelve un array vacío, no
  // genera error de Supabase y sin este check respondería { ok: true } con un
  // toast de éxito falso.
  const { data: updated, error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.display_name })
    .eq("id", user.id)
    .select("id");

  if (error) {
    console.error("[updateProfile]", error);
    return {
      ok: false,
      error: "No hemos podido guardar los cambios. Inténtalo de nuevo.",
    };
  }

  if (!updated || updated.length === 0) {
    return {
      ok: false,
      error:
        "Esta cuenta de atleta no tiene perfil de entrenador. Los cambios no se han guardado.",
    };
  }

  revalidatePath("/settings", "page");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateVoiceProvider(
  value: VoiceProvider,
): Promise<ActionResult> {
  const parsed = voiceProviderSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, error: "Valor no válido." };
  }

  const user = await getCurrentCoach();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ voice_provider: parsed.data })
    .eq("id", user.id);

  if (error) {
    console.error("[updateVoiceProvider]", error);
    return {
      ok: false,
      error: "No hemos podido guardar la preferencia.",
    };
  }

  revalidatePath("/settings", "page");
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Enciende o apaga una función en reserva (Ajustes › En reserva). Revalida el
 * layout entero: los puntos de entrada viven en la temporada de cada atleta
 * (menú «Más» y la Foto) y en /periodization/comparar.
 */
export async function updateFuncionEnReserva(
  clave: ClaveFuncionEnReserva,
  visible: boolean,
): Promise<ActionResult<{ visibles: ClaveFuncionEnReserva[] }>> {
  await requireCoach();
  if (!esClaveFuncionEnReserva(clave) || typeof visible !== "boolean") {
    return { ok: false, error: "Valor no válido." };
  }
  const res = await guardarFuncionEnReserva(clave, visible);
  if (!res.ok) return res;

  revalidatePath("/", "layout");
  return { ok: true, data: { visibles: res.visibles } };
}

/**
 * Acepta el ENCARGO DEL TRATAMIENTO (art. 28 RGPD; Ajustes › Cuenta). El
 * texto y la versión los pone el servidor (`lib/consentimientos/encargo.ts`),
 * nunca el navegador: la casilla solo dice «sí». Revalida Competiciones, que
 * no lanza sin él.
 */
export async function aceptarEncargoAction(acepto: boolean): Promise<ActionResult> {
  await requireCoach();
  if (acepto !== true) return { ok: false, error: "Marca la casilla para aceptar." };
  const res = await aceptarEncargo(await createClient());
  if (!res.ok) return res;
  revalidatePath("/settings", "page");
  revalidatePath("/competiciones", "layout");
  return { ok: true };
}
