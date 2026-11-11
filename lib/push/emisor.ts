import "server-only";

/**
 * emisor.ts — EL envío Web Push de verdad: carga `web-push`, le pone las claves
 * VAPID y reparte UN aviso a una lista de dispositivos con las reglas de
 * `send-core.ts` (un fallo no tumba a los demás; 404/410 → se borra la
 * suscripción con el `drop` que se le pase, que es la RPC de cada caso).
 *
 * UN sitio para esto: lo usan los avisos del entrenador —
 * `chat-push.ts` (mensaje), `grupo-chat-push.ts` (chat del grupo),
 * `comentario-push.ts` (comentario en el feed) e `insignia-push.ts`
 * (insignia ganada, desde el cron)—. Cada uno decide a
 * quién (su RPC de destinos) y qué (`payload.ts`); esto solo entrega.
 */

import type { VapidConfig } from "@/lib/push/config";
import type { ChatPushPayload } from "@/lib/push/payload";
import { sendToTargets, type PushTarget, type SendSummary } from "@/lib/push/send-core";

export interface OpcionesDeEnvio {
  /** Segundos que el servicio de push guarda el aviso si el móvil está apagado. */
  ttl: number;
  /** «high» despierta al dispositivo (un mensaje); «normal» para lo que puede esperar. */
  urgency: "high" | "normal";
}

/**
 * Manda `payload` a cada `target`. `web-push` se importa aquí dentro y no
 * arriba: sin claves nadie llega hasta aquí y ni siquiera se carga.
 */
export async function enviarWebPush(
  targets: readonly PushTarget[],
  payload: ChatPushPayload,
  config: VapidConfig,
  drop: (endpoint: string) => Promise<unknown>,
  opciones: OpcionesDeEnvio,
): Promise<SendSummary> {
  if (targets.length === 0) return { sent: 0, dropped: 0, failed: 0 };
  const mod = await import("web-push");
  const webpush = (mod as unknown as { default?: typeof mod }).default ?? mod;
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);

  return sendToTargets(targets, payload, {
    send: (target, p) =>
      webpush.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(p),
        { TTL: opciones.ttl, urgency: opciones.urgency, timeout: 10_000 },
      ),
    drop,
  });
}

/** ¿Es una fila de suscripción válida (lo que devuelven las RPC de destinos)? */
export function isPushTarget(row: unknown): row is PushTarget {
  const r = row as Partial<PushTarget> | null;
  return (
    !!r &&
    typeof r.athlete_id === "string" &&
    typeof r.endpoint === "string" &&
    typeof r.p256dh === "string" &&
    typeof r.auth === "string"
  );
}
