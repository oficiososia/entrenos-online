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

/** El rol contrario: quién es el DESTINATARIO de lo que escribe `role`. Los
 *  badges y el marcar-leído se definen siempre contra el rol contrario. */
export function oppositeRole(role: MessageSenderRole): MessageSenderRole {
  return role === "coach" ? "athlete" : "coach";
}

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
 * Cuántos mensajes del hilo están sin leer PARA quien mira. Solo cuentan las
 * filas de la otra parte: nadie tiene mensajes propios "sin leer".
 */
export function countUnreadFor(
  messages: readonly CoachAthleteMessage[],
  viewerRole: MessageSenderRole,
): number {
  const from = oppositeRole(viewerRole);
  let n = 0;
  for (const m of messages) {
    if (m.sender_role === from && m.read_at === null) n += 1;
  }
  return n;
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

/** Suma de un mapa de no-leídos (los pills del ribbon cuentan ATLETAS, esto
 *  cuenta MENSAJES — se usa en el `aria-label` y en los títulos). */
export function totalUnread(map: UnreadByAssignment): number {
  let n = 0;
  for (const k in map) n += map[k];
  return n;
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
