/**
 * global-search.ts — búsqueda global de CONTENIDO para la paleta ⌘K.
 *
 * Resuelve la fricción #7 del diagnóstico de autoría directa
 * (docs/specs/autoria-directa-entrenador/diagnostico.md §3): la paleta solo
 * navegaba a rutas fijas; ahora el coach puede saltar directo a "el plan de
 * Ana" o "ese bloque Z4" desde cualquier pantalla.
 *
 * Tres grupos, cada uno con su búsqueda `ilike` sobre lo que el coach
 * reconoce por nombre:
 *
 *   - athletes        → first_name / last_name / email  → /athletes/[id]
 *   - periodizations  → name (+ atleta como sublabel)   → su temporada (`rutaDelPlan`)
 *   - workouts        → workout_blocks.name             → /library/blocks/[blockId]
 *
 * DECISIONES:
 *   - "El plan de Ana" se llega vía el grupo Atletas (PostgREST no permite un
 *     OR entre columna propia y columna embebida en una sola query); las
 *     periodizaciones se buscan por SU nombre.
 *   - Los bloques del catálogo viven en familias de 10 niveles con el MISMO
 *     nombre (N10 canónico + propagación). Sin colapsar, una familia se
 *     comería el grupo entero: se deduplica por family_id quedándonos con el
 *     nivel más alto (el canónico que autoriza el coach).
 *   - Visibilidad de bloques = la misma del catálogo (`getCatalogSheetRaw` en
 *     lib/library/queries.ts): seed global (owner_user_id NULL) + los del
 *     coach, con el mismo `.or()` explícito además de la RLS.
 *
 * RLS: la función recibe el client YA autenticado (lib/supabase/server con la
 * sesión del coach). Atletas y periodizaciones quedan acotados al coach por
 * las policies; aquí no hay service role ni filtros de propiedad manuales
 * salvo el del catálogo (que es doctrina del catálogo, no seguridad).
 *
 * Módulo PURO: sin "use server", sin imports de servidor — el client entra
 * por parámetro (testeable con un mock encadenable, ver global-search.test.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { rutaDelPlan } from "@/lib/periodization/ruta-del-plan";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export interface GlobalSearchItem {
  /** id de la fila (uuid o numérico, siempre serializado a string) */
  id: string;
  /** Texto principal del resultado (lo que el coach reconoce) */
  label: string;
  /** Contexto secundario (email, atleta+fechas, coordenada del bloque) */
  sublabel: string | null;
  /** Ruta interna a la que navega la paleta al seleccionar */
  href: string;
}

export interface GlobalSearchResults {
  athletes: GlobalSearchItem[];
  periodizations: GlobalSearchItem[];
  workouts: GlobalSearchItem[];
}

/** Por debajo de esto no se consulta la BD (lo respetan lib, endpoint y UI). */
export const GLOBAL_SEARCH_MIN_QUERY_LENGTH = 2;

/** Máximo de resultados por grupo (la paleta es un atajo, no un listado). */
export const GLOBAL_SEARCH_GROUP_LIMIT = 6;

/** Resultado vacío — factory para no compartir referencias mutables. */
export function emptyGlobalSearchResults(): GlobalSearchResults {
  return { athletes: [], periodizations: [], workouts: [] };
}

// ---------------------------------------------------------------------------
// Saneado del término
// ---------------------------------------------------------------------------

/**
 * Limpia el texto libre del coach para usarlo en filtros PostgREST.
 *
 * - `,` `(` `)` `"` romperían la gramática de `.or()` (separan condiciones o
 *   grupos) → se sustituyen por espacio.
 * - El resultado se colapsa a espacios simples.
 *
 * El escapado de comodines (`%`/`_`) se hace aparte al construir el patrón,
 * con el mismo criterio que `buildAthletesListQuery` (lib/athletes/queries.ts).
 */
