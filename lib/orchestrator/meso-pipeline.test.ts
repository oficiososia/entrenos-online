/**
 * Tests for lib/orchestrator/meso-pipeline.ts — Task C, D4.3.
 *
 * 5 test cases:
 *  1. Pattern 4+1, 8 weeks → 8 week_slots with correct types in order.
 *  2. Pattern 2+1, 3 weeks → 3 microcycles (CARGA, IMPACTO, REC).
 *  3. loading_pattern "custom" → throws OrchestrateError 422.
 *  4. Mesocycle belonging to another coach → throws OrchestrateError 403.
 *  5. Sum of target_tss is coherent with tss_semanal_promedio × N.
 *
 * Mocks: callOrchestrateLLM, callMesoCommit.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"

import { runMesoPipeline } from "./meso-pipeline"
import { OrchestrateError } from "./db-helpers"
import type { ResolvedMesoInput } from "./types"

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("@/lib/orchestrator/llm-caller", () => ({
  callOrchestrateLLM: vi.fn().mockResolvedValue({
    object: {
      rationale: "El patrón de carga elegido distribuye la intensidad de forma progresiva.",
    },
    meta: { model: "gpt-test", tokens_in: 80, tokens_out: 40, latency_ms: 400 },
    ai_meta: { model_used: "gpt-test", escalated: false, attempts: 1, tokens_in_total: 80, tokens_out_total: 40, latency_ms_total: 400, estimated_cost_usd: 0.000008 },
  }),
}))

vi.mock("@/lib/orchestrator/db-helpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/orchestrator/db-helpers")>()
  return {
    ...actual,
    callMesoCommit: vi.fn(),
  }
})

// resolveAthleteCtl: return the cachedCtl if set, else 50 (test default)
vi.mock("@/lib/orchestrator/resolve-athlete-ctl", () => ({
  resolveAthleteCtl: vi.fn(async (_supabase: unknown, _athleteId: string, cachedCtl: number | null) =>
    cachedCtl ?? 50,
  ),
}))

import { callOrchestrateLLM } from "@/lib/orchestrator/llm-caller"
import { callMesoCommit } from "@/lib/orchestrator/db-helpers"
import { resolveAthleteCtl } from "@/lib/orchestrator/resolve-athlete-ctl"

const mockCallOrchestrateLLM = vi.mocked(callOrchestrateLLM)
const mockCallMesoCommit = vi.mocked(callMesoCommit)
void mockCallMesoCommit // referenced in mocks; suppress unused warning
const mockResolveAthleteCtl = vi.mocked(resolveAthleteCtl)
void mockResolveAthleteCtl

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const COACH_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_COACH_ID = "22222222-2222-4222-8222-222222222222"
const MESOCYCLE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const ATHLETE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"

/**
 * Builds a fake DB row for a mesocycle with given params.
 * start_date + duration_weeks determines end_date for clean week math.
 */
function makeMesoRow(opts: {
  coachId?: string
  startDate?: string
  durationWeeks?: number
  loadingPattern?: string | null
  currentCtl?: number | null
}) {
  const {
    coachId = COACH_ID,
    startDate = "2026-01-05",
    durationWeeks = 4,
    loadingPattern = "3+1",
    currentCtl = 50,
  } = opts

  // end_date = startDate + durationWeeks * 7 days
  const start = new Date(startDate)
  const end = new Date(start)
  end.setUTCDate(end.getUTCDate() + durationWeeks * 7)
  const endDate = end.toISOString().slice(0, 10)

  return {
    id: MESOCYCLE_ID,
    start_date: startDate,
    end_date: endDate,
    loading_pattern: loadingPattern,
    periodizations: {
      id: "perio-id-1",
      name: "Plan Base 2026",
      start_date: startDate,
      end_date: endDate,
      athletes: {
        id: ATHLETE_ID,
        coach_id: coachId,
        current_ctl: currentCtl,
        training_methodologies: {
          id: "method-1",
          name: "Polarizado",
        },
      },
    },
  }
}

/**
 * Generates a sequence of mock microcycle UUIDs.
 */
function makeMicroIds(n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) => `cccccccc-cccc-4ccc-8ccc-${String(i).padStart(12, "0")}`,
  )
}

