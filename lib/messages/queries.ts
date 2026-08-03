import "server-only";

/**
 * queries.ts — LECTURA del canal coach<->atleta (`coach_athlete_messages`,
 * migración 20260803170000).
 *
 * Todo lo de aquí es SELECT bajo RLS: `cam_coach_read` para el coach,
 * `cam_athlete_read` para el atleta. No hay ninguna query que dependa de quién
 * llama — la policy ya decide qué filas existen para cada uno, así que las
 * mismas funciones sirven a las dos superficies.
 *
 * DEPLOY-GATED (fail-soft integral). Este código llega a producción ANTES de
 * aplicar la migración, y además comparte BD con la app hermana: cualquier
 * SELECT contra la tabla puede responder 42P01/PGRST205. El contrato es
 * explícito y distinto según a quién sirva la función:
 *
 *   - Las lecturas de HILO devuelven `null` = "la feature no está disponible":
 *     la UI oculta la conversación entera (nunca pinta un hilo vacío que
 *     parezca "aquí no habéis hablado" cuando en realidad no hay tabla).
 *   - Los agregados de BADGE devuelven vacío (`Map`/`{}`) = "no hay
 *     no-leídos": el roster y el calendario se pintan exactamente igual que
 *     antes de la feature. Un badge de menos no rompe una pantalla; una
 *     excepción sí.
 *
 * En ninguno de los dos casos se lanza: la página del roster, el plan y
 * /perfil siguen funcionando con la tabla sin aplicar.
 */

import { isMissingRelationError } from "@/lib/periodization/validation-queue";
import {
  groupUnreadByAssignment,
  isSenderRole,
  type CoachAthleteMessage,
  type ThreadKey,
  type UnreadByAssignment,
  type UnreadByAthlete,
} from "@/lib/messages/types";

/** Cliente mínimo que necesitan estas funciones — inyectable en tests (mismo
 *  truco que `SupabaseLike` en lib/periodization/coach-week-pattern.ts). */
export interface MessagesSupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

const TABLE = "coach_athlete_messages";
const ROW_COLUMNS =
  "id, athlete_id, assignment_id, sender_user_id, sender_role, body, created_at, read_at";

/** Tope defensivo de filas por hilo: una conversación 1:1 sobre UNA sesión no
 *  llega ni de lejos, y evita que un canal patológico tire la petición. */
const THREAD_LIMIT = 200;

/** Tope de filas del ventaneo de canal (`/perfil`, historial reciente). */
const CHANNEL_WINDOW_LIMIT = 300;

/* -------------------------------------------------------------------------- */
/* Normalización                                                              */
/* -------------------------------------------------------------------------- */

/** Convierte filas crudas de PostgREST en `CoachAthleteMessage`, descartando
 *  las que no cumplen el contrato (un `sender_role` desconocido significaría
 *  esquema por delante del código: mejor ignorar la fila que romper el hilo). */
function toMessages(rows: unknown[]): CoachAthleteMessage[] {
  const out: CoachAthleteMessage[] = [];
  for (const raw of rows) {
    const r = raw as Record<string, unknown>;
    if (!isSenderRole(r.sender_role)) continue;
    if (typeof r.id !== "string" || typeof r.body !== "string") continue;
    out.push({
      id: r.id,
      athlete_id: String(r.athlete_id ?? ""),
      assignment_id: (r.assignment_id as string | null) ?? null,
      sender_user_id: (r.sender_user_id as string | null) ?? null,
      sender_role: r.sender_role,
      body: r.body,
      created_at: String(r.created_at ?? ""),
      read_at: (r.read_at as string | null) ?? null,
    });
  }
  return out;
}

/** Un error de lectura solo se registra si NO es "la tabla todavía no existe"
 *  (ese caso es el camino deploy-gated esperado, no un fallo). */
function logUnexpected(
  tag: string,
  error: { code?: string | null; message?: string | null },
): void {
  const normalized = { code: error.code ?? "", message: error.message ?? "" };
  if (!isMissingRelationError(normalized)) console.error(tag, error);
}

/* -------------------------------------------------------------------------- */
/* Hilos                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Hilo completo de una coordenada `(atleta, ancla)`, en orden cronológico.
 *
 * `assignmentId: null` es el hilo SUELTO (F2), no "todo el canal": se filtra
 * con `is("assignment_id", null)`, no se omite el filtro.
 *
 * Devuelve `null` si la tabla no está desplegada o la lectura falla — la UI
 * debe ocultar la conversación, nunca mostrarla vacía.
 */
