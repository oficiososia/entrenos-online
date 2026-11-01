import "server-only";

/**
 * chat-push.ts — el EMISOR de avisos Web Push cuando el ENTRENADOR escribe.
 *
 * Qué hace: tras guardar un mensaje del entrenador, busca los dispositivos
 * suscritos del atleta (o de los N atletas de una difusión), compone el aviso
 * `{ title, body, url, tag }` (`payload.ts`) y lo manda con `web-push` y las
 * claves VAPID del entorno. Solo avisa al atleta: el entrenador ya ve la bandeja.
 *
 * Quién lo llama: las tres puertas por las que escribe el entrenador —
 * `postToChannel` y `sendBroadcast` (`app/(app)/mensajes/actions.ts`) y
 * `postMessageAsCoach` (`app/(app)/periodization/messages-actions.ts`, el hilo
 * de una sesión) — a través de `scheduleChatPush`.
 *
 * REGLAS QUE NO SE ROMPEN:
 *  - El aviso NUNCA hace fallar el mensaje. `scheduleChatPush` no lanza y todo lo
 *    que hay dentro captura sus errores: el mensaje ya está guardado cuando esto
 *    corre, y se ejecuta con `after()` para no retrasar la respuesta al entrenador.
 *  - Sin claves VAPID no envía y no rompe nada (se avisa UNA vez en el log).
 *  - SIN clave de servicio (regla del repo, `lib/supabase/server.ts`): corre con
 *    la sesión del entrenador. Las suscripciones, que la RLS solo deja ver al
 *    atleta, se leen y se limpian con las funciones SECURITY DEFINER
 *    `coach_push_targets` y `coach_drop_push_subscription`, que validan en SQL
 *    que el atleta es de quien llama (migración 20261101120000).
 */

import { after } from "next/server";

import type { AttachmentKind } from "@/lib/messages/attachments";
import { readVapidConfig, type VapidConfig } from "@/lib/push/config";
import {
  buildChatPushPayload,
  CHAT_PUSH_TTL_SECONDS,
  type ChatPushPayload,
} from "@/lib/push/payload";
import { sendToTargets, type PushTarget } from "@/lib/push/send-core";

/** Lo mínimo que se le pide al cliente de Supabase (el de sesión del entrenador). */
export interface PushSupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{
    data: unknown;
    error: { message?: string | null } | null;
  }>;
}

export interface ChatPushInput {
  /** A quién se avisa: el atleta del canal, o los N de una difusión. */
  athleteIds: readonly string[];
  /** El entrenador que escribe (para leer su nombre del perfil). */
  coachUserId: string;
  /** El texto del mensaje ('' si es solo adjunto). */
  body: string;
  attachmentKind: AttachmentKind | null;
}

let warnedUnconfigured = false;

/** Avisa UNA vez por proceso de que no hay claves: un log por mensaje sería ruido. */
function warnOnceUnconfigured(): void {
  if (warnedUnconfigured) return;
  warnedUnconfigured = true;
  console.warn(
    "[push] Sin claves VAPID (NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT): los mensajes no enviarán aviso al móvil del atleta.",
  );
}

/** El nombre del entrenador para el título; `null` si no se puede leer. */
async function readCoachName(
  supabase: PushSupabaseLike,
  coachUserId: string,
): Promise<string | null> {
  try {
    const { data } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", coachUserId)
      .maybeSingle();
    const name = (data as { display_name?: string | null } | null)?.display_name;
    return name?.trim() || null;
  } catch {
    return null;
  }
}

function isPushTarget(row: unknown): row is PushTarget {
  const r = row as Partial<PushTarget> | null;
  return (
    !!r &&
    typeof r.athlete_id === "string" &&
    typeof r.endpoint === "string" &&
    typeof r.p256dh === "string" &&
    typeof r.auth === "string"
  );
}

/** Manda el aviso. No lanza: cualquier fallo se registra y se descarta. */
export async function notifyAthletesOfCoachMessage(
  supabase: PushSupabaseLike,
  input: ChatPushInput,
  config: VapidConfig | null = readVapidConfig(),
): Promise<void> {
  try {
    if (!config) {
      warnOnceUnconfigured();
      return;
    }
    if (input.athleteIds.length === 0) return;

    const { data, error } = await supabase.rpc("coach_push_targets", {
      p_athlete_ids: [...input.athleteIds],
    });
    if (error) {
      // Función no desplegada (migración sin aplicar) u otro fallo de lectura:
      // sin destinatarios no hay nada que enviar.
      console.error("[push] coach_push_targets", error.message);
      return;
    }
    const targets = ((data ?? []) as unknown[]).filter(isPushTarget);
    if (targets.length === 0) return;

    const payload: ChatPushPayload = buildChatPushPayload({
      coachName: await readCoachName(supabase, input.coachUserId),
      body: input.body,
      attachmentKind: input.attachmentKind,
    });

    // `web-push` se carga aquí y no arriba: sin claves ni siquiera se importa.
    const mod = await import("web-push");
    const webpush = (mod as unknown as { default?: typeof mod }).default ?? mod;
    webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);

    await sendToTargets(targets, payload, {
      send: (target, p) =>
        webpush.sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          JSON.stringify(p),
          { TTL: CHAT_PUSH_TTL_SECONDS, urgency: "high", timeout: 10_000 },
        ),
      drop: async (endpoint) => {
        const { error: dropError } = await supabase.rpc("coach_drop_push_subscription", {
          p_endpoint: endpoint,
        });
        if (dropError) throw new Error(dropError.message ?? "coach_drop_push_subscription");
      },
    });
  } catch (error) {
    console.error("[push] aviso de mensaje", error);
  }
}

/**
 * Programa el aviso para DESPUÉS de responder al entrenador (`after()` de
 * `next/server`). Si se llama fuera de una petición (tests, scripts) `after`
 * lanza: entonces se lanza el aviso sin esperar. En ningún caso lanza hacia el
 * llamador.
 */
export function scheduleChatPush(
  supabase: PushSupabaseLike,
  input: ChatPushInput,
): void {
  // Sin claves no se programa nada: ni `after`, ni consultas.
  if (!readVapidConfig()) {
    warnOnceUnconfigured();
    return;
  }
  const job = () => notifyAthletesOfCoachMessage(supabase, input);
  try {
    after(job);
  } catch {
    void job();
  }
}
