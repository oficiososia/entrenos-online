"use server";

/**
 * Server actions del entrenador para crear, editar, borrar y upsertar eventos objetivo de un atleta
 * (`createCoachGoalEvent`, `updateCoachGoalEvent`, `upsertPeriodizationGoalEvent`, `deleteCoachGoalEvent`),
 * y para dar de alta la misma carrera a varios atletas (`createCoachGoalEventForAthletes`).
 * Las llaman components/athletes/athlete-goal-events-card.tsx y components/periodization/new-periodization-dialog.tsx,
 * edit-periodization-dialog.tsx y conversational-periodization.tsx.
 */

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { altaDeCarreraParaVarios, type InformeCarreraAtleta } from "@/lib/periodization/varios-atletas";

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
  periodization_id: string | null;
  /** CTL objetivo en la fecha del evento (Fase 1 copiloto de individualizacion). */
  target_ctl: number | null;
  /** TSB objetivo el dia del evento. Default +20 (D-G/D-D). */
  tsb_target_race_day: number;
}

function readForm(formData: FormData): GoalEventInput {
  const trim = (v: FormDataEntryValue | null): string | null => {
    if (v == null) return null;
    const s = String(v).trim();
    return s.length === 0 ? null : s;
  };

  const parseNumOrNull = (v: FormDataEntryValue | null): number | null => {
    const s = trim(v);
    if (s == null) return null;
    const n = Number.parseFloat(s.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };

  const tsbRaw = trim(formData.get("tsb_target_race_day"));
  const tsbParsed =
    tsbRaw != null ? Number.parseFloat(tsbRaw.replace(",", ".")) : NaN;

  return {
    name: String(formData.get("name") ?? "").trim(),
    event_date: String(formData.get("event_date") ?? "").trim(),
    priority: String(formData.get("priority") ?? "").trim(),
    sport: trim(formData.get("sport")),
    distance: trim(formData.get("distance")),
    notes: trim(formData.get("notes")),
    periodization_id: trim(formData.get("periodization_id")),
    target_ctl: parseNumOrNull(formData.get("target_ctl")),
    tsb_target_race_day: Number.isFinite(tsbParsed) ? tsbParsed : 20,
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
  if (input.target_ctl != null && (input.target_ctl < 0 || input.target_ctl > 300)) {
    return "El CTL objetivo no es válido.";
  }
  if (input.tsb_target_race_day < -100 || input.tsb_target_race_day > 100) {
    return "El TSB objetivo no es válido.";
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
  const user = await requireUser();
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

/**
 * Upserts the primary (priority A) goal event linked to a periodization.
 * If an event with this periodization_id already exists, updates it.
 * Otherwise inserts a new one.
 *
 * Called by EditPeriodizationDialog / NewPeriodizationDialog after saving
 * the periodization, so the AI engine always has an event to read.
 */
export async function upsertPeriodizationGoalEvent(
  periodizationId: string,
  athleteId: string,
  input: {
    name: string;
    event_date: string;
    priority: string;
    sport: string | null;
    distance: string | null;
    notes: string | null;
  },
): Promise<CoachGoalEventActionResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!periodizationId) return { ok: false, error: "Falta periodization_id." };
  if (!athleteId) return { ok: false, error: "Falta athleteId." };

  if (input.name.length === 0) return { ok: false, error: "El nombre del evento es obligatorio." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.event_date)) return { ok: false, error: "Fecha de evento inválida." };
  if (!PRIORITIES.has(input.priority)) return { ok: false, error: "Prioridad inválida." };
  if (input.sport != null && !SPORTS.has(input.sport)) return { ok: false, error: "Deporte inválido." };
  if (input.distance != null && !DISTANCES.has(input.distance)) return { ok: false, error: "Distancia inválida." };

  // Guarda server-side: la fecha del evento debe caer dentro de la ventana de
  // la periodizacion [start_date, end_date]. El dialogo clasico ya lo valida en
  // UI, pero ni el alta conversacional ni createPeriodization lo hacian server-side.
  const { data: periodization, error: perErr } = await supabase
    .from("periodizations")
    .select("start_date, end_date")
    .eq("id", periodizationId)
    .maybeSingle();

  if (perErr) {
    console.error("[upsertPeriodizationGoalEvent] periodization", perErr);
    return { ok: false, error: perErr.message };
  }
  if (!periodization) {
    return { ok: false, error: "No hemos encontrado la periodización." };
  }
  if (
    input.event_date < periodization.start_date ||
    input.event_date > periodization.end_date
  ) {
    return {
      ok: false,
      error: `La fecha del evento debe estar entre ${periodization.start_date} y ${periodization.end_date}.`,
    };
  }

  // Check if an event already exists for this periodization_id
  const { data: existing } = await supabase
    .from("athlete_goal_events")
    .select("id")
    .eq("periodization_id", periodizationId)
    .limit(1)
    .maybeSingle();

  if (existing) {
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
      .eq("id", existing.id);

    if (error) {
      console.error("[upsertPeriodizationGoalEvent] update", error);
      return { ok: false, error: error.message };
    }
  } else {
    const { error } = await supabase.from("athlete_goal_events").insert({
      athlete_id: athleteId,
      periodization_id: periodizationId,
      name: input.name,
      event_date: input.event_date,
      priority: input.priority,
      sport: input.sport,
      distance: input.distance,
      notes: input.notes,
      created_by: user.id,
    });

    if (error) {
      console.error("[upsertPeriodizationGoalEvent] insert", error);
      return { ok: false, error: error.message };
    }
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  revalidatePath(`/periodization/${periodizationId}`, "page");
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
