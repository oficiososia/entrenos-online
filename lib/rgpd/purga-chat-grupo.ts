/**
 * La conservación del CHAT DEL GRUPO en la pasada diaria del cron RGPD
 * (`app/api/cron/rgpd/route.ts`, después de `pasadaDeLaPurga`).
 *
 *   1. `grupo_chat_purgar(secreto, cortes)` (migración 20261111100000) con las
 *      fechas de `limitesDelChatDelGrupo` (`plazos.ts`): mensajes de más de 12
 *      meses fuera, fotos de más de 90 días caducadas, avisos del sistema y el
 *      registro de avisos enviados de más de 90 días fuera. Devuelve la COLA de
 *      fotos por quitar (la llena un disparador desde cualquier camino: borrar,
 *      caducar, purgar, borrar un atleta o un grupo).
 *   2. Quita esas fotos de Storage con el MISMO cliente sin sesión: la policy
 *      `grupo_adjuntos_quitar_cola` le deja quitar SOLO lo que está en la cola.
 *      La fila de la cola se va sola en la pasada siguiente, cuando el objeto
 *      ya no existe. Un fallo aquí se registra y se reintenta mañana.
 *
 * Sin la migración aplicada la función no existe: se registra y la pasada
 * RGPD sigue siendo buena.
 */
import { BUCKET_CHAT, esChatSinActivar, RPC_CHAT } from "@/lib/grupo-chat/contrato";
import { limitesDelChatDelGrupo } from "@/lib/rgpd/plazos";

export interface ClienteDeLaPurgaDelChat {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
  storage: {
    from(bucket: string): {
      remove(paths: string[]): PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
  };
}

export type ResultadoDeLaPurgaDelChat =
  | { ok: true; mensajes: number; fotos: number; sistema: number; avisos: number; fotosQuitadas: number; fotosPendientes: number }
  | { ok: false; sinActivar: boolean };

const LOTE = 100;

export async function pasadaDelChatDelGrupo({
  cliente,
  secreto,
  ahora,
}: {
  cliente: ClienteDeLaPurgaDelChat;
  secreto: string;
  ahora: Date;
}): Promise<ResultadoDeLaPurgaDelChat> {
  const c = limitesDelChatDelGrupo(ahora);
  const { data, error } = await cliente.rpc(RPC_CHAT.purgar, {
    p_secreto: secreto,
    p_mensajes_antes: c.mensajesAntesDe.toISOString(),
    p_fotos_antes: c.fotosAntesDe.toISOString(),
    p_sistema_antes: c.sistemaAntesDe.toISOString(),
    p_avisos_antes: c.avisosEnviadosAntesDe.toISOString(),
  });
  if (error || !data || typeof data !== "object") {
    if (!esChatSinActivar(error)) console.error("[rgpd.purga.chat]", error?.code, error?.message);
    return { ok: false, sinActivar: esChatSinActivar(error) };
  }
  const d = data as Record<string, unknown>;
  const cola = Array.isArray(d.por_quitar) ? d.por_quitar.filter((p): p is string => typeof p === "string" && p !== "") : [];
  let quitadas = 0;
  for (let i = 0; i < cola.length; i += LOTE) {
    const lote = cola.slice(i, i + LOTE);
    const r = await cliente.storage.from(BUCKET_CHAT).remove(lote);
    if (r.error) {
      console.error("[rgpd.purga.chat] storage.remove", r.error.message);
      continue;
    }
    quitadas += Array.isArray(r.data) ? r.data.length : 0;
  }
  return {
    ok: true,
    mensajes: Number(d.mensajes) || 0,
    fotos: Number(d.fotos) || 0,
    sistema: Number(d.sistema) || 0,
    avisos: Number(d.avisos) || 0,
    fotosQuitadas: quitadas,
    fotosPendientes: cola.length - quitadas,
  };
}
