/**
 * types.ts — modelo del CANAL 1:1 coach<->atleta y su lógica PURA.
 *
 * F0 de docs/specs/comunicacion-coach-atleta/spec.md (v2): el hilo por
 * asignación + los badges de no-leídos. Una sola tabla
 * (`coach_athlete_messages`, migración 20260803170000) sirve a los tres jobs
 * del diseño — hilo por sesión (ancla presente), mensaje suelto (ancla NULL,
 * F2) y las dos direcciones de lectura — así que aquí vive UN solo tipo de
 * fila, no uno por superficie.
 *
 * Este fichero es puro a propósito (sin `server-only`, sin Supabase): lo
 * importan tanto las queries de servidor como los componentes cliente del
 * hilo. Lo que toca BD vive en `queries.ts` / `mutations.ts`.
 */

import { attachmentLabel, type AttachmentKind } from "@/lib/messages/attachments";

/** Con qué sombrero se escribió la fila. Capturado al escribir, NUNCA derivado
 *  de `profiles.role` (flag global de cuenta: la misma persona puede ser coach
 *  de unos y atleta de otro). Espeja el CHECK de la tabla. */
export type MessageSenderRole = "coach" | "athlete";

/** Tope de longitud del cuerpo — el MISMO número que el CHECK de la BD y que
 *  la validación de la RPC del atleta. Un solo sitio que cambiar. */
export const MESSAGE_BODY_MAX = 2000;
export const MESSAGE_BODY_MIN = 1;

/** Una fila del canal, tal cual la devuelven las policies de SELECT. */
export interface CoachAthleteMessage {
  id: string;
  athlete_id: string;
  /** NULL = mensaje suelto (F2) o asignación borrada (ON DELETE SET NULL). */
  assignment_id: string | null;
  sender_user_id: string | null;
  sender_role: MessageSenderRole;
  body: string;
  created_at: string;
  /** NULL = el DESTINATARIO (la otra parte, nunca el autor) aún no lo leyó. */
  read_at: string | null;
  /**
   * Identificador de LOTE de difusión: mismo valor en las N filas de un aviso
   * enviado a varios atletas a la vez. NULL = mensaje individual.
   *
   * Existe para que la UI no MIENTA: sin él, ocho envíos idénticos se leen como
   * ocho mensajes escritos a mano. Es un agrupador de presentación, nunca un
   * criterio de permiso — cada fila sigue perteneciendo a UN canal y se rige
   * por la misma RLS que cualquier otra.
   */
  broadcast_id: string | null;
  /**
   * ADJUNTO (foto o audio) en el bucket privado `chat-adjuntos`. Los cinco
   * campos son nulos a la vez (mensaje de texto) o están presentes a la vez
   * (salvo la duración, solo audio). Con adjunto, `body` puede ir vacío.
   */
  attachment_path: string | null;
  attachment_kind: AttachmentKind | null;
  attachment_mime: string | null;
  attachment_bytes: number | null;
  attachment_duration_s: number | null;
}

/**
 * Una conversación en la BANDEJA del coach: el atleta + el estado del canal.
 *
 * Es la unión de dos fuentes — el resumen de `coach_inbox_summary()` (quién ha
 * hablado y cuándo) y el ROSTER (quién existe) — porque la bandeja tiene que
 * listar también a los atletas con los que aún no se ha hablado: si solo
 * mostrara conversaciones existentes no habría forma de empezar una.
 */
export interface InboxEntry {
  athleteId: string;
  athleteName: string;
  /** `null` cuando el canal está vacío (atleta del roster que aún no ha hablado). */
  lastBody: string | null;
  lastAt: string | null;
  lastSenderRole: MessageSenderRole | null;
  /** Mensajes DEL ATLETA sin leer: lo que enciende el badge del coach. */
  unreadCount: number;
  totalCount: number;
  /**
   * El atleta NO tiene cuenta vinculada (`athletes.user_id IS NULL`): el coach
   * puede escribirle —las policies dependen de `coach_id`, no de que exista
   * cuenta— pero el mensaje ESPERA sin poder ser leído. La bandeja lo dice en
   * vez de fingir que se entregó.
   */
  hasAccount: boolean;
}

/** Fila cruda de `coach_inbox_summary()`, antes de cruzarla con el roster. */
export interface InboxSummaryRow {
  athlete_id: string;
  last_body: string;
  last_at: string;
  last_sender_role: MessageSenderRole;
  last_assignment_id: string | null;
  last_broadcast_id: string | null;
  unread_count: number;
  total_count: number;
}

/** Lo mínimo que la bandeja necesita del roster para componer las entradas. */
export interface InboxRosterAthlete {
  id: string;
  name: string;
  hasAccount: boolean;
}

/**
 * Coordenada de un hilo dentro del canal: el atleta (el canal) + el ancla.
 * `assignmentId: null` es el hilo SUELTO, no "todo el canal" — se lee hilo a
 * hilo (§3.3 de la spec).
 */
export interface ThreadKey {
  athleteId: string;
  assignmentId: string | null;
}

