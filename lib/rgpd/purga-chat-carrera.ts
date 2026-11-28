/**
 * El plazo del chat «PREGÚNTALE A TU CARRERA» (Nexo) en la pasada diaria del
 * cron RGPD (`app/api/cron/rgpd/route.ts`, justo después de «Preparar
 * carrera»).
 *
 * Llama a `chat_carrera_purgar(secreto, antes_de)` (migración 20261128130000,
 * la que pega el dueño) con el corte de `limiteDelChatDeLaCarrera`
 * (`plazos.ts`: 30 días, decisión P1): borra las preguntas y respuestas
 * escritas antes. Las de un informe ya borrado se fueron con él (cascada).
 *
 * Sin la migración aplicada la función no existe: se registra «sin activar» y
 * la pasada RGPD sigue siendo buena.
 */
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";
import { limiteDelChatDeLaCarrera } from "@/lib/rgpd/plazos";

/** La RPC (secreto `rgpd_purga`). El resto de las del chat las llama Nexo. */
export const RPC_PURGAR_CHAT_CARRERA = "chat_carrera_purgar";

export interface ClienteDeLaPurgaDelChatDeLaCarrera {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export type ResultadoDeLaPurgaDelChatDeLaCarrera = { ok: true; mensajes: number } | { ok: false; sinActivar: boolean };

export async function pasadaDelChatDeLaCarrera({
  cliente,
  secreto,
  ahora,
}: {
  cliente: ClienteDeLaPurgaDelChatDeLaCarrera;
  secreto: string;
  ahora: Date;
}): Promise<ResultadoDeLaPurgaDelChatDeLaCarrera> {
  const { data, error } = await cliente.rpc(RPC_PURGAR_CHAT_CARRERA, {
    p_secret: secreto,
    p_antes_de: limiteDelChatDeLaCarrera(ahora).toISOString(),
  });
  if (error || !data || typeof data !== "object") {
    if (!esSinActivar(error)) console.error("[rgpd.purga.chat-carrera]", error?.code, error?.message);
    return { ok: false, sinActivar: esSinActivar(error) };
  }
  return { ok: true, mensajes: Number((data as Record<string, unknown>).mensajes) || 0 };
}
