import "server-only";

/**
 * Una sola puerta HTTP hacia intervals.icu para todo lo que LEE (conexiones,
 * actividades). La escritura del calendario tiene la suya en
 * `lib/publish/icu-client.ts`, que es anterior y está probada en vivo.
 *
 * Dos reglas que se cumplen aquí y no en cada llamada:
 *
 *  1. **Nunca lanza.** `fetch` LANZA con un DNS caído o un timeout — no
 *     devuelve un response de error. Si eso sube sin envolver, tumba la pantalla
 *     del entrenador por un fallo de red ajeno. Todo sale como resultado.
 *  2. **El error se traduce a lo que el entrenador puede HACER.** Un 403 de su
 *     API significa casi siempre "ese atleta no te ha aceptado como entrenador
 *     en intervals.icu", que es accionable; enseñarlo como "error 403" no lo es.
 */

import { authHeaderFor, type IcuCredential } from "@/lib/intervals/auth";

export const ICU_BASE_URL = "https://intervals.icu";

export type IcuErrorReason =
  /** La credencial no vale (clave mal copiada, o token OAuth caducado/revocado). */
  | "unauthorized"
  /** Existe, pero no tenemos permiso: el atleta no nos ha dado acceso. */
  | "forbidden"
  /** Ese id no existe en intervals.icu. */
  | "not-found"
  | "rate-limited"
  | "http-error"
  | "network";

export type IcuFetchResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      reason: IcuErrorReason;
      /** Ya redactado para enseñárselo al entrenador. */
      message: string;
      status?: number;
      retryAfterSeconds?: number;
    };

/**
 * GET contra su API con la credencial dada. `T` es lo que se espera de vuelta;
 * el llamante lo valida (aquí no se adivina la forma de nada).
 */
export async function icuGet<T>(
  path: string,
  credential: IcuCredential,
  fetchImpl: typeof fetch = fetch,
): Promise<IcuFetchResult<T>> {
  let response: Response;
  try {
    response = await fetchImpl(`${ICU_BASE_URL}${path}`, {
      method: "GET",
      headers: {
        Authorization: authHeaderFor(credential),
        Accept: "application/json",
      },
      cache: "no-store",
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      reason: "network",
      message: `No se pudo contactar con intervals.icu. ${detail}`.trim(),
    };
  }

  if (response.status === 401) {
    return {
      ok: false,
      reason: "unauthorized",
      status: 401,
      message:
        credential.kind === "coach-key"
          ? "intervals.icu ha rechazado tu clave. Vuelve a copiarla de Ajustes → Developer Settings."
          : "El permiso del atleta en intervals.icu ha caducado o lo ha revocado. Tiene que volver a conectar (su OAuth no tiene renovación automática).",
    };
  }

  if (response.status === 403) {
    return {
      ok: false,
      reason: "forbidden",
      status: 403,
      message:
        // Nov-2026: intervals.icu exige además que el ATLETA permita a las apps
        // de su entrenador leer sus datos (Settings → Apps). Solo lo cambia él.
        "intervals.icu no te deja ver a este atleta. En su intervals.icu tiene que aceptarte como entrenador y, en Settings → Apps, poner «Who can access your data using apps» en «Your coaches». O conectar su cuenta desde aquí.",
    };
  }

  if (response.status === 404) {
    return {
      ok: false,
      reason: "not-found",
      status: 404,
      message: "Ese id de intervals.icu no existe. Que lo copie de su perfil (Ajustes).",
    };
  }

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("Retry-After"));
    return {
      ok: false,
      reason: "rate-limited",
      status: 429,
      message: "intervals.icu ha limitado las peticiones.",
      retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : undefined,
    };
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    return {
      ok: false,
      reason: "http-error",
      status: response.status,
      message: `intervals.icu respondió ${response.status}. ${body.slice(0, 300)}`.trim(),
    };
  }

  try {
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return {
      ok: false,
      reason: "http-error",
      status: response.status,
      message: "intervals.icu respondió algo que no es JSON.",
    };
  }
}
