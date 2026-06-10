/**
 * Tests for lib/orchestrator/micro-pipeline.ts (D4.3 Task D).
 *
 * Acceptance criteria:
 *   1. CARGA valid + persist:true  → 3-5 assignments, callMicroCommit called
 *   2. persist:false               → rpc NOT called, dry_run:true
 *   3. LLM returns unknown workout_id → 422 "hallucination_detected"
 *   4. TSS sum > target×1.2        → 422 "tss_budget_exceeded"
 *   5. Microcycle already with assignments → 409
 *
 * All heavy dependencies are mocked:
 *   - callOrchestrateLLM  (lib/orchestrator/llm-caller)
 *   - fetchSuggestedWorkouts (lib/periodization/queries)
 *   - callMicroCommit (lib/orchestrator/db-helpers)
 */

import { describe, it, expect, vi, beforeEach } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"

// ---------------------------------------------------------------------------
// Module mocks (hoisted — must come before imports of the module under test)
// ---------------------------------------------------------------------------

vi.mock("@/lib/orchestrator/llm-caller", () => ({
  callOrchestrateLLM: vi.fn(),
}))

// fetchSuggestedWorkouts is no longer imported in micro-pipeline.ts.
// The pipeline now queries supabase.from("workouts") inline.
// We keep a no-op mock here so any stale import in this file doesn't break.
vi.mock("@/lib/periodization/queries", () => ({
  fetchSuggestedWorkouts: vi.fn(),
}))

vi.mock("@/lib/orchestrator/db-helpers", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/orchestrator/db-helpers")>()
  return {
    ...real,
    callMicroCommit: vi.fn(),
  }
})

import { runMicroPipeline } from "./micro-pipeline"
import { OrchestrateError } from "./db-helpers"
import { callOrchestrateLLM } from "./llm-caller"
import { fetchSuggestedWorkouts } from "@/lib/periodization/queries"
import { callMicroCommit } from "./db-helpers"

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const COACH_ID   = "11111111-1111-4111-8111-111111111111"
const ATHLETE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const MICRO_ID   = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const MESO_ID    = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const PERIO_ID   = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
const METH_ID    = "55555555-5555-4555-8555-555555555555"

const ASSIGN_ID_1 = "11111111-1111-4111-8111-000000000001"
const ASSIGN_ID_2 = "11111111-1111-4111-8111-000000000002"
const ASSIGN_ID_3 = "11111111-1111-4111-8111-000000000003"

// MicroInput
const baseInput = {
  mode: "micro" as const,
  microcycle_id: MICRO_ID,
  athlete_id: ATHLETE_ID,
  persist: true,
}

/** Fake DB rows returned by supabase.from("microcycles").select(...)  */
function makeMicrocycleRow(overrides: {
  hasAssignments?: boolean
  target_tss?: number
  microcycle_type?: string
} = {}) {
  return {
    id: MICRO_ID,
    week_start: "2026-06-09",
    microcycle_type: overrides.microcycle_type ?? "CARGA",
    target_tss: overrides.target_tss ?? 400,
    mesocycles: {
      id: MESO_ID,
      periodizations: {
        id: PERIO_ID,
        methodology_id: METH_ID,
        athletes: {
          id: ATHLETE_ID,
          coach_id: COACH_ID,
          modality: "triathlon",
          weekly_hours_target: 12,
          athlete_discipline_levels: [
            { discipline_id: 1, level_id: 10 },
          ],
        },
      },
    },
    workout_assignments: overrides.hasAssignments
      ? [{ id: "existing-1" }]
      : [],
  }
}

