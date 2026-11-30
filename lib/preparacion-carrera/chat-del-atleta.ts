/**
 * EL CHAT DEL ATLETA, VISTO POR SU ENTRENADOR (decisión P-2 del dueño, 29-nov;
 * docs/legal/preparar-carrera/VALIDACION-DATOS.md §9): el hilo de
 * «Pregúntale a tu carrera» de un informe entregado por Nexo, para la pestaña
 * «Chat» del expediente (`components/competiciones/chat-del-atleta.tsx`, que
 * monta `app/(app)/competiciones/[id]/page.tsx`).
 *
 * Solo lectura y con la SESIÓN del entrenador: la RLS de la migración
 * 20261129130000 le deja ver los mensajes de sus atletas POSTERIORES a que
 * ese atleta aceptara la política nueva (`terminos-2026-11-29.1`); lo de antes
 * no llega aquí. Una pregunta de salud llega como «[pregunta de salud]»: Nexo
 * nunca guarda su texto. Sin avisos por mensaje: lo lee cuando entra.
 *
 * `generado_por_ia` (columna generada de la 37, RIA art. 50.2) dice qué
 * redactó la IA; el resto son respuestas por reglas o textos fijos. Sin la
 * migración: `sin_activar`, nunca «no hay nada».
 *
 * `mensajesDelChat` es puro (lo prueba `chat-del-atleta.test.ts`);
 * `leerChatDelAtleta` hace la consulta. Nada del hilo va a los registros.
 */
import { esChatSinActivar } from "@/lib/grupo-chat/contrato";

import type { ClienteDelCatalogo } from "./catalogo-queries";

export const TABLA_DEL_CHAT = "chat_carrera_mensajes";
export const COLUMNAS_DEL_CHAT = "id, rol, texto, created_at, generado_por_ia, rechazo, citas";
/** Lo que se guarda en lugar de una pregunta de salud (`PREGUNTA_DE_SALUD_GUARDADA` de Nexo, chat-modelo.ts). */
export const PREGUNTA_DE_SALUD_GUARDADA = "[pregunta de salud]";
/** Cuántos mensajes se enseñan, los más recientes (el chat caduca a los 30 días y tiene 20 preguntas al día). */
export const MAXIMO_DE_MENSAJES = 200;

/** Quién escribió cada mensaje, como lo pinta la tabla. */
export type AutorDelMensaje = "atleta" | "ia" | "reglas";

export interface MensajeParaElEntrenador {
  id: string;
  autor: AutorDelMensaje;
  texto: string;
  /** Una pregunta de salud: solo la marca, sin texto. */
  deSalud: boolean;
  at: string;
  /**
   * Las citas TAL CUAL se guardaron («Regla H1 del informe · evidencia muy baja», la web):
   * el entrenador sí ve la regla y su grado; al atleta, Nexo le enseña «Tu informe» (juicio 29-nov #10).
   */
  citas: string[];
}

export type LecturaDelChat = { ok: true; mensajes: MensajeParaElEntrenador[] } | { ok: false; sinActivar: boolean };

/** De las filas (cualquier orden) al hilo, del más antiguo al más nuevo. Lo que no tiene forma, fuera. */
export function mensajesDelChat(filas: readonly unknown[]): MensajeParaElEntrenador[] {
  const fuera: MensajeParaElEntrenador[] = [];
  for (const f of filas) {
    const o = f !== null && typeof f === "object" ? (f as Record<string, unknown>) : null;
    if (!o || typeof o.id !== "string" || typeof o.texto !== "string" || typeof o.created_at !== "string") continue;
    if (o.rol !== "atleta" && o.rol !== "asistente") continue;
    const autor: AutorDelMensaje = o.rol === "atleta" ? "atleta" : o.generado_por_ia === true ? "ia" : "reglas";
    const citas = Array.isArray(o.citas)
      ? [...new Set(o.citas.map((c) => (c && typeof c === "object" && typeof (c as { texto?: unknown }).texto === "string" ? (c as { texto: string }).texto : null)).filter((t): t is string => !!t))]
      : [];
    fuera.push({ id: o.id, autor, texto: o.texto, deSalud: o.rol === "atleta" && o.texto === PREGUNTA_DE_SALUD_GUARDADA, at: o.created_at, citas });
  }
  return fuera.sort((a, b) => (a.at === b.at ? (a.autor === "atleta" ? -1 : 1) : a.at < b.at ? -1 : 1));
}

/** El hilo de un informe (lo que la RLS le deja ver al entrenador). */
export async function leerChatDelAtleta(cliente: ClienteDelCatalogo, informeId: string): Promise<LecturaDelChat> {
  try {
    const { data, error } = await cliente
      .from(TABLA_DEL_CHAT)
      .select(COLUMNAS_DEL_CHAT)
      .eq("informe_id", informeId)
      .order("created_at", { ascending: false })
      .limit(MAXIMO_DE_MENSAJES);
    if (error) {
      const sinActivar = esChatSinActivar(error);
      if (!sinActivar) console.error("[competiciones.chat]", error.code);
      return { ok: false, sinActivar };
    }
    return { ok: true, mensajes: mensajesDelChat((data ?? []) as unknown[]) };
  } catch (e) {
    console.error("[competiciones.chat]", e instanceof Error ? e.name : "error");
    return { ok: false, sinActivar: false };
  }
}
