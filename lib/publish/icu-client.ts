import "server-only";

/**
 * Cliente HTTP de intervals.icu — publicar una semana en el calendario.
 *
 * Se publica con UNA de dos credenciales, y quien decide cuál es
 * `lib/intervals/credentials.ts`:
 *
 *  - **El token del atleta** (OAuth), si nos lo ha dado desde SU app. Es la vía
 *    nativa y la preferida.
 *  - **La clave del entrenador** (`INTERVALS_ICU_API_KEY`, del entorno), que es
 *    el respaldo y lo que funciona hoy. Escribe en el calendario de cualquier
 *    atleta que le haya aceptado como coach en intervals.icu — de ahí que el
 *    `athleteId` sea un parámetro y no siempre `0`.
 *
 * La forma de la cabecera vive en `lib/intervals/auth.ts` (Basic con el usuario
 * literal `API_KEY` para la clave del entrenador, Bearer para el token). Es su
 * esquema, no una convención nuestra: lo declara su propio OpenAPI.
 *
 * Ninguna credencial se guarda aquí: la clave está en el entorno y el token en
 * `intervals_icu_connections`, que no se lee sin pasar por sus RPCs.
 */

import { bulkEventsPath, type IcuEvent } from "@/lib/publish/icu-payload";
import { authHeaderFor, type IcuCredential } from "@/lib/intervals/auth";
import type { EventoDeIcu } from "@/lib/publish/estado-en-icu";


const ICU_BASE_URL = "https://intervals.icu";

/** Resultado de publicar una semana. */
export type IcuPublishResult =
  | {
      ok: true;
      published: number;
      /** Los eventos que su API devuelve (su `Event[]`), para decir el estado de cada sesión. */
      eventos?: EventoDeIcu[];
    }
  | {
      ok: false;
      reason: "no-api-key" | "rate-limited" | "http-error";
      message: string;
      retryAfterSeconds?: number;
      /** El código HTTP de su respuesta, si la hubo (401/403 dicen «sin permiso», no «caído»). */
      status?: number;
    };

/** Lee la clave del entorno. `null` si no está configurada. */
function resolveApiKey(explicit?: string): string | null {
  const key = explicit ?? process.env.INTERVALS_ICU_API_KEY;
  return key && key.trim() ? key.trim() : null;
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
  /**
   * Credencial explícita. Cuando el atleta ha conectado su cuenta por OAuth
   * viene su token; si no, se cae a la clave del entrenador del entorno. Se
   * añadió sin tocar `apiKey` a propósito: el camino viejo sigue funcionando
   * igual, y quien no pase nada sigue publicando con la clave de siempre.
   */
  credential?: IcuCredential;
  /** Inyectable para tests; por defecto el `fetch` global. */
  fetchImpl?: typeof fetch;
}): Promise<IcuPublishResult> {
  const { athleteId, events, fetchImpl = fetch } = input;

  // Nada que publicar: no gastamos una petición ni damos un falso positivo.
  if (events.length === 0) return { ok: true, published: 0 };

  let credential = input.credential ?? null;
  if (!credential) {
    const apiKey = resolveApiKey(input.apiKey);
    if (!apiKey) {
      return {
        ok: false,
        reason: "no-api-key",
        message:
          "Falta INTERVALS_ICU_API_KEY. Se genera en intervals.icu → Settings → Developer Settings.",
      };
    }
    credential = { kind: "coach-key", apiKey };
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
        Authorization: authHeaderFor(credential),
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
      status: 429,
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
      status: response.status,
    };
  }

  return { ok: true, published: events.length, eventos: eventosDelCuerpo(await response.text().catch(() => "")) };
}

/** Su respuesta (`Event[]`) → lo que comparamos; lo que no sea un array, nada. */
function eventosDelCuerpo(cuerpo: string): EventoDeIcu[] | undefined {
  try {
    const json: unknown = JSON.parse(cuerpo);
    return Array.isArray(json) ? (json as EventoDeIcu[]) : undefined;
  } catch {
    return undefined;
  }
}

/** Resultado de leer los entrenos de unas fechas de su calendario. */
export type IcuLecturaResult =
  | { ok: true; eventos: EventoDeIcu[] }
  | { ok: false; reason: "no-api-key" | "rate-limited" | "http-error"; message: string; status?: number };

/**
 * Los entrenos (categoría WORKOUT) del calendario del atleta entre dos fechas,
 * ambas incluidas: `GET /api/v1/athlete/{id}/events.json?oldest&newest&category`
 * (su OpenAPI). Solo LEE. No lanza: un fallo de red es un resultado.
 */
export async function leerEventosDeIcu(input: {
  athleteId: string | number;
  /** `YYYY-MM-DD`. */
  oldest: string;
  newest: string;
  credential?: IcuCredential;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<IcuLecturaResult> {
  const { athleteId, oldest, newest, fetchImpl = fetch } = input;
  let credential = input.credential ?? null;
  if (!credential) {
    const apiKey = resolveApiKey(input.apiKey);
    if (!apiKey) return { ok: false, reason: "no-api-key", message: "Falta INTERVALS_ICU_API_KEY." };
    credential = { kind: "coach-key", apiKey };
  }
  const query = new URLSearchParams({ oldest, newest, category: "WORKOUT" });
  let response: Response;
  try {
    response = await fetchImpl(`${ICU_BASE_URL}/api/v1/athlete/${athleteId}/events.json?${query}`, {
      method: "GET",
      headers: { Authorization: authHeaderFor(credential), Accept: "application/json" },
      cache: "no-store",
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: "http-error", message: `No se pudo contactar con intervals.icu (red). ${detail}`.trim() };
  }
  if (response.status === 429) {
    return { ok: false, reason: "rate-limited", message: "intervals.icu ha limitado las peticiones.", status: 429 };
  }
  const cuerpo = await response.text().catch(() => "");
  if (!response.ok) {
    return {
      ok: false,
      reason: "http-error",
      message: `intervals.icu respondió ${response.status}. ${cuerpo.slice(0, 300)}`.trim(),
      status: response.status,
    };
  }
  return { ok: true, eventos: eventosDelCuerpo(cuerpo) ?? [] };
}

/**
 * Quita UN evento de su calendario: `DELETE /api/v1/athlete/{id}/events/{eventId}`
 * (su OpenAPI). Solo para los nuestros que sobran (`sobrantesEnIcu`). No lanza:
 * `true` si se quitó o ya no estaba (404).
 */
export async function borrarEventoDeIcu(input: {
  athleteId: string | number;
  eventId: string | number;
  credential?: IcuCredential;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  const { athleteId, eventId, fetchImpl = fetch } = input;
  let credential = input.credential ?? null;
  if (!credential) {
    const apiKey = resolveApiKey(input.apiKey);
    if (!apiKey) return false;
    credential = { kind: "coach-key", apiKey };
  }
  try {
    const r = await fetchImpl(`${ICU_BASE_URL}/api/v1/athlete/${athleteId}/events/${encodeURIComponent(String(eventId))}`, {
      method: "DELETE",
      headers: { Authorization: authHeaderFor(credential), Accept: "application/json" },
      cache: "no-store",
    });
    return r.ok || r.status === 404;
  } catch {
    return false;
  }
}
