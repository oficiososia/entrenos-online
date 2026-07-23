/**
 * Tests para lib/library/propagate-family.ts
 *
 * Usa un Supabase "handler fake" inspirado en find-similar-blocks.test.ts.
 * Cada llamada a .from(table) consulta un handler central que devuelve datos
 * según la tabla y la operación.
 *
 * `server-only` está aliasado a un stub vacío en vitest.config.ts.
 * `variation-cache` está mockeado con vi.mock.
 *
 * Cubre:
 * - Familia no encontrada → ok:false con mensaje
 * - Sin canonical_block_id → ok:false con mensaje
 * - Happy path sin locks → ok:true, levelsWritten=9
 * - levelsSkipped=0 cuando no hay locks
 * - onlyLevels=[1,2,3] → como máximo 3 niveles procesados
 * - onlyLevels=[] → 0 niveles procesados
 * - Sin peldaños en canónico → ok:true
 * - Metodología + fase como opciones → ok:true
 * - scaling_rule explícita en la familia → ok:true, levelsWritten=9
 */

import { describe, it, expect, vi } from "vitest"

vi.mock("@/lib/library/variation-cache", () => ({
  generateAllVariations: vi.fn().mockResolvedValue({ generated: 10, blockId: 0, combinations: 40 }),
}))

import { propagateFamily } from "@/lib/library/propagate-family"

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const FAMILY_ID = "fam-uuid-0001"
const CANONICAL_BLOCK_ID = 100

const BASE_FAMILY = {
  id: FAMILY_ID,
  canonical_block_id: CANONICAL_BLOCK_ID,
  scaling_rule: null,
  discipline_id: 1,
  zone_id: 4,
  objective_id: 1,
  owner_user_id: "user-uuid-0001",
}

const CANONICAL_STRUCTURE = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 10,
      children: [
        { type: "interval", duration_s: 300, target: { zone: "Z4" } },
        { type: "rest", duration_s: 60 },
      ],
    },
  ],
}

const CANONICAL_BLOCK = {
  id: CANONICAL_BLOCK_ID,
  structure: CANONICAL_STRUCTURE,
  level_id: 10,
}

const CANONICAL_PELDANOS = [
  { id: 1000, variation_index: 1, description: "10×5' Z4", structure: CANONICAL_STRUCTURE, structure_status: "parsed" },
  { id: 1001, variation_index: 2, description: "5×10' Z4", structure: CANONICAL_STRUCTURE, structure_status: "parsed" },
]

const LEVEL_ROWS_N1_N9 = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, n: i + 1 }))

/* -------------------------------------------------------------------------- */
/* Fluent fake Supabase                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Crea un Supabase fake a partir de un handler central.
 *
 * El builder de consultas es completamente chainable. Acumula los filtros
 * en un objeto `ctx` y los pasa al handler en el método terminal.
 *
 * Métodos terminales:
 *   - single()       → handler(table, "single", ctx)
 *   - maybeSingle()  → handler(table, "maybeSingle", ctx)
 *   - [await chain]  → handler(table, "list", ctx)  (para .order() directo)
 *
 * Métodos DML:
 *   - insert(data)   → handler(table, "insert", {}, data)
 *   - update(data)   → handler(table, "update", {}, data)
 *   - delete()       → { data: null, error: null }
 *
 * La cadena después de insert() soporta .select().single() para devolver
 * el id del bloque creado.
 */
type Op = "single" | "maybeSingle" | "list" | "insert" | "update" | "delete"
type Handler = (table: string, op: Op, ctx: Record<string, unknown>, data?: unknown) => unknown

