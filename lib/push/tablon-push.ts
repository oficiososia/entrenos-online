import "server-only";

/**
 * tablon-push.ts — el aviso Web Push a TODOS los miembros de un grupo cuando
 * su entrenador publica en el tablón (spec `docs/specs/grupo-social/PLAN.md`
 * §Avisos push: «Tablón nuevo · todos los miembros · app del entrenador»).
 *
 * Destinos: `grupo_push_destinos_grupo(p_group_id)` (SECURITY DEFINER: de un
 * grupo ajeno, cero filas; miembros activos). Caducadas (404/410):
 * `grupo_push_soltar`. Payload: título = nombre del grupo, cuerpo = el texto
 * truncado o «📷 Foto», url `/grupo`, tag `grupo-tablon` (`payload.ts`).
 *
 * Las MISMAS reglas que `chat-push.ts`: corre con la sesión del entrenador
 * (sin clave de servicio), con `after()` para no retrasar la respuesta, nunca
 * lanza hacia quien publicó y sin claves VAPID no hace nada.
 *
 * Quién lo llama: `publicarEnTablonAction`
 * (`app/(app)/athletes/grupos/comunidad-actions.ts`), por `programarAvisoDelTablon`.
 */

import { after } from "next/server";

import { RPC_GRUPO } from "@/lib/grupo-social/contrato";
import { readVapidConfig, type VapidConfig } from "@/lib/push/config";
import { enviarWebPush, isPushTarget } from "@/lib/push/emisor";
import { buildTablonPushPayload, CHAT_PUSH_TTL_SECONDS } from "@/lib/push/payload";
import type { SendSummary } from "@/lib/push/send-core";
import type { PushSupabaseLike } from "@/lib/push/chat-push";

export interface AvisoDelTablon {
  groupId: string;
  /** El texto publicado ('' si es solo foto). */
  cuerpo: string;
  conFoto: boolean;
}

/** El nombre del grupo para el título; `null` si no se puede leer. */
async function leerNombreDelGrupo(supabase: PushSupabaseLike, groupId: string): Promise<string | null> {
  try {
    const { data } = await supabase.from("athlete_groups").select("name").eq("id", groupId).maybeSingle();
    return (data as { name?: string | null } | null)?.name?.trim() || null;
  } catch {
    return null;
  }
}

/** Manda el aviso. No lanza: cualquier fallo se registra y se descarta. Devuelve el resumen (o `null` si no envió). */
export async function avisarDelTablon(
  supabase: PushSupabaseLike,
  aviso: AvisoDelTablon,
  config: VapidConfig | null = readVapidConfig(),
): Promise<SendSummary | null> {
  try {
    if (!config) return null;
    const { data, error } = await supabase.rpc(RPC_GRUPO.pushDestinosGrupo, { p_group_id: aviso.groupId });
    if (error) {
      console.error("[push] grupo_push_destinos_grupo", error.message);
      return null;
    }
    const targets = ((data ?? []) as unknown[]).filter(isPushTarget);
    if (targets.length === 0) return null;

    const payload = buildTablonPushPayload({
      grupoNombre: await leerNombreDelGrupo(supabase, aviso.groupId),
      cuerpo: aviso.cuerpo,
      conFoto: aviso.conFoto,
    });
    if (payload.body === "") return null;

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
    console.error("[push] aviso del tablón", error);
    return null;
  }
}

/**
 * Programa el aviso para DESPUÉS de responder al entrenador. Fuera de una
 * petición (`after` lanza) se lanza sin esperar. Nunca lanza.
 */
export function programarAvisoDelTablon(supabase: PushSupabaseLike, aviso: AvisoDelTablon): void {
  if (!readVapidConfig()) return;
  const job = () => avisarDelTablon(supabase, aviso);
  try {
    after(job);
  } catch {
    void job();
  }
}
