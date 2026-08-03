/**
 * Configuración y AUTENTICACIÓN del servidor MCP de dominio.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * POSTURA DE SEGURIDAD (léela entera antes de tocar nada de este directorio)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 1. **LECTURA + PROPUESTA. Nunca escritura del calendario.** Ninguna tool
 *    escribe en `workout_assignments`, `periodizations`, `mesocycles`,
 *    `microcycles` ni `workouts`. La única escritura de todo el servidor es
 *    un INSERT en `ai_workout_proposals` con `status='pending'` — la misma
 *    cola "Por validar" que ya usa el copiloto interno. Materializar es
 *    decisión del coach, que pulsa Aceptar en la app y dispara la RPC
 *    atómica `accept_proposal_atomic`. Es la doctrina propone-no-pisa del
 *    proyecto, aplicada al pie de la letra: un modelo externo puede LEER
 *    todo y PROPONER, jamás pisar el plan.
 *
 * 2. **La ruta no se monta sin sus variables.** Si falta cualquiera de las
 *    cuatro (`MCP_API_TOKEN`, `MCP_COACH_USER_ID`, `MCP_SUPABASE_KEY`,
 *    `NEXT_PUBLIC_SUPABASE_URL`), `app/api/mcp/route.ts` responde **503** y
 *    no construye ni servidor ni cliente de Supabase. En un despliegue que
 *    no las configure, el endpoint sencillamente no existe como superficie
 *    de ataque. Es opt-in por construcción, no por convención.
 *
 * 3. **Auth V1: un solo coach, un solo token.** La app es de un entrenador
 *    (`AGENTS.md`, `docs/specs/autoria-directa-entrenador/`), así que el V1
 *    no monta OAuth: `Authorization: Bearer <MCP_API_TOKEN>` comparado en
 *    tiempo CONSTANTE (`timingSafeEqualString`, para no filtrar el token
 *    carácter a carácter con un ataque de temporización) y la identidad del
 *    coach viene de `MCP_COACH_USER_ID`, no del cliente. Un cliente MCP no
 *    puede decir "soy otro coach": el user_id no viaja en la petición.
 *
 * 4. **Por qué una clave propia (`MCP_SUPABASE_KEY`) y no el cliente de
 *    sesión.** `lib/supabase/server.ts` construye el cliente con la sesión
 *    del navegador en cookies; un servidor MCP no tiene navegador ni cookie,
 *    así que ese camino no existe aquí. La clave que se ponga en
 *    `MCP_SUPABASE_KEY` es de servicio (salta RLS), y eso obliga a
 *    compensarlo en código:
 *      · TODA query lleva el filtro de propiedad explícito del coach — el
 *        mismo `athletes.coach_id = <coach>` / `ai_workout_proposals.user_id
 *        = <coach>` que aplican las server actions de la app. Los filtros
 *        están copiados a mano, no heredados: `lib/mcp/*.test.ts` verifica
 *        que siguen ahí.
 *      · Nada de tokens ni secretos sale por las tools: `strava_connections`
 *        y `strava_get_tokens` NO se exponen (ver `docs/bd/DATABASE_SCHEMA.md`
 *        §9), y `describe_domain` es un extracto estático, no un volcado.
 *    OJO — decisión que merece revisión del dueño del repo:
 *    `lib/supabase/no-service-role-in-runtime.test.ts` prohíbe
 *    `SUPABASE_SERVICE_ROLE_KEY` en `app/` y `lib/` porque esa variable NO
 *    existe en Vercel y su uso reventaba en producción en silencio. Este
 *    módulo NO la usa ni la reintroduce: declara su PROPIA variable, opt-in,
 *    con guarda de 503 si falta y con la propiedad enforcada en código. Aun
 *    así el efecto es el mismo (saltarse la RLS en runtime), así que:
 *    **si el MCP se despliega en Vercel, hay que decidirlo conscientemente**
 *    — o dejarlo solo para uso local/red privada, que es el caso de V1.
 *
 * 5. **Sin estado.** El transporte es stateless (una instancia de servidor
 *    por petición, ver `app/api/mcp/route.ts`): no hay sesión MCP viva que
 *    secuestrar entre peticiones.
 */

