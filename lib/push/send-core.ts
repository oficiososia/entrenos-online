/**
 * send-core.ts — el reparto de un aviso a los dispositivos de un atleta y qué
 * hacer con cada respuesta (sin `web-push` ni Supabase: se inyectan).
 *
 * Reglas, en una línea cada una:
 *  - un dispositivo que falla NUNCA tumba a los demás ni lanza hacia fuera;
 *  - 404 / 410 = el dispositivo ya no existe → se borra su suscripción;
 *  - cualquier otro error → se registra y se sigue (la suscripción se conserva:
 *    un 429 o un 5xx del servicio de push no significa que el móvil se haya ido).
 *
 * Quién lo llama: `lib/push/emisor.ts` (el envío común de los avisos del chat,
 * del tablón del grupo y de las insignias).
 */

import type { ChatPushPayload } from "@/lib/push/payload";

/** Una suscripción, tal y como la devuelve `coach_push_targets`. */
export interface PushTarget {
  athlete_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SendCoreDeps {
  /** Manda UN aviso a UN dispositivo; rechaza con un error que lleva `statusCode`. */
  send: (target: PushTarget, payload: ChatPushPayload) => Promise<unknown>;
  /** Borra la suscripción de un endpoint caducado. */
  drop: (endpoint: string) => Promise<unknown>;
  log?: (message: string, error?: unknown) => void;
}

export interface SendSummary {
  sent: number;
  /** Suscripciones caducadas que se borraron (404 / 410). */
  dropped: number;
  /** Fallos que no son de caducidad. */
  failed: number;
}

/** ¿El servicio de push dice que esa suscripción ya no existe? */
export function isGoneStatus(error: unknown): boolean {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return status === 404 || status === 410;
}

export async function sendToTargets(
  targets: readonly PushTarget[],
  payload: ChatPushPayload,
  deps: SendCoreDeps,
): Promise<SendSummary> {
  const log = deps.log ?? ((m: string, e?: unknown) => console.error(m, e));
  const summary: SendSummary = { sent: 0, dropped: 0, failed: 0 };

  await Promise.all(
    targets.map(async (target) => {
      try {
        await deps.send(target, payload);
        summary.sent += 1;
      } catch (error) {
        if (isGoneStatus(error)) {
          try {
            await deps.drop(target.endpoint);
            summary.dropped += 1;
          } catch (dropError) {
            summary.failed += 1;
            log("[push] no se pudo borrar una suscripción caducada", dropError);
          }
          return;
        }
        summary.failed += 1;
        log("[push] fallo al enviar el aviso", error);
      }
    }),
  );

  return summary;
}
