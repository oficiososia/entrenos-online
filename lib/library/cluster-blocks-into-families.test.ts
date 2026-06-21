/**
 * Tests unitarios de `clusterBlocksIntoFamilies` (F5).
 *
 * Función pura — sin Supabase, sin auth, sin mocks.
 *
 * Cubre:
 * - Grupo limpio (10 niveles, 1 bloque por nivel) → status "ready"
 * - Singleton (1 único nivel) → status "singleton"
 * - Conflicto (2 bloques con mismo level_n) → status "conflict"
 * - Bloque estructuralmente incompatible → status "ambiguous"
 * - Bloques ya asignados (family_id !== null) se saltan
 * - Canónico = N10 cuando existe
 * - Canónico = nivel más alto cuando no hay N10
 * - Grupos de disciplinas distintas NO se mezclan
 * - Resultado devuelve counts correctos
 */

import { describe, it, expect } from "vitest"
import {
  clusterBlocksIntoFamilies,
  type BlockForClustering,
} from "./cluster-blocks-into-families"

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function makeBlock(
  overrides: Partial<BlockForClustering> & { id: number; level_n: number },
): BlockForClustering {
  return {
    discipline_id: 1,
    zone_id: 4,
    objective_id: 2,
    name: `Block ${overrides.id}`,
    structure: null,
    tag_codes: [],
    family_id: null,
    ...overrides,
  }
}

