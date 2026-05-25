"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

const renameSchema = z.object({
  id: z.string().uuid(),
  title: z
    .string()
    .trim()
    .min(1, "El título no puede estar vacío")
    .max(120, "El título es demasiado largo"),
});

const idSchema = z.object({ id: z.string().uuid() });

/* -------------------------------------------------------------------------- */
/* createConversation                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Creates a new conversation owned by the current user and redirects the
 * browser to `/chat/[id]`. Throws (via redirect) on success; returns an
 * `ActionResult` only on failure.
 */
export async function createConversation(): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_conversations")
    .insert({ user_id: user.id })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[createConversation]", error);
    return {
      ok: false,
      error: "No hemos podido crear la conversación.",
    };
  }

  revalidatePath("/chat");
  redirect(`/chat/${data.id}`);
}

/* -------------------------------------------------------------------------- */
/* renameConversation                                                          */
/* -------------------------------------------------------------------------- */

export async function renameConversation(
  id: string,
  title: string,
): Promise<ActionResult> {
  await requireUser();
  const parsed = renameSchema.safeParse({ id, title });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos no válidos.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_conversations")
    .update({ title: parsed.data.title })
    .eq("id", parsed.data.id);

  if (error) {
    console.error("[renameConversation]", error);
    return { ok: false, error: "No hemos podido renombrar la conversación." };
  }

  revalidatePath("/chat");
  revalidatePath(`/chat/${parsed.data.id}`);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* deleteConversation                                                          */
/* -------------------------------------------------------------------------- */

export async function deleteConversation(id: string): Promise<ActionResult> {
  await requireUser();
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) {
    return { ok: false, error: "ID no válido." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_conversations")
    .delete()
    .eq("id", parsed.data.id);

  if (error) {
    console.error("[deleteConversation]", error);
    return { ok: false, error: "No hemos podido borrar la conversación." };
  }

  revalidatePath("/chat");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* acceptAssignment                                                            */
/* -------------------------------------------------------------------------- */

const acceptAssignmentSchema = z.object({
  microcycle_id: z.string().uuid(),
  scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workout_id: z.number().int().positive(),
});

export async function acceptAssignment(payload: {
  microcycle_id: string;
  scheduled_date: string;
  workout_id: number;
}): Promise<ActionResult<{ assignment_id: string; periodization_id: string }>> {
  await requireUser();

  const parsed = acceptAssignmentSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos no válidos.",
    };
  }

  const supabase = await createClient();

  // Lookup the microcycle to find periodization for revalidation.
  const { data: micro, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycles ( periodization_id )")
    .eq("id", parsed.data.microcycle_id)
    .maybeSingle();

  if (microErr || !micro) {
    return { ok: false, error: "Microciclo no encontrado." };
  }

  const { data: created, error: insertErr } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: parsed.data.microcycle_id,
      scheduled_date: parsed.data.scheduled_date,
      workout_id: parsed.data.workout_id,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[acceptAssignment]", insertErr);
    return { ok: false, error: "No hemos podido crear la asignación." };
  }

  const meso = micro.mesocycles as unknown as
    | { periodization_id: string }
    | null;
  const periodizationId = meso?.periodization_id ?? "";

  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`);
  }

  return {
    ok: true,
    assignment_id: created.id,
    periodization_id: periodizationId,
  };
}
