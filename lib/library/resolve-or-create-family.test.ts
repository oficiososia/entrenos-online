/**
 * Tests para lib/library/resolve-or-create-family.ts (F3)
 *
 * Usa un Supabase fake chainable idéntico al patrón de propagate-family.test.ts.
 * Cubre:
 * - Familia nueva: insert + vinculación del bloque canónico
 * - Familia existente: solo actualiza canonical_block_id y updated_at (NO scaling_rule)
 * - Error al crear familia → ok:false
 * - Error al vincular family_id al bloque → ok:false
 * - Devuelve el familyId correcto en ambos casos (nueva / existente)
 */

import { describe, it, expect } from "vitest"
import { resolveOrCreateFamily } from "@/lib/library/resolve-or-create-family"

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const PARAMS = {
  disciplineId: 1,
  zoneId: 4,
  objectiveId: 2,
  ownerUserId: "user-uuid-0001",
  canonicalBlockId: 100,
}

const EXISTING_FAMILY_ID = "family-uuid-existing-001"
const NEW_FAMILY_ID = "family-uuid-new-002"

/* -------------------------------------------------------------------------- */
/* Fake Supabase builder                                                        */
/* -------------------------------------------------------------------------- */

type Op = "single" | "maybeSingle" | "list" | "insert" | "update" | "delete"
type Handler = (table: string, op: Op, ctx: Record<string, unknown>, data?: unknown) => unknown

function buildFake(handler: Handler) {
  function selectChain(table: string, ctx: Record<string, unknown>) {
    const chain = {
      eq(col: string, val: unknown) { ctx[col] = val; return chain },
      single() { return Promise.resolve(handler(table, "single", { ...ctx })) },
      maybeSingle() { return Promise.resolve(handler(table, "maybeSingle", { ...ctx })) },
    }
    return chain
  }

  function insertChain(table: string, data: unknown) {
    const result = handler(table, "insert", {}, data)
    return {
      select(..._args: unknown[]) {
        return {
          single() { return Promise.resolve(result) },
          maybeSingle() { return Promise.resolve(result) },
        }
      },
    }
  }

  function updateChain(table: string, data: unknown) {
    const result = handler(table, "update", {}, data)
    const chain: Record<string, unknown> = {
      eq(_col: string, _val: unknown) { return chain },
      is(_col: string, _val: unknown) { return chain },
    }
    // Spread the result to surface .error
    Object.assign(chain, result)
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
          return updateChain(table, data)
        },
      }
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers de escenarios                                                       */
/* -------------------------------------------------------------------------- */

/** Escenario: familia NO existe → se inserta. */
function buildHandlerNoExisting(opts: { insertError?: string; blockUpdateError?: string } = {}): Handler {
  return (table, op, _ctx, _data) => {
    if (table === "workout_families") {
      if (op === "maybeSingle") return { data: null, error: null }
      if (op === "insert") {
        if (opts.insertError) return { data: null, error: { message: opts.insertError } }
        return { data: { id: NEW_FAMILY_ID }, error: null }
      }
    }
    if (table === "workout_blocks") {
      if (op === "update") {
        if (opts.blockUpdateError) return { error: { message: opts.blockUpdateError } }
        return { error: null }
      }
    }
    return { data: null, error: null }
  }
}

/** Escenario: familia YA existe → solo update. */
function buildHandlerExisting(opts: { updateError?: string; blockUpdateError?: string } = {}): Handler {
  let updatedCanonical: unknown = null
  return (table, op, _ctx, data) => {
    if (table === "workout_families") {
      if (op === "maybeSingle") return { data: { id: EXISTING_FAMILY_ID }, error: null }
      if (op === "update") {
        if (opts.updateError) return { error: { message: opts.updateError } }
        updatedCanonical = (data as Record<string, unknown>)?.canonical_block_id
        return { error: null }
      }
    }
    if (table === "workout_blocks") {
      if (op === "update") {
        if (opts.blockUpdateError) return { error: { message: opts.blockUpdateError } }
        return { error: null }
      }
    }
    // Devolver el canonical para poder inspeccionarlo en tests
    void updatedCanonical
    return { data: null, error: null }
  }
}

type Param = Parameters<typeof resolveOrCreateFamily>[0]

/* -------------------------------------------------------------------------- */
/* Tests: familia nueva                                                        */
/* -------------------------------------------------------------------------- */

describe("resolveOrCreateFamily — familia nueva", () => {
  it("retorna ok:true con el familyId insertado", async () => {
    const supabase = buildFake(buildHandlerNoExisting())
    const result = await resolveOrCreateFamily(supabase as unknown as Param, PARAMS)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.familyId).toBe(NEW_FAMILY_ID)
  })

  it("ok:false cuando la inserción falla", async () => {
    const supabase = buildFake(buildHandlerNoExisting({ insertError: "unique constraint" }))
    const result = await resolveOrCreateFamily(supabase as unknown as Param, PARAMS)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/familia/i)
  })

  it("ok:false cuando el vínculo al bloque falla", async () => {
    const supabase = buildFake(buildHandlerNoExisting({ blockUpdateError: "permission denied" }))
    const result = await resolveOrCreateFamily(supabase as unknown as Param, PARAMS)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/family_id/i)
  })
})

/* -------------------------------------------------------------------------- */
/* Tests: familia existente                                                    */
/* -------------------------------------------------------------------------- */

describe("resolveOrCreateFamily — familia existente", () => {
  it("retorna ok:true con el familyId existente", async () => {
    const supabase = buildFake(buildHandlerExisting())
    const result = await resolveOrCreateFamily(supabase as unknown as Param, PARAMS)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.familyId).toBe(EXISTING_FAMILY_ID)
  })

  it("ok:false cuando el update de la familia falla", async () => {
    const supabase = buildFake(buildHandlerExisting({ updateError: "connection refused" }))
    const result = await resolveOrCreateFamily(supabase as unknown as Param, PARAMS)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/familia/i)
  })

  it("ok:false cuando el vínculo al bloque falla (familia existente)", async () => {
    const supabase = buildFake(buildHandlerExisting({ blockUpdateError: "rls violation" }))
    const result = await resolveOrCreateFamily(supabase as unknown as Param, PARAMS)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/family_id/i)
  })
})

/* -------------------------------------------------------------------------- */
/* Tests: invariantes del contrato                                             */
/* -------------------------------------------------------------------------- */

describe("resolveOrCreateFamily — contrato", () => {
  it("no sobreescribe scaling_rule al actualizar familia existente (path update no incluye scaling_rule)", async () => {
    // El handler de update captura los datos enviados.
    const updatedData: Record<string, unknown>[] = []
    const handler: Handler = (table, op, _ctx, data) => {
      if (table === "workout_families") {
        if (op === "maybeSingle") return { data: { id: EXISTING_FAMILY_ID }, error: null }
        if (op === "update") {
          updatedData.push(data as Record<string, unknown>)
          return { error: null }
        }
      }
      if (table === "workout_blocks" && op === "update") return { error: null }
      return { data: null, error: null }
    }
    const supabase = buildFake(handler)
    await resolveOrCreateFamily(supabase as unknown as Param, PARAMS)

    // El update de workout_families no debe incluir scaling_rule.
    const famUpdate = updatedData[0]
    expect(famUpdate).toBeDefined()
    expect("scaling_rule" in (famUpdate ?? {})).toBe(false)
    // Sí debe incluir canonical_block_id y updated_at.
    expect(famUpdate?.canonical_block_id).toBe(PARAMS.canonicalBlockId)
    expect(typeof famUpdate?.updated_at).toBe("string")
  })
})
