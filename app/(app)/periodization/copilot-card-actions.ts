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
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { apuntarCambioAMano } from "@/lib/temporada/ultimos-cambios-queries";

/**
 * Acciones de las tarjetas que pinta el copiloto (hoy solo en la biblioteca):
 * aceptar una asignación propuesta y leer el resumen de un entreno.
 *
 * Vivían en `app/(app)/chat/actions.ts`, junto a crear/renombrar/borrar
 * conversaciones del chat general. El chat general (`/chat`) se retiró el
 * 11-oct (sin uso desde el 8-ago); esas tres salieron con él y estas dos se
 * quedan aquí porque escriben en la periodización.
 */
export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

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
  await requireCoach();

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

  // «Últimos cambios» (M5): la sesión que escribe el copiloto es un cambio a
  // mano más; se apunta antes para que deshacer otro cambio no la borre sin avisar.
  await apuntarCambioAMano(supabase, { microcycleId: parsed.data.microcycle_id });
  const { data: created, error: insertErr } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: parsed.data.microcycle_id,
      scheduled_date: parsed.data.scheduled_date,
      workout_id: parsed.data.workout_id,
      // La acepta el entrenador: la semana pasa a ser suya y el motor se la
      // salta (semanas-del-entrenador.ts). Misma marca que assignWorkout.
      is_manual_override: true,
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
  await requireCoach();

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
