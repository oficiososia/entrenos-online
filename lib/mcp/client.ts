/**
 * Cliente de Supabase del servidor MCP y comprobación del perfil del coach.
 *
 * Este es el ÚNICO sitio de `lib/mcp/**` que construye un cliente: el resto de
 * módulos lo reciben por parámetro (patrón de `lib/search/global-search.ts`),
 * lo que los deja puros y testeables con un mock encadenable.
 *
 * Ver la postura de seguridad completa en `lib/mcp/config.ts`. Resumen: la
 * clave es server-side y salta RLS, así que la propiedad la impone el CÓDIGO —
 * cada query de `lib/mcp/*` lleva su filtro por `coach_id`/`user_id`, y sus
 * tests lo verifican.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { McpConfig } from "@/lib/mcp/config";

export type McpSupabase = SupabaseClient<Database>;

/**
 * Cliente sin sesión ni refresco de tokens: cada petición HTTP al MCP crea el
 * suyo y muere con ella (`persistSession:false`), así que no hay nada que
 * guardar entre peticiones ni cookie que fugar.
 */
export function createMcpSupabaseClient(config: McpConfig): McpSupabase {
  return createClient<Database>(config.supabaseUrl, config.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-client-info": "entrenos-mcp/1" } },
  });
}

/**
 * El MISMO cliente, visto sin los tipos generados.
 *
 * `lib/database.types.ts` va por detrás de la BD remota a propósito (ver
 * `docs/bd/DATABASE_SCHEMA.md` §0: `plan_warnings`, `athlete_injuries` y
 * `mesocycles.coach_block_adjusted` existen en remoto pero no en el fichero).
 * Consultarlas con el cliente tipado no compila; consultarlas con este
 * "hueco" tipado sí, y el fallo — si la tabla tampoco está en ESA base de
 * datos — se maneja como fail-soft en el sitio de llamada.
 *
 * Úsalo SOLO para esas tablas y siempre con manejo explícito del error.
 */
export function untyped(supabase: McpSupabase): SupabaseClient {
  return supabase as unknown as SupabaseClient;
}

export type CoachCheck =
  | { ok: true; coachId: string; displayName: string | null }
  | { ok: false; reason: "perfil_no_encontrado" | "no_es_coach" | "error_bd"; detail: string };

/**
 * Verifica que `MCP_COACH_USER_ID` corresponde a un perfil REAL con
 * `role='coach'`.
 *
 * Se hace una vez por petición HTTP, antes de registrar ninguna tool: si la
 * variable apunta a un uuid que no existe (o a un atleta), el servidor no debe
 * llegar a servir nada. Cuesta una query trivial por PK y cierra el agujero de
 * "un uuid mal copiado en el .env deja el MCP operando sobre la nada" — o,
 * peor, sobre otro usuario.
 */
export async function assertCoachProfile(
  supabase: McpSupabase,
  coachId: string,
): Promise<CoachCheck> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role, display_name")
    .eq("id", coachId)
    .maybeSingle();

  if (error) {
    return { ok: false, reason: "error_bd", detail: error.message };
  }
  if (!data) {
    return {
      ok: false,
      reason: "perfil_no_encontrado",
      detail: "MCP_COACH_USER_ID no corresponde a ningún perfil.",
    };
  }
  if (data.role !== "coach") {
    return {
      ok: false,
      reason: "no_es_coach",
      detail: `El perfil configurado tiene rol '${data.role}', no 'coach'.`,
    };
  }
  return { ok: true, coachId: data.id, displayName: data.display_name ?? null };
}
