"use server";

/**
 * actions.ts — server actions de la BANDEJA (`/mensajes`).
 *
 * Mismo reparto que el resto de rutas: aquí solo auth + zod + orquestación; la
 * lectura y la escritura viven en `lib/messages/`.
 *
 * DIFERENCIA CON `periodization/messages-actions.ts`, que es deliberada: allí
 * el `athlete_id` NO viaja en la firma porque se deduce de la asignación. Aquí
 * SÍ viaja — en la bandeja el coach elige con quién habla y no hay sesión de la
 * que deducirlo. La propiedad no se pierde por eso: la policy `cam_coach_insert`
 * exige `fn_athlete_managed_by_coach(athlete_id)` en su `with check`, así que un
 * id ajeno lo rechaza la BD. Y si además se cita una sesión, el trigger
 * `cam_check_anchor` verifica que sea de ESE atleta.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { draftCoachReply } from "@/lib/ai/messages/draft";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import {
  fetchCitableAssignments,
  fetchCitedAssignments,
} from "@/lib/messages/assignment-context";
import type { CitedAssignment } from "@/lib/messages/citation";
import { isPathInAthleteFolder, type MessageAttachment } from "@/lib/messages/attachments";
import { fetchFullChannel } from "@/lib/messages/queries";
import {
  broadcastToAthletes,
  insertMessageToChannel,
  markChannelReadAsCoach,
} from "@/lib/messages/mutations";
import {
  attachmentCaptionSchema,
  broadcastCreateSchema,
  firstMessageIssue,
  messageAttachmentSchema,
  messageBodySchema,
} from "@/lib/messages/schemas";
import type { CoachAthleteMessage, InboxEntry } from "@/lib/messages/types";
import { scheduleChatPush } from "@/lib/push/chat-push";
import { decidir, registrarPropuesta } from "@/lib/ai/retroalimentacion/registro-queries";
import { metricasDelBorrador } from "@/lib/ai/retroalimentacion/entrada";
import { diferenciaDeTexto } from "@/lib/ai/retroalimentacion/diferencia";
import { idDelModeloDe } from "@/lib/ai/model-config";

import { fetchInbox } from "./fetch-inbox";

const uuidSchema = z.string().uuid();

export type MessageActionResult = { ok: true } | { ok: false; error: string };

/** Todo lo que la conversación abierta necesita, en una sola ida y vuelta. */
export interface ChannelPayload {
  messages: CoachAthleteMessage[];
  /** Sesiones citadas por los mensajes del hilo, por id de asignación. */
  cited: Record<string, CitedAssignment>;
  /** Sesiones recientes que el coach puede citar al escribir. */
  citable: CitedAssignment[];
}

/**
 * Abre la conversación de un atleta: el canal COMPLETO (anclados y sueltos).
 *
 * `null` = la feature no está disponible (migración sin aplicar o lectura
 * fallida) → la UI oculta el panel en vez de pintar un hilo vacío, que se leería
 * como "no os habéis hablado nunca".
 */
export async function fetchChannel(
  athleteId: string,
): Promise<ChannelPayload | null> {
  await requireCoach();
  if (!uuidSchema.safeParse(athleteId).success) return null;

  const supabase = await createClient();
  const messages = await fetchFullChannel(supabase, athleteId);
  if (messages === null) return null;

  // Las citas y las opciones para citar no dependen entre sí.
  const anchors = messages
    .map((m) => m.assignment_id)
    .filter((id): id is string => !!id);

  const [cited, citable] = await Promise.all([
    fetchCitedAssignments(supabase, anchors),
    fetchCitableAssignments(supabase, athleteId),
  ]);

  return { messages, cited: Object.fromEntries(cited), citable };
}

/**
 * El COACH escribe en el canal, con o sin sesión citada y con o sin adjunto.
 *
 * El adjunto (foto o audio) lo sube el NAVEGADOR directamente al bucket
 * `chat-adjuntos` con la sesión del coach (la policy de storage ya acota la
 * carpeta a sus atletas) y aquí solo se ENLAZA: se valida de nuevo en servidor
 * —tipo, MIME de la lista, ≤ 10 MB y que el path esté en la carpeta de ESTE
 * atleta— y se guarda la fila. Con adjunto el texto es opcional.
 *
 * Tras guardar, el atleta recibe un aviso Web Push (`scheduleChatPush`, con
 * `after()`: no retrasa esta respuesta y su fallo nunca la tumba).
 */
