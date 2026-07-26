/**
 * Tests para lib/library/find-similar-blocks.ts
 *
 * Como el resto del repo no usa `vi.mock`, montamos un cliente Supabase
 * "fluent fake" hecho a mano. La función `findSimilarBlocks` acepta un
 * `client` inyectado para tests — en producción se construye con
 * `createClient()` server-only.
 *
 * Cubre:
 *  - Sin candidatos → []
 *  - Scoring: zona compartida > tag compartido
 *  - Score combinado (zona + tags) suma correctamente
 *  - excludeBlockId omite el block indicado
 *  - Empate por score → tie-break por id DESC (proxy de created_at)
 *  - Honors `limit`
 *  - No lanza si la query de tags falla (degrada elegante)
 *  - P0 fix (fetchCanonicalStructure): estructura REAL vía familia→canónico,
 *    vía peldaños propios sin familia, fallback a workout_blocks.structure
 *    sin peldaños, y nunca lanza si falla la resolución del canónico.
 */

import { describe, it, expect } from "vitest"
import { findSimilarBlocks } from "@/lib/library/find-similar-blocks"
import type { ProgressionRules } from "@/lib/library/block-resolver"

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const RULES_A: ProgressionRules = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps",
  by_level: { N5: { base: 9, increment: 2 } },
}

interface BlockRow {
  id: number
  discipline_id: number
  zone_id: number | null
  notes: string | null
  progression_rules: ProgressionRules | null
  structure?: unknown
  family_id?: string | null
}

interface FamilyRow {
  id: string
  canonical_block_id: number
}

interface TagAssignmentRow {
  block_id: number
  workout_tags: { code: string } | null
}

interface ZoneRow {
  id: number
  code: string
}

interface DisciplineRow {
  id: number
  code: string
}

interface WorkoutRow {
  block_id: number
  variation_index: number
  structure: unknown
}

interface FakeDb {
  workout_blocks: BlockRow[]
  workout_tag_assignments: TagAssignmentRow[]
  zones: ZoneRow[]
  disciplines: DisciplineRow[]
  workouts: WorkoutRow[]
  /** Familias (P0 fix: resolución del canónico en fetchCanonicalStructure). */
  workout_families?: FamilyRow[]
  /** Forzar error en una tabla concreta (para tests de error). */
  errorOn?: { table: string; message: string }
}

/* -------------------------------------------------------------------------- */
/* Fluent fake supabase                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Imita lo justo del builder de PostgREST que usa findSimilarBlocks:
 *   - .select(...)
 *   - .eq, .neq, .in, .not, .order, .limit, .maybeSingle
 *   - thenable (await query → { data, error }).
 */
