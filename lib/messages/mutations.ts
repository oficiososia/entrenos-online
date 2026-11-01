import "server-only";

/**
 * mutations.ts — ESCRITURA del lado COACH sobre el canal coach<->atleta.
 *
 * El coach escribe por POLICY (`cam_coach_insert`) y marca leído por POLICY
 * (`cam_coach_mark_read`, que solo alcanza filas `sender_role='athlete'`). El
 * lado ATLETA NO pasa por aquí: su única superficie de escritura son las dos
 * RPCs SECURITY DEFINER (`lib/messages/athlete-rpc.ts`) — es el contrato que
 * consume la app hermana y, por dogfooding, también `/perfil` en este repo.
 *
 * Nota deliberada de seguridad: el `athlete_id` que se escribe NO es el que
 * manda el cliente, sino el que se RESUELVE desde la asignación
 * (`resolveAssignmentAnchor`). Así el par (canal, ancla) nace coherente por
 * construcción y no depende de que el trigger `cam_check_anchor` lo cace
 * después — el trigger sigue ahí como red, no como único guardián.
 *
 * Fail-soft: si la tabla no está aplicada (42P01/PGRST205) las escrituras
 * devuelven `ok:false` con un mensaje legible en vez de reventar la acción.
 */

import { isMissingRelationError } from "@/lib/periodization/validation-queue";
import type { MessageAttachment } from "@/lib/messages/attachments";
import { normalizeMessageBody, type MessageSenderRole } from "@/lib/messages/types";

export interface MutationsSupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

const TABLE = "coach_athlete_messages";

/** Lo que ve el coach si escribe con la tabla aún sin desplegar (no debería
 *  pasar: la UI oculta la sección cuando la lectura devuelve `null`). */
export const MESSAGES_UNAVAILABLE_MESSAGE =
  "La conversación estará disponible tras la próxima actualización.";

/** `athleteId` = el canal donde cayó el mensaje: es a quien avisa el Web Push. */
export type MessageWriteResult =
  | { ok: true; messageId: string; periodizationId: string | null; athleteId: string }
  | { ok: false; error: string };

/** Las columnas `attachment_*` de un INSERT, o NADA si no hay adjunto: así un
 *  mensaje de texto escribe exactamente las mismas columnas que antes de la
 *  migración 20261101120000 y no depende de que esté aplicada. */
function attachmentColumns(attachment: MessageAttachment | null | undefined) {
  if (!attachment) return {};
  return {
    attachment_path: attachment.path,
    attachment_kind: attachment.kind,
    attachment_mime: attachment.mime,
    attachment_bytes: attachment.bytes,
    attachment_duration_s: attachment.durationS,
  };
}

export type MarkReadResult =
  | { ok: true; marked: number; periodizationId: string | null }
  | { ok: false; error: string };

/** Coordenadas que cuelgan de una asignación: de qué atleta es (el canal) y de
 *  qué plan (para revalidar la ruta). */
export interface AssignmentAnchor {
  athleteId: string;
  periodizationId: string | null;
}

/**
 * Resuelve `assignment -> microcycle -> mesocycle -> periodization -> athlete`
 * en UNA query (mismo embed anidado que usa `updateAssignment` para revalidar,
 * extendido un salto para traerse `athlete_id`).
 *
 * La RLS de `workout_assignments` ya acota la asignación al coach dueño: si la
 * consulta no devuelve fila, o el atleta no está, es que no es suya.
 */
export async function resolveAssignmentAnchor(
  supabase: MutationsSupabaseLike,
  assignmentId: string,
): Promise<AssignmentAnchor | null> {
  const { data, error } = await supabase
    .from("workout_assignments")
    .select(
      "id, microcycles ( mesocycles ( periodization_id, periodizations ( athlete_id ) ) )",
    )
    .eq("id", assignmentId)
    .maybeSingle();

  if (error || !data) {
    if (error) console.error("[resolveAssignmentAnchor]", error);
    return null;
  }

  // PostgREST puede devolver los embeds como objeto o como array según cómo
  // resuelva la relación — se normaliza en los dos sentidos (mismo criterio
  // que `fetchCoachWeekPattern` con `disciplines`).
  const one = (v: unknown): Record<string, unknown> | null => {
    const value = Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  };

  const micro = one((data as Record<string, unknown>).microcycles);
  const meso = one(micro?.mesocycles);
  const periodization = one(meso?.periodizations);

  const athleteId = periodization?.athlete_id;
  if (typeof athleteId !== "string") return null;

  const rawPeriodizationId = meso?.periodization_id;
  const periodizationId =
    typeof rawPeriodizationId === "string" ? rawPeriodizationId : null;

  return { athleteId, periodizationId };
}

