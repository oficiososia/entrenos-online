import "server-only";

/**
 * metas-push.ts — el aviso Web Push de las METAS DEL MES del grupo (spec
 * `docs/specs/grupo-social/metas-mensuales/DISENO.md` §2.7 y §2.9): el grupo
 * llegó a la meta de un deporte o batió su récord. Lo detecta el cron diario
 * (06:00 UTC), así que llega «al día siguiente»; la celebración en pantalla, en
 * cambio, es en vivo (Nexo). UN aviso por atleta y día, aunque haya varias.
 *
 * Mismo emisor que las insignias (`avisarDelGrupoSinSesion`, sin sesión y con
 * el secreto del cron). Quién lo llama: `lib/grupo-social/cron-insignias.ts`.
 * Nunca lanza.
 */

import { NOMBRE_DE_META, nombreDelMes, type ClaveMeta } from "@/lib/grupo-social/metas-mes";
import type { VapidConfig } from "@/lib/push/config";
import { avisarDelGrupoSinSesion, type RpcLike } from "@/lib/push/insignia-push";
import { buildMetasPushPayload, type ChatPushPayload } from "@/lib/push/payload";
import type { SendSummary } from "@/lib/push/send-core";

export interface AvisoDeMeta {
  tipo: "meta" | "record";
  meta: ClaveMeta;
}

/** «bici», «natación», «el total»: como se dice la meta dentro de la frase. */
export function nombreEnFrase(meta: ClaveMeta): string {
  return meta === "total" ? "el total" : NOMBRE_DE_META[meta].toLowerCase();
}

/** El aviso de cada atleta. PURA. */
export function payloadsDeMetas(avisos: ReadonlyMap<string, readonly AvisoDeMeta[]>, mes: string): Map<string, ChatPushPayload> {
  const out = new Map<string, ChatPushPayload>();
  for (const [athleteId, lista] of avisos) {
    if (lista.length === 0) continue;
    out.set(athleteId, buildMetasPushPayload(lista.map((a) => ({ tipo: a.tipo, nombre: nombreEnFrase(a.meta) })), nombreDelMes(mes)));
  }
  return out;
}

export async function avisarDeMetas(
  supabase: RpcLike,
  secreto: string,
  avisos: ReadonlyMap<string, readonly AvisoDeMeta[]>,
  /** «YYYY-MM» del mes de las metas. */
  mes: string,
  config: VapidConfig,
): Promise<SendSummary | null> {
  return avisarDelGrupoSinSesion(supabase, secreto, payloadsDeMetas(avisos, mes), config, "aviso de metas");
}
