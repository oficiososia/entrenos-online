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
  //    Cogemos `structure` directamente del block (backfilled desde la
  //    variación de mayor `variation_index` por la migration 20260608150000).
  //    Antes leíamos de `workouts.variation_index = 0`, pero ese índice NO
  //    existe en producción (rango real: 1..10) — devolvía structure=null
  //    siempre. Ver `catalog/variation-index-semantics` en engram.
  let candidatesQuery = client
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, name, notes, progression_rules, structure")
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

  // 4. Structure ya viene en cada candidate (campo `structure` del block).
  //    No hace falta query adicional a `workouts`.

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

  // 6. Mapear a output.
  return scored.slice(0, limit).map((s) => {
    const c = s.row as {
      id: number
      zone_id: number | null
      name: string | null
      notes: string | null
      progression_rules: ProgressionRules
      structure: unknown
    }
    return {
      id: c.id,
      // F2-T1: use name column (preferred) with notes as fallback
      name: c.name ?? c.notes,
      discipline_code: disciplineCode,
      zone_code: c.zone_id !== null ? zoneCodeById.get(c.zone_id) ?? "" : "",
      structure: c.structure ?? null,
      progression_rules: c.progression_rules,
      shared_tag_count: s.sharedTagCount,
    }
  })
}
