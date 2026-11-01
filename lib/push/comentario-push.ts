import "server-only";

/**
 * comentario-push.ts — el aviso Web Push al DUEÑO de un entreno (o insignia)
 * del feed cuando su ENTRENADOR lo comenta desde la pestaña «Comunidad». Los
 * comentarios entre atletas los avisa Nexo con el MISMO formato
 * (`buildComentarioPushPayload`: «Comentó tu <título>: <texto>», url `/grupo`,
 * tag `grupo-comentario`).
 *
 * Destinos: `grupo_push_destinos_item(p_item_tipo, p_item_id, 'comentario')`
 * con la sesión del ENTRENADOR del grupo y sin secreto (SECURITY DEFINER:
 * exige que acabe de comentar ese ítem, < 10 min, y cada comentario avisa una
 * vez; devuelve las suscripciones del dueño, en `autores` el nombre del
 * entrenador —display_name o «Tu entrenador»—, que es el título, y en
 * `titulo_item` el título del ítem tal como sale en el feed, que lee la BASE:
 * nunca lo manda el cliente). Caducadas (404/410): `grupo_push_soltar`.
 *
 * Las mismas reglas que `chat-push.ts`: sesión del entrenador (sin clave de
 * servicio), `after()`, nunca lanza y sin claves VAPID no hace nada.
 *
 * Quién lo llama: `comentarAction` (`app/(app)/athletes/grupos/comunidad-actions.ts`).
 */

import { after } from "next/server";

import { RPC_GRUPO, type ItemTipo } from "@/lib/grupo-social/contrato";
import type { PushSupabaseLike } from "@/lib/push/chat-push";
import { readVapidConfig, type VapidConfig } from "@/lib/push/config";
import { enviarWebPush, isPushTarget } from "@/lib/push/emisor";
import { buildComentarioPushPayload, CHAT_PUSH_TTL_SECONDS } from "@/lib/push/payload";
import type { SendSummary } from "@/lib/push/send-core";

export interface AvisoDeComentario {
  tipo: ItemTipo;
  itemId: string;
  /** El texto del comentario (ya validado). */
  cuerpo: string;
}

/** Manda el aviso. No lanza. Devuelve el resumen, o `null` si no envió. */
export async function avisarDeComentario(
  supabase: PushSupabaseLike,
  aviso: AvisoDeComentario,
  config: VapidConfig | null = readVapidConfig(),
): Promise<SendSummary | null> {
  try {
    if (!config) return null;
    const { data, error } = await supabase.rpc(RPC_GRUPO.pushDestinosItem, {
      p_item_tipo: aviso.tipo,
      p_item_id: aviso.itemId,
      p_motivo: "comentario",
    });
    if (error) {
      console.error("[push] grupo_push_destinos_item", error.message);
      return null;
    }
    const filas = (data ?? []) as Array<{ autores?: unknown; titulo_item?: unknown }>;
    const targets = (filas as unknown[]).filter(isPushTarget);
    if (targets.length === 0) return null;

    const autores = filas[0]?.autores;
    const autor = Array.isArray(autores) && typeof autores[0] === "string" ? autores[0] : null;
    const titulo = filas[0]?.titulo_item;
    const tituloItem = typeof titulo === "string" ? titulo : null;
    const payload = buildComentarioPushPayload({ autor, tituloItem, cuerpo: aviso.cuerpo });

    return await enviarWebPush(
      targets,
      payload,
      config,
      async (endpoint) => {
        const { error: e } = await supabase.rpc(RPC_GRUPO.pushSoltar, { p_endpoint: endpoint });
        if (e) throw new Error(e.message ?? "grupo_push_soltar");
      },
      { ttl: CHAT_PUSH_TTL_SECONDS, urgency: "normal" },
    );
  } catch (error) {
    console.error("[push] aviso de comentario", error);
    return null;
  }
}

/** Programa el aviso para DESPUÉS de responder (fuera de una petición, sin esperar). Nunca lanza. */
export function programarAvisoDeComentario(supabase: PushSupabaseLike, aviso: AvisoDeComentario): void {
  if (!readVapidConfig()) return;
  const job = () => avisarDeComentario(supabase, aviso);
  try {
    after(job);
  } catch {
    void job();
  }
}
