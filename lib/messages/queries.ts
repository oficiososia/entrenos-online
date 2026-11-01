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
  parseMessageRow,
  type CoachAthleteMessage,
  type InboxSummaryRow,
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

/** Cliente que además sabe llamar RPCs (`coach_inbox_summary`). Separado de
 *  `MessagesSupabaseLike` para que las funciones que solo hacen SELECT sigan
 *  aceptando el stub mínimo de sus tests. */
export interface MessagesRpcSupabaseLike {
  // `PromiseLike`, no `Promise`: el builder de postgrest-js es thenable pero no
  // una Promise completa (mismo motivo documentado en `athlete-rpc.ts`).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<any>;
}

const TABLE = "coach_athlete_messages";
/** Las columnas de siempre, sin los adjuntos. */
const BASE_COLUMNS =
  "id, athlete_id, assignment_id, sender_user_id, sender_role, body, created_at, read_at, broadcast_id";
const ROW_COLUMNS = `${BASE_COLUMNS}, attachment_path, attachment_kind, attachment_mime, attachment_bytes, attachment_duration_s`;

/**
 * Lee con las columnas de adjunto y, si la BD todavía no las tiene (42703,
 * `undefined_column`: este código llegó a producción antes de la migración
 * 20261101120000), repite con las de siempre. Sin esto, desplegar antes de
 * aplicar la migración dejaría TODA la mensajería en "disponible tras la
 * próxima actualización" por una columna de más — el mismo patrón deploy-gated
 * de este fichero, pero para una columna y no para la tabla.
 */
async function conFallbackDeAdjuntos<
  T extends {
    data: unknown;
    error: { code?: string | null; message?: string | null } | null;
  },
>(run: (columns: string) => PromiseLike<T>): Promise<T> {
  const first = await run(ROW_COLUMNS);
  const e = first.error;
  if (e && (e.code === "42703" || /attachment_/.test(e.message ?? ""))) {
    return run(BASE_COLUMNS);
  }
  return first;
}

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
    // `parseMessageRow` es PURO y compartido con la suscripción de realtime del
    // navegador: la misma fila se normaliza igual llegue por donde llegue.
    const message = parseMessageRow(raw);
    if (message) out.push(message);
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
  const { data, error } = await conFallbackDeAdjuntos((columns) => {
    let query = supabase
      .from(TABLE)
      .select(columns)
      .eq("athlete_id", key.athleteId);

    query =
      key.assignmentId === null
        ? query.is("assignment_id", null)
        : query.eq("assignment_id", key.assignmentId);

    return query.order("created_at", { ascending: true }).limit(THREAD_LIMIT);
  });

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

  const { data, error } = await conFallbackDeAdjuntos((columns) =>
    supabase
      .from(TABLE)
      .select(columns)
      .eq("athlete_id", athleteId)
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(CHANNEL_WINDOW_LIMIT),
  );

  if (error) {
    logUnexpected("[fetchChannelWindow]", error);
    return null;
  }
  if (!data) return null;
  return toMessages(data as unknown[]);
}

/**
 * El canal COMPLETO de un atleta: anclados y sueltos, en una sola línea de
 * tiempo. Es lo que pinta la bandeja.
 *
 * A diferencia de `fetchChannelWindow` no recorta por días — una conversación
 * de coaching se lee entera, y cortarla por fecha esconde justo el contexto
 * ("lo hablamos en junio") que hace útil el hilo. El tope sigue siendo por
 * filas, que es lo que protege la petición.
 *
 * Mismo contrato de fallo: `null` = ocultar la conversación, nunca pintarla
 * vacía como si no se hubieran hablado nunca.
 */
export async function fetchFullChannel(
  supabase: MessagesSupabaseLike,
  athleteId: string,
): Promise<CoachAthleteMessage[] | null> {
  const { data, error } = await conFallbackDeAdjuntos((columns) =>
    supabase
      .from(TABLE)
      .select(columns)
      .eq("athlete_id", athleteId)
      .order("created_at", { ascending: true })
      .limit(CHANNEL_WINDOW_LIMIT),
  );

  if (error) {
    logUnexpected("[fetchFullChannel]", error);
    return null;
  }
  if (!data) return null;
  return toMessages(data as unknown[]);
}

/* -------------------------------------------------------------------------- */
/* Bandeja                                                                     */
/* -------------------------------------------------------------------------- */

