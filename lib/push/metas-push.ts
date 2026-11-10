import "server-only";

/**
 * metas-push.ts — los avisos Web Push de las METAS DEL MES del grupo (spec
 * `docs/specs/grupo-social/metas-mensuales/DISENO.md` §2.7 y §2.9), título
 * «Tu grupo». Los decide el cron diario (06:00 UTC); como mucho UNO por
 * atleta y día (`AvisoDelDia`, `lib/grupo-social/avisos-metas.ts`):
 *   · `hitos`: el grupo llegó a la meta de un deporte o batió su récord (llega
 *     «al día siguiente»; la celebración en pantalla, en cambio, es en vivo);
 *   · `empujon`: últimos días del mes, meta por detrás pero alcanzable;
 *   · `cierre`: el día 1, cuántas metas se consiguieron y qué récords cayeron.
 *
 * Mismo emisor que las insignias (`avisarDelGrupoSinSesion`, sin sesión y con
 * el secreto del cron). Quién lo llama: `lib/grupo-social/cron-insignias.ts`
 * (a través de `app/api/cron/grupo/route.ts`). Nunca lanza.
 */

import type { AvisoDeMeta, AvisoDelDia } from "@/lib/grupo-social/avisos-metas";
import { NOMBRE_DE_META, nombreDelMes, type ClaveMeta } from "@/lib/grupo-social/metas-mes";
import type { VapidConfig } from "@/lib/push/config";
import { avisarDelGrupoSinSesion, type RpcLike } from "@/lib/push/insignia-push";
import { buildCierrePushPayload, buildEmpujonPushPayload, buildMetasPushPayload, type ChatPushPayload } from "@/lib/push/payload";
import type { SendSummary } from "@/lib/push/send-core";

export type { AvisoDeMeta, AvisoDelDia };

/** «bici», «natación», «el total»: como se dice la meta dentro de la frase. */
export function nombreEnFrase(meta: ClaveMeta): string {
  return meta === "total" ? "el total" : NOMBRE_DE_META[meta].toLowerCase();
}

/** El payload de UN aviso del día. PURA. */
export function payloadDelDia(aviso: AvisoDelDia): ChatPushPayload {
  const mes = nombreDelMes(aviso.mes);
  switch (aviso.tipo) {
    case "hitos":
      return buildMetasPushPayload(aviso.avisos.map((a) => ({ tipo: a.tipo, nombre: nombreEnFrase(a.meta) })), mes);
    case "empujon":
      return buildEmpujonPushPayload(aviso.metas.map(nombreEnFrase), mes);
    case "cierre":
      return buildCierrePushPayload({
        nombreDelMes: mes,
        conseguidas: aviso.conseguidas,
        total: aviso.total,
        records: aviso.records.map(nombreEnFrase),
      });
  }
}

/** El aviso de cada atleta (uno por atleta). PURA. */
export function payloadsDelDia(avisos: ReadonlyMap<string, AvisoDelDia>): Map<string, ChatPushPayload> {
  const out = new Map<string, ChatPushPayload>();
  for (const [athleteId, aviso] of avisos) {
    if (aviso.tipo === "hitos" && aviso.avisos.length === 0) continue;
    out.set(athleteId, payloadDelDia(aviso));
  }
  return out;
}

/** Los hitos de meta/récord de cada atleta → su aviso (compatibilidad con la fase 2). PURA. */
export function payloadsDeMetas(avisos: ReadonlyMap<string, readonly AvisoDeMeta[]>, mes: string): Map<string, ChatPushPayload> {
  return payloadsDelDia(new Map([...avisos].map(([a, l]) => [a, { tipo: "hitos" as const, mes, avisos: [...l] }])));
}

export async function avisarDeMetas(
  supabase: RpcLike,
  secreto: string,
  avisos: ReadonlyMap<string, AvisoDelDia>,
  config: VapidConfig,
): Promise<SendSummary | null> {
  return avisarDelGrupoSinSesion(supabase, secreto, payloadsDelDia(avisos), config, "aviso de metas");
}