/** No-leídos por atleta, para el agregado del roster (una query batch). */
export type UnreadByAthlete = Map<string, number>;

/** No-leídos por asignación dentro de UN plan (se agrupa en memoria: las filas
 *  no leídas están acotadas por definición y son decrecientes). */
export type UnreadByAssignment = Record<string, number>;

/* -------------------------------------------------------------------------- */
/* Puro                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Normaliza el cuerpo antes de enviarlo: recorta espacios (lo mismo que hace
 * `btrim` en la RPC del atleta, para que los dos caminos de escritura guarden
 * exactamente el mismo texto).
 */
export function normalizeMessageBody(raw: string): string {
  return raw.trim();
}

/** ¿Es enviable? Mismo criterio que el CHECK de la BD sobre el texto YA
 *  recortado — así el botón se deshabilita por la misma razón por la que la BD
 *  rechazaría. */
export function isSendableBody(raw: string): boolean {
  const body = normalizeMessageBody(raw);
  return body.length >= MESSAGE_BODY_MIN && body.length <= MESSAGE_BODY_MAX;
}

/** Guard de `sender_role` para filas que llegan como `string` desde PostgREST. */
export function isSenderRole(value: unknown): value is MessageSenderRole {
  return value === "coach" || value === "athlete";
}

/**
 * Normaliza UNA fila cruda a `CoachAthleteMessage`, o `null` si no cumple el
 * contrato mínimo (id, body y un `sender_role` conocido).
 *
 * Vive aquí, en lo PURO, porque tiene dos consumidores con runtimes distintos:
 * las queries de servidor (PostgREST) y la suscripción de realtime en el
 * navegador (payload de Postgres). Duplicar la normalización garantizaría que
 * un día divergen y que el mensaje que llega en vivo se pinta distinto del
 * mismo mensaje tras recargar.
 *
 * Un `sender_role` desconocido significa esquema por delante del código: se
 * descarta la fila en vez de romper el hilo entero.
 */
export function parseMessageRow(raw: unknown): CoachAthleteMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isSenderRole(r.sender_role)) return null;
  if (typeof r.id !== "string" || typeof r.body !== "string") return null;

  return {
    id: r.id,
    athlete_id: String(r.athlete_id ?? ""),
    assignment_id: (r.assignment_id as string | null) ?? null,
    sender_user_id: (r.sender_user_id as string | null) ?? null,
    sender_role: r.sender_role,
    body: r.body,
    created_at: String(r.created_at ?? ""),
    read_at: (r.read_at as string | null) ?? null,
    // `?? null` y no `as string`: las filas escritas antes de la migración
    // 20260808120000 no traen la columna, y una difusión ausente es null, no
    // `undefined` — el tipo del modelo no admite `undefined`.
    broadcast_id: (r.broadcast_id as string | null) ?? null,
    // Mismo criterio que `broadcast_id`: las filas anteriores a la migración
    // 20261101120000 no traen estas columnas, y su ausencia es `null`.
    ...parseAttachmentColumns(r),
  };
}

/** Las cinco columnas `attachment_*` de una fila cruda, o todo `null`. Un
 *  adjunto a medias (sin path, o con un `kind` desconocido) se descarta entero
 *  en vez de pintar una burbuja rota. */
function parseAttachmentColumns(
  r: Record<string, unknown>,
): Pick<
  CoachAthleteMessage,
  | "attachment_path"
  | "attachment_kind"
  | "attachment_mime"
  | "attachment_bytes"
  | "attachment_duration_s"
> {
  const none = {
    attachment_path: null,
    attachment_kind: null,
    attachment_mime: null,
    attachment_bytes: null,
    attachment_duration_s: null,
  };
  const kind = r.attachment_kind;
  if (typeof r.attachment_path !== "string" || r.attachment_path === "") return none;
  if (kind !== "image" && kind !== "audio") return none;
  return {
    attachment_path: r.attachment_path,
    attachment_kind: kind,
    attachment_mime: typeof r.attachment_mime === "string" ? r.attachment_mime : null,
    attachment_bytes: typeof r.attachment_bytes === "number" ? r.attachment_bytes : null,
    attachment_duration_s:
      typeof r.attachment_duration_s === "number" ? r.attachment_duration_s : null,
  };
}

/**
 * Lo que dice un mensaje en un sitio donde no cabe el adjunto (la lista de la
 * bandeja, un hilo corto, el aviso push): el texto si lo hay, y si no, "📷 Foto"
 * / "🎤 Audio". Un mensaje con texto Y adjunto enseña el texto.
 */
export function messageSummary(m: {
  body: string;
  attachment_kind: AttachmentKind | null;
}): string {
  if (m.body.trim() !== "") return m.body;
  return m.attachment_kind ? attachmentLabel(m.attachment_kind) : "";
}

/**
 * Agrupa filas NO LEÍDAS por asignación → `{ assignmentId: count }`.
 *
 * Las filas sin ancla (mensajes sueltos de F2, o mensajes cuya asignación se
 * borró) se descartan a propósito: este mapa alimenta el punto ámbar de las
 * tarjetas del calendario, que solo existen para asignaciones vivas.
 */
