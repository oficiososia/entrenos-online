"use server";

/**
 * Server action que guarda las notas privadas del entrenador sobre un atleta
 * (`athlete_coach_notes`, lib/athletes/notas-privadas.ts). Quién puede lo decide
 * la RLS de esa tabla: quien gestiona al atleta; el atleta nunca.
 *
 * Lo llama components/athletes/coach-notes-card.tsx.
 */

import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { guardarNotasPrivadas } from "@/lib/athletes/notas-privadas";
import { createClient } from "@/lib/supabase/server";

export async function saveCoachNotes(
  athleteId: string,
  notes: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireCoach();
  const supabase = await createClient();

  const { error } = await guardarNotasPrivadas(supabase, athleteId, notes);

  if (error) {
    console.error("[saveCoachNotes]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}
