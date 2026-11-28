/**
 * payload.ts — el CONTENIDO de los avisos Web Push que manda el entrenador, y
 * nada más (puro: sin web-push, sin Supabase): un mensaje del chat, un
 * mensaje del chat del grupo y una insignia ganada.
 *
 * El contrato con el service worker de la app del atleta («Nexo») es
 * `{ title, body, url, tag }` (el tipo se llama `ChatPushPayload` porque nació
 * con el chat; vale para los tres). Si ese contrato cambia, cambia aquí y allí
 * a la vez; el test de este fichero lo fija.
 *
 * Quién lo llama: `chat-push.ts`, `grupo-chat-push.ts` e `insignia-push.ts`, que
 * componen el payload y lo mandan con `emisor.ts`.
 */

import { attachmentLabel, type AttachmentKind } from "@/lib/messages/attachments";
import { ENTRENADOR_SIN_NOMBRE, nombreDelEntrenador } from "@/lib/messages/nombre-del-entrenador";

/** Cuántos caracteres del mensaje enseña el aviso (la pantalla de bloqueo corta antes). */
export const PUSH_BODY_MAX = 140;

/** Título cuando no se puede leer el nombre del entrenador. */
export const COACH_NAME_FALLBACK = ENTRENADOR_SIN_NOMBRE;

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
 *  - título: el nombre del entrenador (si es un usuario o un email, «Tu entrenador»);
 *  - cuerpo: el TEXTO del mensaje (decisión del dueño) truncado; si no hay texto
 *    y sí adjunto, «📷 Foto» / «🎤 Audio».
 */
export function buildChatPushPayload(input: {
  coachName: string | null | undefined;
  body: string;
  attachmentKind: AttachmentKind | null;
}): ChatPushPayload {
  // `display_name` a veces es el usuario o el email: pasa por la regla común.
  const name = nombreDelEntrenador(input.coachName);
  const text = truncateForPush(input.body);
  const body = text !== "" ? text : input.attachmentKind ? attachmentLabel(input.attachmentKind) : "";

  return {
    title: name,
    body,
    url: CHAT_PUSH_URL,
    tag: CHAT_PUSH_TAG,
  };
}

// ---------------------------------------------------------------------------
// El grupo: su chat e insignias (spec docs/specs/grupo-social/PLAN.md §Avisos)
// ---------------------------------------------------------------------------

/** La ruta de Nexo de la sección social del grupo. */
export const GRUPO_PUSH_URL = "/grupo";

/** Las insignias, con su propio tag (no pisan un aviso del chat). */
export const INSIGNIA_PUSH_TAG = "grupo-insignia";

/** Título del aviso del grupo cuando no se puede leer su nombre. */
export const GRUPO_NOMBRE_FALLBACK = "Tu grupo";

/** El aviso del chat del grupo: vive en el contrato del chat (espejo en Nexo, que también lo manda). */
export { avisoDelChatDelGrupo as buildGrupoChatPushPayload } from "@/lib/grupo-chat/contrato";

/** Un comentario nuevo en un entreno sustituye al aviso del anterior. */
export const COMENTARIO_PUSH_TAG = "grupo-comentario";

/**
 * El aviso al DUEÑO de un ítem del feed cuando alguien lo comenta (el mismo
 * formato en Nexo y aquí): título = quien comenta («Tu entrenador» si no hay
 * nombre); cuerpo = «Comentó tu <título del ítem>: <texto truncado a 140>», o
 * «Comentó tu entreno: …» sin título.
 */
export function buildComentarioPushPayload(input: {
  autor: string | null | undefined;
  tituloItem: string | null | undefined;
  cuerpo: string;
}): ChatPushPayload {
  const titulo = input.tituloItem?.replace(/\s+/g, " ").trim() || "entreno";
  return {
    title: nombreDelEntrenador(input.autor),
    body: `Comentó tu ${titulo}: ${truncateForPush(input.cuerpo)}`,
    url: GRUPO_PUSH_URL,
    tag: COMENTARIO_PUSH_TAG,
  };
}

/**
 * El aviso de insignias ganadas (una o varias la misma noche, UN aviso):
 * cuerpo = sus nombres visibles («8 semanas seguidas · Semana cumplida»).
 */
export function buildInsigniaPushPayload(titulos: readonly string[]): ChatPushPayload {
  const limpios = titulos.map((t) => t.trim()).filter((t) => t !== "");
  return {
    title: limpios.length > 1 ? `${limpios.length} insignias nuevas` : "Nueva insignia",
    body: truncateForPush(limpios.join(" · ")),
    url: GRUPO_PUSH_URL,
    tag: INSIGNIA_PUSH_TAG,
  };
}

/** El tag de los avisos de metas del mes del grupo (uno reemplaza al anterior en la bandeja). */
export const METAS_PUSH_TAG = "grupo-metas";

