/**
 * Tests for lib/orchestrator/db-helpers.ts
 *
 * Pattern: minimal fake Supabase client that simulates supabase.rpc()
 * returning either an error object or a success data payload, matching
 * the fluent-fake pattern established in lib/athletes/field-actions.test.ts.
 *
 * Covers (Task F acceptance criteria):
 *  1. rpc P0001 error → OrchestrateError(403, "Forbidden")  [macro]
 *  2. rpc P0002 error → OrchestrateError(409, "AssignmentsExist")  [micro]
 *  3. rpc success → returns parsed IDs  [macro]
 *  4. rpc P0001 error → OrchestrateError(403)  [meso]
 *  5. rpc success → microcycle_ids  [meso]
 *  6. rpc success → assignment_ids  [micro]
 *  7. Unexpected DB error → OrchestrateError(500, "DbError")
 *  8. rpc P0006 error → OrchestrateError(409, "ProtectedDataExists")
 *     [meso, macro] — guarda anti-borrado de datos con rastro humano
 *     (20260812150000_guard_orchestrate_meso_commit_protected_data.sql)
 */

import { describe, it, expect } from "vitest"
import {
  callMacroCommit,
  callMacroMaterialize,
  callMesoCommit,
  callMicroCommit,
  OrchestrateError,
} from "./db-helpers"
import type {
  MacroCommitParams,
  MacroMaterializeParams,
  MesoCommitParams,
  MicroCommitParams,
} from "./db-helpers"
import type { SupabaseClient } from "@supabase/supabase-js"

// ---------------------------------------------------------------------------
// Fake Supabase factory
// ---------------------------------------------------------------------------

interface RpcResult {
  data: unknown
  error: { code?: string; message?: string } | null
}

/**
 * Builds a minimal fake SupabaseClient whose only operative method is rpc().
 * The rpc function immediately resolves with the provided result.
 */
