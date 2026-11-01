/**
 * payload.ts — el CONTENIDO del aviso Web Push de un mensaje del entrenador, y
 * nada más (puro: sin web-push, sin Supabase).
 *
 * El contrato con el service worker de la app del atleta («Nexo») es
 * `{ title, body, url, tag }`. Si ese contrato cambia, cambia aquí y allí a la
 * vez; el test de este fichero lo fija.
 *
 * Quién lo llama: `lib/push/chat-push.ts`, que compone el payload y lo manda a
 * cada dispositivo del atleta.
 */

import { attachmentLabel, type AttachmentKind } from "@/lib/messages/attachments";

/** Cuántos caracteres del mensaje enseña el aviso (la pantalla de bloqueo corta antes). */
export const PUSH_BODY_MAX = 140;

/** Título cuando no se puede leer el nombre del entrenador. */
export const COACH_NAME_FALLBACK = "Tu entrenador";

/** La ruta de la app del atleta a la que lleva el aviso: su chat. */
export const CHAT_PUSH_URL = "/coach";

/** Un mismo `tag` hace que un aviso nuevo SUSTITUYA al anterior en vez de apilarse. */
export const CHAT_PUSH_TAG = "chat";

/** TTL del aviso en el servicio de push: pasadas 24 h ya no merece la pena entregarlo. */
export const CHAT_PUSH_TTL_SECONDS = 24 * 60 * 60;

export interface ChatPushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** Colapsa los saltos de línea y recorta a `max` caracteres con «…». */
export function truncateForPush(text: string, max = PUSH_BODY_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  // Se corta por puntos de código y no por unidades UTF-16: partir un emoji por
  // la mitad deja un carácter roto en la pantalla de bloqueo.
  const chars = Array.from(flat);
  if (chars.length <= max) return flat;
  return `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

/**
 * El aviso de un mensaje del entrenador.
 *
 *  - título: el nombre del entrenador, o «Tu entrenador»;
 *  - cuerpo: el TEXTO del mensaje (decisión del dueño) truncado; si no hay texto
 *    y sí adjunto, «📷 Foto» / «🎤 Audio».
 */
export function buildChatPushPayload(input: {
  coachName: string | null | undefined;
  body: string;
  attachmentKind: AttachmentKind | null;
}): ChatPushPayload {
  const name = input.coachName?.trim() || COACH_NAME_FALLBACK;
  const text = truncateForPush(input.body);
  const body = text !== "" ? text : input.attachmentKind ? attachmentLabel(input.attachmentKind) : "";

  return {
    title: name,
    body,
    url: CHAT_PUSH_URL,
    tag: CHAT_PUSH_TAG,
  };
}