export async function fetchThread(
  supabase: MessagesSupabaseLike,
  key: ThreadKey,
): Promise<CoachAthleteMessage[] | null> {
  let query = supabase
    .from(TABLE)
    .select(ROW_COLUMNS)
    .eq("athlete_id", key.athleteId);

  query =
    key.assignmentId === null
      ? query.is("assignment_id", null)
      : query.eq("assignment_id", key.assignmentId);

  const { data, error } = await query
    .order("created_at", { ascending: true })
    .limit(THREAD_LIMIT);

  if (error) {
    logUnexpected("[fetchThread]", error);
    return null;
  }
  if (!data) return null;
  return toMessages(data as unknown[]);
}

/**
 * Ventana reciente del canal COMPLETO de un atleta (con y sin ancla), para la
 * card de `/perfil`. `days` acota el histórico; el orden es cronológico para
 * que la card lo agrupe por ancla sin reordenar.
 *
 * Mismo contrato de fallo que `fetchThread`: `null` = ocultar la card.
 */
export async function fetchChannelWindow(
  supabase: MessagesSupabaseLike,
  athleteId: string,
  days: number,
): Promise<CoachAthleteMessage[] | null> {
  const since = new Date(Date.now() - days * 86400000).toISOString();

  const { data, error } = await supabase
    .from(TABLE)
    .select(ROW_COLUMNS)
    .eq("athlete_id", athleteId)
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(CHANNEL_WINDOW_LIMIT);

  if (error) {
    logUnexpected("[fetchChannelWindow]", error);
    return null;
  }
  if (!data) return null;
  return toMessages(data as unknown[]);
}

/* -------------------------------------------------------------------------- */
/* Agregados de no-leídos (badges)                                             */
/* -------------------------------------------------------------------------- */

/**
 * BATCH del roster: cuántos mensajes del ATLETA quedan sin leer, por atleta.
 *
 * UNA sola query para los N atletas del roster (nunca N queries), servida
 * íntegramente por el índice parcial `cam_unread_idx (athlete_id, sender_role)
 * where read_at is null`: el prefijo del índice es exactamente el filtro. El
 * `group by` se hace en memoria porque PostgREST no expone agregados sin vista
 * y las filas no leídas están acotadas por definición (son las pendientes, no
 * el histórico).
 *
 * Fail-soft: `Map` vacío ante tabla ausente o cualquier error — el roster se
 * pinta igual que antes de la feature.
 */
export async function fetchUnreadByAthlete(
  supabase: MessagesSupabaseLike,
  athleteIds: readonly string[],
): Promise<UnreadByAthlete> {
  const out: UnreadByAthlete = new Map();
  if (athleteIds.length === 0) return out;

  const { data, error } = await supabase
    .from(TABLE)
    .select("athlete_id")
    .in("athlete_id", athleteIds as string[])
    .eq("sender_role", "athlete")
    .is("read_at", null);

  if (error) {
    logUnexpected("[fetchUnreadByAthlete]", error);
    return out;
  }

  for (const raw of (data ?? []) as Array<{ athlete_id?: unknown }>) {
    const id = typeof raw.athlete_id === "string" ? raw.athlete_id : null;
    if (!id) continue;
    out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/**
 * Mapa `assignment_id -> nº de mensajes del atleta sin leer` para UN plan.
 *
 * Se piden las filas no leídas DEL ATLETA (mismo índice parcial) y se agrupan
 * en memoria: no hace falta índice por asignación porque el conjunto es el de
 * pendientes, no el histórico (§2.3 de la spec). Los mensajes sin ancla se
 * descartan (`groupUnreadByAssignment`): este mapa solo alimenta el punto de
 * las tarjetas del calendario.
 *
 * Fail-soft: `{}` ante tabla ausente o error — el calendario del plan se pinta
 * exactamente igual que antes.
 */
export async function fetchUnreadMapForPlan(
  supabase: MessagesSupabaseLike,
  athleteId: string,
): Promise<UnreadByAssignment> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("assignment_id")
    .eq("athlete_id", athleteId)
    .eq("sender_role", "athlete")
    .is("read_at", null);

  if (error) {
    logUnexpected("[fetchUnreadMapForPlan]", error);
    return {};
  }
  return groupUnreadByAssignment(
    (data ?? []) as Array<{ assignment_id: string | null }>,
  );
}

/**
 * Cuántos mensajes del COACH tiene el atleta sin leer (badge del lado atleta:
 * la card de `/perfil` y, con el mismo contrato SQL, la app hermana).
 *
 * Fail-soft: 0 ante tabla ausente o error.
 */
export async function fetchUnreadFromCoach(
  supabase: MessagesSupabaseLike,
  athleteId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("id")
    .eq("athlete_id", athleteId)
    .eq("sender_role", "coach")
    .is("read_at", null);

  if (error) {
    logUnexpected("[fetchUnreadFromCoach]", error);
    return 0;
  }
  return (data ?? []).length;
}
