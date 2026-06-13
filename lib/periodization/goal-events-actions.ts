"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Server actions del lado coach para CRUD de eventos objetivo de un atleta.
 *
 * RLS comprueba que el coach que llama está vinculado al atleta
 * (`athletes.coach_id = auth.uid()`); aquí sólo validamos forma y
 * revalidamos rutas.
 */

const PRIORITIES = new Set(["A", "B", "C"]);
const SPORTS = new Set([
  "triathlon",
  "run",
  "bike",
  "swim",
  "duathlon",
  "other",
]);
const DISTANCES = new Set([
  "sprint",
  "olympic",
  "70.3",
  "ironman",
  "half_marathon",
  "marathon",
  "5k",
  "10k",
  "ultra",
  "custom",
]);

export type CoachGoalEventActionResult =
  | { ok: true }
  | { ok: false; error: string };

interface GoalEventInput {
  name: string;
  event_date: string;
  priority: string;
  sport: string | null;
  distance: string | null;
  notes: string | null;
}

function readForm(formData: FormData): GoalEventInput {
  const trim = (v: FormDataEntryValue | null): string | null => {
    if (v == null) return null;
    const s = String(v).trim();
    return s.length === 0 ? null : s;
  };

  return {
    name: String(formData.get("name") ?? "").trim(),
    event_date: String(formData.get("event_date") ?? "").trim(),
    priority: String(formData.get("priority") ?? "").trim(),
    sport: trim(formData.get("sport")),
    distance: trim(formData.get("distance")),
    notes: trim(formData.get("notes")),
  };
}

function validate(input: GoalEventInput): string | null {
  if (input.name.length === 0) return "El nombre del evento es obligatorio.";
  if (input.name.length > 200) return "Nombre demasiado largo (máx. 200).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.event_date)) {
    return "La fecha del evento es obligatoria.";
  }
  if (!PRIORITIES.has(input.priority)) {
    return "Prioridad inválida (debe ser A, B o C).";
  }
  if (input.sport != null && !SPORTS.has(input.sport)) {
    return "Deporte inválido.";
  }
  if (input.distance != null && !DISTANCES.has(input.distance)) {
    return "Distancia inválida.";
  }
  return null;
}

export async function createCoachGoalEvent(
  athleteId: string,
  formData: FormData,
): Promise<CoachGoalEventActionResult> {
  const user = await requireUser();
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
  await requireUser();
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
    })
    .eq("id", id);

  if (error) {
    console.error("[updateCoachGoalEvent]", error);
    return { ok: false, error: error.message };
  }

  if (athleteId) revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

export async function deleteCoachGoalEvent(
  id: string,
  athleteId: string,
): Promise<CoachGoalEventActionResult> {
  await requireUser();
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