function makeClient(db: FakeDb) {
  function fromBuilder(table: keyof FakeDb) {
    interface Filter {
      kind: "eq" | "neq" | "in" | "notNull"
      col: string
      val?: unknown
      vals?: unknown[]
    }
    const filters: Filter[] = []
    let orderCol: string | null = null
    let orderAsc = true
    let limitN: number | null = null
    let singleMode: "maybe" | null = null

    const applyFilters = (rows: Record<string, unknown>[]) => {
      let out = rows
      for (const f of filters) {
        if (f.kind === "eq") {
          out = out.filter((r) => r[f.col] === f.val)
        } else if (f.kind === "neq") {
          out = out.filter((r) => r[f.col] !== f.val)
        } else if (f.kind === "in") {
          const set = new Set(f.vals ?? [])
          out = out.filter((r) => set.has(r[f.col]))
        } else if (f.kind === "notNull") {
          out = out.filter((r) => r[f.col] !== null && r[f.col] !== undefined)
        }
      }
      if (orderCol) {
        const col = orderCol
        const asc = orderAsc
        out = [...out].sort((a, b) => {
          const av = a[col] as number
          const bv = b[col] as number
          if (av === bv) return 0
          return asc ? (av < bv ? -1 : 1) : av < bv ? 1 : -1
        })
      }
      if (limitN !== null) out = out.slice(0, limitN)
      return out
    }

    const exec = () => {
      if (db.errorOn?.table === (table as string)) {
        return Promise.resolve({
          data: null,
          error: { message: db.errorOn.message },
        })
      }
      // `?? []`: tablas opcionales (p.ej. `workout_families`) que un fixture
      // no declara deben comportarse como "sin filas", no como un TypeError —
      // igual que un Supabase real que no encuentra nada.
      const rows = (db[table] as unknown as Record<string, unknown>[]) ?? []
      const filtered = applyFilters(rows)
      if (singleMode === "maybe") {
        return Promise.resolve({
          data: filtered[0] ?? null,
          error: null,
        })
      }
      return Promise.resolve({ data: filtered, error: null })
    }

    const builder = {
      select(_cols: string) {
        void _cols
        return builder
      },
      eq(col: string, val: unknown) {
        filters.push({ kind: "eq", col, val })
        return builder
      },
      neq(col: string, val: unknown) {
        filters.push({ kind: "neq", col, val })
        return builder
      },
      in(col: string, vals: unknown[]) {
        filters.push({ kind: "in", col, vals })
        return builder
      },
      not(col: string, op: string, _val: unknown) {
        // findSimilarBlocks usa: .not("progression_rules", "is", null)
        void op
        void _val
        filters.push({ kind: "notNull", col })
        return builder
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col
        orderAsc = opts?.ascending ?? true
        return builder
      },
      limit(n: number) {
        limitN = n
        return builder
      },
      maybeSingle() {
        singleMode = "maybe"
        return exec()
      },
      // thenable: permite `await builder` directamente.
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected)
      },
    }
    return builder
  }

  return {
    from(table: string) {
      return fromBuilder(table as keyof FakeDb)
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Test cases                                                                  */
/* -------------------------------------------------------------------------- */

describe("findSimilarBlocks", () => {
  it("devuelve [] cuando no hay candidatos con progression_rules", async () => {
    const db: FakeDb = {
      workout_blocks: [
        // Mismo discipline pero progression_rules null → no candidato.
        { id: 1, discipline_id: 10, zone_id: 5, notes: "A", progression_rules: null },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: ["vo2max"] },
      { client: makeClient(db) },
    )
    expect(result).toEqual([])
  })

  it("devuelve [] cuando otra disciplina no matchea", async () => {
    const db: FakeDb = {
      workout_blocks: [
        // Otra disciplina (no debería aparecer).
        { id: 1, discipline_id: 99, zone_id: 5, notes: "A", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result).toEqual([])
  })

  it("scoring: misma zona pesa MÁS que un tag compartido", async () => {
    const db: FakeDb = {
      workout_blocks: [
        // Block 1: misma zona, sin tags compartidos → score = 2
        { id: 1, discipline_id: 10, zone_id: 5, notes: "same-zone", progression_rules: RULES_A },
        // Block 2: distinta zona, 1 tag compartido → score = 1
        { id: 2, discipline_id: 10, zone_id: 6, notes: "shared-tag", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [
        { block_id: 2, workout_tags: { code: "vo2max" } },
      ],
      zones: [
        { id: 5, code: "Z3" },
        { id: 6, code: "Z4" },
      ],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: ["vo2max"] },
      { client: makeClient(db) },
    )
    expect(result).toHaveLength(2)
    expect(result[0].id).toBe(1) // same zone wins
    expect(result[1].id).toBe(2)
  })

  it("scoring: zona + tags suman (zona=2 + 2 tags = 4 > solo tags)", async () => {
    const db: FakeDb = {
      workout_blocks: [
        // Block 1: misma zona + 2 tags compartidos → score = 2 + 2 = 4
        { id: 1, discipline_id: 10, zone_id: 5, notes: "best", progression_rules: RULES_A },
        // Block 2: distinta zona + 3 tags compartidos → score = 3
        { id: 2, discipline_id: 10, zone_id: 6, notes: "second", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [
        { block_id: 1, workout_tags: { code: "vo2max" } },
        { block_id: 1, workout_tags: { code: "intervalos_series" } },
        { block_id: 2, workout_tags: { code: "vo2max" } },
        { block_id: 2, workout_tags: { code: "intervalos_series" } },
        { block_id: 2, workout_tags: { code: "piscina" } },
      ],
      zones: [
        { id: 5, code: "Z3" },
        { id: 6, code: "Z4" },
      ],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      {
        disciplineId: 10,
        zoneId: 5,
        tagCodes: ["vo2max", "intervalos_series", "piscina"],
      },
      { client: makeClient(db) },
    )
    expect(result[0].id).toBe(1)
    expect(result[0].shared_tag_count).toBe(2)
    expect(result[1].id).toBe(2)
    expect(result[1].shared_tag_count).toBe(3)
  })

  it("excluye excludeBlockId", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "self", progression_rules: RULES_A },
        { id: 2, discipline_id: 10, zone_id: 5, notes: "other", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      {
        disciplineId: 10,
        zoneId: 5,
        tagCodes: [],
        excludeBlockId: 1,
      },
      { client: makeClient(db) },
    )
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe(2)
  })

  it("tie-break por id DESC cuando los scores son iguales", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "old", progression_rules: RULES_A },
        { id: 7, discipline_id: 10, zone_id: 5, notes: "newest", progression_rules: RULES_A },
        { id: 3, discipline_id: 10, zone_id: 5, notes: "mid", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    // Todos tienen score=2 (misma zona); orden esperado por id DESC.
    expect(result.map((r) => r.id)).toEqual([7, 3, 1])
  })

  it("respeta el limit param", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "a", progression_rules: RULES_A },
        { id: 2, discipline_id: 10, zone_id: 5, notes: "b", progression_rules: RULES_A },
        { id: 3, discipline_id: 10, zone_id: 5, notes: "c", progression_rules: RULES_A },
        { id: 4, discipline_id: 10, zone_id: 5, notes: "d", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [], limit: 2 },
      { client: makeClient(db) },
    )
    expect(result).toHaveLength(2)
  })

  it("default limit = 3", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "a", progression_rules: RULES_A },
        { id: 2, discipline_id: 10, zone_id: 5, notes: "b", progression_rules: RULES_A },
        { id: 3, discipline_id: 10, zone_id: 5, notes: "c", progression_rules: RULES_A },
        { id: 4, discipline_id: 10, zone_id: 5, notes: "d", progression_rules: RULES_A },
        { id: 5, discipline_id: 10, zone_id: 5, notes: "e", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result).toHaveLength(3)
  })

  it("zoneId=null no suma bonus de zona, sigue funcionando con tags", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "a", progression_rules: RULES_A },
        { id: 2, discipline_id: 10, zone_id: 6, notes: "b", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [
        { block_id: 2, workout_tags: { code: "vo2max" } },
      ],
      zones: [
        { id: 5, code: "Z3" },
        { id: 6, code: "Z4" },
      ],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: null, tagCodes: ["vo2max"] },
      { client: makeClient(db) },
    )
    // Block 2 tiene 1 tag compartido (+1); block 1 tiene 0 → block 2 gana.
    expect(result[0].id).toBe(2)
    expect(result[0].shared_tag_count).toBe(1)
  })

  /**
   * P0 fix: antes esta función devolvía `workout_blocks.structure` tal cual.
   * Para familias multi-peldaño ese campo puede ser un parse degenerado (un
   * placeholder "1 metro" con el texto real en `note`), así que los ejemplos
   * few-shot mostraban al LLM la forma EQUIVOCADA. Ahora resuelve la
   * estructura REAL vía `fetchCanonicalStructure` — mismo patrón que
   * `app/api/ai/propose-progression/route.ts` ya aplicó para el block
   * objetivo. Los 4 tests siguientes cubren sus 3 pasos + el fallback.
   */
  it("P0 fix: usa la estructura REAL del canónico de la familia, no workout_blocks.structure", async () => {
    const degenerateStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 1 }], // placeholder "1 metro"
    }
    const realCanonicalStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 10,
          children: [{ type: "interval", duration_s: 30 }],
        },
      ],
    }
    const db: FakeDb = {
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 5,
          notes: "a",
          progression_rules: RULES_A,
          structure: degenerateStructure,
          family_id: "fam-1",
        },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workout_families: [{ id: "fam-1", canonical_block_id: 99 }],
      // El canónico (N10) de la familia es el block 99, NO el block 1.
      workouts: [
        { block_id: 99, variation_index: 10, structure: realCanonicalStructure },
      ],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result[0].structure).toEqual(realCanonicalStructure)
  })

  it("sin family_id: lee los peldaños del propio block_id (block standalone)", async () => {
    const ownPeldanoStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 45 }],
    }
    const db: FakeDb = {
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 5,
          notes: "standalone",
          progression_rules: RULES_A,
          // No debería usarse: el peldaño en `workouts` manda.
          structure: { version: 1, steps: [] },
        },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [
        { block_id: 1, variation_index: 1, structure: ownPeldanoStructure },
      ],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result[0].structure).toEqual(ownPeldanoStructure)
  })

  it("fallback a workout_blocks.structure si no hay peldaños con estructura", async () => {
    const blockStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 60 }],
    }
    const db: FakeDb = {
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 5,
          notes: "a",
          progression_rules: RULES_A,
          structure: blockStructure,
        },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [], // sin peldaños
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result[0].structure).toEqual(blockStructure)
  })

  it("nunca lanza si falla la resolución del canónico — degrada a workout_blocks.structure", async () => {
    const blockStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 60 }],
    }
    const db: FakeDb = {
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 5,
          notes: "a",
          progression_rules: RULES_A,
          structure: blockStructure,
          family_id: "fam-1",
        },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workout_families: [{ id: "fam-1", canonical_block_id: 99 }],
      workouts: [],
      errorOn: { table: "workouts", message: "down" },
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result).toHaveLength(1)
    expect(result[0].structure).toEqual(blockStructure)
  })

  it("structure=null cuando workout_blocks.structure no está poblada", async () => {
    const db: FakeDb = {
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 5,
          notes: "a",
          progression_rules: RULES_A,
          // structure ausente / null — caso pre-backfill o sin source workout.
        },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result[0].structure).toBeNull()
  })

  it("degrada elegantemente si la query de tags falla", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "a", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
      errorOn: { table: "workout_tag_assignments", message: "boom" },
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: ["vo2max"] },
      { client: makeClient(db) },
    )
    expect(result).toHaveLength(1)
    expect(result[0].shared_tag_count).toBe(0)
  })

  it("devuelve [] (no throw) si la query de candidates falla", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "a", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
      errorOn: { table: "workout_blocks", message: "down" },
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result).toEqual([])
  })

  it("output: discipline_code y zone_code resueltos correctamente", async () => {
    const db: FakeDb = {
      workout_blocks: [
        { id: 1, discipline_id: 10, zone_id: 5, notes: "name-x", progression_rules: RULES_A },
      ],
      workout_tag_assignments: [],
      zones: [{ id: 5, code: "Z3" }],
      disciplines: [{ id: 10, code: "swim" }],
      workouts: [],
    }
    const result = await findSimilarBlocks(
      { disciplineId: 10, zoneId: 5, tagCodes: [] },
      { client: makeClient(db) },
    )
    expect(result[0]).toMatchObject({
      id: 1,
      name: "name-x",
      discipline_code: "swim",
      zone_code: "Z3",
      progression_rules: RULES_A,
      shared_tag_count: 0,
    })
  })
})
