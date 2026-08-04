/**
 * RAG retrieval para el AI Progression Proposer.
 *
 * `findSimilarBlocks` devuelve hasta N (default 3) blocks del catálogo que YA
 * tienen `progression_rules` definidas y que son SIMILARES al block objetivo
 * según:
 *   - misma `discipline_id` (filtro duro — saltar entre disciplinas no aporta)
 *   - misma `zone_id` (preferido, suma +2 al score)
 *   - solapamiento en tags `fisiologico` (cada tag compartido suma +1)
 *
 * Estos blocks se inyectan luego como ejemplos few-shot en el prompt del LLM
 * que propone las reglas.
 *
 * GOTCHA documentada en este repo: los joins inner (`mesocycles!inner(...)`)
 * de PostgREST pueden devolver resultados vacíos en silencio cuando el filtro
 * embebido no encuentra match. Para evitarlo, esta función hace DOS queries
 * planas y compone en memoria.
 *
 * Tradeoff: NO ordenamos por `created_at` porque la tabla `workout_blocks` no
 * tiene esa columna (ver lib/database.types.ts). En su lugar usamos `id DESC`
 * como proxy monotónico (id es serial — entries más recientes ⇒ id mayor).
 *
 * Server-only: usa `@/lib/supabase/server`. Para tests, se acepta un cliente
 * inyectado vía el parámetro `client`, que sigue la misma shape pero sin
 * cookies. Cuando se omite, se construye con `createClient()`.
 */

// NOTA sobre `server-only`: este módulo SOLO se puede ejecutar en el server
// en producción (usa `@/lib/supabase/server` que llama a `next/headers`).
// Sin embargo NO añadimos `import "server-only"` ni un import top-level de
// `createClient`, porque eso rompería los unit tests de Vitest (jsdom) que
// inyectan un cliente fake vía el parámetro `client`. El import dinámico
// dentro de la función mantiene el cliente real fuera del bundle de tests.
import type { ProgressionRules } from "./block-resolver"

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export interface SimilarBlock {
  id: number
  name: string | null
  discipline_code: string
  zone_code: string
  /** WorkoutStructure JSON proveniente de la variación canónica del block. */
  structure: unknown
  progression_rules: ProgressionRules
  shared_tag_count: number
}

export interface FindSimilarBlocksInput {
  disciplineId: number
  zoneId: number | null
  /** Códigos de tags `fisiologico` u otros (ej. ["vo2max", "intervalos_series"]). */
  tagCodes: string[]
  /** Excluir un block concreto (útil al proponer variantes para uno existente). */
  excludeBlockId?: number
  /** Top-N a devolver. Default 3. */
  limit?: number
}

/* -------------------------------------------------------------------------- */
/* Inyección de cliente para tests                                            */
/* -------------------------------------------------------------------------- */

/**
 * Subset mínimo del SupabaseClient que esta función necesita. Permite tests
 * sin levantar un cliente real ni mockear cookies/headers.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SupabaseLike = any

interface FindSimilarBlocksOptions {
  client?: SupabaseLike
}

/* -------------------------------------------------------------------------- */
/* Constantes de scoring                                                       */
/* -------------------------------------------------------------------------- */

/** Cuántos candidatos extraer en el primer pase antes de scorear y truncar. */
const CANDIDATE_POOL_SIZE = 20
const DEFAULT_LIMIT = 3

const SCORE_SAME_ZONE = 2
const SCORE_PER_SHARED_TAG = 1

/* -------------------------------------------------------------------------- */
/* Implementación                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Devuelve hasta `limit` blocks del catálogo con `progression_rules` definidas
 * que más se parezcan al objetivo (misma discipline + same-zone bonus +
 * shared-tag bonus).
 *
 * Si no hay candidatos, devuelve `[]` (NO lanza). El prompt del LLM debe
 * manejar "sin ejemplos" como caso normal.
 */