function makeFakeSupabase(rpcResult: RpcResult): SupabaseClient {
  return {
    rpc: (_name: string, _params?: unknown) => Promise.resolve(rpcResult),
  } as unknown as SupabaseClient
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const COACH_ID = "11111111-1111-4111-8111-111111111111"
const ATHLETE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const MESOCYCLE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const MICROCYCLE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const PERIO_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
const MESO_ID_1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
const MESO_ID_2 = "ffffffff-ffff-4fff-8fff-ffffffffffff"
const MICRO_ID_1 = "00000000-0000-4000-8000-000000000001"
const MICRO_ID_2 = "00000000-0000-4000-8000-000000000002"
const ASSIGN_ID_1 = "11111111-1111-4111-8111-000000000001"
const ASSIGN_ID_2 = "11111111-1111-4111-8111-000000000002"

const baseMacroParams: MacroCommitParams = {
  p_coach_id: COACH_ID,
  p_athlete_id: ATHLETE_ID,
  p_name: "Plan Anual 2026",
  p_start_date: "2026-01-01",
  p_end_date: "2026-12-31",
  p_mesocycles: [
    { phase_id: 1, start_date: "2026-01-01", end_date: "2026-03-31", order_index: 0 },
    { phase_id: 2, start_date: "2026-04-01", end_date: "2026-06-30", order_index: 1 },
  ],
}

const baseMesoParams: MesoCommitParams = {
  p_coach_id: COACH_ID,
  p_mesocycle_id: MESOCYCLE_ID,
  p_microcycles: [
    { week_start: "2026-01-01", microcycle_type: "CARGA", target_tss: 400 },
    { week_start: "2026-01-08", microcycle_type: "IMPACTO", target_tss: 500 },
    { week_start: "2026-01-15", microcycle_type: "CARGA", target_tss: 420 },
    { week_start: "2026-01-22", microcycle_type: "REC", target_tss: 200 },
  ],
}

const PROPOSAL_ID = "22222222-2222-4222-8222-222222222222"

const baseMacroMaterializeParams: MacroMaterializeParams = {
  p_proposal_id: PROPOSAL_ID,
  p_coach_id: COACH_ID,
}

const baseMicroParams: MicroCommitParams = {
  p_coach_id: COACH_ID,
  p_microcycle_id: MICROCYCLE_ID,
  p_assignments: [
    { scheduled_date: "2026-01-02", workout_id: 101, planned_tss: 80 },
    { scheduled_date: "2026-01-04", workout_id: 205, planned_tss: 60 },
  ],
}

// ---------------------------------------------------------------------------
// callMacroCommit tests
// ---------------------------------------------------------------------------

describe("callMacroCommit", () => {
  it("P0001 error → throws OrchestrateError(403, 'Forbidden')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0001", message: "forbidden" },
    })

    await expect(callMacroCommit(supabase, baseMacroParams)).rejects.toThrow(
      OrchestrateError,
    )

    try {
      await callMacroCommit(supabase, baseMacroParams)
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(403)
      expect(e.code).toBe("Forbidden")
    }
  })

  it("success → returns periodization_id and mesocycle_ids", async () => {
    const supabase = makeFakeSupabase({
      data: { periodization_id: PERIO_ID, mesocycle_ids: [MESO_ID_1, MESO_ID_2] },
      error: null,
    })

    const result = await callMacroCommit(supabase, baseMacroParams)

    expect(result.periodization_id).toBe(PERIO_ID)
    expect(result.mesocycle_ids).toEqual([MESO_ID_1, MESO_ID_2])
  })

  it("unexpected DB error → throws OrchestrateError(500, 'DbError')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "42P01", message: "relation does not exist" },
    })

    try {
      await callMacroCommit(supabase, baseMacroParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(500)
      expect(e.code).toBe("DbError")
    }
  })

  it("success with empty mesocycle_ids array", async () => {
    const supabase = makeFakeSupabase({
      data: { periodization_id: PERIO_ID, mesocycle_ids: [] },
      error: null,
    })

    const result = await callMacroCommit(supabase, { ...baseMacroParams, p_mesocycles: [] })
    expect(result.periodization_id).toBe(PERIO_ID)
    expect(result.mesocycle_ids).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// callMesoCommit tests
// ---------------------------------------------------------------------------

describe("callMesoCommit", () => {
  it("P0001 error → throws OrchestrateError(403, 'Forbidden')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0001", message: "forbidden" },
    })

    try {
      await callMesoCommit(supabase, baseMesoParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(403)
      expect(e.code).toBe("Forbidden")
    }
  })

  it("success → returns microcycle_ids", async () => {
    const supabase = makeFakeSupabase({
      data: { microcycle_ids: [MICRO_ID_1, MICRO_ID_2] },
      error: null,
    })

    const result = await callMesoCommit(supabase, baseMesoParams)

    expect(result.microcycle_ids).toEqual([MICRO_ID_1, MICRO_ID_2])
  })

  it("unexpected DB error → throws OrchestrateError(500, 'DbError')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { message: "connection timeout" },
    })

    try {
      await callMesoCommit(supabase, baseMesoParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(500)
      expect(e.detail).toBe("connection timeout")
    }
  })

  // P0006: raised by the guard added in 20260812150000_guard_orchestrate_
  // meso_commit_protected_data.sql — the mesocycle's microcycles have
  // athlete/coach data that the replace-and-recreate would destroy.
  it("P0006 error → throws OrchestrateError(409, 'ProtectedDataExists')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: {
        code: "P0006",
        message:
          "No se puede recomprometer: 1 microciclo(s) de este mesociclo tienen datos del atleta (estado, RPE, sensación, TSS real, completado) o ediciones manuales del entrenador que se perderían. Revísalos o bórralos a mano antes de recomprometer este mesociclo.",
      },
    })

    try {
      await callMesoCommit(supabase, baseMesoParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(409)
      expect(e.code).toBe("ProtectedDataExists")
      // A diferencia de P0002 (canned string), aquí SÍ se propaga el mensaje
      // real: es el que le dice al coach CUÁNTOS microciclos bloquean y por
      // qué — perderlo lo dejaría "atascado sin saber por qué".
      expect(e.detail).toContain("1 microciclo")
    }
  })

  it("P0006 error with no protected microcycles found falls back to a clear default", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0006" },
    })

    try {
      await callMesoCommit(supabase, baseMesoParams)
      throw new Error("should have thrown")
    } catch (err) {
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(409)
      expect(e.code).toBe("ProtectedDataExists")
      expect(e.detail).toBe("Este mesociclo tiene datos del atleta o del entrenador que se perderían")
    }
  })
})

// ---------------------------------------------------------------------------
// callMacroMaterialize tests
// ---------------------------------------------------------------------------