/** Builds a fake SupabaseClient whose .from() chain resolves to given row */
function makeFakeSupabase(mcRow: unknown): SupabaseClient {
  // We need to intercept .from("microcycles")...maybeSingle()
  // and also .from("training_methodologies")...maybeSingle()
  // and .from("methodology_zone_templates")...
  // and .from("disciplines").select(), .from("athlete_levels").select()
  // and .from("workouts").select(...).limit(N) — used by inline candidate query
  // We handle each table separately.

  const makeFluent = (result: unknown) => {
    const fluent: Record<string, unknown> = {}
    const methods = [
      "select", "eq", "in", "order", "limit", "maybeSingle",
    ]
    for (const m of methods) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      fluent[m] = (..._args: any[]) => {
        if (m === "maybeSingle") return Promise.resolve(result)
        // limit is the last call in the workouts inline query — make it awaitable
        if (m === "limit") return Promise.resolve(result)
        return fluent
      }
    }
    // Allow awaiting the chain (returns result)
    return fluent as unknown
  }

  return {
    from: (table: string) => {
      switch (table) {
        case "microcycles":
          return makeFluent({ data: mcRow, error: null })

        case "training_methodologies":
          return makeFluent({
            data: { id: METH_ID, code: "polarizado", name: "Polarizado" },
            error: null,
          })

        case "methodology_zone_templates": {
          // Returns an array via a non-maybeSingle path
          const fluent: Record<string, unknown> = {}
          const methods2 = ["select", "eq", "in", "order", "limit"]
          for (const m of methods2) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            fluent[m] = (..._args: any[]) => {
              if (m === "eq") {
                // final awaitable
                return Promise.resolve({
                  data: [
                    { zone_code: "Z1", target_pct: 0.8 },
                    { zone_code: "Z3", target_pct: 0.2 },
                  ],
                  error: null,
                })
              }
              return fluent
            }
          }
          return fluent as unknown
        }

        case "disciplines": {
          const disciplinesResult = {
            data: [{ id: 1, code: "nat" }, { id: 2, code: "cic" }, { id: 3, code: "car" }],
            error: null,
          }
          const fluent3: Record<string, unknown> = {}
          const methods3 = ["select", "eq", "in", "order", "limit"]
          for (const m of methods3) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            fluent3[m] = (..._args: any[]) => {
              if (m === "select") return Promise.resolve(disciplinesResult)
              return fluent3
            }
          }
          return fluent3 as unknown
        }

        case "athlete_levels": {
          const levelsResult = {
            data: [{ id: 10, n: 3 }],
            error: null,
          }
          const fluent4: Record<string, unknown> = {}
          const methods4 = ["select", "eq", "in", "order", "limit"]
          for (const m of methods4) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            fluent4[m] = (..._args: any[]) => {
              if (m === "select") return Promise.resolve(levelsResult)
              return fluent4
            }
          }
          return fluent4 as unknown
        }

        case "workouts": {
          // Inline candidate query: .from("workouts").select(...).limit(80)
          // Returns workout rows in the shape expected by the inline mapping code.
          const workoutsResult = {
            data: candidatesFixture.map((c) => ({
              id: c.id,
              variation_index: c.variation_index,
              description: c.description,
              workout_blocks: {
                id: c.id * 10,
                target_duration_seconds: c.target_duration_seconds,
                target_volume_meters: c.target_volume_meters,
                progression_rules: null,
                disciplines: { code: c.disc_code },
                zones: { code: c.zone_code },
                objectives: { code: c.obj_code, name: c.obj_name },
                athlete_levels: { n: c.level_n },
              },
            })),
            error: null,
          }
          const fluentW: Record<string, unknown> = {}
          const methodsW = ["select", "eq", "in", "order", "limit"]
          for (const m of methodsW) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            fluentW[m] = (..._args: any[]) => {
              if (m === "limit") return Promise.resolve(workoutsResult)
              return fluentW
            }
          }
          return fluentW as unknown
        }

        default:
          return makeFluent({ data: null, error: null })
      }
    },
    rpc: vi.fn(),
  } as unknown as SupabaseClient
}

