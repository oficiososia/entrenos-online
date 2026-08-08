import "server-only";

/**
 * assignment-context.ts — la SESIÓN citada dentro de un mensaje.
 *
 * El ancla (`coach_athlete_messages.assignment_id`) ya dice a qué sesión se
 * refiere un mensaje, pero un uuid no se puede pintar. Esto resuelve el ancla a
 * lo mínimo para que la burbuja muestre una tarjeta ("Series 4x400 · martes 5
 * ago · RPE 9/10 😖") y para que el compositor ofrezca sesiones que citar.
 *
 * POR QUÉ AQUÍ Y NO EN `lib/periodization/queries.ts`: aquello resuelve el plan
 * ENTERO (workouts, bloques, segmentos, overrides, fuerza) porque el calendario
 * lo necesita. Una cita solo necesita fecha, título, disciplina y el feedback
 * del atleta. Reusar la query gorda para pintar un chip traería medio plan por
 * cada burbuja anclada.
 *
 * Mismo contrato de fallo que el resto de `lib/messages/`: nunca lanza. Sin
 * contexto, la burbuja se pinta sin tarjeta — un mensaje sin adorno se lee
 * igual de bien; una excepción tira la bandeja entera.
 *
 * El TIPO y su presentación viven en `citation.ts`, que es puro: este fichero
 * es `server-only` y los componentes cliente no pueden importarlo.
 */

import type { CitedAssignment } from "@/lib/messages/citation";

export interface ContextSupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * `workout_assignments` tiene TRES claves ajenas a `workout_sessions`
 * (`session_id`, `override_warmup_session_id`, `override_cooldown_session_id`),
 * así que un embed `workout_sessions(...)` a secas es AMBIGUO y PostgREST lo
 * rechaza. Hay que nombrar la constraint.
 */
const SELECT = `
  id, scheduled_date, status, custom_description,
  athlete_rpe, athlete_feeling, athlete_feedback,
  workout_sessions!workout_assignments_session_id_fkey (
    name, disciplines ( code )
  ),
  workouts ( description )
`;

/** Tope del selector de sesiones a citar: el coach cita algo reciente, no de hace un año. */
const CITE_OPTIONS_LIMIT = 40;

function one(v: unknown): Record<string, unknown> | null {
  const value = Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function toCited(raw: unknown): CitedAssignment | null {
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string") return null;

  const session = one(r.workout_sessions);
  const workout = one(r.workouts);
  const discipline = one(session?.disciplines);

  // Título por orden de especificidad: el nombre que puso el coach a la sesión
  // manda sobre la descripción del workout, y ambas sobre el texto libre.
  const title =
    (typeof session?.name === "string" && session.name.trim()) ||
    (typeof workout?.description === "string" && workout.description.trim()) ||
    (typeof r.custom_description === "string" && r.custom_description.trim()) ||
    "Sesión";

  return {
    id: r.id,
    scheduledDate: String(r.scheduled_date ?? ""),
    title,
    disciplineCode:
      typeof discipline?.code === "string" ? discipline.code : null,
    status: typeof r.status === "string" ? r.status : null,
    rpe: typeof r.athlete_rpe === "number" ? r.athlete_rpe : null,
    feeling: typeof r.athlete_feeling === "string" ? r.athlete_feeling : null,
    note: typeof r.athlete_feedback === "string" ? r.athlete_feedback : null,
  };
}

/**
 * Resuelve las sesiones citadas por un conjunto de mensajes. UNA query para
 * todas las anclas del hilo (nunca una por burbuja).
 *
 * La RLS de `workout_assignments` ya acota lo visible: un id que no sea del
 * coach simplemente no vuelve, y su burbuja se pinta sin tarjeta.
 */
export async function fetchCitedAssignments(
  supabase: ContextSupabaseLike,
  assignmentIds: readonly string[],
): Promise<Map<string, CitedAssignment>> {
  const out = new Map<string, CitedAssignment>();
  const unique = [...new Set(assignmentIds.filter(Boolean))];
  if (unique.length === 0) return out;

  const { data, error } = await supabase
    .from("workout_assignments")
    .select(SELECT)
    .in("id", unique);

  if (error) {
    console.error("[fetchCitedAssignments]", error);
    return out;
  }

  for (const raw of (data ?? []) as unknown[]) {
    const cited = toCited(raw);
    if (cited) out.set(cited.id, cited);
  }
  return out;
}

/**
 * Sesiones del atleta que el coach puede CITAR al escribir, de la más reciente
 * hacia atrás.
 *
 * El filtro por atleta viaja por el embed `!inner` sobre la cadena
 * assignment → microcycle → mesocycle → periodization, que es donde vive
 * `athlete_id`. Es la misma cadena que resuelve `resolveAssignmentAnchor`, pero
 * en el sentido contrario (de atleta a sesiones).
 */
export async function fetchCitableAssignments(
  supabase: ContextSupabaseLike,
  athleteId: string,
): Promise<CitedAssignment[]> {
  const { data, error } = await supabase
    .from("workout_assignments")
    .select(
      `${SELECT},
       microcycles!inner (
         mesocycles!inner ( periodizations!inner ( athlete_id ) )
       )`,
    )
    .eq("microcycles.mesocycles.periodizations.athlete_id", athleteId)
    .order("scheduled_date", { ascending: false })
    .limit(CITE_OPTIONS_LIMIT);

  if (error) {
    console.error("[fetchCitableAssignments]", error);
    return [];
  }

  const out: CitedAssignment[] = [];
  for (const raw of (data ?? []) as unknown[]) {
    const cited = toCited(raw);
    if (cited) out.push(cited);
  }
  return out;
}
