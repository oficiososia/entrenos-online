/**
 * F5 — Agrupación retroactiva de workout_blocks en familias candidatas.
 *
 * Función PURA (sin Supabase, sin auth) que recibe los bloques existentes de
 * un coach y produce familias candidatas listas para la confirmación del coach.
 *
 * Algoritmo (spec §7.1):
 *   1. Agrupar por (discipline_id, zone_id, objective_id) — la clave natural de
 *      familia. Esta terna ya es la unicidad canónica de workout_blocks.
 *   2. Dentro de cada grupo, identificar el canónico: el bloque con level_n=10
 *      (el N10). Si no hay N10, el de level_n más alto.
 *   3. Verificar que los bloques del grupo pertenecen realmente a la misma
 *      familia lógica (no solo coordinada) usando el score de similitud:
 *      bloques con score < AMBIGUITY_THRESHOLD respecto al canónico se marcan
 *      como ambiguos.
 *   4. Detectar grupos con múltiples bloques al mismo nivel (conflicto) y
 *      marcarlos para revisión manual.
 *
 * No escribe nada. La persistencia ocurre en `confirmFamilyMigration` (server action).
 */

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

/** Un bloque existente reducido a lo que necesita el clustering. */
export interface BlockForClustering {
  /** workout_blocks.id */
  id: number
  discipline_id: number
  zone_id: number
  objective_id: number
  /** athlete_levels.n (1–10) */
  level_n: number
  name: string | null
  /** JSON structure del bloque (viene del campo structure de workout_blocks). */
  structure: unknown
  /** Tags fisiológicos del bloque (códigos como "vo2max", "tempo"). */
  tag_codes: string[]
  /** Ya tiene familia asignada → no incluir en clustering. */
  family_id: string | null
}

/** Un miembro de una familia candidata. */
export interface FamilyMember {
  block_id: number
  level_n: number
  name: string | null
}

/** Estado de cada candidato a familia. */
export type FamilyStatus =
  /** Familia limpia: 1 bloque por nivel, canónico claro. */
  | "ready"
  /** Ambiguo: divergencia estructural alta, pedir confirmación manual. */
  | "ambiguous"
  /** Conflicto: hay varios bloques para el mismo level_n. */
  | "conflict"
  /** Singleton: solo existe 1 nivel, no hay familia real que agrupar aún. */
  | "singleton"

/** Una familia candidata propuesta por el algoritmo. */
export interface CandidateFamily {
  /** Clave compuesta de la coordinada. */
  key: string
  discipline_id: number
  zone_id: number
  objective_id: number
  /** El bloque canónico: N10 si existe, sino el de mayor level_n. */
  canonical_block_id: number
  /** level_n del bloque canónico (10 o el más alto disponible). */
  canonical_level_n: number
  /** Bloques miembros de esta familia, 1 por nivel en los "ready". */
  members: FamilyMember[]
  status: FamilyStatus
  /**
   * Niveles con más de un bloque (solo en "conflict").
   * Record<level_n, block_ids[]>
   */
  conflicting_levels?: Record<number, number[]>
  /**
   * Bloques cuya similitud con el canónico está por debajo del umbral
   * (solo en "ambiguous").
   */
  low_similarity_block_ids?: number[]
}

/** Resultado completo del clustering. */
export interface ClusteringResult {
  families: CandidateFamily[]
  /** Bloques ya asignados a familia (family_id !== null) — se saltan. */
  already_assigned_count: number
  /** Grupos singleton con un único nivel. */
  singleton_count: number
  /** Grupos con conflictos de nivel. */
  conflict_count: number
  /** Grupos ambiguos por divergencia estructural. */
  ambiguous_count: number
  /** Grupos limpios listos para confirmar. */
  ready_count: number
}

/* -------------------------------------------------------------------------- */
/* Scoring de similitud (reusando la lógica de findSimilarBlocks)             */
/* -------------------------------------------------------------------------- */