/** 3 valid candidate workouts returned by fetchSuggestedWorkouts mock */
const candidatesFixture = [
  {
    id: 101, variation_index: 1, description: "Easy run Z1",
    disc_code: "car", zone_code: "Z1", obj_code: "rec", obj_name: "Recuperación",
    level_n: 3, target_duration_seconds: 3600, target_volume_meters: null,
    has_auto_progression: false,
  },
  {
    id: 202, variation_index: 1, description: "Tempo bike Z3",
    disc_code: "cic", zone_code: "Z3", obj_code: "tempo", obj_name: "Tempo",
    level_n: 3, target_duration_seconds: 5400, target_volume_meters: null,
    has_auto_progression: false,
  },
  {
    id: 303, variation_index: 1, description: "Easy swim Z1",
    disc_code: "nat", zone_code: "Z1", obj_code: "rec", obj_name: "Recuperación",
    level_n: 3, target_duration_seconds: 3600, target_volume_meters: null,
    has_auto_progression: false,
  },
]

/** LLM result within TSS budget */
const validLlmResult = {
  assignments: [
    { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 60 },
    { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 80 },
    { scheduled_date: "2026-06-11", workout_id: 303, planned_tss: 70 },
  ],
  rationale: "Se eligieron tres sesiones equilibradas para la semana de carga.",
}

// ---------------------------------------------------------------------------
// Before each: reset mocks
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
})

// ---------------------------------------------------------------------------
// Test 1 — CARGA valid + persist:true → assignments persisted, rpc called
// ---------------------------------------------------------------------------