export function groupUnreadByAssignment(
  rows: ReadonlyArray<{ assignment_id: string | null }>,
): UnreadByAssignment {
  const out: UnreadByAssignment = {};
  for (const r of rows) {
    if (!r.assignment_id) continue;
    out[r.assignment_id] = (out[r.assignment_id] ?? 0) + 1;
  }
  return out;
}

/**
 * Etiqueta del autor de una burbuja desde el punto de vista de quien mira:
 * "Tú" para lo propio, el rol del otro si no. Pura para poder testearla sin
 * montar el componente (y para que coach y atleta compartan el mismo criterio
 * en las dos superficies).
 */
export function authorLabel(
  senderRole: MessageSenderRole,
  viewerRole: MessageSenderRole,
): string {
  if (senderRole === viewerRole) return "Tú";
  return senderRole === "coach" ? "Tu entrenador" : "El atleta";
}

/**
 * Ordena un hilo cronológicamente (más antiguo arriba, como una conversación).
 * El SELECT ya pide `order(created_at)`, pero el hilo también se compone en
 * cliente tras enviar — ordenar aquí evita depender de en qué orden llegaron.
 */
export function sortThread(
  messages: readonly CoachAthleteMessage[],
): CoachAthleteMessage[] {
  return [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/**
 * Inserta un mensaje en un hilo SIN duplicarlo.
 *
 * Existe por el realtime: la misma fila puede llegar dos veces —una por el
 * refresco optimista tras enviar y otra por el evento de Postgres— y también
 * puede llegar fuera de orden. Deduplicar por `id` (la PK, que fija la BD)
 * es lo único fiable: dos mensajes con el mismo texto y el mismo segundo son
 * legítimamente distintos, pero nunca comparten `id`.
 */
export function upsertMessage(
  messages: readonly CoachAthleteMessage[],
  incoming: CoachAthleteMessage,
): CoachAthleteMessage[] {
  const idx = messages.findIndex((m) => m.id === incoming.id);
  if (idx === -1) return sortThread([...messages, incoming]);
  // Ya está: se REEMPLAZA en vez de ignorarse, porque un UPDATE de `read_at`
  // llega por el mismo canal que el INSERT y debe pisar la versión vieja.
  const next = [...messages];
  next[idx] = incoming;
  return sortThread(next);
}

/* -------------------------------------------------------------------------- */
/* Bandeja                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Cruza el resumen del canal con el roster para producir la lista de la
 * bandeja: TODAS las conversaciones posibles, no solo las empezadas.
 *
 * Orden: primero las que tienen mensajes sin leer (más primero), después por
 * recencia, y al final los atletas con los que nunca se ha hablado, por nombre.
 * Es el orden de un buzón, no el del roster: lo que reclama respuesta sube.
 *
 * El roster manda sobre quién aparece — un resumen de un atleta que ya no está
 * en el roster (archivado, reasignado) se descarta en vez de pintar una fila
 * huérfana sin nombre.
 */
export function buildInbox(
  summary: readonly InboxSummaryRow[],
  roster: readonly InboxRosterAthlete[],
): InboxEntry[] {
  const byAthlete = new Map<string, InboxSummaryRow>();
  for (const row of summary) byAthlete.set(row.athlete_id, row);

  const entries = roster.map<InboxEntry>((athlete) => {
    const row = byAthlete.get(athlete.id);
    return {
      athleteId: athlete.id,
      athleteName: athlete.name,
      // `coach_inbox_summary` no trae el tipo de adjunto: un último mensaje de
      // texto vacío es, por el CHECK de la tabla, un mensaje con adjunto.
      lastBody: row ? (row.last_body === "" ? "📎 Adjunto" : row.last_body) : null,
      lastAt: row?.last_at ?? null,
      lastSenderRole: row?.last_sender_role ?? null,
      unreadCount: row?.unread_count ?? 0,
      totalCount: row?.total_count ?? 0,
      hasAccount: athlete.hasAccount,
    };
  });

  return entries.sort((a, b) => {
    if (a.unreadCount !== b.unreadCount) return b.unreadCount - a.unreadCount;
    if (a.lastAt && b.lastAt) return b.lastAt.localeCompare(a.lastAt);
    if (a.lastAt) return -1;
    if (b.lastAt) return 1;
    return a.athleteName.localeCompare(b.athleteName, "es");
  });
}

/** Total de mensajes sin leer de toda la bandeja — alimenta el badge del menú. */
export function totalInboxUnread(entries: readonly InboxEntry[]): number {
  let n = 0;
  for (const e of entries) n += e.unreadCount;
  return n;
}

/**
 * Recorta el último mensaje para la lista de conversaciones. Corta por palabra
 * y colapsa los saltos de línea: un mensaje de tres párrafos no debe romper la
 * altura de su fila.
 */
export function previewBody(body: string, max = 90): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