/** Guard de una fila de `coach_inbox_summary()`: PostgREST devuelve `unknown`. */
function toSummaryRow(raw: unknown): InboxSummaryRow | null {
  const r = raw as Record<string, unknown>;
  if (typeof r.athlete_id !== "string") return null;
  if (!isSenderRole(r.last_sender_role)) return null;
  return {
    athlete_id: r.athlete_id,
    last_body: String(r.last_body ?? ""),
    last_at: String(r.last_at ?? ""),
    last_sender_role: r.last_sender_role,
    last_assignment_id: (r.last_assignment_id as string | null) ?? null,
    last_broadcast_id: (r.last_broadcast_id as string | null) ?? null,
    unread_count: Number(r.unread_count ?? 0),
    total_count: Number(r.total_count ?? 0),
  };
}

/**
 * Resultado de `fetchInboxSummary`. Regla 2 (audit/errores-tragados-como-vacio,
 * engram proyecto entrenos-online): el resumen DECORA la bandeja `/mensajes`
 * (el roster, que manda sobre quién aparece, se lee aparte y no depende de
 * esto) — pero un `[]` por un 57014 no puede ser indistinguible de "nadie te
 * ha escrito todavía". `readError` es esa distinción.
 */
export interface InboxSummaryResult {
  rows: InboxSummaryRow[];
  /**
   * `true` = el RPC falló por un motivo REAL (57014, conexión…), no por "la
   * función/tabla aún no existe" (`isMissingRelationError`, deploy-gated
   * esperado). `rows` queda `[]` en ambos casos — la interfaz debe avisar
   * solo cuando `readError` es `true`.
   */
  readError: boolean;
}

/**
 * Resumen de la bandeja del coach: por atleta CON conversación, el último
 * mensaje y cuántos quedan sin leer.
 *
 * Vía RPC (`coach_inbox_summary`, migración 20260808120000) porque "el último
 * mensaje por atleta" es un `distinct on` que PostgREST no sabe expresar: la
 * alternativa era traerse el histórico entero y agrupar en memoria.
 *
 * Fail-soft con lista VACÍA (no `null`): una bandeja sin resumen sigue siendo
 * una bandeja usable — se pinta el roster y se puede iniciar conversación. Es
 * la misma lógica que los badges, no la de los hilos. Pero el motivo del
 * fallo SÍ se distingue en `readError` (ver `InboxSummaryResult`): "la
 * migración no está desplegada" y "el RPC dio timeout" son cosas muy
 * distintas para el coach que abre `/mensajes` y no ve nada.
 */
export async function fetchInboxSummary(
  supabase: MessagesRpcSupabaseLike,
): Promise<InboxSummaryResult> {
  const { data, error } = await supabase.rpc("coach_inbox_summary");

  if (error) {
    logUnexpected("[fetchInboxSummary]", error);
    const normalized = { code: error.code ?? "", message: error.message ?? "" };
    return { rows: [], readError: !isMissingRelationError(normalized) };
  }

  const out: InboxSummaryRow[] = [];
  for (const raw of (data ?? []) as unknown[]) {
    const row = toSummaryRow(raw);
    if (row) out.push(row);
  }
  return { rows: out, readError: false };
}

/**
 * Cuáles de estos atletas tienen CUENTA vinculada (`athletes.user_id`).
 *
 * La bandeja lo necesita para no mentir: el coach puede escribir a cualquier
 * atleta suyo —las policies dependen de `coach_id`— pero sin cuenta el mensaje
 * espera sin poder ser leído, y eso hay que decirlo en la fila.
 *
 * Query APARTE en vez de ampliar `fetchAthletesRaw` (lib/athletes/roster-queries.ts)
 * a propósito: ese fichero es carril caliente de otras features y su select lo
 * comparten el dashboard, los contadores y la tabla del roster. Añadir aquí una
 * consulta de una columna cuesta menos que coordinar un cambio allí.
 *
 * Fail-soft optimista: ante error se asume que TODOS tienen cuenta. Un aviso de
 * "no tiene cuenta" que aparece por un fallo de red sería peor que no avisar —
 * empujaría al coach a buscar por WhatsApp a alguien que sí puede leerle.
 */
export async function fetchAthletesWithAccount(
  supabase: MessagesSupabaseLike,
  athleteIds: readonly string[],
): Promise<Set<string>> {
  if (athleteIds.length === 0) return new Set();

  const { data, error } = await supabase
    .from("athletes")
    .select("id, user_id")
    .in("id", athleteIds as string[]);

  if (error) {
    logUnexpected("[fetchAthletesWithAccount]", error);
    return new Set(athleteIds);
  }

  const out = new Set<string>();
  for (const raw of (data ?? []) as Array<{ id?: unknown; user_id?: unknown }>) {
    if (typeof raw.id === "string" && typeof raw.user_id === "string") {
      out.add(raw.id);
    }
  }
  return out;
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