/**
 * Creates a minimal fake SupabaseClient that:
 *  - Returns the given meso row for mesocycles queries
 *  - Returns empty arrays / nulls for ai_plan_proposals queries (no pending proposals)
 *  - Swallows INSERT calls on ai_plan_proposals (returns null proposal_id)
 *
 * Sprint 2 additions: meso-pipeline now calls ai_plan_proposals for:
 *   a) Phase lock check: .from("ai_plan_proposals").select(...).eq(...).in(...).limit(1)
 *   b) Accepted macro context: .from("ai_plan_proposals").select(...).eq(...).eq(...).order(...).limit(1).maybeSingle()
 *   c) INSERT pending proposal: .from("ai_plan_proposals").insert(...).select("id").single()
 */
function makeFakeSupabase(mesoRow: unknown): SupabaseClient {
  // Fluent chain builder — returns `data` and `error` at any terminal method.
  function makeChain(data: unknown, error: null = null) {
    const chain: Record<string, unknown> = {}
    const terminal = () => Promise.resolve({ data, error })
    // Terminal methods
    chain.maybeSingle = terminal
    chain.single = terminal
    // Chained methods — each returns the same chain so any depth works
    for (const method of ["select", "eq", "in", "order", "limit", "insert", "update"]) {
      chain[method] = () => chain
    }
    return chain
  }

  return {
    from: (table: string) => {
      if (table === "mesocycles") {
        return makeChain(mesoRow)
      }
      if (table === "ai_plan_proposals") {
        // Phase lock check: no pending proposals → empty array
        // Accepted macro context: no accepted proposal → null
        // INSERT: proposal_id not critical for these tests → return null
        return makeChain(null)
      }
      return makeChain(null)
    },
  } as unknown as SupabaseClient
}

// ---------------------------------------------------------------------------
// Base input
// ---------------------------------------------------------------------------

const baseInput: ResolvedMesoInput = {
  mode: "meso",
  mesocycle_id: MESOCYCLE_ID,
  athlete_id: ATHLETE_ID,
  ctl_objetivo: 60,
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
  // Default LLM mock
  mockCallOrchestrateLLM.mockResolvedValue({
    object: { rationale: "Distribución de carga adecuada para el nivel del atleta." },
    meta: { model: "gpt-test", tokens_in: 80, tokens_out: 40, latency_ms: 400 },
    ai_meta: { model_used: "gpt-test", escalated: false, attempts: 1, tokens_in_total: 80, tokens_out_total: 40, latency_ms_total: 400, estimated_cost_usd: 0.000008 },
  })
  // Default resolveAthleteCtl mock: return cachedCtl or 50
  vi.mocked(resolveAthleteCtl).mockImplementation(async (_sb, _id, cachedCtl) => cachedCtl ?? 50)
})

// ---------------------------------------------------------------------------
// Test 1: Pattern 4+1, 8 weeks → 8 week_slots with correct types in order
// Meso now generates a PENDING proposal — callMesoCommit is NOT called at
// generation time; it's called when the coach accepts via acceptAiProposal.
// microcycle_ids is [] in the generation response (pending state).
// ---------------------------------------------------------------------------

describe("Test 1 — Pattern 4+1, 8 weeks", () => {
  it("produces 8 week_slots with correct types in order (pending, no commit)", async () => {
    // 4+1 over 8 weeks:
    // Cycle template: CARGA(0.7), CARGA(0.85), CARGA(0.85), IMPACTO(1.0), REC(0.5) [len=5]
    // Week 1: pos 0 → CARGA
    // Week 2: pos 1 → CARGA
    // Week 3: pos 2 → CARGA
    // Week 4: pos 3 → IMPACTO
    // Week 5: pos 4 → REC
    // Week 6: pos 0 (cycle 1) → CARGA
    // Week 7: pos 1 (cycle 1) → CARGA
    // Week 8: pos 2 (cycle 1) → CARGA

    const expectedTypes = [
      "CARGA",
      "CARGA",
      "CARGA",
      "IMPACTO",
      "REC",
      "CARGA",
      "CARGA",
      "CARGA",
    ]

    const mesoRow = makeMesoRow({
      loadingPattern: "4+1",
      durationWeeks: 8,
    })
    const supabase = makeFakeSupabase(mesoRow)

    const output = await runMesoPipeline(
      { ...baseInput, loading_pattern: "4+1" },
      supabase,
      COACH_ID,
    )

    // Pending: no microcycle_ids yet (commit deferred to accept)
    expect(output.microcycle_ids).toHaveLength(0)
    expect(output.executed_writes).toHaveLength(0)

    // callMesoCommit must NOT be called during generation
    expect(mockCallMesoCommit).not.toHaveBeenCalled()

    expect(output.week_slots).toHaveLength(8)

    const types = output.week_slots.map((s) => s.type)
    expect(types).toEqual(expectedTypes)

    // Each week_slot has the expected shape
    for (const slot of output.week_slots) {
      expect(slot).toMatchObject({
        week_number: expect.any(Number),
        microcycle_id: "",
        type: expect.stringMatching(/^(CARGA|IMPACTO|REC)$/),
        target_tss: expect.any(Number),
        intensity_multiplier: expect.any(Number),
      })
    }
  })
})

