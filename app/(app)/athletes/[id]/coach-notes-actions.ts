"use server";

/**
 * Server action que guarda las notas privadas del entrenador sobre un atleta
 * (`athletes.coach_notes`), filtrando por `coach_id` del usuario autenticado.
 *
 * Lo llama components/athletes/coach-notes-card.tsx.
 */

import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function saveCoachNotes(
  athleteId: string,
  notes: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireCoach();
  const supabase = await createClient();

  const { error } = await supabase
    .from("athletes")
    .update({ coach_notes: notes || null })
    .eq("id", athleteId)
    .eq("coach_id", user.id);

  if (error) {
    console.error("[saveCoachNotes]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}