export async function postToChannel(input: {
  athleteId: string;
  assignmentId: string | null;
  body: string;
  attachment?: MessageAttachment | null;
  /**
   * El borrador de la IA del que salió (retroalimentación, fase 1): solo para
   * MEDIR cuánto lo cambió. Su texto no se guarda en ningún sitio.
   */
  borrador?: { decisionId: string; texto: string } | null;
}): Promise<MessageActionResult> {
  const user = await requireCoach();

  const athleteCheck = uuidSchema.safeParse(input.athleteId);
  if (!athleteCheck.success) return { ok: false, error: "Atleta inválido." };

  // El ancla es opcional, pero si viene tiene que ser un uuid: un string
  // cualquiera debe fallar aquí y no llegar a la BD como ancla incoherente.
  if (input.assignmentId !== null && !uuidSchema.safeParse(input.assignmentId).success) {
    return { ok: false, error: "Sesión inválida." };
  }

  let attachment: z.output<typeof messageAttachmentSchema> | null = null;
  if (input.attachment) {
    const attachmentCheck = messageAttachmentSchema.safeParse(input.attachment);
    if (!attachmentCheck.success) {
      return { ok: false, error: firstMessageIssue(attachmentCheck.error) };
    }
    if (!isPathInAthleteFolder(attachmentCheck.data.path, athleteCheck.data)) {
      return { ok: false, error: "El adjunto no es de este atleta." };
    }
    attachment = attachmentCheck.data;
  }

  const bodyCheck = (attachment ? attachmentCaptionSchema : messageBodySchema).safeParse(
    input.body,
  );
  if (!bodyCheck.success) {
    return { ok: false, error: firstMessageIssue(bodyCheck.error) };
  }

  const supabase = await createClient();
  const result = await insertMessageToChannel(supabase, {
    athleteId: athleteCheck.data,
    assignmentId: input.assignmentId,
    senderUserId: user.id,
    body: bodyCheck.data,
    attachment: attachment
      ? {
          path: attachment.path,
          kind: attachment.kind,
          mime: attachment.mime,
          bytes: attachment.bytes,
          durationS: attachment.durationS ?? null,
        }
      : null,
  });

  if (!result.ok) return result;

  if (input.borrador && uuidSchema.safeParse(input.borrador.decisionId).success && typeof input.borrador.texto === "string") {
    // Solo métricas (palabras, longitud, distancia): nunca el texto. Nunca lanza.
    await decidir(supabase, input.borrador.decisionId, { diferencia: diferenciaDeTexto(input.borrador.texto.slice(0, 20_000), bodyCheck.data) });
  }

  scheduleChatPush(supabase, {
    athleteIds: [result.athleteId],
    coachUserId: user.id,
    body: bodyCheck.data,
    attachmentKind: attachment?.kind ?? null,
  });
  return { ok: true };
}

/**
 * Marca leído el canal entero al ABRIR la conversación (misma decisión que el
 * sheet del plan: automático, sin clic — decisión abierta #4 de la spec).
 *
 * Aquí es MÁS defendible que allí: en la bandeja se abre una conversación para
 * leerla, no para editar un calentamiento.
 */
export async function markChannelRead(
  athleteId: string,
): Promise<MessageActionResult> {
  await requireCoach();

  const check = uuidSchema.safeParse(athleteId);
  if (!check.success) return { ok: false, error: "Atleta inválido." };

  const supabase = await createClient();
  const result = await markChannelReadAsCoach(supabase, {
    athleteId: check.data,
  });
  if (!result.ok) return result;
  return { ok: true };
}

/**
 * Recarga la bandeja (tras un evento de tiempo real o un envío).
 *
 * Devuelve solo `entries` — `MessagesInbox` (components/messages/
 * messages-inbox.tsx) ya atrapa un `refreshInbox()` fallido y conserva la
 * bandeja que el coach ya ve (`reloadInbox`), así que este refresco de fondo
 * mantiene su contrato de siempre. El aviso de `summaryReadError` se pinta en
 * la CARGA INICIAL (`page.tsx`), donde un fallo silencioso es indistinguible
 * de "no tienes conversaciones" — ver audit/errores-tragados-como-vacio
 * (engram, proyecto entrenos-online).
 */
export async function refreshInbox(): Promise<InboxEntry[]> {
  await requireCoach();
  const { entries } = await fetchInbox();
  return entries;
}