/**
 * Score de similitud entre dos bloques sin acceso a la DB.
 * Reaplica las reglas de find-similar-blocks (same-zone +2, shared-tag +1)
 * pero en memoria (los datos ya vienen pre-cargados).
 *
 * Misma discipline_id es implícito (el clustering ya los separa por disciplina).
 * Misma zone_id: los grupos son ya por (disc, zone, obj) — todos tienen la misma
 * zona, así que el bonus de zona siempre aplica. Por eso lo omitimos y usamos
 * solo el overlap de tags.
 *
 * El componente más determinante aquí es la compatibilidad estructural:
 * si los bloques tienen structure no nula y tipos de step distintos, son
 * probablemente familias distintas (estructura de natación vs carrera, etc.)
 */
function similarityScore(
  blockA: BlockForClustering,
  blockB: BlockForClustering,
): number {
  let score = 0

  // Bonus por zona compartida (siempre true dentro de un grupo, pero lo contamos
  // para mantener el mismo rango que findSimilarBlocks).
  if (blockA.zone_id === blockB.zone_id) score += 2

  // Bonus por cada tag compartido.
  const setA = new Set(blockA.tag_codes)
  for (const tag of blockB.tag_codes) {
    if (setA.has(tag)) score += 1
  }

  return score
}

/**
 * Similitud estructural básica: compara si los bloques tienen el mismo tipo
 * de primer step (si la estructura está disponible y parseada).
 * Evita agrupar en la misma familia bloques con estructuras radicalmente distintas.
 */
function structurallyCompatible(
  a: BlockForClustering,
  b: BlockForClustering,
): boolean {
  const sa = a.structure as { steps?: Array<{ type: string }> } | null
  const sb = b.structure as { steps?: Array<{ type: string }> } | null

  // Si ninguno tiene estructura, los consideramos compatibles (ambos unparsed).
  if (!sa?.steps?.length && !sb?.steps?.length) return true

  // Si solo uno tiene estructura, compatible (el otro puede ser unparsed).
  if (!sa?.steps?.length || !sb?.steps?.length) return true

  // Si ambos tienen estructura, el tipo del primer step debe coincidir.
  return sa.steps[0]?.type === sb.steps[0]?.type
}

/* -------------------------------------------------------------------------- */
/* Umbral de ambigüedad                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Score mínimo para considerar que un bloque es "compatible" con el canónico
 * y pertenece a su familia. Un score de 0 (misma zona pero sin tags comunes)
 * podría ser válido — el umbral está en −1 (siempre pasa a menos que haya
 * incompatibilidad estructural detectada).
 *
 * Nota: dado que el clustering ya agrupa por (disc, zone, obj), el score de
 * zona siempre es ≥2. La ambigüedad se detecta principalmente por la
 * incompatibilidad estructural (ver `structurallyCompatible`).
 */
const STRUCTURAL_AMBIGUITY_THRESHOLD = 0 // score > esto = compatible

/* -------------------------------------------------------------------------- */
/* Algoritmo de clustering                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Agrupa los bloques existentes en familias candidatas.
 *
 * @param blocks - Todos los bloques de una disciplina o de varias. Los que
 *   ya tienen `family_id !== null` se saltan.
 * @returns Resultado con las familias candidatas clasificadas por status.
 */
