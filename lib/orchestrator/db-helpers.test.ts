/**
 * Tests for lib/orchestrator/db-helpers.ts
 *
 * Pattern: minimal fake Supabase client that simulates supabase.rpc()
 * returning either an error object or a success data payload, matching
 * the fluent-fake pattern established in lib/athletes/field-actions.test.ts.
 *
 * Covers (Task F acceptance criteria; `callMacroCommit` retirado en la
 * demolición D4 2026-08-21, `callMacroMaterialize` y `callMicroCommit` con
 * sus RPC en el lote 5 de BD, 2026-10-11):
 *  1. rpc P0001 error → OrchestrateError(403)  [meso]
 *  2. rpc P0002 error → OrchestrateError(409, "AssignmentsExist")  [meso]
 *  3. rpc success → microcycle_ids  [meso]
 *  4. Unexpected DB error → OrchestrateError(500, "DbError")
 *  5. rpc P0006 error → OrchestrateError(409, "ProtectedDataExists")
 *     [meso] — guarda anti-borrado de datos con rastro humano
 *     (20260812150000_guard_orchestrate_meso_commit_protected_data.sql)
 */

import { describe, it, expect } from "vitest"
import { callMesoCommit, OrchestrateError } from "./db-helpers"
import type { MesoCommitParams } from "./db-helpers"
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
const MESOCYCLE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const MICRO_ID_1 = "00000000-0000-4000-8000-000000000001"
const MICRO_ID_2 = "00000000-0000-4000-8000-000000000002"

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

  it("P0002 error → throws OrchestrateError(409, 'AssignmentsExist') sin filtrar el texto de Postgres", async () => {
    const supabase = makeFakeSupabase({
      data: null,
      error: { code: "P0002", message: "assignments exist for microcycle_id=xyz" },
    })

    try {
      await callMesoCommit(supabase, baseMesoParams)
      throw new Error("should have thrown")
    } catch (err) {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(409)
      expect(e.code).toBe("AssignmentsExist")
      expect(e.detail).toBe("Microcycle already has assignments")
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