function buildSupabaseFake(handler: Handler) {
  function selectChain(table: string, ctx: Record<string, unknown>) {
    const chain = {
      eq(col: string, val: unknown) { ctx[col] = val; return chain },
      lte(_col: string, _val: unknown) { return chain },
      order(_col: string, _opts?: unknown) {
        // order() es terminal — devuelve Promise directamente
        return Promise.resolve(handler(table, "list", { ...ctx }))
      },
      single() { return Promise.resolve(handler(table, "single", { ...ctx })) },
      maybeSingle() { return Promise.resolve(handler(table, "maybeSingle", { ...ctx })) },
    }
    return chain
  }

  function insertChain(table: string, data: unknown) {
    const result = handler(table, "insert", {}, data)
    // Soportar .select().single() después de insert
    return {
      select(..._args: unknown[]) {
        return {
          single() { return Promise.resolve(result) },
          maybeSingle() { return Promise.resolve(result) },
        }
      },
      // También por si se usa directamente como promesa
      then: undefined,
      data: null,
      error: null,
    }
  }

  function dmlChain(_result: unknown = { data: null, error: null }) {
    const chain: Record<string, unknown> = {
      eq(_col: string, _val: unknown) { return chain },
      is(_col: string, _val: unknown) { return chain },
      data: null,
      error: null,
    }
    return chain
  }

  return {
    from(table: string) {
      return {
        select(..._args: unknown[]) {
          return selectChain(table, {})
        },
        insert(data: unknown) {
          return insertChain(table, data)
        },
        update(data: unknown) {
          handler(table, "update", {}, data)
          return dmlChain()
        },
        delete() {
          handler(table, "delete", {})
          return dmlChain()
        },
        upsert(data: unknown) {
          const result = handler(table, "insert", {}, data)
          return insertChain(table, result)
        },
      }
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Handler central por defecto                                                 */
/* -------------------------------------------------------------------------- */

function buildDefaultHandler(opts: {
  familyOverride?: unknown
  canonicalPeldanosOverride?: unknown
  /** level_id → true para simular level_locked */
  lockedLevels?: Set<number>
} = {}): Handler {
  let blockIdCounter = 200

  return (table, op, ctx, data) => {
    // ── workout_families ────────────────────────────────────────────────────
    if (table === "workout_families") {
      if (opts.familyOverride !== undefined) return opts.familyOverride
      return { data: BASE_FAMILY, error: null }
    }

    // ── zones ───────────────────────────────────────────────────────────────
    if (table === "zones") {
      return { data: { code: "Z4" }, error: null }
    }

    // ── athlete_levels ──────────────────────────────────────────────────────
    if (table === "athlete_levels") {
      return { data: LEVEL_ROWS_N1_N9, error: null }
    }

    // ── workout_blocks ──────────────────────────────────────────────────────
    if (table === "workout_blocks") {
      if (op === "insert" || op === "update") {
        if (op === "insert") {
          const d = data as Record<string, unknown>
          const newId = ++blockIdCounter
          const levelId = d?.level_id as number | undefined
          const locked = levelId !== undefined && (opts.lockedLevels?.has(levelId) ?? false)
          return { data: { id: newId, level_locked: locked }, error: null }
        }
        return { data: null, error: null }
      }

      // SELECT queries
      if (op === "single") {
        // Canónico por id
        if (ctx["id"] === CANONICAL_BLOCK_ID || Object.keys(ctx).length === 0) {
          return { data: CANONICAL_BLOCK, error: null }
        }
        return { data: CANONICAL_BLOCK, error: null }
      }

      if (op === "maybeSingle") {
        // upsertDerivedBlock: busca por discipline+zone+objective+level
        // Si level_id existe en lockedLevels → bloque ya existente con lock
        const levelId = ctx["level_id"] as number | undefined
        if (levelId !== undefined && opts.lockedLevels?.has(levelId)) {
          return { data: { id: 300 + levelId, level_locked: true }, error: null }
        }
        // No existe → null (se creará via insert)
        return { data: null, error: null }
      }

      // list (no se usa para blocks en el flujo actual)
      return { data: [], error: null }
    }

    // ── workouts ─────────────────────────────────────────────────────────────
    if (table === "workouts") {
      if (op === "insert") {
        return { data: { id: Math.random() * 10000 | 0 }, error: null }
      }
      if (op === "update") {
        return { data: null, error: null }
      }
      if (op === "delete") {
        return { data: null, error: null }
      }
      // SELECT: peldaños del canónico o de bloques derivados
      const blockId = ctx["block_id"] as number | undefined
      if (blockId === CANONICAL_BLOCK_ID) {
        if (opts.canonicalPeldanosOverride !== undefined) return opts.canonicalPeldanosOverride
        return { data: CANONICAL_PELDANOS, error: null }
      }
      // Derivados → no tienen peldaños previos
      return { data: [], error: null }
    }

    // Default
    return { data: null, error: null }
  }
}

type PropagateParam = Parameters<typeof propagateFamily>[1]

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("propagateFamily — error: familia no encontrada", () => {
  it("devuelve ok:false cuando la familia no existe", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler({
      familyOverride: { data: null, error: { message: "PGRST116" } },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain(FAMILY_ID)
    }
  })
})

describe("propagateFamily — error: sin canonical_block_id", () => {
  it("devuelve ok:false cuando la familia no tiene canónico", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler({
      familyOverride: { data: { ...BASE_FAMILY, canonical_block_id: null }, error: null },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain("canonical_block_id")
    }
  })
})

describe("propagateFamily — caso base (sin locks)", () => {
  it("retorna ok:true cuando todo va bien", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
  })

  it("levelsSkipped = 0 cuando ningún nivel está locked", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    if (result.ok) expect(result.levelsSkipped).toBe(0)
  })

  it("levelsWritten = 9 (todos los niveles N1–N9)", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    if (result.ok) expect(result.levelsWritten).toBe(9)
  })
})

