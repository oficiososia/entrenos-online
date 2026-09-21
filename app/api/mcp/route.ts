/**
 * Endpoint del SERVIDOR MCP DE DOMINIO de Entrenos Online.
 *
 * F1 del plan `docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md`
 * §4.3: que un modelo potente externo (Claude Code, un agente propio…) entienda
 * y opere la plataforma sin ingeniería inversa — y con seguridad.
 *
 * ── QUÉ HACE Y QUÉ NO ──────────────────────────────────────────────────────
 * LECTURA + PROPUESTA. Diez tools de lectura (roster, ficha del atleta, estado
 * del plan, catálogo, medición de entrenos, generación de peldaños, catálogos
 * semánticos) y UNA de escritura, `propose_assignment`, que inserta una fila
 * en `ai_workout_proposals` con `status='pending'`. El calendario, el plan y
 * el catálogo NO se tocan: materializar es siempre un clic del coach en la
 * app ("Por validar"), que dispara las RPCs atómicas ya existentes. Es la
 * doctrina propone-no-pisa del proyecto llevada a la superficie de agentes.
 *
 * ── TRANSPORTE ────────────────────────────────────────────────────────────
 * `createMcpHandler` de `@modelcontextprotocol/server` (SDK oficial v2):
 * devuelve un handler `fetch`-shaped web-estándar, que es exactamente lo que
 * una route handler de Next 16 necesita — sin adaptadores de Node (`req`/`res`)
 * ni el paquete `mcp-handler`, que existe para la generación anterior del SDK.
 * Sin estado: el SDK construye una instancia de servidor POR PETICIÓN a partir
 * de la factory, así que no hay sesión MCP viva que secuestrar entre llamadas.
 * Runtime Node (no Edge): el motor de dureza y el generador de peldaños que
 * reusan las tools son código Node.
 *
 * ── SEGURIDAD ─────────────────────────────────────────────────────────────
 * La postura completa, razonada, está en `lib/mcp/config.ts`. Resumen:
 *   · 503 si falta cualquiera de las 4 variables → sin configurar, este
 *     endpoint no existe como superficie de ataque. El cuerpo lleva un CÓDIGO
 *     estable y NO la lista de lo que falta: el detalle va al log del servidor
 *     y a `/agentes` (sesión de coach). Ver `lib/mcp/config.ts` punto 2.
 *   · 401 si el `Authorization: Bearer` no coincide con `MCP_API_TOKEN`
 *     (comparación en tiempo constante).
 *   · 403 si `MCP_COACH_USER_ID` no es un perfil con `role='coach'`.
 *   · La identidad del coach NO viaja en la petición: sale del entorno. Un
 *     cliente MCP no puede pedir datos "de otro coach" porque no hay forma de
 *     nombrarlo.
 *   · Cada query de `lib/mcp/*` lleva su filtro de propiedad explícito.
 */

import { createMcpHandler } from "@modelcontextprotocol/server";

import { assertCoachProfile, createMcpSupabaseClient } from "@/lib/mcp/client";
import {
  MCP_ENV_KEYS,
  MCP_NOT_CONFIGURED_CODE,
  isAuthorized,
  readMcpConfig,
} from "@/lib/mcp/config";
import { buildMcpServer } from "@/lib/mcp/server";
import { logEvent } from "@/lib/logger";

// Sin `export const runtime`/`dynamic`: con `cacheComponents` (next.config)
// Next 16 RECHAZA esos segment configs en compilación ("not compatible with
// nextConfig.cacheComponents"). No hacen falta: los route handlers son
// dinámicos por defecto salvo que opten a caché con "use cache", y nodejs ya
// es el runtime por defecto. La intención se conserva: nunca cacheable — lee
// datos vivos y crea propuestas.

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * Handler MCP memoizado por instancia de función.
 *
 * NO se crea uno por petición, por dos razones:
 *   · `handler.close()` aborta los intercambios en vuelo, así que cerrarlo
 *     justo después de devolver la `Response` podría truncar un cuerpo que
 *     Next todavía no ha terminado de enviar. Con un handler de vida larga no
 *     hay nada que cerrar en el camino caliente.
 *   · No hace falta: el SDK ya construye un `McpServer` NUEVO por petición a
 *     partir de la factory, así que el aislamiento entre llamadas lo da él.
 *
 * La clave del memo incluye token y coach: si el entorno cambia (despliegue
 * nuevo, o un test), se reconstruye en vez de servir con la configuración
 * vieja.
 */