/**
 * El COACH escribe un mensaje anclado a una asignación.
 *
 * `sender_role` se fija a 'coach' aquí y la policy lo re-exige en su
 * `with check`: un coach no puede falsear el rol y contaminar el badge del
 * otro lado ni "responderse" como si fuera el atleta.
 */
export async function insertMessageAsCoach(
  supabase: MutationsSupabaseLike,
  input: {
    assignmentId: string;
    senderUserId: string;
    body: string;
    /** Foto o audio ya subido al bucket; con él `body` puede ir vacío. */
    attachment?: MessageAttachment | null;
  },
): Promise<MessageWriteResult> {
  const anchor = await resolveAssignmentAnchor(supabase, input.assignmentId);
  if (!anchor) {
    return { ok: false, error: "No hemos encontrado esa sesión." };
  }

  const body = normalizeMessageBody(input.body);
  const senderRole: MessageSenderRole = "coach";

  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      athlete_id: anchor.athleteId,
      assignment_id: input.assignmentId,
      sender_user_id: input.senderUserId,
      sender_role: senderRole,
      body,
      ...attachmentColumns(input.attachment),
    })
    .select("id")
    .single();

  if (error || !data) {
    if (isMissingRelationError(error)) {
      return { ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE };
    }
    console.error("[insertMessageAsCoach]", error);
    return { ok: false, error: "No hemos podido enviar el mensaje." };
  }

  return {
    ok: true,
    messageId: String((data as { id: string }).id),
    periodizationId: anchor.periodizationId,
    athleteId: anchor.athleteId,
  };
}

/**
 * El COACH marca leído el hilo de una asignación.
 *
 * El UPDATE solo alcanza filas `sender_role='athlete'` — por policy Y por
 * filtro explícito. Doble cinturón a propósito: el filtro evita además
 * escrituras inútiles (`read_at` ya puesto) y hace la intención legible en el
 * código, no solo en el SQL de la migración.
 *
 * Idempotente: si no hay nada sin leer devuelve `marked: 0` sin escribir.
 */
export async function markThreadReadAsCoach(
  supabase: MutationsSupabaseLike,
  input: { assignmentId: string },
): Promise<MarkReadResult> {
  const anchor = await resolveAssignmentAnchor(supabase, input.assignmentId);
  if (!anchor) {
    return { ok: false, error: "No hemos encontrado esa sesión." };
  }

  const { data, error } = await supabase
    .from(TABLE)
    .update({ read_at: new Date().toISOString() })
    .eq("athlete_id", anchor.athleteId)
    .eq("assignment_id", input.assignmentId)
    .eq("sender_role", "athlete")
    .is("read_at", null)
    .select("id");

  if (error) {
    if (isMissingRelationError(error)) {
      return { ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE };
    }
    console.error("[markThreadReadAsCoach]", error);
    return { ok: false, error: "No hemos podido marcar la conversación como leída." };
  }

  return {
    ok: true,
    marked: ((data ?? []) as unknown[]).length,
    periodizationId: anchor.periodizationId,
  };
}

/* -------------------------------------------------------------------------- */
/* Canal completo (bandeja) — ancla OPCIONAL                                   */
/* -------------------------------------------------------------------------- */

/**
 * El COACH escribe en el canal de un atleta, con o sin sesión citada.
 *
 * SEGURIDAD — por qué aquí el `athlete_id` SÍ viene del cliente, al contrario
 * que en `insertMessageAsCoach`: en la bandeja no hay asignación de la que
 * deducirlo, el coach elige con quién habla. La garantía la da la policy
 * `cam_coach_insert`, cuyo `with check` exige
 * `fn_athlete_managed_by_coach(athlete_id)` — un id de otro coach es rechazado
 * por la BD, no por confianza en el cliente. Y si además viene ancla, el
 * trigger `cam_check_anchor` verifica que esa sesión sea de ESE atleta, así que
 * tampoco se puede citar la sesión de un tercero.
 */