describe("propagateFamily — level_locked", () => {
  it("nivel locked → levelsSkipped ≥ 1 y ok:true", async () => {
    // N3 (level_id=3) está locked
    const lockedLevels = new Set([3])
    const supabase = buildSupabaseFake(buildDefaultHandler({ lockedLevels }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsSkipped).toBeGreaterThanOrEqual(1)
      expect(result.levelsWritten).toBeLessThanOrEqual(8)
    }
  })

  it("todos los niveles locked → levelsSkipped=9, levelsWritten=0", async () => {
    const lockedLevels = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9])
    const supabase = buildSupabaseFake(buildDefaultHandler({ lockedLevels }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsSkipped).toBe(9)
      expect(result.levelsWritten).toBe(0)
    }
  })
})

describe("propagateFamily — onlyLevels", () => {
  it("con onlyLevels=[1,2,3] procesa como máximo 3 niveles", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { onlyLevels: [1, 2, 3] },
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten + result.levelsSkipped).toBeLessThanOrEqual(3)
    }
  })

  it("onlyLevels vacío → levelsWritten=0, ok:true", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { onlyLevels: [] },
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten).toBe(0)
      expect(result.levelsSkipped).toBe(0)
    }
  })
})

describe("propagateFamily — canónico sin peldaños", () => {
  it("retorna ok:true con 0 peldaños", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler({
      canonicalPeldanosOverride: { data: [], error: null },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten).toBe(9)
    }
  })
})

describe("propagateFamily — metodología y fase", () => {
  it("acepta methodologyCode y phaseCode sin lanzar", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { methodologyCode: "polarized", phaseCode: "pico" },
    )
    expect(result.ok).toBe(true)
  })
})

describe("propagateFamily — scaling_rule explícita", () => {
  it("usa la regla de la familia y produce levelsWritten=9", async () => {
    const customRule = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps",
      by_level: Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [`N${i + 1}`, { base: (i + 1) * 2, increment: 1 }]),
      ),
    }
    const supabase = buildSupabaseFake(buildDefaultHandler({
      familyOverride: { data: { ...BASE_FAMILY, scaling_rule: customRule }, error: null },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten).toBe(9)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* Anclaje en el nivel del autor (opts.anchorLevel)                            */
/* -------------------------------------------------------------------------- */

/** athlete_levels con los 10 niveles (necesario para que N10 sea DERIVABLE). */
const LEVEL_ROWS_N1_N10 = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 }))

/**
 * Handler que CAPTURA, por nivel derivado, el `reps` aplicado a la estructura.
 * La zona de la familia es Z4 (dimension "reps"), así que `resolveWithRule`
 * sobrescribe `steps[0].reps` con `base[nivel]`. Mapeamos block_id → level_id
 * (con id === n) para saber qué nivel produjo cada escritura.
 */
