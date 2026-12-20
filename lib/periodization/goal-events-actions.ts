"use server";

/**
 * Server actions del entrenador para crear, editar y borrar eventos objetivo de un atleta
 * (`createCoachGoalEvent`, `updateCoachGoalEvent`, `deleteCoachGoalEvent`),
 * y para dar de alta la misma carrera a varios atletas (`createCoachGoalEventForAthletes`).
 * Las llama components/athletes/athlete-goal-events-card.tsx. (`upsertPeriodizationGoalEvent`,
 * la carrera de un plan, se borró sin llamante el 20-dic-2026 con el arnés
 * `scripts/eval/build-plans-v2.ts`, su último usuario.)
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { altaDeCarreraParaVarios, type InformeCarreraAtleta } from "@/lib/periodization/varios-atletas";
import {
  readGoalEventForm as readForm,
  validateGoalEvent as validate,
} from "@/lib/periodization/goal-event-form";

/**
 * Server actions del lado coach para CRUD de eventos objetivo de un atleta.
 *
 * RLS comprueba que el coach que llama está vinculado al atleta
 * (`athletes.coach_id = auth.uid()`); aquí sólo validamos forma y
 * revalidamos rutas.
 */

export type CoachGoalEventActionResult =
  | { ok: true }
  | { ok: false; error: string };

export async function createCoachGoalEvent(
  athleteId: string,
  formData: FormData,
): Promise<CoachGoalEventActionResult> {
  const user = await requireCoach();
  const supabase = await createClient();

  if (!athleteId) return { ok: false, error: "Falta athleteId." };

  const input = readForm(formData);
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const { error } = await supabase.from("athlete_goal_events").insert({
    athlete_id: athleteId,
    name: input.name,
    event_date: input.event_date,
    priority: input.priority,
    sport: input.sport,
    distance: input.distance,
    notes: input.notes,
    created_by: user.id,
    periodization_id: input.periodization_id ?? null,
    target_ctl: input.target_ctl,
    tsb_target_race_day: input.tsb_target_race_day,
  });

  if (error) {
    console.error("[createCoachGoalEvent]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

export async function updateCoachGoalEvent(
  id: string,
  athleteId: string,
  formData: FormData,
): Promise<CoachGoalEventActionResult> {
  await requireCoach();
  const supabase = await createClient();

  if (!id) return { ok: false, error: "Falta id del evento." };

  const input = readForm(formData);
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const { error } = await supabase
    .from("athlete_goal_events")
    .update({
      name: input.name,
      event_date: input.event_date,
      priority: input.priority,
      sport: input.sport,
      distance: input.distance,
      notes: input.notes,
      target_ctl: input.target_ctl,
      tsb_target_race_day: input.tsb_target_race_day,
    })
    .eq("id", id);

  if (error) {
    console.error("[updateCoachGoalEvent]", error);
    return { ok: false, error: error.message };
  }

  if (athleteId) revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

/**
 * Da de alta la MISMA carrera (A/B/C) para VARIOS atletas de una vez — el
 * «grupo» mínimo sin crear todavía el concepto de grupo. Misma validación que
 * `createCoachGoalEvent`; la escritura (una por atleta, sin duplicar la que ya
 * tenga) vive en lib/periodization/varios-atletas.ts. RLS sigue decidiendo qué
 * atletas son suyos: uno ajeno sale como error en su fila del informe.
 */
export async function createCoachGoalEventForAthletes(
  athleteIds: readonly string[],
  formData: FormData,
): Promise<{ ok: true; data: InformeCarreraAtleta[] } | { ok: false; error: string }> {
  const user = await requireCoach();
  const ids = [...new Set(athleteIds)].filter((id) => typeof id === "string" && id.length > 0);
  if (ids.length === 0) return { ok: false, error: "Elige al menos un atleta." };
  if (ids.length > 50) return { ok: false, error: "Como mucho 50 atletas de una vez." };

  const input = readForm(formData);
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const supabase = await createClient();
  const informe = await altaDeCarreraParaVarios(supabase, user.id, ids, {
    name: input.name,
    event_date: input.event_date,
    priority: input.priority,
    sport: input.sport,
    distance: input.distance,
    notes: input.notes,
    target_ctl: input.target_ctl,
    tsb_target_race_day: input.tsb_target_race_day,
  });
  for (const r of informe) {
    if (r.estado === "creada") revalidatePath(`/athletes/${r.athleteId}`, "page");
  }
  return { ok: true, data: informe };
}

export async function deleteCoachGoalEvent(
  id: string,
  athleteId: string,
): Promise<CoachGoalEventActionResult> {
  await requireCoach();
  const supabase = await createClient();

  if (!id) return { ok: false, error: "Falta id del evento." };

  const { error } = await supabase
    .from("athlete_goal_events")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("[deleteCoachGoalEvent]", error);
    return { ok: false, error: error.message };
  }

  if (athleteId) revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}
