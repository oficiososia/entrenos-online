import "server-only";

/**
 * grupo-chat-push.ts — el aviso Web Push de un mensaje del CHAT DEL GRUPO
 * (spec `docs/specs/grupo-chat/DISENO.md` §5.1). Sustituye al del tablón (que
 * se fundió en el chat).
 *
 * A quién y cuántas veces lo decide la base, `grupo_push_destinos_chat`: UNA
 * vez por mensaje; el entrenador y los avisos de citas, a quien tiene avisos
 * «todo» o «entrenador»; un compañero, solo a «todo» y como mucho uno cada
 * 30 min; nunca al autor; logros y silencios, sin push. Devuelve además el
 * grupo, el autor y el texto para componer el aviso (`payload.ts`).
 *
 * Dos caminos, las MISMAS reglas que `chat-push.ts` (nunca lanza, sin claves
 * VAPID no hace nada, sin clave de servicio):
 *   · `programarAvisoDelChat` — con la SESIÓN del entrenador (sus mensajes y
 *     los avisos de sus citas), con `after()` para no retrasar la respuesta;
 *   · `avisoDelChatDesdeElCron` — sin sesión, con el secreto `grupo_cron`
 *     (los avisos que publica el cron).
 * Los mensajes de los ATLETAS los avisa Nexo desde su servidor, con el mismo
 * secreto (`entrenos-atleta/lib/push/grupo-chat-push.ts`).
 */

import { after } from "next/server";

import { RPC_CHAT } from "@/lib/grupo-chat/contrato";
import { RPC_GRUPO } from "@/lib/grupo-social/contrato";
import { nombreDelEntrenador } from "@/lib/messages/nombre-del-entrenador";
import { readVapidConfig, type VapidConfig } from "@/lib/push/config";
import { enviarWebPush, isPushTarget } from "@/lib/push/emisor";
import { buildGrupoChatPushPayload, CHAT_PUSH_TTL_SECONDS } from "@/lib/push/payload";
import type { SendSummary } from "@/lib/push/send-core";

/** Lo mínimo del cliente (el de sesión o el sin sesión del cron). Método: acepta el cliente tipado. */
export interface RpcDelAviso {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string | null } | null }>;
}

interface FilaDestino {
  athlete_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  grupo_nombre?: string | null;
  autor_nombre?: string | null;
  cuerpo?: string | null;
  con_foto?: boolean | null;
  es_sistema?: boolean | null;
}

/** Pide los destinos y manda. No lanza. `secreto` = camino del cron. */
export async function avisarDelChat(
  supabase: RpcDelAviso,
  mensajeId: string,
  config: VapidConfig | null = readVapidConfig(),
  secreto: string | null = null,
): Promise<SendSummary | null> {
  try {
    if (!config) return null;
    const { data, error } = await supabase.rpc(RPC_CHAT.pushDestinos, { p_mensaje_id: mensajeId, p_secreto: secreto });
    if (error) {
      console.error("[push] grupo_push_destinos_chat", error.message);
      return null;
    }
    const filas = ((data ?? []) as unknown[]).filter(isPushTarget) as unknown as FilaDestino[];
    if (filas.length === 0) return null;
    const f = filas[0]!;
    // Sin secreto = el entrenador con su sesión: el autor ES el entrenador y la
    // base manda su `display_name` crudo (a veces un usuario o un email). Con el
    // secreto del cron solo hay avisos del sistema, sin autor.
    const payload = buildGrupoChatPushPayload({
      grupoNombre: f.grupo_nombre,
      autorNombre: secreto === null && f.es_sistema !== true ? nombreDelEntrenador(f.autor_nombre) : f.autor_nombre,
      cuerpo: f.cuerpo ?? "",
      conFoto: f.con_foto === true,
      esSistema: f.es_sistema === true,
    });
    if (payload.body === "") return null;
    return await enviarWebPush(
      filas,
      payload,
      config,
      async (endpoint) => {
        const r = secreto
          ? await supabase.rpc(RPC_GRUPO.pushSoltarCron, { p_secreto: secreto, p_endpoint: endpoint })
          : await supabase.rpc(RPC_GRUPO.pushSoltar, { p_endpoint: endpoint });
        if (r.error) throw new Error(r.error.message ?? "grupo_push_soltar");
      },
      { ttl: CHAT_PUSH_TTL_SECONDS, urgency: "normal" },
    );
  } catch (error) {
    console.error("[push] aviso del chat del grupo", error);
    return null;
  }
}

/** Con la sesión del entrenador, DESPUÉS de responderle. Fuera de una petición se lanza sin esperar. Nunca lanza. */
export function programarAvisoDelChat(supabase: RpcDelAviso, mensajeId: string): void {
  if (!readVapidConfig()) return;
  const job = () => avisarDelChat(supabase, mensajeId);
  try {
    after(job);
  } catch {
    void job();
  }
}

/** El aviso de un mensaje que publicó el cron (sin sesión, con el secreto). */
export function avisoDelChatDesdeElCron(
  supabase: RpcDelAviso,
  secreto: string,
  config: VapidConfig,
): (mensajeId: string) => Promise<SendSummary | null> {
  return (mensajeId) => avisarDelChat(supabase, mensajeId, config, secreto);
}