export async function insertMessageToChannel(
  supabase: MutationsSupabaseLike,
  input: {
    athleteId: string;
    assignmentId: string | null;
    senderUserId: string;
    body: string;
    /** Solo lo rellena la difusión; un mensaje individual va sin lote. */
    broadcastId?: string | null;
    /** Foto o audio ya subido al bucket; con él `body` puede ir vacío. */
    attachment?: MessageAttachment | null;
  },
): Promise<MessageWriteResult> {
  const body = normalizeMessageBody(input.body);
  const senderRole: MessageSenderRole = "coach";

  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      athlete_id: input.athleteId,
      assignment_id: input.assignmentId,
      sender_user_id: input.senderUserId,
      sender_role: senderRole,
      body,
      broadcast_id: input.broadcastId ?? null,
      ...attachmentColumns(input.attachment),
    })
    .select("id")
    .single();

  if (error || !data) {
    if (isMissingRelationError(error)) {
      return { ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE };
    }
    console.error("[insertMessageToChannel]", error);
    return { ok: false, error: "No hemos podido enviar el mensaje." };
  }

  return {
    ok: true,
    messageId: String((data as { id: string }).id),
    // La bandeja no vive dentro de un plan: no hay ruta de periodización que
    // revalidar. `null` es la respuesta honesta, no un hueco.
    periodizationId: null,
    athleteId: input.athleteId,
  };
}

/**
 * El COACH marca leído el canal ENTERO de un atleta (anclados y sueltos).
 *
 * Es lo que corresponde a la bandeja: allí se lee la conversación completa de
 * una persona, no una sesión. El equivalente por sesión (`markThreadReadAsCoach`)
 * sigue existiendo para el sheet del plan, donde solo se ve ese hilo — marcar
 * todo el canal por abrir una sesión apagaría badges que el coach no ha visto.
 *
 * La policy `cam_coach_mark_read` solo alcanza filas `sender_role='athlete'`; el
 * filtro explícito lo repite para no escribir de más (idempotente) y para que la
 * intención se lea en el código y no solo en el SQL.
 */
export async function markChannelReadAsCoach(
  supabase: MutationsSupabaseLike,
  input: { athleteId: string },
): Promise<MarkReadResult> {
  const { data, error } = await supabase
    .from(TABLE)
    .update({ read_at: new Date().toISOString() })
    .eq("athlete_id", input.athleteId)
    .eq("sender_role", "athlete")
    .is("read_at", null)
    .select("id");

  if (error) {
    if (isMissingRelationError(error)) {
      return { ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE };
    }
    console.error("[markChannelReadAsCoach]", error);
    return {
      ok: false,
      error: "No hemos podido marcar la conversación como leída.",
    };
  }

  return {
    ok: true,
    marked: ((data ?? []) as unknown[]).length,
    periodizationId: null,
  };
}

/* -------------------------------------------------------------------------- */
/* Difusión                                                                    */
/* -------------------------------------------------------------------------- */

export interface BroadcastResult {
  /** A cuántos canales llegó de verdad. */
  sent: number;
  /** Atletas cuyo INSERT falló, por id — se informan, no se ocultan. */
  failed: string[];
  /** El lote, para que la UI pueda agrupar el envío recién hecho. */
  broadcastId: string;
}

/**
 * Un aviso a VARIOS atletas: N filas, una por canal, todas con el mismo
 * `broadcast_id`.
 *
 * No hay canal colectivo ni tabla de grupos — el modelo 1:1 se mantiene, y por
 * eso cada atleta puede contestar en privado a un aviso general (que es lo que
 * de verdad pasa: "¿yo también hago el cambio si el martes compito?").
 *
 * PARCIALIDAD EXPLÍCITA: los envíos son independientes y se informa de cuáles
 * fallaron. Un fallo en el atleta 7 no debe deshacer los 6 anteriores —
 * ya están entregados y "deshacerlos" significaría borrar mensajes que el
 * atleta pudo haber leído, en un canal que es append-only a propósito.
 */
export async function broadcastToAthletes(
  supabase: MutationsSupabaseLike,
  input: {
    athleteIds: readonly string[];
    senderUserId: string;
    body: string;
  },
): Promise<BroadcastResult> {
  const broadcastId = crypto.randomUUID();
  const failed: string[] = [];
  let sent = 0;

  // Secuencial y no en paralelo: son pocos atletas (decenas como mucho) y así
  // no se abren N conexiones simultáneas contra PostgREST por un aviso.
  for (const athleteId of input.athleteIds) {
    const res = await insertMessageToChannel(supabase, {
      athleteId,
      assignmentId: null,
      senderUserId: input.senderUserId,
      body: input.body,
      broadcastId,
    });
    if (res.ok) sent += 1;
    else failed.push(athleteId);
  }

  return { sent, failed, broadcastId };
}