/**
 * Pide al copiloto un BORRADOR de respuesta con el contexto del atleta.
 *
 * Devuelve el texto para que el compositor lo rellene — NUNCA lo envía. El
 * coach lee y edita antes de que salga con su nombre.
 *
 * `ok: false` ante cualquier fallo (modelo caído, atleta sin permiso, respuesta
 * vacía, cuota de IA agotada): el compositor lo dice y el coach escribe a mano,
 * que es exactamente lo que hacía antes de esta función.
 */
export type DraftReplyResult = { ok: true; text: string; decisionId?: string | null } | { ok: false; error: string };

const SIN_BORRADOR = "No hemos podido redactar un borrador.";

export async function draftReply(input: {
  athleteId: string;
  assignmentId: string | null;
}): Promise<DraftReplyResult> {
  const user = await requireCoach();

  const athleteCheck = uuidSchema.safeParse(input.athleteId);
  if (!athleteCheck.success) return { ok: false, error: SIN_BORRADOR };

  const supabase = await createClient();

  // La RLS de `athletes` acota el nombre al coach dueño: si no vuelve fila, ese
  // atleta no es suyo y no hay borrador que redactar.
  const { data: athlete } = await supabase
    .from("athletes")
    .select("first_name, last_name")
    .eq("id", athleteCheck.data)
    .maybeSingle();
  if (!athlete) return { ok: false, error: SIN_BORRADOR };

  const messages = await fetchFullChannel(supabase, athleteCheck.data);
  if (messages === null) return { ok: false, error: SIN_BORRADOR };

  let citation: CitedAssignment | null = null;
  if (input.assignmentId && uuidSchema.safeParse(input.assignmentId).success) {
    const cited = await fetchCitedAssignments(supabase, [input.assignmentId]);
    citation = cited.get(input.assignmentId) ?? null;
  }

  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };

  try {
    const text = await draftCoachReply(supabase, {
      athleteId: athleteCheck.data,
      athleteName:
        `${athlete.first_name ?? ""} ${athlete.last_name ?? ""}`.trim() || "el atleta",
      messages,
      citation,
    });
    if (!text) return { ok: false, error: SIN_BORRADOR };
    // Retroalimentación (fase 1): del borrador, solo su tamaño; el texto no se guarda.
    const decisionId = await registrarPropuesta(supabase, {
      punto: "borrador_mensaje",
      tarea: "message_draft",
      modelo: idDelModeloDe("message_draft"),
      athlete_id: athleteCheck.data,
      entrada: { con_cita: citation != null, mensajes: messages.length },
      propuesto: metricasDelBorrador(text),
    });
    return { ok: true, text, decisionId };
  } catch (error) {
    console.error("[draftReply]", error);
    return { ok: false, error: SIN_BORRADOR };
  }
}

export type BroadcastActionResult =
  | { ok: true; sent: number; failed: number }
  | { ok: false; error: string };

/**
 * Un aviso a VARIOS atletas. Cada uno lo recibe en su hilo y puede contestar en
 * privado — no hay canal colectivo.
 *
 * Informa de los fallos parciales en vez de tragárselos: si el aviso llegó a 6
 * de 8, el coach tiene que saberlo para buscar a los otros dos por otra vía.
 */
export async function sendBroadcast(input: {
  athleteIds: string[];
  body: string;
}): Promise<BroadcastActionResult> {
  const user = await requireCoach();

  const parsed = broadcastCreateSchema.safeParse({
    athlete_ids: input.athleteIds,
    body: input.body,
  });
  if (!parsed.success) {
    return { ok: false, error: firstMessageIssue(parsed.error) };
  }

  const supabase = await createClient();
  const result = await broadcastToAthletes(supabase, {
    athleteIds: parsed.data.athlete_ids,
    senderUserId: user.id,
    body: parsed.data.body,
  });

  if (result.sent === 0) {
    return { ok: false, error: "No hemos podido enviar el aviso a nadie." };
  }

  // Un aviso al móvil por atleta al que el mensaje SÍ llegó (los que fallaron
  // no tienen mensaje que anunciar).
  const failed = new Set(result.failed);
  scheduleChatPush(supabase, {
    athleteIds: parsed.data.athlete_ids.filter((id) => !failed.has(id)),
    coachUserId: user.id,
    body: parsed.data.body,
    attachmentKind: null,
  });
  return { ok: true, sent: result.sent, failed: result.failed.length };
}
