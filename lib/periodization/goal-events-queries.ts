/**
 * Lectura de eventos objetivo de un atleta desde el lado entrenador (`fetchGoalEventsByAthlete`,
 * `fetchCoachAGoalEvents`, `nextAEventForAthlete`) y tipos de prioridad, deporte y distancia.
 * Lo llaman app/(app)/athletes/[id]/page.tsx, app/(app)/periodization/page.tsx, app/(app)/periodization/[id]/page.tsx
 * y lib/ai/periodization-draft-prompt.ts.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  deporteEventoONull,
  type DeporteEvento,
  type DistanciaEvento,
} from "./vocabulario-modalidad";

/**
 * Eventos objetivo del atleta visibles desde el lado coach.
 *
 * RLS asegura que sólo el coach asignado (athletes.coach_id = auth.uid())
 * o el propio atleta pueden leer/escribir. Estas funciones se llaman desde
 * server components y server actions que ya hicieron `requireUser()`.
 */

export type GoalPriority = "A" | "B" | "C";

/** `athlete_goal_events.sport` — vocabulario en vocabulario-modalidad.ts. */
export type GoalSport = DeporteEvento;

/** `athlete_goal_events.distance` — vocabulario en vocabulario-modalidad.ts. */
export type GoalDistance = DistanciaEvento;

export interface CoachGoalEvent {
  id: string;
  athlete_id: string;
  periodization_id: string | null;
  event_date: string;
  name: string;
  priority: GoalPriority;
  sport: GoalSport | null;
  distance: GoalDistance | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** CTL objetivo en la fecha del evento (Fase 1 copiloto de individualizacion). */
  target_ctl: number | null;
  /** TSB (forma) objetivo el dia del evento. Default +20 (D-G/D-D). */
  tsb_target_race_day: number;
}

function coercePriority(p: string): GoalPriority {
  return p === "A" || p === "B" || p === "C" ? p : "C";
}


const VALID_DISTANCES = new Set<string>([
  "sprint", "olympic", "70.3", "ironman",
  "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
]);

function coerceDistance(d: string | null): GoalDistance | null {
  if (!d) return null;
  return VALID_DISTANCES.has(d) ? (d as GoalDistance) : null;
}

function todayIsoLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface FetchCoachGoalEventsOpts {
  futureOnly?: boolean;
  todayIso?: string;
}

export async function fetchGoalEventsByAthlete(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  opts: FetchCoachGoalEventsOpts = {},
): Promise<CoachGoalEvent[]> {
  let q = supabase
    .from("athlete_goal_events")
    .select(
      "id, athlete_id, periodization_id, event_date, name, priority, sport, distance, notes, created_by, created_at, updated_at, target_ctl, tsb_target_race_day",
    )
    .eq("athlete_id", athleteId)
    .order("event_date", { ascending: true });

  if (opts.futureOnly) {
    const today = opts.todayIso ?? todayIsoLocal();
    q = q.gte("event_date", today);
  }

  const { data, error } = await q;
  if (error || !data) {
    if (error) console.error("[fetchGoalEventsByAthlete]", error);
    return [];
  }

  return data.map<CoachGoalEvent>((row) => ({
    id: row.id,
    // La consulta ya filtra por este atleta; desde que existen las carreras de
    // GRUPO la columna admite null, y el id pedido es el que vale.
    athlete_id: row.athlete_id ?? athleteId,
    periodization_id: (row as { periodization_id?: string | null }).periodization_id ?? null,
    event_date: row.event_date,
    name: row.name,
    priority: coercePriority(row.priority),
    sport: deporteEventoONull(row.sport),
    distance: coerceDistance((row as { distance?: string | null }).distance ?? null),
    notes: row.notes,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    target_ctl:
      (row as { target_ctl?: number | null }).target_ctl ?? null,
    tsb_target_race_day:
      (row as { tsb_target_race_day?: number | null }).tsb_target_race_day ??
      20,
  }));
}

/**
 * TODAS las carreras de prioridad A de los atletas del entrenador, en UNA
 * consulta. La usa la tabla de `/periodization` para resolver la columna
 * "Evento A" de N planes sin caer en un N+1 (una consulta por plan).
 *
 * No lleva filtro por entrenador: RLS ya acota `athlete_goal_events` a
 * `athletes.coach_id = auth.uid()` (política `goal_events_coach_modify`,
 * migración 20260603120000). Selecciona SOLO las cuatro columnas que necesita
 * el emparejamiento plan↔carrera (`selectPlanAEvent`, plan-list-rows.ts).
 */
export interface CoachAGoalEventsResult {
  events: Array<{
    id: string;
    athlete_id: string;
    periodization_id: string | null;
    event_date: string;
    name: string;
  }>;
  /**
   * `true` = no se pudo leer. Un `[]` aquí vacía la columna «Evento A» de
   * TODOS los planes de la lista a la vez, y una columna en blanco se lee
   * como «estos planes no apuntan a ninguna carrera» — que en su doctrina es
   * una afirmación gorda: la carrera A es lo que ordena la periodización
   * entera. Por eso entra en el aviso de la pantalla en vez de degradar
   * callando.
   */
  readError: boolean;
}

export async function fetchCoachAGoalEvents(
  supabase: SupabaseClient<Database>,
): Promise<CoachAGoalEventsResult> {
  const { data, error } = await supabase
    .from("athlete_goal_events")
    .select("id, athlete_id, periodization_id, event_date, name")
    .eq("priority", "A")
    // Las carreras de GRUPO (athlete_id null, `group_id`) no son de ningún
    // plan de esta lista: el emparejamiento plan↔carrera es por atleta.
    .not("athlete_id", "is", null)
    .order("event_date", { ascending: true });

  if (error || !data) {
    if (error) console.error("[fetchCoachAGoalEvents]", error);
    return { events: [], readError: true };
  }

  // El `.not(...)` de arriba ya las deja fuera; el filtro lo repite para que
  // el tipo lo sepa (la columna admite null desde las carreras de grupo).
  const events = data.flatMap((row) =>
    row.athlete_id == null ? [] : [{
    id: row.id,
    athlete_id: row.athlete_id,
    periodization_id:
      (row as { periodization_id?: string | null }).periodization_id ?? null,
    event_date: row.event_date,
    name: row.name,
  }]);

  return { events, readError: false };
}

export function nextAEventForAthlete(
  events: CoachGoalEvent[],
  todayIso: string,
): CoachGoalEvent | null {
  for (const e of events) {
    if (e.priority === "A" && e.event_date >= todayIso) return e;
  }
  return null;
}
