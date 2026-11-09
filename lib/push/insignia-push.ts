import "server-only";

/**
 * insignia-push.ts — el aviso Web Push al atleta que acaba de ganar insignias
 * (spec `docs/specs/grupo-social/PLAN.md` §Avisos push: «Insignia ganada · el
 * propio atleta · cron diario del entrenador»). UN aviso por atleta aunque
 * gane varias la misma noche.
 *
 * Corre SIN sesión (el cron): destinos con `grupo_push_destinos_cron` y
 * caducadas con `grupo_push_soltar_cron`, las dos con el secreto
 * `GRUPO_CRON_DB_SECRET` (clave anon; ni sesión ni clave de servicio).
 * Payload: `buildInsigniaPushPayload` (url `/grupo`, tag `grupo-insignia`).
 *
 * Quién lo llama: `lib/grupo-social/cron-insignias.ts`. Nunca lanza.
 */

import { RPC_GRUPO } from "@/lib/grupo-social/contrato";
import type { VapidConfig } from "@/lib/push/config";
import { enviarWebPush, isPushTarget } from "@/lib/push/emisor";
import { buildInsigniaPushPayload, CHAT_PUSH_TTL_SECONDS, type ChatPushPayload } from "@/lib/push/payload";
import type { PushTarget, SendSummary } from "@/lib/push/send-core";

/** Solo `rpc` (sintaxis de método: el cliente tipado de `clienteSinSesion` encaja). */
export interface RpcLike {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string | null } | null }>;
}

/**
 * Avisa a cada atleta de `titulosPorAtleta` (sus insignias NUEVAS, ya con el
 * nombre visible). Devuelve el resumen sumado, o `null` si no se pudo ni leer
 * a quién enviar.
 */
export async function avisarDeInsignias(
  supabase: RpcLike,
  secreto: string,
  titulosPorAtleta: ReadonlyMap<string, readonly string[]>,
  config: VapidConfig,
): Promise<SendSummary | null> {
  const payloads = new Map<string, ChatPushPayload>();
  for (const [athleteId, titulos] of titulosPorAtleta) payloads.set(athleteId, buildInsigniaPushPayload(titulos));
  return avisarDelGrupoSinSesion(supabase, secreto, payloads, config, "aviso de insignias");
}

/**
 * EL EMISOR del cron del grupo: a cada atleta, SU aviso (`payloads`), a todas
 * sus suscripciones. Destinos con `grupo_push_destinos_cron` y caducadas fuera
 * con `grupo_push_soltar_cron` (las dos con el secreto). Un aviso con cuerpo
 * vacío no se manda. Nunca lanza: `null` si no se pudo ni leer a quién enviar.
 * Lo usan las insignias (aquí) y las metas del mes (`metas-push.ts`).
 */
export async function avisarDelGrupoSinSesion(
  supabase: RpcLike,
  secreto: string,
  payloads: ReadonlyMap<string, ChatPushPayload>,
  config: VapidConfig,
  que = "aviso del grupo",
): Promise<SendSummary | null> {
  try {
    const ids = [...payloads.keys()];
    if (ids.length === 0) return { sent: 0, dropped: 0, failed: 0 };
    const { data, error } = await supabase.rpc(RPC_GRUPO.pushDestinosCron, { p_secreto: secreto, p_athlete_ids: ids });
    if (error) {
      console.error("[push] grupo_push_destinos_cron", error.message);
      return null;
    }
    const porAtleta = new Map<string, PushTarget[]>();
    for (const t of ((data ?? []) as unknown[]).filter(isPushTarget)) {
      const lista = porAtleta.get(t.athlete_id) ?? [];
      lista.push(t);
      porAtleta.set(t.athlete_id, lista);
    }

    const drop = async (endpoint: string) => {
      const { error: e } = await supabase.rpc(RPC_GRUPO.pushSoltarCron, { p_secreto: secreto, p_endpoint: endpoint });
      if (e) throw new Error(e.message ?? "grupo_push_soltar_cron");
    };

    const total: SendSummary = { sent: 0, dropped: 0, failed: 0 };
    for (const [athleteId, targets] of porAtleta) {
      const payload = payloads.get(athleteId);
      if (!payload || payload.body === "") continue;
      const r = await enviarWebPush(targets, payload, config, drop, { ttl: CHAT_PUSH_TTL_SECONDS, urgency: "normal" });
      total.sent += r.sent;
      total.dropped += r.dropped;
      total.failed += r.failed;
    }
    return total;
  } catch (error) {
    console.error(`[push] ${que}`, error);
    return null;
  }
}
