/**
 * (55) EL AVISO «YA ESTÁ LISTO» POR CORREO, cifrado de punta a punta entre las
 * dos apps: Nexo lo CIFRA al guardar la petición (el correo que escribió la
 * persona y su enlace personal) y la app del entrenador lo DESCIFRA solo para
 * mandarlo, y lo borra (`private.informes_avisos_listo`, migración 55). La base
 * nunca ve ni el correo ni la ficha en claro: sigue guardando del enlace solo
 * su huella (VALIDACION-DATOS §12.1 y §16).
 *
 * AES-256-GCM con una clave DERIVADA del secreto que ya comparten las dos apps
 * (`PREPARAR_CARRERA_DB_SECRET`; HMAC-SHA256 con la etiqueta
 * «preparar-carrera:aviso-listo», nunca el secreto tal cual): sin variables
 * nuevas. Formato: `v1.<base64url(iv 12 | etiqueta 16 | cifrado)>` (lo que
 * admite la columna: `[A-Za-z0-9._-]`).
 *
 * Puro (sin `server-only`) y espejo idéntico en entrenos-atleta
 * (`npm run espejo:check`). Lo llaman `lib/preparacion-carrera/motor/avisos-listo.ts`
 * (aquí, descifra y manda) y `lib/preparacion-carrera/pedir-publico.ts` y
 * `pagina-publica.ts` (Nexo: cifra al pedir; descifra para enseñarle a qué
 * correo va, enmascarado).
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

import { correoValido, normalizarCorreo } from "./modelo";

export interface AvisoListo {
  /** El correo que escribió, normalizado. */
  email: string;
  /** Su enlace personal, absoluto (`https://…/preparar/mis-datos/<ficha>`). */
  enlace: string;
}

const PREFIJO = "v1.";

function clave(secreto: string): Buffer {
  return createHmac("sha256", secreto).update("preparar-carrera:aviso-listo").digest();
}

/** Cifra el aviso. Lanza si el correo o el enlace no tienen forma (nunca se guarda basura). */
export function cifrarAvisoListo(secreto: string, a: AvisoListo): string {
  const email = normalizarCorreo(a.email);
  if (!correoValido(email)) throw new Error("correo no válido");
  if (!/^https:\/\/[^\s]{1,200}\/preparar\/mis-datos\/[0-9a-f]{64}$/.test(a.enlace) && !/^http:\/\/localhost(:\d+)?\/preparar\/mis-datos\/[0-9a-f]{64}$/.test(a.enlace)) {
    throw new Error("enlace no válido");
  }
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave(secreto), iv);
  const cuerpo = Buffer.concat([c.update(JSON.stringify({ e: email, l: a.enlace }), "utf8"), c.final()]);
  return PREFIJO + Buffer.concat([iv, c.getAuthTag(), cuerpo]).toString("base64url");
}

/** Lo descifra; null si no es nuestro, está tocado o no tiene la forma. Nunca lanza. */
export function descifrarAvisoListo(secreto: string, cifrado: string | null | undefined): AvisoListo | null {
  if (!cifrado || !cifrado.startsWith(PREFIJO)) return null;
  try {
    const b = Buffer.from(cifrado.slice(PREFIJO.length), "base64url");
    if (b.length < 12 + 16 + 2) return null;
    const d = createDecipheriv("aes-256-gcm", clave(secreto), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const json = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as { e?: unknown; l?: unknown };
    if (typeof json.e !== "string" || typeof json.l !== "string" || !correoValido(json.e)) return null;
    return { email: json.e, enlace: json.l };
  } catch {
    return null;
  }
}

/** «a•••@gmail.com»: a qué correo va, sin enseñarlo entero en pantalla. */
export function enmascararCorreo(email: string): string {
  const [local = "", dominio = ""] = email.split("@");
  return `${local.slice(0, 1)}•••@${dominio}`;
}
