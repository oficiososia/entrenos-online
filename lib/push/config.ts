/**
 * config.ts — las claves VAPID del emisor Web Push, leídas del entorno (puro).
 *
 * Tres variables: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y
 * `VAPID_SUBJECT` (un `mailto:` o una URL https de contacto). Sin ellas el
 * emisor NO envía y NO rompe nada: el chat funciona igual, solo que sin avisos.
 *
 * Quién lo llama: `lib/push/chat-push.ts`. Se genera el par con
 * `npx web-push generate-vapid-keys`; la pública es la misma que usa la app del
 * atleta para suscribirse, así que han de ser EL MISMO par en las dos Vercel.
 */

export interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

type EnvLike = Record<string, string | undefined>;

/** La configuración VAPID, o `null` si falta alguna pieza o el contacto no es válido. */
export function readVapidConfig(env: EnvLike = process.env): VapidConfig | null {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  // El estándar (RFC 8292) pide un mailto: o una URL https: de contacto, y
  // `web-push` lanza si no lo es: mejor decir «sin configurar» que reventar.
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { subject, publicKey, privateKey };
}