export async function findSimilarBlocks(
  input: FindSimilarBlocksInput,
  options: FindSimilarBlocksOptions = {},
): Promise<SimilarBlock[]> {
  const limit = input.limit ?? DEFAULT_LIMIT
  let client: SupabaseLike = options.client
  if (!client) {
    const mod = await import("@/lib/supabase/server")
    client = await mod.createClient()
  }

  // 1. Candidatos: blocks de la misma disciplina con progression_rules NOT NULL.
  //    Ordenados por id DESC (proxy de created_at — la columna no existe).
  //    Traemos `structure` (fallback histórico — backfilled desde la variación
  //    de mayor `variation_index` por la migration 20260608150000) y
  //    `family_id`: este último es lo que permite resolver la estructura REAL
  //    del canónico en el paso 6 — ver `fetchCanonicalStructure` más abajo.
  //    P0 fix: mismo bug que `app/api/ai/propose-progression/route.ts` arregló
  //    para el block OBJETIVO — para familias multi-peldaño,
  //    `workout_blocks.structure` puede ser un parse degenerado (un placeholder
  //    tipo "1 metro" con el texto real en `note`), así que ya no basta con
  //    leer este campo tal cual para los ejemplos few-shot.
  //    (Antes leíamos de `workouts.variation_index = 0`, pero ese índice NO
  //    existe en producción (rango real: 1..10) — devolvía structure=null
  //    siempre. Ver `catalog/variation-index-semantics` en engram.)
  let candidatesQuery = client
    .from("workout_blocks")
    .select(
      "id, discipline_id, zone_id, name, notes, progression_rules, structure, family_id",
    )
    .eq("discipline_id", input.disciplineId)
    .not("progression_rules", "is", null)
    .order("id", { ascending: false })
    .limit(CANDIDATE_POOL_SIZE)

  if (input.excludeBlockId !== undefined) {
    candidatesQuery = candidatesQuery.neq("id", input.excludeBlockId)
  }

  const { data: candidates, error: candidatesErr } = await candidatesQuery
  if (candidatesErr) {
    console.error("[findSimilarBlocks] candidates error:", candidatesErr)
    return []
  }
  if (!candidates || candidates.length === 0) return []

  const candidateIds: number[] = candidates.map(
    (c: { id: number }) => c.id,
  )

  // 2. Tags de esos candidatos, en una query plana (evita el gotcha de
  //    PostgREST inner-join silencioso).
  const { data: tagRows, error: tagsErr } = await client
    .from("workout_tag_assignments")
    .select("block_id, workout_tags(code)")
    .in("block_id", candidateIds)

  if (tagsErr) {
    // No fatal: seguimos sin tags (todos los candidatos tendrán shared=0).
    console.warn("[findSimilarBlocks] tags error (non-fatal):", tagsErr)
  }

  const tagsByBlock = new Map<number, Set<string>>()
  for (const row of (tagRows ?? []) as Array<{
    block_id: number
    workout_tags: { code: string } | { code: string }[] | null
  }>) {
    if (!row.workout_tags) continue
    // PostgREST embebido puede devolver objeto o array según la cardinalidad.
    const tagsObj = Array.isArray(row.workout_tags)
      ? row.workout_tags
      : [row.workout_tags]
    let set = tagsByBlock.get(row.block_id)
    if (!set) {
      set = new Set()
      tagsByBlock.set(row.block_id, set)
    }
    for (const t of tagsObj) {
      if (t?.code) set.add(t.code)
    }
  }

  // 3. Zone codes + discipline codes — los necesitamos para el output.
  const zoneIds = Array.from(
    new Set(
      candidates
        .map((c: { zone_id: number | null }) => c.zone_id)
        .filter((z: number | null): z is number => z !== null),
    ),
  )
  const { data: zoneRows } = await client
    .from("zones")
    .select("id, code")
    .in("id", zoneIds.length > 0 ? zoneIds : [-1])
  const zoneCodeById = new Map<number, string>()
  for (const z of (zoneRows ?? []) as Array<{ id: number; code: string }>) {
    zoneCodeById.set(z.id, z.code)
  }

  const { data: discRow } = await client
    .from("disciplines")
    .select("id, code")
    .eq("id", input.disciplineId)
    .maybeSingle()
  const disciplineCode: string =
    (discRow as { code?: string } | null)?.code ?? ""

  // 4. Structure: NO la resolvemos aquí para los 20 candidatos del pool —
  //    dispararía hasta 20 queries extra a `workout_families` + `workouts`.
  //    Se resuelve en el paso 6, SOLO para los `limit` finalistas ya
  //    puntuados (ver `fetchCanonicalStructure`).

  // 5. Scoring + ordenación.
  const inputTagSet = new Set(input.tagCodes)

  interface ScoredCandidate {
    row: (typeof candidates)[number]
    score: number
    sharedTagCount: number
  }

  const scored: ScoredCandidate[] = []
  for (const row of candidates) {
    const c = row as {
      id: number
      discipline_id: number
      zone_id: number | null
      name: string | null
      notes: string | null
      progression_rules: ProgressionRules
      structure: unknown
      family_id: string | null
    }
    let score = 0
    if (input.zoneId !== null && c.zone_id === input.zoneId) {
      score += SCORE_SAME_ZONE
    }
    const blockTags = tagsByBlock.get(c.id) ?? new Set<string>()
    let shared = 0
    for (const tag of inputTagSet) {
      if (blockTags.has(tag)) shared += 1
    }
    score += shared * SCORE_PER_SHARED_TAG

    scored.push({ row: c, score, sharedTagCount: shared })
  }

  // Orden: score DESC, luego id DESC (más reciente primero).
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return (b.row as { id: number }).id - (a.row as { id: number }).id
  })

  // 6. Mapear a output. La `structure` de cada finalista se resuelve al
  //    canónico REAL (ver `fetchCanonicalStructure`) en vez de usar
  //    `c.structure` (el campo del block) directamente — mismo P0 fix que
  //    `app/api/ai/propose-progression/route.ts` aplicó para el block
  //    objetivo, ahora también para los ejemplos few-shot que se muestran al
  //    lado. Solo tocamos los `limit` finalistas (no los 20 del pool).
  const finalists = scored.slice(0, limit)
  return Promise.all(
    finalists.map(async (s) => {
      const c = s.row as {
        id: number
        zone_id: number | null
        name: string | null
        notes: string | null
        progression_rules: ProgressionRules
        structure: unknown
        family_id: string | null
      }
      const realStructure = await fetchCanonicalStructure(client, c)
      return {
        id: c.id,
        // F2-T1: use name column (preferred) with notes as fallback
        name: c.name ?? c.notes,
        discipline_code: disciplineCode,
        zone_code: c.zone_id !== null ? zoneCodeById.get(c.zone_id) ?? "" : "",
        structure: realStructure,
        progression_rules: c.progression_rules,
        shared_tag_count: s.sharedTagCount,
      }
    }),
  )
}