describe("callMacroMaterialize", () => {
  it("success → returns mesocycle_ids", async () => {
    const supabase = makeFakeSupabase({
      data: { mesocycle_ids: [MESO_ID_1, MESO_ID_2] },
      error: null,
    })

    const result = await callMacroMaterialize(supabase, baseMacroMaterializeParams)

    expect(result.mesocycle_ids).toEqual([MESO_ID_1, MESO_ID_2])
  })

  it("P0001 error → throws OrchestrateError(403, 'Forbidden')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0001", message: "forbidden" },
    })

    try {
      await callMacroMaterialize(supabase, baseMacroMaterializeParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(403)
      expect(e.code).toBe("Forbidden")
    }
  })

  // Blast radius mayor que callMesoCommit: este DELETE se lleva TODOS los
  // mesociclos de la periodización, no solo uno — mismo P0006, misma guarda
  // (fn_protected_microcycle_ids), ver 20260812150000_guard_orchestrate_
  // meso_commit_protected_data.sql.
  it("P0006 error → throws OrchestrateError(409, 'ProtectedDataExists')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: {
        code: "P0006",
        message:
          "No se puede materializar: 2 microciclo(s) de esta periodización tienen datos del atleta (estado, RPE, sensación, TSS real, completado) o ediciones manuales del entrenador que se perderían. Revísalos o bórralos a mano antes de aceptar esta propuesta de macrociclo.",
      },
    })

    try {
      await callMacroMaterialize(supabase, baseMacroMaterializeParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(409)
      expect(e.code).toBe("ProtectedDataExists")
      expect(e.detail).toContain("2 microciclo")
    }
  })
})

// ---------------------------------------------------------------------------
// callMicroCommit tests
// ---------------------------------------------------------------------------

describe("callMicroCommit", () => {
  it("P0001 error → throws OrchestrateError(403, 'Forbidden')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0001", message: "forbidden" },
    })

    try {
      await callMicroCommit(supabase, baseMicroParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(403)
      expect(e.code).toBe("Forbidden")
    }
  })

  it("P0002 error → throws OrchestrateError(409, 'AssignmentsExist')", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0002", message: "assignments_exist" },
    })

    try {
      await callMicroCommit(supabase, baseMicroParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(409)
      expect(e.code).toBe("AssignmentsExist")
    }
  })

  it("success → returns assignment_ids", async () => {
    const supabase = makeFakeSupabase({
      data: { assignment_ids: [ASSIGN_ID_1, ASSIGN_ID_2] },
      error: null,
    })

    const result = await callMicroCommit(supabase, baseMicroParams)

    expect(result.assignment_ids).toEqual([ASSIGN_ID_1, ASSIGN_ID_2])
  })

  it("P0002 error message is user-friendly, no PG internals leaked", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0002", message: "assignments_exist" },
    })

    try {
      await callMicroCommit(supabase, baseMicroParams)
    } catch (err) {
      const e = err as OrchestrateError
      // The detail should not contain raw PG error messages
      expect(e.detail).toBe("Microcycle already has assignments")
      expect(e.detail).not.toContain("assignments_exist")
    }
  })

  it("success with single assignment → assignment_ids has one entry", async () => {
    const supabase = makeFakeSupabase({
      data: { assignment_ids: [ASSIGN_ID_1] },
      error: null,
    })

    const result = await callMicroCommit(supabase, {
      ...baseMicroParams,
      p_assignments: [{ scheduled_date: "2026-01-02", workout_id: 101, planned_tss: 75 }],
    })

    expect(result.assignment_ids).toHaveLength(1)
    expect(result.assignment_ids[0]).toBe(ASSIGN_ID_1)
  })
})

// ---------------------------------------------------------------------------
// OrchestrateError class tests
// ---------------------------------------------------------------------------

describe("OrchestrateError", () => {
  it("extends Error and sets httpStatus, code, detail", () => {
    const err = new OrchestrateError(403, "Forbidden", "not your resource")
    expect(err).toBeInstanceOf(Error)
    expect(err).toBeInstanceOf(OrchestrateError)
    expect(err.httpStatus).toBe(403)
    expect(err.code).toBe("Forbidden")
    expect(err.detail).toBe("not your resource")
    expect(err.message).toBe("not your resource")
    expect(err.name).toBe("OrchestrateError")
  })

  it("message falls back to code when no detail provided", () => {
    const err = new OrchestrateError(409, "AssignmentsExist")
    expect(err.message).toBe("AssignmentsExist")
    expect(err.detail).toBeUndefined()
  })

  it("accepts extra metadata", () => {
    const err = new OrchestrateError(422, "QualityGateFailed", "score too low", {
      quality_score: 45,
      threshold: 60,
    })
    expect(err.extra).toEqual({ quality_score: 45, threshold: 60 })
  })
})