/** Genera N bloques para la misma coordenada, uno por nivel (level_n 1..N). */
function makeFamily(
  n: number,
  base: Partial<BlockForClustering> = {},
): BlockForClustering[] {
  return Array.from({ length: n }, (_, i) =>
    makeBlock({ id: i + 1, level_n: i + 1, ...base }),
  )
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("clusterBlocksIntoFamilies", () => {
  it("familia limpia de 10 niveles → status ready, canónico = N10", () => {
    const blocks = makeFamily(10)
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(1)
    const fam = result.families[0]
    expect(fam.status).toBe("ready")
    expect(fam.canonical_level_n).toBe(10)
    expect(fam.canonical_block_id).toBe(10) // id=10 es el N10
    expect(fam.members).toHaveLength(10)
    expect(result.ready_count).toBe(1)
  })

  it("singleton (1 único nivel) → status singleton", () => {
    const blocks = [makeBlock({ id: 1, level_n: 7 })]
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(1)
    expect(result.families[0].status).toBe("singleton")
    expect(result.singleton_count).toBe(1)
    expect(result.families[0].canonical_level_n).toBe(7)
    expect(result.families[0].canonical_block_id).toBe(1)
  })

  it("sin N10 → canónico = nivel más alto disponible", () => {
    // N1-N8 presente pero no N9 ni N10
    const blocks = makeFamily(8)
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(1)
    const fam = result.families[0]
    expect(fam.canonical_level_n).toBe(8)
    expect(fam.canonical_block_id).toBe(8) // id=8 es el N8
  })

  it("dos bloques con el mismo level_n → status conflict", () => {
    const blocks = [
      makeBlock({ id: 1, level_n: 5 }),
      makeBlock({ id: 2, level_n: 5 }), // duplicado del N5
      makeBlock({ id: 3, level_n: 8 }),
      makeBlock({ id: 4, level_n: 10 }),
    ]
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(1)
    const fam = result.families[0]
    expect(fam.status).toBe("conflict")
    expect(fam.conflicting_levels?.[5]).toEqual(expect.arrayContaining([1, 2]))
    expect(result.conflict_count).toBe(1)
  })

  it("bloques estructuralmente incompatibles → status ambiguous", () => {
    // El canónico (N10) tiene steps de tipo 'repeat'; el N5 tiene 'continuous'
    const canonicalStructure = {
      version: 1,
      steps: [{ type: "repeat", reps: 5, children: [] }],
    }
    const incompatibleStructure = {
      version: 1,
      steps: [{ type: "continuous", duration_s: 3600 }],
    }

    const blocks = [
      makeBlock({ id: 1, level_n: 5, structure: incompatibleStructure }),
      makeBlock({ id: 10, level_n: 10, structure: canonicalStructure }),
    ]
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(1)
    const fam = result.families[0]
    expect(fam.status).toBe("ambiguous")
    expect(fam.low_similarity_block_ids).toContain(1)
    expect(result.ambiguous_count).toBe(1)
  })

  it("bloques ya asignados (family_id !== null) se saltan", () => {
    const blocks = [
      makeBlock({ id: 1, level_n: 5, family_id: "existing-fam-uuid" }),
      makeBlock({ id: 2, level_n: 10 }),
    ]
    // id=1 ya tiene familia → solo id=2 queda sin asignar → singleton
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.already_assigned_count).toBe(1)
    expect(result.families).toHaveLength(1)
    expect(result.families[0].status).toBe("singleton")
    expect(result.families[0].canonical_block_id).toBe(2)
  })

  it("grupos de disciplinas distintas NO se mezclan", () => {
    const blocksDisc1 = makeFamily(10, { discipline_id: 1 })
    const blocksDisc2 = makeFamily(10, { discipline_id: 2, id: undefined as unknown as number }).map(
      (b, i) => ({ ...b, id: 100 + i + 1, discipline_id: 2 }),
    )

    const result = clusterBlocksIntoFamilies([...blocksDisc1, ...blocksDisc2])

    expect(result.families).toHaveLength(2)
    const disc1Fam = result.families.find((f) => f.discipline_id === 1)
    const disc2Fam = result.families.find((f) => f.discipline_id === 2)
    expect(disc1Fam).toBeDefined()
    expect(disc2Fam).toBeDefined()
    expect(disc1Fam?.status).toBe("ready")
    expect(disc2Fam?.status).toBe("ready")
  })

  it("grupos de objetivos distintos NO se mezclan", () => {
    const blocks = [
      ...makeFamily(5, { objective_id: 1 }),
      ...makeFamily(5, { objective_id: 2 }).map((b, i) => ({ ...b, id: 100 + i + 1 })),
    ]
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(2)
    // Ambos son singletons de 5 niveles? No, 5 niveles = limpios (diferentes levels 1-5).
    // Objetivo 1: niveles 1-5 → ready pero sin N10 (canónico = N5)
    // Objetivo 2: niveles 1-5 → ready pero sin N10 (canónico = N5)
    expect(result.families.every((f) => f.status !== "conflict")).toBe(true)
  })

  it("counts correctos para mezcla de familias", () => {
    // 1 ready (10 niveles), 1 singleton, 1 conflict
    const readyBlocks = makeFamily(10, { zone_id: 1 })
    const singletonBlock = [makeBlock({ id: 50, level_n: 3, zone_id: 2 })]
    const conflictBlocks = [
      makeBlock({ id: 60, level_n: 5, zone_id: 3 }),
      makeBlock({ id: 61, level_n: 5, zone_id: 3 }), // mismo nivel
      makeBlock({ id: 62, level_n: 10, zone_id: 3 }),
    ]

    const result = clusterBlocksIntoFamilies([
      ...readyBlocks,
      ...singletonBlock,
      ...conflictBlocks,
    ])

    expect(result.ready_count).toBe(1)
    expect(result.singleton_count).toBe(1)
    expect(result.conflict_count).toBe(1)
    expect(result.ambiguous_count).toBe(0)
    expect(result.families).toHaveLength(3)
  })

  it("lista vacía → resultado vacío", () => {
    const result = clusterBlocksIntoFamilies([])
    expect(result.families).toHaveLength(0)
    expect(result.already_assigned_count).toBe(0)
    expect(result.ready_count).toBe(0)
  })

  it("todos los bloques ya asignados → familias vacías", () => {
    const blocks = makeFamily(10).map((b) => ({ ...b, family_id: "some-uuid" }))
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(0)
    expect(result.already_assigned_count).toBe(10)
  })

  it("tags compartidos con el canónico no afectan el status (zona ya implícita)", () => {
    // Todos tienen las mismas tags + zona → similitud alta → ready
    const blocks = makeFamily(4, { tag_codes: ["vo2max", "intervalos"] })
    const result = clusterBlocksIntoFamilies(blocks)

    expect(result.families).toHaveLength(1)
    expect(result.families[0].status).toBe("ready")
  })

  it("canónico en conflicto: el representativo es el de menor id", () => {
    // Dos bloques N10 — el representativo debe ser el de id menor
    const blocks = [
      makeBlock({ id: 5, level_n: 10 }),
      makeBlock({ id: 3, level_n: 10 }), // mismo nivel, id menor → representativo
      makeBlock({ id: 1, level_n: 5 }),
    ]
    const result = clusterBlocksIntoFamilies(blocks)

    const fam = result.families[0]
    // Status = conflict por los dos N10
    expect(fam.status).toBe("conflict")
    // El canónico representativo es el id=3 (menor entre los N10)
    expect(fam.canonical_block_id).toBe(3)
  })
})
