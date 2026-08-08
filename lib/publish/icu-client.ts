import "server-only";

/**
 * Cliente HTTP de intervals.icu — publicar una semana en el calendario.
 *
 * Autenticación: HTTP Basic con usuario literal `API_KEY` y contraseña = la
 * clave del entrenador (`/settings` → Developer Settings). Es su esquema, no
 * una convención nuestra: el propio OpenAPI lo declara así.
 *
 * La clave vive en el ENTORNO (`INTERVALS_ICU_API_KEY`), nunca en la BD ni en
 * el cliente. La app es de un solo entrenador, así que una variable de entorno
 * es el sitio correcto: el día que haya varios, esto pasa a una columna suya y
 * cambia solo `resolveApiKey`.
 *
 * Con la clave del ENTRENADOR se puede escribir en el calendario de cualquier
 * atleta que le haya aceptado como coach en intervals.icu — de ahí que el
 * `athleteId` sea un parámetro y no siempre `0`.
 */

import { bulkEventsPath, type IcuEvent } from "@/lib/publish/icu-payload";

const ICU_BASE_URL = "https://intervals.icu";

/** Resultado de publicar una semana. */
export type IcuPublishResult =
  | { ok: true; published: number }
  | { ok: false; reason: "no-api-key" | "rate-limited" | "http-error"; message: string; retryAfterSeconds?: number };

/** Lee la clave del entorno. `null` si no está configurada. */
function resolveApiKey(explicit?: string): string | null {
  const key = explicit ?? process.env.INTERVALS_ICU_API_KEY;
  return key && key.trim() ? key.trim() : null;
}

/** Cabecera `Authorization` de HTTP Basic para su esquema `API_KEY:<clave>`. */
export function basicAuthHeader(apiKey: string): string {
  return `Basic ${btoa(`API_KEY:${apiKey}`)}`;
}

/**
 * Publica (o actualiza) los eventos de una semana en el calendario del atleta.
 *
 * Idempotente: el `external_id` de cada evento + `upsert=true` hacen que
 * republicar una semana corregida actualice en vez de duplicar. Se puede
 * llamar tantas veces como haga falta.
 *
 * No lanza excepciones por respuestas de error: devuelve un resultado que la
 * UI pueda enseñarle al entrenador. Un fallo publicando NO debe tumbar la
 * pantalla del plan.
 */
export async function publishWeekToIcu(input: {
  athleteId: string | number;
  events: ReadonlyArray<IcuEvent>;
  apiKey?: string;
  /** Inyectable para tests; por defecto el `fetch` global. */
  fetchImpl?: typeof fetch;
}): Promise<IcuPublishResult> {
  const { athleteId, events, fetchImpl = fetch } = input;

  // Nada que publicar: no gastamos una petición ni damos un falso positivo.
  if (events.length === 0) return { ok: true, published: 0 };

  const apiKey = resolveApiKey(input.apiKey);
  if (!apiKey) {
    return {
      ok: false,
      reason: "no-api-key",
      message:
        "Falta INTERVALS_ICU_API_KEY. Se genera en intervals.icu → Settings → Developer Settings.",
    };
  }

  // La llamada de RED va DENTRO del try/catch: un timeout, un DNS caído o una
  // conexión rechazada hacen que `fetch` LANCE (no devuelve un response de
  // error). Sin este envoltorio, ese throw se propagaba como un error genérico
  // de Server Action y tumbaba la pantalla del plan — justo lo que el docstring
  // ("no lanza") promete evitar. Lo mapeamos al MISMO tipo de resultado de error
  // que el resto de la función.
  let response: Response;
  try {
    response = await fetchImpl(`${ICU_BASE_URL}${bulkEventsPath(athleteId)}`, {
      method: "POST",
      headers: {
        Authorization: basicAuthHeader(apiKey),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(events),
      cache: "no-store",
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      reason: "http-error",
      message: `No se pudo contactar con intervals.icu (red). ${detail}`.trim(),
    };
  }

  if (response.status === 429) {
    // Su API manda `Retry-After` en segundos. Lo devolvemos para que la UI
    // pueda decir CUÁNDO reintentar en vez de un "inténtalo más tarde".
    const retryAfter = Number(response.headers.get("Retry-After"));
    return {
      ok: false,
      reason: "rate-limited",
      message: "intervals.icu ha limitado las peticiones.",
      retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : undefined,
    };
  }

  if (!response.ok) {
    // El cuerpo de error no tiene forma documentada, así que lo pasamos tal
    // cual (recortado): es lo único que ayuda a diagnosticar en producción.
    const body = await response.text().catch(() => "");
    return {
      ok: false,
      reason: "http-error",
      message: `intervals.icu respondió ${response.status}. ${body.slice(0, 300)}`.trim(),
    };
  }

  return { ok: true, published: events.length };
}