describe("runMicroPipeline", () => {
  it("(1) CARGA valid + persist:true → returns 3 assignments and calls callMicroCommit", async () => {
    const supabase = makeFakeSupabase(makeMicrocycleRow())

    // candidatesFixture is now returned by the fake supabase workouts table handler
    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce(validLlmResult)
    vi.mocked(callMicroCommit).mockResolvedValueOnce({
      assignment_ids: [ASSIGN_ID_1, ASSIGN_ID_2, ASSIGN_ID_3],
    })

    const result = await runMicroPipeline(baseInput, supabase, COACH_ID)

    expect(result.mode).toBe("micro")
    expect(result.dry_run).toBe(false)
    expect(result.assignments).toHaveLength(3)
    expect(result.assignments[0].id).toBe(ASSIGN_ID_1)
    expect(result.assignments[0].planned_tss).toBe(60)
    expect(result.assignments[1].id).toBe(ASSIGN_ID_2)
    expect(result.assignments[2].id).toBe(ASSIGN_ID_3)
    expect(result.executed_writes).toHaveLength(1)
    expect(result.executed_writes[0].table).toBe("workout_assignments")
    expect(result.executed_writes[0].ids).toEqual([ASSIGN_ID_1, ASSIGN_ID_2, ASSIGN_ID_3])
    expect(result.rationale).toContain("sesiones")

    // callMicroCommit must have been called with planned_tss
    expect(callMicroCommit).toHaveBeenCalledTimes(1)
    const commitCall = vi.mocked(callMicroCommit).mock.calls[0]
    // commitCall = [supabase, params]
    const params = commitCall[1]
    expect(params.p_microcycle_id).toBe(MICRO_ID)
    expect(params.p_assignments[0].planned_tss).toBe(60)
  })

  // -------------------------------------------------------------------------
  // Test 2 — persist:false → dry_run:true, callMicroCommit NOT called
  // -------------------------------------------------------------------------

  it("(2) persist:false → dry_run:true and callMicroCommit not called", async () => {
    const supabase = makeFakeSupabase(makeMicrocycleRow())

    // candidatesFixture is now returned by the fake supabase workouts table handler
    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce(validLlmResult)

    const result = await runMicroPipeline(
      { ...baseInput, persist: false },
      supabase,
      COACH_ID,
    )

    expect(result.dry_run).toBe(true)
    expect(result.executed_writes).toHaveLength(0)
    expect(result.assignments).toHaveLength(3)
    // IDs must be valid UUIDs (generated by crypto.randomUUID())
    for (const a of result.assignments) {
      expect(a.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      )
    }
    expect(callMicroCommit).not.toHaveBeenCalled()
  })

  // -------------------------------------------------------------------------
  // Test 3 — LLM returns unknown workout_id → 422 "hallucination_detected"
  // -------------------------------------------------------------------------

  it("(3) LLM returns unknown workout_id → OrchestrateError(422, hallucination_detected)", async () => {
    const supabase = makeFakeSupabase(makeMicrocycleRow())

    // candidatesFixture is now returned by the fake supabase workouts table handler
    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce({
      assignments: [
        { scheduled_date: "2026-06-09", workout_id: 999, planned_tss: 60 }, // 999 not in candidates
        { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 80 },
      ],
      rationale: "Some rationale.",
    })

    await expect(
      runMicroPipeline(baseInput, supabase, COACH_ID),
    ).rejects.toMatchObject({
      httpStatus: 422,
      code: "UnprocessableEntity",
      detail: "hallucination_detected",
    })

    expect(callMicroCommit).not.toHaveBeenCalled()
  })

  // -------------------------------------------------------------------------
  // Test 4 — TSS sum > target × 1.2 → 422 "tss_budget_exceeded"
  // -------------------------------------------------------------------------

  it("(4) TSS sum > target × 1.2 → OrchestrateError(422, tss_budget_exceeded)", async () => {
    // target_tss = 400 → budget ceiling = 480
    const supabase = makeFakeSupabase(makeMicrocycleRow({ target_tss: 400 }))

    // candidatesFixture is now returned by the fake supabase workouts table handler
    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce({
      assignments: [
        { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 200 },
        { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 200 },
        { scheduled_date: "2026-06-11", workout_id: 303, planned_tss: 200 }, // sum = 600 > 480
      ],
      rationale: "Too much TSS.",
    })

    await expect(
      runMicroPipeline(baseInput, supabase, COACH_ID),
    ).rejects.toMatchObject({
      httpStatus: 422,
      code: "UnprocessableEntity",
      detail: "tss_budget_exceeded",
    })

    expect(callMicroCommit).not.toHaveBeenCalled()
  })

  // -------------------------------------------------------------------------
  // Test 5 — Microcycle already has assignments → 409
  // -------------------------------------------------------------------------

  it("(5) Microcycle already has assignments → OrchestrateError(409, AssignmentsExist)", async () => {
    const supabase = makeFakeSupabase(makeMicrocycleRow({ hasAssignments: true }))

    // fetchSuggestedWorkouts and callOrchestrateLLM should NOT be called
    // candidatesFixture is now returned by the fake supabase workouts table handler
    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce(validLlmResult)

    await expect(
      runMicroPipeline(baseInput, supabase, COACH_ID),
    ).rejects.toMatchObject({
      httpStatus: 409,
      code: "AssignmentsExist",
    })

    expect(callOrchestrateLLM).not.toHaveBeenCalled()
    expect(callMicroCommit).not.toHaveBeenCalled()
  })

  // -------------------------------------------------------------------------
  // Test 6 — Bug B: LLM hallucinates workout_id 793 (not in candidates)
  //          Regression test: pipeline must throw hallucination_detected, NOT
  //          succeed with the hallucinated ID in the output.
  // -------------------------------------------------------------------------

  it("(6) Bug B hallucination: LLM picks workout_id=793 which is NOT in candidates → throws 422 hallucination_detected", async () => {
    // candidatesFixture only has ids 101, 202, 303. 793 is NOT in candidates.
    // Reset (not just clear) to discard any Once queue left by prior tests.
    vi.mocked(callOrchestrateLLM).mockReset()
    const supabase = makeFakeSupabase(makeMicrocycleRow())

    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce({
      assignments: [
        { scheduled_date: "2026-06-09", workout_id: 793, planned_tss: 80 }, // not in catalog
        { scheduled_date: "2026-06-10", workout_id: 101, planned_tss: 60 },
      ],
      rationale: "Alucinando un workout que no existe.",
    })

    await expect(
      runMicroPipeline({ ...baseInput, persist: false }, supabase, COACH_ID),
    ).rejects.toMatchObject({
      httpStatus: 422,
      code: "UnprocessableEntity",
      detail: "hallucination_detected",
    })

    expect(callMicroCommit).not.toHaveBeenCalled()
  })
})
