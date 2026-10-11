"use server";

/**
 * Server action que guarda la FC umbral y la FC máxima del atleta en
 * `athlete_physiology` con un upsert parcial (solo esas dos columnas). Existe
 * aparte de `upsertAthleteThreshold` (athletes/actions.ts) porque el resto de la
 * fila lo alimenta ese espejo de `athlete_thresholds` y un guardado de fila completa lo pisaría.
 *
 * Lo llama components/athletes/athlete-thresholds-card.tsx.
 */

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type SaveResult = { ok: true } | { ok: false; error: string };

/**
 * Guarda FC umbral / FC máxima del atleta en `athlete_physiology`.
 *
 * Panel unificado de umbrales (Hallazgo #8 Review 2.0): esta action SOLO toca
 * las dos columnas de FC. El resto de la fila (`ftp_watts`,
 * `threshold_pace_s_per_km`, `css_swim_s_per_100m`) lo alimenta
 * `upsertAthleteThreshold` como espejo de `athlete_thresholds` — por eso aquí
 * se usa un upsert PARCIAL (PostgREST solo actualiza las columnas presentes
 * en el payload) y no el guardado de fila completa del antiguo
 * `saveAthletePhysiology`, que clobbearía los valores espejados.
 *
 * `null` limpia el campo (la FC no tiene otro alimentador en la app del
 * coach, así que vaciar el input es la única forma de borrarla).
 */
export async function upsertAthleteHeartRates(input: {
  athleteId: string;
  thresholdHr: number | null;
  maxHr: number | null;
}): Promise<SaveResult> {
  const { athleteId, thresholdHr, maxHr } = input;

  for (const [label, value] of [
    ["FC umbral", thresholdHr],
    ["FC máxima", maxHr],
  ] as const) {
    if (value == null) continue;
    if (!Number.isInteger(value) || value < 30 || value > 260) {
      return {
        ok: false,
        error: `${label} no válida. Usa un entero entre 30 y 260 lpm.`,
      };
    }
  }

  const user = await requireUser();
  const supabase = await createClient();

  // RLS solo deja ver los atletas del coach — verificamos ownership.
  const { data: athlete, error: athleteErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .maybeSingle();
  if (athleteErr) return { ok: false, error: athleteErr.message };
  if (!athlete)
    return { ok: false, error: "Atleta no encontrado o sin permiso." };

  const { error } = await supabase.from("athlete_physiology").upsert(
    {
      athlete_id: athleteId,
      threshold_hr: thresholdHr,
      max_hr: maxHr,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    },
    { onConflict: "athlete_id" },
  );

  if (error) {
    console.error("[upsertAthleteHeartRates]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  revalidatePath(`/athletes/${athleteId}/analysis`, "page");
  return { ok: true };
}