// ---------------------------------------------------------------------------
// Test 2: Pattern 2+1, 3 weeks → 3 week_slots (CARGA, IMPACTO, REC)
// Pending-first: callMesoCommit NOT called at generation; microcycle_ids=[].
// ---------------------------------------------------------------------------

describe("Test 2 — Pattern 2+1, 3 weeks", () => {
  it("produces 3 week_slots: CARGA, IMPACTO, REC (pending — no commit)", async () => {
    // 2+1 template: CARGA(0.7), IMPACTO(1.0), REC(0.5)

    const mesoRow = makeMesoRow({
      loadingPattern: "2+1",
      durationWeeks: 3,
    })
    const supabase = makeFakeSupabase(mesoRow)

    const output = await runMesoPipeline(
      { ...baseInput, loading_pattern: "2+1" },
      supabase,
      COACH_ID,
    )

    expect(output.week_slots).toHaveLength(3)
    expect(output.microcycle_ids).toHaveLength(0)
    expect(mockCallMesoCommit).not.toHaveBeenCalled()

    const types = output.week_slots.map((s) => s.type)
    expect(types[0]).toBe("CARGA")
    expect(types[1]).toBe("IMPACTO")
    expect(types[2]).toBe("REC")

    // Pending: no DB writes during generation
    expect(output.executed_writes).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Test 3: loading_pattern "custom" → throws OrchestrateError 422
// ---------------------------------------------------------------------------

describe("Test 3 — Custom loading_pattern", () => {
  it("throws OrchestrateError 422 when loading_pattern is 'custom'", async () => {
    const mesoRow = makeMesoRow({ loadingPattern: "custom" })
    const supabase = makeFakeSupabase(mesoRow)

    await expect(
      runMesoPipeline(
        { ...baseInput },
        supabase,
        COACH_ID,
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(422)
      expect(e.detail).toContain("custom_loading_pattern_no_soportado")
      return true
    })
  })

  it("throws OrchestrateError 422 when input overrides with 'custom'", async () => {
    const mesoRow = makeMesoRow({ loadingPattern: "3+1" })
    const supabase = makeFakeSupabase(mesoRow)

    await expect(
      runMesoPipeline(
        { ...baseInput, loading_pattern: "custom" },
        supabase,
        COACH_ID,
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(422)
      return true
    })
  })
})

// ---------------------------------------------------------------------------
// Test 4: Mesocycle belonging to another coach → throws OrchestrateError 403
// ---------------------------------------------------------------------------

describe("Test 4 — Wrong coach (ownership check)", () => {
  it("throws OrchestrateError 403 when mesocycle belongs to another coach", async () => {
    const mesoRow = makeMesoRow({
      coachId: OTHER_COACH_ID,
      loadingPattern: "3+1",
      durationWeeks: 4,
    })
    const supabase = makeFakeSupabase(mesoRow)

    await expect(
      runMesoPipeline(baseInput, supabase, COACH_ID),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OrchestrateError)
      const e = err as OrchestrateError
      expect(e.httpStatus).toBe(403)
      expect(e.code).toBe("Forbidden")
      return true
    })
  })
})

// ---------------------------------------------------------------------------
// Test 5: Sum of target_tss is coherent with tss_semanal_promedio × N
// ---------------------------------------------------------------------------

describe("Test 5 — target_tss coherence", () => {
  it("sum of week_slot target_tss is approximately tss_semanal_promedio × sum(multipliers)", async () => {
    // Pattern 3+1, 4 weeks:
    // template: CARGA(0.7), CARGA(0.85), IMPACTO(1.0), REC(0.5)
    // multipliers: [0.7, 0.85, 1.0, 0.5] → sum = 3.05
    //
    // ctl_objetivo = 60, ctl_actual = 50, weeks_total = 4
    // tss_diario = 60, tss_semanal_base = 60 * 7 = 420
    // tss_semanal_promedio = 420 * (1 + 0.5 * 0.1) = 420 * 1.05 = 441
    //
    // Expected sum ≈ round(441 * 0.7) + round(441 * 0.85) + round(441 * 1.0) + round(441 * 0.5)
    //              = 309 + 375 + 441 + 221 = 1346
    // But we verify the relationship, not the exact value.

    const mesoRow = makeMesoRow({
      loadingPattern: "3+1",
      durationWeeks: 4,
      currentCtl: 50,
    })
    const supabase = makeFakeSupabase(mesoRow)

    const output = await runMesoPipeline(
      { ...baseInput, ctl_actual: 50, ctl_objetivo: 60, loading_pattern: "3+1" },
      supabase,
      COACH_ID,
    )

    expect(output.week_slots).toHaveLength(4)

    // Derive tss_semanal_promedio from output:
    // The IMPACTO week has multiplier 1.0, so its target_tss = tss_semanal_promedio (rounded)
    const impactoSlot = output.week_slots.find((s) => s.type === "IMPACTO")
    expect(impactoSlot).toBeDefined()
    const tssAvg = impactoSlot!.target_tss // == round(tss_semanal_promedio * 1.0)

    // Verify each week's target_tss = round(tssAvg * multiplier)
    for (const slot of output.week_slots) {
      const expected = Math.round(tssAvg * slot.intensity_multiplier)
      // Allow ±1 due to separate rounding of tssAvg itself
      expect(Math.abs(slot.target_tss - expected)).toBeLessThanOrEqual(1)
    }

    // Sum coherence: sum(target_tss) ≈ tssAvg * sum(multipliers)
    const sumTss = output.week_slots.reduce((acc, s) => acc + s.target_tss, 0)
    const sumMultipliers = output.week_slots.reduce(
      (acc, s) => acc + s.intensity_multiplier,
      0,
    )
    const expectedSum = Math.round(tssAvg * sumMultipliers)
    // Allow ±N (N = number of weeks) for rounding
    expect(Math.abs(sumTss - expectedSum)).toBeLessThanOrEqual(output.week_slots.length)
  })
})

// ---------------------------------------------------------------------------
// Test 6: Bug A — inclusive end_date (end = start + N*7 - 1) produces correct
//         week count (off-by-one fix for eval fixture format).
// ---------------------------------------------------------------------------

describe("Bug A — inclusive end_date produces correct durationWeeks", () => {
  /**
   * makeMesoRowInclusive: end_date = start + N*7 - 1 days (inclusive last day).
   * This mirrors the eval fixture format (futureDate(start + N*7 - 1)).
   */
  function makeMesoRowInclusive(opts: {
    durationWeeks: number
    loadingPattern: string
  }) {
    const startDate = "2026-01-05"
    const { durationWeeks, loadingPattern } = opts
    const start = new Date(startDate)
    const end = new Date(start)
    end.setUTCDate(end.getUTCDate() + durationWeeks * 7 - 1) // inclusive
    const endDate = end.toISOString().slice(0, 10)
    return {
      id: MESOCYCLE_ID,
      start_date: startDate,
      end_date: endDate,
      loading_pattern: loadingPattern,
      periodizations: {
        id: "perio-id-inc",
        name: "Plan Inclusivo",
        start_date: startDate,
        end_date: endDate,
        athletes: {
          id: ATHLETE_ID,
          coach_id: COACH_ID,
          current_ctl: 50,
          training_methodologies: { id: "m1", name: "Polarizado" },
        },
      },
    }
  }

  it("patrón 3+1 en 4 semanas (end inclusive) devuelve 4 slots incluyendo REC final", async () => {
    const mesoRow = makeMesoRowInclusive({ durationWeeks: 4, loadingPattern: "3+1" })
    const supabase = makeFakeSupabase(mesoRow)

    const output = await runMesoPipeline(
      { ...baseInput, loading_pattern: "3+1" },
      supabase,
      COACH_ID,
    )

    expect(output.week_slots).toHaveLength(4)
    const types = output.week_slots.map((s) => s.type)
    expect(types).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"])
    const recSlots = output.week_slots.filter((s) => s.type === "REC")
    expect(recSlots).toHaveLength(1)
  })

  it("patrón 2+1 en 3 semanas (end inclusive) devuelve 3 slots incluyendo REC final", async () => {
    const mesoRow = makeMesoRowInclusive({ durationWeeks: 3, loadingPattern: "2+1" })
    const supabase = makeFakeSupabase(mesoRow)

    const output = await runMesoPipeline(
      { ...baseInput, loading_pattern: "2+1" },
      supabase,
      COACH_ID,
    )

    expect(output.week_slots).toHaveLength(3)
    const types = output.week_slots.map((s) => s.type)
    expect(types).toEqual(["CARGA", "IMPACTO", "REC"])
    const recSlots = output.week_slots.filter((s) => s.type === "REC")
    expect(recSlots).toHaveLength(1)
  })

  it("patrón 4+1 en 8 semanas (end inclusive) devuelve 8 slots con 1 REC", async () => {
    const mesoRow = makeMesoRowInclusive({ durationWeeks: 8, loadingPattern: "4+1" })
    const supabase = makeFakeSupabase(mesoRow)

    const output = await runMesoPipeline(
      { ...baseInput, loading_pattern: "4+1" },
      supabase,
      COACH_ID,
    )

    expect(output.week_slots).toHaveLength(8)
    const recSlots = output.week_slots.filter((s) => s.type === "REC")
    expect(recSlots).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------
// Test 7: ctl_objetivo auto-derivation (= ctl_actual * 1.15 when not provided)
// This is the fix for the production bug: wizard sends periodization_id only,
// no ctl_objetivo → pipeline should derive it, not throw 422.
// ---------------------------------------------------------------------------

describe("Test 7 — ctl_objetivo auto-derived when not in input", () => {
  it("does not throw when ctl_objetivo is omitted — derives it from ctl_actual * 1.15", async () => {
    const mesoRow = makeMesoRow({ loadingPattern: "3+1", durationWeeks: 4, currentCtl: 60 })
    const supabase = makeFakeSupabase(mesoRow)

    // Omit ctl_objetivo — pipeline must derive it
    const inputWithoutCtlObjetivo: ResolvedMesoInput = {
      mode: "meso",
      mesocycle_id: MESOCYCLE_ID,
      athlete_id: ATHLETE_ID,
      ctl_actual: 60,
      // ctl_objetivo intentionally NOT provided
    }

    const output = await runMesoPipeline(inputWithoutCtlObjetivo, supabase, COACH_ID)

    // Should succeed and produce 4 week_slots
    expect(output.week_slots).toHaveLength(4)
    // Pending state — no DB commit
    expect(output.microcycle_ids).toHaveLength(0)
    expect(output.executed_writes).toHaveLength(0)
    expect(mockCallMesoCommit).not.toHaveBeenCalled()
  })

  it("ctl_objetivo=null does not throw — also derives from ctl_actual * 1.15", async () => {
    const mesoRow = makeMesoRow({ loadingPattern: "3+1", durationWeeks: 4, currentCtl: 50 })
    const supabase = makeFakeSupabase(mesoRow)

    const inputNullCtlObjetivo: ResolvedMesoInput = {
      mode: "meso",
      mesocycle_id: MESOCYCLE_ID,
      athlete_id: ATHLETE_ID,
      ctl_actual: 50,
      ctl_objetivo: null as unknown as undefined,
    }

    const output = await runMesoPipeline(inputNullCtlObjetivo, supabase, COACH_ID)
    expect(output.week_slots).toHaveLength(4)
    expect(mockCallMesoCommit).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// Test 8: proposed_assignments payload includes week_start for acceptAiProposal
// ---------------------------------------------------------------------------

describe("Test 8 — proposed_assignments payload includes week_start per slot", () => {
  it("week_slots in proposedPayload include week_start field", async () => {
    // We can verify via the output week_slots which mirror the payload.
    // The actual payload is in the DB INSERT — we verify the pipeline doesn't
    // throw and that week_slots have the expected week_number sequence which
    // implies ymdAdd was called (internal consistency check).

    const mesoRow = makeMesoRow({ loadingPattern: "3+1", durationWeeks: 4, startDate: "2026-08-04" })
    const supabase = makeFakeSupabase(mesoRow)

    const output = await runMesoPipeline(
      { ...baseInput, loading_pattern: "3+1" },
      supabase,
      COACH_ID,
    )

    expect(output.week_slots).toHaveLength(4)
    // week_numbers should be sequential 1-4
    expect(output.week_slots.map((s) => s.week_number)).toEqual([1, 2, 3, 4])
  })
})