/** Nombres de las variables de entorno. Exportados para poder testear y documentar sin repetirlos. */
export const MCP_ENV_KEYS = {
  /** Bearer que debe enviar el cliente MCP. Sin ella la ruta responde 503. */
  token: "MCP_API_TOKEN",
  /** `profiles.id` del coach en cuyo nombre opera el MCP. */
  coach: "MCP_COACH_USER_ID",
  /** Clave de Supabase server-side que usa el MCP (ver punto 4 de la cabecera). */
  supabaseKey: "MCP_SUPABASE_KEY",
  /** URL del proyecto Supabase (ya existente en la app). */
  supabaseUrl: "NEXT_PUBLIC_SUPABASE_URL",
} as const;

export interface McpConfig {
  supabaseUrl: string;
  supabaseKey: string;
  apiToken: string;
  coachUserId: string;
}

export type McpConfigResult =
  | { ok: true; config: McpConfig }
  | { ok: false; missing: string[] };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** Longitud mínima del token. Un bearer corto es adivinable a fuerza bruta. */
export const MIN_TOKEN_LENGTH = 24;

/**
 * Lee y valida la configuración del entorno.
 *
 * Devuelve la LISTA de lo que falta (no un booleano) para que el 503 pueda
 * decir exactamente qué configurar sin filtrar ningún valor. Un token
 * demasiado corto o un `MCP_COACH_USER_ID` que no es un uuid cuentan como
 * "falta": mejor 503 explícito que un servidor a medio configurar sirviendo
 * datos.
 */
export function readMcpConfig(
  env: Record<string, string | undefined> = process.env,
): McpConfigResult {
  const missing: string[] = [];

  const supabaseUrl = env[MCP_ENV_KEYS.supabaseUrl]?.trim() ?? "";
  const supabaseKey = env[MCP_ENV_KEYS.supabaseKey]?.trim() ?? "";
  const apiToken = env[MCP_ENV_KEYS.token]?.trim() ?? "";
  const coachUserId = env[MCP_ENV_KEYS.coach]?.trim() ?? "";

  if (!supabaseUrl) missing.push(MCP_ENV_KEYS.supabaseUrl);
  if (!supabaseKey) missing.push(MCP_ENV_KEYS.supabaseKey);
  if (apiToken.length < MIN_TOKEN_LENGTH) missing.push(MCP_ENV_KEYS.token);
  if (!UUID_RE.test(coachUserId)) missing.push(MCP_ENV_KEYS.coach);

  if (missing.length > 0) return { ok: false, missing };
  return { ok: true, config: { supabaseUrl, supabaseKey, apiToken, coachUserId } };
}

/* -------------------------------------------------------------------------- */
/* Autenticación de la petición                                               */
/* -------------------------------------------------------------------------- */

/**
 * Comparación de strings en tiempo constante.
 *
 * Implementada a mano (XOR sobre los code units) en vez de con
 * `crypto.timingSafeEqual` a propósito: esa función LANZA si los buffers
 * tienen longitudes distintas, y ese throw es en sí mismo un canal lateral
 * que revela la longitud del token. Aquí se recorre siempre el más largo de
 * los dos y la diferencia de longitud se acumula en el mismo acumulador.
 */
export function timingSafeEqualString(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/** Extrae el token de una cabecera `Authorization: Bearer <token>`. `null` si no la hay. */
export function parseBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/iu.exec(header.trim());
  return match ? match[1]!.trim() : null;
}

/**
 * ¿Está autorizada esta petición? Un token vacío o ausente SIEMPRE falla, sin
 * pasar por la comparación (no hay nada que comparar y evita el caso
 * degenerado de un `expected` vacío autorizando a todo el mundo).
 */
export function isAuthorized(
  authorizationHeader: string | null | undefined,
  expectedToken: string,
): boolean {
  const provided = parseBearer(authorizationHeader);
  if (!provided || !expectedToken) return false;
  return timingSafeEqualString(provided, expectedToken);
}
