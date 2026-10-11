"use server";

/**
 * Server actions del chat: crear, renombrar y borrar conversaciones, aceptar una
 * asignación propuesta en el chat (acceptAssignment) y leer el resumen de un
 * entreno (getWorkoutSummary). Expone también el tipo `ActionResult` que reutiliza
 * app/(app)/library/copilot-thread-actions.ts.
 *
 * Las llaman components/chat/ (chat-header, new-conversation-button,
 * chat-message, proposal-batch-card).
 */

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
    .insert({ user_id: user.id, surface: "chat" })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[createConversation]", error);
    return {
      ok: false,
      error: "No hemos podido crear la conversación.",
    };
  }

  revalidatePath("/chat", "page");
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

  revalidatePath("/chat", "page");
  revalidatePath(`/chat/${parsed.data.id}`, "page");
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

  revalidatePath("/chat", "page");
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
    revalidatePath(`/periodization/${periodizationId}`, "page");
  }

  return {
    ok: true,
    assignment_id: created.id,
    periodization_id: periodizationId,
  };
}

/* -------------------------------------------------------------------------- */
/* getWorkoutSummary                                                           */
/* -------------------------------------------------------------------------- */

export interface WorkoutSummary {
  id: number;
  description: string;
  variation_index: number;
  discipline: string | null;
  zone: string | null;
  objective: string | null;
  level: number | null;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
}

const workoutIdSchema = z.number().int().positive();

/**
 * Lectura ligera de un workout para hidratar tarjetas en el chat (p.ej.
 * propuestas de un batch que no embeben el resumen del workout). RLS aplica.
 */
export async function getWorkoutSummary(
  workoutId: number,
): Promise<ActionResult<{ workout: WorkoutSummary }>> {
  await requireUser();

  const parsed = workoutIdSchema.safeParse(workoutId);
  if (!parsed.success) {
    return { ok: false, error: "ID de workout no válido." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workouts")
    .select(
      `id, description, variation_index,
       workout_blocks (
         target_duration_seconds, target_volume_meters,
         disciplines ( code ),
         zones ( code ),
         objectives ( code ),
         athlete_levels ( n )
       )`,
    )
    .eq("id", parsed.data)
    .maybeSingle();

  if (error || !data) {
    console.error("[getWorkoutSummary]", error);
    return { ok: false, error: "Workout no encontrado." };
  }

  const block = data.workout_blocks as unknown as {
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    disciplines: { code: string } | null;
    zones: { code: string } | null;
    objectives: { code: string } | null;
    athlete_levels: { n: number } | null;
  } | null;

  return {
    ok: true,
    workout: {
      id: data.id,
      description: data.description,
      variation_index: data.variation_index,
      discipline: block?.disciplines?.code ?? null,
      zone: block?.zones?.code ?? null,
      objective: block?.objectives?.code ?? null,
      level: block?.athlete_levels?.n ?? null,
      target_duration_seconds: block?.target_duration_seconds ?? null,
      target_volume_meters: block?.target_volume_meters ?? null,
    },
  };
}
