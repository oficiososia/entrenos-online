/**
 * Tests para acceptStructure / rejectProposal (server actions de bulk regenerate).
 *
 * Patrón idéntico a `new-piece-actions.test.ts` y `blocks/[blockId]/actions.test.ts`:
 *   - vi.mock para requireUser, next/cache y supabase server
 *   - fake supabase fluent client con trace de updates
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "user-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "user-123" })),
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

let fixture: Fixture = emptyFixture()
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fixture)),
}))

import { acceptStructure, rejectProposal } from "./actions"

/* -------------------------------------------------------------------------- */
/* Fake supabase fluent                                                         */
/* -------------------------------------------------------------------------- */

interface BlockRow {
  id: number
  structure: unknown
}

interface UpdateCall {
  table: string
  values: Record<string, unknown>
  filters: Array<{ kind: "eq" | "is"; col: string; val: unknown }>
}

interface Fixture {
  blocks: BlockRow[]
  updates: UpdateCall[]
  errorOnUpdate?: string
}

function emptyFixture(): Fixture {
  return { blocks: [], updates: [] }
}

function makeSupabase(fx: Fixture) {
  function builder(table: string) {
    const filters: Array<{ kind: "eq" | "is"; col: string; val: unknown }> = []
    let pendingUpdate: Record<string, unknown> | null = null

    const exec = () => {
      if (pendingUpdate !== null) {
        if (fx.errorOnUpdate) {
          return Promise.resolve({
            data: null,
            error: { message: fx.errorOnUpdate },
          })
        }
        fx.updates.push({
          table,
          values: pendingUpdate,
          filters: [...filters],
        })
        // Apply filters to find affected rows
        let affected = fx.blocks
        for (const f of filters) {
          if (f.kind === "eq") {
            affected = affected.filter(
              (b) => (b as unknown as Record<string, unknown>)[f.col] === f.val,
            )
          } else if (f.kind === "is") {
            // .is("col", null) → col IS NULL
            affected = affected.filter((b) => {
              const v = (b as unknown as Record<string, unknown>)[f.col]
              return f.val === null ? v === null : v === f.val
            })
          }
        }
        // Mutate rows + collect ids returned by .select("id")
        const ids = affected.map((row) => {
          Object.assign(row, pendingUpdate)
          return { id: row.id }
        })
        return Promise.resolve({ data: ids, error: null })
      }
      return Promise.resolve({ data: [], error: null })
    }

    const builderApi = {
      update(values: Record<string, unknown>) {
        pendingUpdate = values
        return builderApi
      },
      eq(col: string, val: unknown) {
        filters.push({ kind: "eq", col, val })
        return builderApi
      },
      is(col: string, val: unknown) {
        filters.push({ kind: "is", col, val })
        return builderApi
      },
      select(_cols: string) {
        void _cols
        return builderApi
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected)
      },
    }
    return builderApi
  }
  return { from: (t: string) => builder(t) }
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const VALID_STRUCTURE = {
  version: 1 as const,
  steps: [
    {
      type: "interval" as const,
      target: { zone: "Z1" as const },
      duration_s: 600,
    },
    {
      type: "repeat" as const,
      reps: 4,
      children: [
        {
          type: "interval" as const,
          target: { zone: "Z4" as const },
          duration_s: 480,
        },
        {
          type: "interval" as const,
          target: { zone: "Z1" as const },
          duration_s: 120,
        },
      ],
    },
    {
      type: "interval" as const,
      target: { zone: "Z1" as const },
      duration_s: 300,
    },
  ],
}

beforeEach(() => {
  fixture = emptyFixture()
  vi.clearAllMocks()
})

/* -------------------------------------------------------------------------- */
/* acceptStructure                                                              */
/* -------------------------------------------------------------------------- */

describe("acceptStructure", () => {
  it("persiste structure cuando structure IS NULL (happy path)", async () => {
    fixture.blocks = [{ id: 42, structure: null }]

    const result = await acceptStructure({
      block_id: 42,
      structure: VALID_STRUCTURE,
    })

    expect(result).toEqual({ ok: true })
    expect(fixture.updates).toHaveLength(1)
    expect(fixture.updates[0].table).toBe("workout_blocks")
    expect(fixture.updates[0].values.structure).toEqual(VALID_STRUCTURE)
    // Defensive filter: must include eq(id) AND is(structure, null)
    const filterCols = fixture.updates[0].filters.map((f) => `${f.kind}:${f.col}`)
    expect(filterCols).toContain("eq:id")
    expect(filterCols).toContain("is:structure")
    // El bloque ahora tiene la structure aplicada (mutación in-place del fake).
    expect(fixture.blocks[0].structure).toEqual(VALID_STRUCTURE)
  })

  it("rechaza si el bloque ya tiene structure (rowcount=0)", async () => {
    fixture.blocks = [{ id: 42, structure: { version: 1, steps: [] } }]

    const result = await acceptStructure({
      block_id: 42,
      structure: VALID_STRUCTURE,
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/ya tiene estructura|no existe/i)
    }
    // Update se INTENTÓ (el fake registra la llamada) pero ningún row matchea
    // el filtro `is(structure, null)`, así que la structure original se mantiene.
    expect(fixture.blocks[0].structure).toEqual({ version: 1, steps: [] })
  })

  it("rechaza si el bloque no existe", async () => {
    fixture.blocks = []
    const result = await acceptStructure({
      block_id: 999,
      structure: VALID_STRUCTURE,
    })
    expect(result.ok).toBe(false)
  })

  it("rechaza structure malformada (zod fails)", async () => {
    fixture.blocks = [{ id: 42, structure: null }]
    // Falta `version`: invalida el shape.
    const result = await acceptStructure({
      block_id: 42,
      structure: { steps: [] },
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBeTruthy()
    }
    // No debe haberse ejecutado UPDATE.
    expect(fixture.updates).toHaveLength(0)
  })

  it("retorna error legible si supabase falla", async () => {
    fixture.blocks = [{ id: 42, structure: null }]
    fixture.errorOnUpdate = "connection refused"

    const result = await acceptStructure({
      block_id: 42,
      structure: VALID_STRUCTURE,
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/no se pudo guardar|inténtalo/i)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* rejectProposal                                                              */
/* -------------------------------------------------------------------------- */

describe("rejectProposal", () => {
  it("no toca DB y devuelve ok", async () => {
    fixture.blocks = [{ id: 42, structure: null }]
    const result = await rejectProposal({ block_id: 42 })
    expect(result).toEqual({ ok: true })
    expect(fixture.updates).toHaveLength(0)
    // El bloque sigue intacto.
    expect(fixture.blocks[0].structure).toBeNull()
  })

  it("valida block_id (debe ser entero positivo)", async () => {
    const bad = await rejectProposal({ block_id: -1 })
    expect(bad.ok).toBe(false)
  })
})