/* -------------------------------------------------------------------------- */
/* Estructura REAL del canónico (para los ejemplos few-shot)                  */
/* -------------------------------------------------------------------------- */

/**
 * Devuelve la estructura REAL del entreno canónico de un block "similar", para
 * usarla como ejemplo few-shot — en vez de `workout_blocks.structure`
 * directamente.
 *
 * P0 fix: esta función RAG alimenta al LLM (vía `/api/ai/propose-progression`)
 * con blocks "similares" como ejemplos few-shot de cómo lucen una `structure`
 * y sus `progression_rules` ya calibradas. Para familias multi-peldaño,
 * `workout_blocks.structure` puede ser un parse degenerado — un único
 * `interval` placeholder (p.ej. "1 metro") con el texto real del entreno en
 * `note` (ver el modo de fallo de `lib/workouts/parser.ts`) — así que el LLM
 * aprendía la forma EQUIVOCADA a partir de los ejemplos. Replica la lógica de
 * `fetchCanonicalStructure` en `app/api/ai/propose-progression/route.ts` (que
 * ya arregló esto para el block OBJETIVO, no para los ejemplos de referencia):
 *
 * 1. Si el block pertenece a una familia (`family_id`), busca el
 *    `canonical_block_id` (N10) de esa familia: el coach define el workout en
 *    su versión máxima ahí, sea cual sea el nivel del block recibido.
 * 2. Lee los peldaños (`workouts`) de ese block canónico (o del propio
 *    `block.id` si no hay familia — block de catálogo standalone), ordenados
 *    por `variation_index`, y usa el primero con `structure` no nula.
 * 3. Si cualquier paso falla o no hay peldaños con estructura, degrada a
 *    `block.structure` (comportamiento histórico) — NUNCA lanza.
 */
async function fetchCanonicalStructure(
  client: SupabaseLike,
  block: { id: number; family_id: string | null; structure: unknown },
): Promise<unknown> {
  try {
    let canonicalBlockId: number = block.id

    if (block.family_id) {
      const { data: familyRow } = await client
        .from("workout_families")
        .select("canonical_block_id")
        .eq("id", block.family_id)
        .maybeSingle()
      if (familyRow?.canonical_block_id) {
        canonicalBlockId = familyRow.canonical_block_id
      }
    }

    const { data: peldanos, error } = await client
      .from("workouts")
      .select("structure, variation_index")
      .eq("block_id", canonicalBlockId)
      // La estructura "canónica" sale de la ESPINA — una alternativa colgada
      // (variation_index NULL, migración 20260804193000) no representa al block.
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true })

    if (error || !peldanos) return block.structure ?? null

    const withStructure = (peldanos as Array<{ structure: unknown }>).find(
      (p) => p.structure != null,
    )

    return withStructure?.structure ?? block.structure ?? null
  } catch (err) {
    console.warn(
      "[findSimilarBlocks] real structure fetch error (non-fatal, using workout_blocks.structure):",
      err,
    )
    return block.structure ?? null
  }
}