export function sanitizeSearchTerm(raw: string): string {
  return raw
    .replace(/[,()"]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/** Patrón ilike con comodines del usuario escapados como literales. */
function toIlikePattern(term: string): string {
  return `%${term.replace(/[%_]/gu, "\\$&")}%`;
}

// ---------------------------------------------------------------------------
// Helpers internos
// ---------------------------------------------------------------------------

/**
 * PostgREST devuelve los joins to-one como objeto o como array de 1 según la
 * versión/metadata — normalizamos igual que hace getCatalogSheetRaw.
 */
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** "2026-03-01" → "mar 2026". Determinista (sin depender del ICU del runtime). */
const MESES_CORTOS = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
] as const;

function formatMonthYear(isoDate: string | null | undefined): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})/u.exec(isoDate);
  if (!match) return null;
  const month = MESES_CORTOS[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : null;
}

/** Cada grupo falla en silencio hacia [] — un grupo caído no tumba la paleta. */
async function safeGroup(
  name: string,
  fn: () => Promise<GlobalSearchItem[]>,
): Promise<GlobalSearchItem[]> {
  try {
    return await fn();
  } catch (err) {
    console.error(`[globalSearch] grupo ${name}:`, err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Grupos
// ---------------------------------------------------------------------------

interface AthleteRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
}

async function searchAthletes(
  pattern: string,
  supabase: SupabaseClient,
): Promise<GlobalSearchItem[]> {
  // RLS acota a los atletas del coach. No se filtra `is_test`: en una búsqueda
  // explícita por nombre, encontrar un atleta de batería es lo esperado.
  const { data, error } = await supabase
    .from("athletes")
    .select("id, first_name, last_name, email")
    .or(
      `first_name.ilike.${pattern},last_name.ilike.${pattern},email.ilike.${pattern}`,
    )
    .order("first_name", { ascending: true })
    .limit(GLOBAL_SEARCH_GROUP_LIMIT);

  if (error) {
    console.error("[globalSearch] athletes:", error);
    return [];
  }

  return ((data ?? []) as AthleteRow[]).map((row) => ({
    id: String(row.id),
    label: `${row.first_name} ${row.last_name}`.trim(),
    sublabel: row.email ?? null,
    href: `/athletes/${row.id}`,
  }));
}

interface PeriodizationRow {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  athlete_id: string | null;
  group_id: string | null;
  athletes:
    | { first_name: string; last_name: string }
    | Array<{ first_name: string; last_name: string }>
    | null;
}

async function searchPeriodizations(
  pattern: string,
  supabase: SupabaseClient,
): Promise<GlobalSearchItem[]> {
  // RLS (vía athletes.coach_id) acota los planes al coach. Más recientes
  // primero: al buscar, el plan vigente importa más que el histórico.
  const { data, error } = await supabase
    .from("periodizations")
    .select("id, name, start_date, end_date, athlete_id, group_id, athletes!inner ( first_name, last_name )")
    .ilike("name", pattern)
    .order("start_date", { ascending: false })
    .limit(GLOBAL_SEARCH_GROUP_LIMIT);

  if (error) {
    console.error("[globalSearch] periodizations:", error);
    return [];
  }

  return ((data ?? []) as PeriodizationRow[]).map((row) => {
    const athlete = one(row.athletes);
    const athleteName = athlete
      ? `${athlete.first_name} ${athlete.last_name}`.trim()
      : null;
    const range = [formatMonthYear(row.start_date), formatMonthYear(row.end_date)]
      .filter(Boolean)
      .join(" – ");
    const sublabel = [athleteName, range.length > 0 ? range : null]
      .filter(Boolean)
      .join(" · ");
    return {
      id: String(row.id),
      label: row.name.trim().length > 0 ? row.name.trim() : "(sin nombre)",
      sublabel: sublabel.length > 0 ? sublabel : null,
      href: rutaDelPlan({ id: String(row.id), athleteId: row.athlete_id, groupId: row.group_id }),
    };
  });
}

interface WorkoutBlockRow {
  id: number | string;
  name: string | null;
  family_id: string | null;
  disciplines:
    | { code: string; name: string | null }
    | Array<{ code: string; name: string | null }>
    | null;
  zones: { code: string } | Array<{ code: string }> | null;
  athlete_levels: { n: number } | Array<{ n: number }> | null;
}

async function searchWorkouts(
  pattern: string,
  userId: string,
  supabase: SupabaseClient,
): Promise<GlobalSearchItem[]> {
  // Mismo criterio de visibilidad que la hoja del catálogo
  // (getCatalogSheetRaw): seed global (owner NULL) + bloques del coach.
  // Se piden filas de sobra porque las familias colapsan después.
  const { data, error } = await supabase
    .from("workout_blocks")
    .select(
      "id, name, family_id, disciplines ( code, name ), zones ( code ), athlete_levels ( n )",
    )
    .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`)
    .ilike("name", pattern)
    .order("name", { ascending: true })
    .limit(GLOBAL_SEARCH_GROUP_LIMIT * 5);

  if (error) {
    console.error("[globalSearch] workouts:", error);
    return [];
  }

  // Colapso por familia: 10 niveles comparten nombre (N10 canónico +
  // propagación) — sin esto, una sola familia llenaría el grupo. Nos quedamos
  // con el nivel más alto (el que autoriza el coach) conservando el orden de
  // primera aparición.
  const order: string[] = [];
  const byKey = new Map<string, WorkoutBlockRow>();
  for (const row of (data ?? []) as WorkoutBlockRow[]) {
    const key = row.family_id ?? `block:${row.id}`;
    const prev = byKey.get(key);
    if (!prev) {
      order.push(key);
      byKey.set(key, row);
      continue;
    }
    const prevN = one(prev.athlete_levels)?.n ?? 0;
    const nextN = one(row.athlete_levels)?.n ?? 0;
    if (nextN > prevN) byKey.set(key, row);
  }

  return order
    .slice(0, GLOBAL_SEARCH_GROUP_LIMIT)
    .map((key) => {
      const row = byKey.get(key);
      if (!row) return null;
      const disc = one(row.disciplines);
      const zone = one(row.zones);
      const level = one(row.athlete_levels);
      const sublabel = [
        disc?.name ?? disc?.code?.toUpperCase() ?? null,
        zone?.code ?? null,
        typeof level?.n === "number" ? `N${level.n}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return {
        id: String(row.id),
        label: row.name ?? "(sin nombre)",
        sublabel: sublabel.length > 0 ? sublabel : null,
        href: `/library/blocks/${row.id}`,
      };
    })
    .filter((item): item is GlobalSearchItem => item !== null);
}

// ---------------------------------------------------------------------------
// Entrada pública
// ---------------------------------------------------------------------------

/**
 * Lanza las tres búsquedas en paralelo y devuelve los grupos ya mapeados a
 * items navegables. Nunca lanza: un grupo con error devuelve [] y los demás
 * siguen (la paleta degrada, no se rompe).
 */
export async function runGlobalSearch(
  rawQuery: string,
  userId: string,
  supabase: SupabaseClient,
): Promise<GlobalSearchResults> {
  const term = sanitizeSearchTerm(rawQuery);
  if (term.length < GLOBAL_SEARCH_MIN_QUERY_LENGTH) {
    return emptyGlobalSearchResults();
  }
  const pattern = toIlikePattern(term);

  const [athletes, periodizations, workouts] = await Promise.all([
    safeGroup("athletes", () => searchAthletes(pattern, supabase)),
    safeGroup("periodizations", () => searchPeriodizations(pattern, supabase)),
    safeGroup("workouts", () => searchWorkouts(pattern, userId, supabase)),
  ]);

  return { athletes, periodizations, workouts };
}