export function clusterBlocksIntoFamilies(
  blocks: BlockForClustering[],
): ClusteringResult {
  // 1. Separar bloques ya asignados.
  const unassigned = blocks.filter((b) => b.family_id === null)
  const already_assigned_count = blocks.length - unassigned.length

  // 2. Agrupar por (discipline_id, zone_id, objective_id).
  const groups = new Map<string, BlockForClustering[]>()
  for (const block of unassigned) {
    const key = `${block.discipline_id}:${block.zone_id}:${block.objective_id}`
    const group = groups.get(key)
    if (group) {
      group.push(block)
    } else {
      groups.set(key, [block])
    }
  }

  const families: CandidateFamily[] = []

  for (const [key, groupBlocks] of groups.entries()) {
    const parsed = key.split(":")
    const discipline_id = Number(parsed[0])
    const zone_id = Number(parsed[1])
    const objective_id = Number(parsed[2])

    // 3. Detectar conflictos: ¿hay varios bloques con el mismo level_n?
    const byLevel = new Map<number, BlockForClustering[]>()
    for (const b of groupBlocks) {
      const arr = byLevel.get(b.level_n)
      if (arr) arr.push(b)
      else byLevel.set(b.level_n, [b])
    }

    const conflictingLevels: Record<number, number[]> = {}
    let hasConflict = false
    for (const [lvl, bList] of byLevel.entries()) {
      if (bList.length > 1) {
        conflictingLevels[lvl] = bList.map((b) => b.id)
        hasConflict = true
      }
    }

    // Para el canónico y la comparación usamos solo el "primer" bloque por nivel
    // (el de menor id, proxy de "más antiguo" = más probable de ser el real).
    const representativeByLevel = new Map<number, BlockForClustering>()
    for (const [lvl, bList] of byLevel.entries()) {
      // El más antiguo (menor id) es el representativo.
      const rep = bList.reduce((a, b) => (a.id < b.id ? a : b))
      representativeByLevel.set(lvl, rep)
    }

    // 4. Identificar canónico: N10 o el nivel más alto disponible.
    const levels = Array.from(representativeByLevel.keys()).sort((a, b) => b - a)
    const canonicalLevel = levels[0] // ya ordenado desc, el primero es el más alto
    const canonicalBlock = representativeByLevel.get(canonicalLevel)!

    // 5. Singleton: solo hay un nivel.
    if (levels.length === 1) {
      families.push({
        key,
        discipline_id,
        zone_id,
        objective_id,
        canonical_block_id: canonicalBlock.id,
        canonical_level_n: canonicalBlock.level_n,
        members: [
          {
            block_id: canonicalBlock.id,
            level_n: canonicalBlock.level_n,
            name: canonicalBlock.name,
          },
        ],
        status: "singleton",
      })
      continue
    }

    // 6. Verificar compatibilidad estructural de todos los miembros vs canónico.
    const lowSimilarityIds: number[] = []
    for (const [, block] of representativeByLevel.entries()) {
      if (block.id === canonicalBlock.id) continue
      const score = similarityScore(canonicalBlock, block)
      const compatible = structurallyCompatible(canonicalBlock, block)
      if (score <= STRUCTURAL_AMBIGUITY_THRESHOLD || !compatible) {
        lowSimilarityIds.push(block.id)
      }
    }

    const members: FamilyMember[] = Array.from(representativeByLevel.values()).map((b) => ({
      block_id: b.id,
      level_n: b.level_n,
      name: b.name,
    }))

    if (hasConflict) {
      families.push({
        key,
        discipline_id,
        zone_id,
        objective_id,
        canonical_block_id: canonicalBlock.id,
        canonical_level_n: canonicalBlock.level_n,
        members,
        status: "conflict",
        conflicting_levels: conflictingLevels,
      })
    } else if (lowSimilarityIds.length > 0) {
      families.push({
        key,
        discipline_id,
        zone_id,
        objective_id,
        canonical_block_id: canonicalBlock.id,
        canonical_level_n: canonicalBlock.level_n,
        members,
        status: "ambiguous",
        low_similarity_block_ids: lowSimilarityIds,
      })
    } else {
      families.push({
        key,
        discipline_id,
        zone_id,
        objective_id,
        canonical_block_id: canonicalBlock.id,
        canonical_level_n: canonicalBlock.level_n,
        members,
        status: "ready",
      })
    }
  }

  return {
    families,
    already_assigned_count,
    singleton_count: families.filter((f) => f.status === "singleton").length,
    conflict_count: families.filter((f) => f.status === "conflict").length,
    ambiguous_count: families.filter((f) => f.status === "ambiguous").length,
    ready_count: families.filter((f) => f.status === "ready").length,
  }
}