interface CachedHandler {
  key: string;
  handler: ReturnType<typeof createMcpHandler>;
  supabase: ReturnType<typeof createMcpSupabaseClient>;
}

let cached: CachedHandler | null = null;

function getHandler(config: {
  apiToken: string;
  coachUserId: string;
  supabaseUrl: string;
  supabaseKey: string;
}) {
  const key = `${config.coachUserId}:${config.apiToken}:${config.supabaseUrl}`;
  if (cached?.key === key) return cached;

  const supabase = createMcpSupabaseClient(config);
  const handler = createMcpHandler(
    () => buildMcpServer({ supabase, coachId: config.coachUserId }),
    {
      // Sin notificaciones intermedias: una respuesta por llamada. Evita
      // mantener un stream abierto en una función serverless.
      responseMode: "json",
      onerror: (error) =>
        logEvent({
          event: "mcp.error",
          level: "error",
          status: "handler",
          error: error.message,
        }),
    },
  );

  cached = { key, handler, supabase };
  return cached;
}

async function handle(request: Request): Promise<Response> {
  const startedAt = Date.now();

  /* --- 1. ¿Está configurado? -------------------------------------------- */
  const cfg = readMcpConfig();
  if (!cfg.ok) {
    // EL DETALLE VA AL LOG, NO A LA RESPUESTA. Este log es el canal del
    // dueño (Vercel runtime logs): nombres de lo que falta, nunca valores.
    logEvent({
      event: "mcp.request",
      level: "warn",
      status: "no_configurado",
      codigo: MCP_NOT_CONFIGURED_CODE,
      missing: cfg.missing,
    });
    return json(
      {
        error: "Servidor MCP no configurado.",
        // Un CÓDIGO estable y nada más. Enumerar aquí las variables que faltan
        // sería decirle a cualquiera que sondee el endpoint qué piezas de la
        // configuración de una clave que salta la RLS están sin poner. El
        // porqué completo, y por qué no se puede condicionar al Bearer, en
        // `lib/mcp/config.ts` punto 2. Para ver QUÉ falta: el log del
        // servidor, o la pantalla `/agentes` con la sesión de coach.
        codigo: MCP_NOT_CONFIGURED_CODE,
      },
      503,
    );
  }

  /* --- 2. ¿Está autorizado? --------------------------------------------- */
  if (!isAuthorized(request.headers.get("authorization"), cfg.config.apiToken)) {
    logEvent({ event: "mcp.request", level: "warn", status: "no_autorizado" });
    return json(
      // Sin nombrar la variable de entorno: quien llega aquí todavía no ha
      // probado ser el dueño. El esquema va en `www-authenticate`, que es
      // donde un cliente MCP lo busca.
      { error: "No autorizado. Envía la cabecera Authorization: Bearer <token>." },
      401,
      { "www-authenticate": 'Bearer realm="entrenos-mcp"' },
    );
  }

  /* --- 3. ¿El coach configurado existe y es coach? ---------------------- */
  // Se comprueba en CADA petición (una lectura por PK, trivial), no una sola
  // vez al arrancar el proceso: un uuid mal copiado en el entorno, o un perfil
  // que deja de ser coach, no deben seguir sirviendo datos mientras la
  // instancia de la función siga viva.
  const { handler, supabase } = getHandler(cfg.config);
  const coach = await assertCoachProfile(supabase, cfg.config.coachUserId);
  if (!coach.ok) {
    logEvent({
      event: "mcp.request",
      level: "error",
      status: "coach_invalido",
      reason: coach.reason,
    });
    return json(
      {
        error: `Configuración de coach inválida (${MCP_ENV_KEYS.coach}): ${coach.detail}`,
      },
      coach.reason === "error_bd" ? 500 : 403,
    );
  }

  /* --- 4. Servir MCP ---------------------------------------------------- */
  const response = await handler.fetch(request);
  logEvent({
    event: "mcp.request",
    status: "ok",
    http_status: response.status,
    duration_ms: Date.now() - startedAt,
  });
  return response;
}

export const POST = handle;
/**
 * GET y DELETE existen porque son parte del transporte HTTP de MCP (sesiones
 * de la era 2025). Con serving stateless el SDK responde 405 a ambos, que es
 * la respuesta correcta: aquí no hay sesión que reanudar ni que cerrar.
 */
export const GET = handle;
export const DELETE = handle;