function buildCapturingHandler(): { handler: Handler; derivedReps: Map<number, number> } {
  let blockIdCounter = 500
  const blockLevel = new Map<number, number>() // block_id → n
  const derivedReps = new Map<number, number>() // n → reps aplicado

  const handler: Handler = (table, op, ctx, data) => {
    if (table === "workout_families") return { data: BASE_FAMILY, error: null }
    if (table === "zones") return { data: { code: "Z4" }, error: null }
    if (table === "athlete_levels") return { data: LEVEL_ROWS_N1_N10, error: null }

    if (table === "workout_blocks") {
      if (op === "insert") {
        const d = data as Record<string, unknown>
        const newId = ++blockIdCounter
        const levelId = d?.level_id as number | undefined
        if (levelId !== undefined) blockLevel.set(newId, levelId)
        return { data: { id: newId, level_locked: false }, error: null }
      }
      if (op === "update") return { data: null, error: null }
      if (op === "single") return { data: CANONICAL_BLOCK, error: null } // carga del canónico/semilla
      if (op === "maybeSingle") return { data: null, error: null } // upsertDerivedBlock → insert; regen → skip
      return { data: [], error: null }
    }

    if (table === "workouts") {
      if (op === "insert") {
        const d = data as { block_id?: number; structure?: { steps?: Array<{ reps?: number }> } }
        const level = d?.block_id !== undefined ? blockLevel.get(d.block_id) : undefined
        const reps = d?.structure?.steps?.[0]?.reps
        if (level !== undefined && typeof reps === "number") derivedReps.set(level, reps)
        return { data: { id: (Math.random() * 10000) | 0 }, error: null }
      }
      if (op === "update") return { data: null, error: null }
      if (op === "delete") return { data: null, error: null }
      const blockId = ctx["block_id"] as number | undefined
      if (blockId === CANONICAL_BLOCK_ID) return { data: CANONICAL_PELDANOS, error: null }
      return { data: [], error: null }
    }

    return { data: null, error: null }
  }

  return { handler, derivedReps }
}

describe("propagateFamily — anclaje en N8 (semilla del autor)", () => {
  it("excluye el ancla N8 y genera el resto en ambas direcciones (N10 > N8 > N5)", async () => {
    const { handler, derivedReps } = buildCapturingHandler()
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { anchorLevel: 8 },
    )
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.levelsWritten).toBe(9) // 1..10 salvo el ancla (8)

    // El ancla NO se re-deriva (conserva su volumen: la semilla queda intacta).
    expect(derivedReps.has(8)).toBe(false)
    // Se generan niveles POR ENCIMA del ancla (N9, N10) y por debajo.
    expect(derivedReps.has(9)).toBe(true)
    expect(derivedReps.has(10)).toBe(true)
    expect(derivedReps.size).toBe(9)

    // Z4 (reps, REFERENCE_VALUE=10) anclado en N8: base[N8]=10 (referencia).
    // base[N10]=round(10×1.00/0.84)=12; base[N5]=round(10×0.64/0.84)=8.
    const repsN10 = derivedReps.get(10)!
    const repsN5 = derivedReps.get(5)!
    expect(repsN10).toBe(12)
    expect(repsN5).toBe(8)
    expect(repsN10).toBeGreaterThan(10) // N10 > N8 (referencia = 10)
    expect(repsN5).toBeLessThan(10) //     N5  < N8 (referencia = 10)
    expect(repsN10).toBeGreaterThan(repsN5)

    // Monotonía: reps no decreciente al subir de nivel (entre los derivados).
    const levels = [...derivedReps.keys()].sort((a, b) => a - b)
    let prev = 0
    for (const n of levels) {
      expect(derivedReps.get(n)!).toBeGreaterThanOrEqual(prev)
      prev = derivedReps.get(n)!
    }
  })
})

describe("propagateFamily — anclaje por defecto (N10) = comportamiento histórico", () => {
  it("anchorLevel=10 explícito: deriva N1..N9 y EXCLUYE N10 (la semilla/canónico)", async () => {
    const { handler, derivedReps } = buildCapturingHandler()
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { anchorLevel: 10 },
    )
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.levelsWritten).toBe(9)

    // N10 es la semilla → NO se deriva; N8 SÍ (contraste con el test de ancla=8).
    expect(derivedReps.has(10)).toBe(false)
    expect(derivedReps.has(8)).toBe(true)
    expect(derivedReps.size).toBe(9)
  })

  it("omitir anchorLevel produce el mismo levelsWritten que anchorLevel=10", async () => {
    const noOpts = await propagateFamily(
      FAMILY_ID,
      buildSupabaseFake(buildDefaultHandler()) as unknown as PropagateParam,
    )
    const explicit10 = await propagateFamily(
      FAMILY_ID,
      buildSupabaseFake(buildDefaultHandler()) as unknown as PropagateParam,
      { anchorLevel: 10 },
    )
    expect(noOpts.ok && explicit10.ok).toBe(true)
    if (noOpts.ok && explicit10.ok) {
      expect(explicit10.levelsWritten).toBe(noOpts.levelsWritten)
      expect(explicit10.levelsWritten).toBe(9)
    }
  })
})