/** Un hito de las metas del mes, para el aviso: meta alcanzada o récord del grupo batido. */
export interface AvisoDeMetaParaPush {
  tipo: "meta" | "record";
  /** Cómo se dice la meta en la frase: «bici», «natación», «el total». */
  nombre: string;
}

/**
 * El aviso de las metas del mes (UNO al día por atleta, aunque haya varias):
 * título «Tu grupo»; cuerpo «Meta de noviembre conseguida: bici y natación ·
 * Récord del grupo: el total». Positivo siempre: nunca «vais mal».
 */
export function buildMetasPushPayload(avisos: readonly AvisoDeMetaParaPush[], nombreDelMes: string): ChatPushPayload {
  const lista = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
  const unicos = (t: "meta" | "record") => [...new Set(avisos.filter((a) => a.tipo === t).map((a) => a.nombre.trim()).filter(Boolean))];
  const metas = unicos("meta");
  const records = unicos("record");
  const partes = [
    ...(metas.length ? [`Meta de ${nombreDelMes} conseguida: ${lista(metas)}`] : []),
    ...(records.length ? [`Récord del grupo: ${lista(records)}`] : []),
  ];
  return {
    title: "Tu grupo",
    body: truncateForPush(partes.join(" · ")),
    url: GRUPO_PUSH_URL,
    tag: METAS_PUSH_TAG,
  };
}

const listaEnFrase = (xs: readonly string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
const conMayuscula = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/**
 * El «empujón» de los últimos días del mes (UNO por atleta y mes): ánimo de
 * equipo, sin cifras, sin «te faltan» y sin señalar a nadie. `metas`: cómo se
 * dice cada meta en la frase («bici», «el total»).
 */
export function buildEmpujonPushPayload(metas: readonly string[], nombreDelMes: string): ChatPushPayload {
  const nombres = [...new Set(metas.map((m) => m.trim()).filter(Boolean))];
  const en = nombres.length ? ` en ${listaEnFrase(nombres)}` : "";
  return {
    title: "Tu grupo",
    body: truncateForPush(`Últimos días de ${nombreDelMes}: el grupo está cerca de su meta${en}. ¡Cada sesión suma!`),
    url: GRUPO_PUSH_URL,
    tag: METAS_PUSH_TAG,
  };
}

/**
 * El cierre del mes del grupo (el día 1, UNO por atleta, aparte del aviso de
 * insignias): cuántas metas se consiguieron y qué récords se batieron. Sin
 * cifras de volumen ni de nadie. `records`: cómo se dice cada uno en la frase.
 */
export function buildCierrePushPayload(input: {
  nombreDelMes: string;
  conseguidas: number;
  total: number;
  records: readonly string[];
}): ChatPushPayload {
  const { conseguidas, total } = input;
  const records = [...new Set(input.records.map((r) => r.trim()).filter(Boolean))];
  const metas =
    conseguidas <= 0
      ? ""
      : total === 1
        ? "consiguió su meta"
        : conseguidas >= total
          ? `consiguió sus ${total} metas`
          : `consiguió ${conseguidas} de ${total} metas`;
  const record = records.length ? `batió su récord en ${listaEnFrase(records)}` : "";
  const hecho = [metas, record].filter(Boolean).join(" y ");
  return {
    title: "Tu grupo",
    body: truncateForPush(`${conMayuscula(input.nombreDelMes)} cerrado: el grupo ${hecho}. ¡Gracias por sumar!`),
    url: GRUPO_PUSH_URL,
    tag: METAS_PUSH_TAG,
  };
}

/**
 * El aviso de «Preparar carrera» cuando el informe se rehace con la previsión
 * a D-7 (TEXTOS.md §2.3, auditoría R-11: SIN cifras). Abre el informe en
 * Nexo; un tag por informe, para que una versión nueva sustituya a la otra.
 */
export function buildInformeCarreraPushPayload(informeId: string, carrera: string): ChatPushPayload {
  return avisoDelInforme(informeId, `Tu informe de ${carrera.trim() || "tu carrera"} está actualizado con el tiempo.`);
}

/**
 * El aviso de «Preparar carrera» cuando el entrenador ENTREGA el informe por
 * Nexo (MOTOR-UNICO.md §5.4; TEXTOS.md §2.3: sin cifras). Mismo destino y
 * mismo tag que el de la D-7: el último sustituye al anterior. Lo manda
 * `lib/preparacion-carrera/motor/servidor.ts` (`entregar`, canal `nexo`).
 */
export function buildInformeListoPushPayload(informeId: string, carrera: string): ChatPushPayload {
  return avisoDelInforme(informeId, `Tu informe de ${carrera.trim() || "tu carrera"} está listo.`);
}

function avisoDelInforme(informeId: string, cuerpo: string): ChatPushPayload {
  return { title: "Preparar carrera", body: truncateForPush(cuerpo), url: `/informe-carrera/${informeId}`, tag: `informe-carrera-${informeId}` };
}
