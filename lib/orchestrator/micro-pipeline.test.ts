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
  auto_apply: true, // auto_apply:true so tests that expect commit still pass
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
          current_ctl: 80,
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
      // "not": el candidate query filtra la espina (variation_index IS NOT
      // NULL — las alternativas colgadas no son candidatas). Pass-through.
      "select", "eq", "in", "not", "order", "limit", "maybeSingle",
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
          // disciplines/zones/athlete_levels include id fields (needed for catalog scoring).
          const discIdMap: Record<string, number> = { car: 3, cic: 2, nat: 1 }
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
                disciplines: { id: discIdMap[c.disc_code] ?? 1, code: c.disc_code },
                zones: { id: c.id * 100, code: c.zone_code },
                objectives: { code: c.obj_code, name: c.obj_name },
                athlete_levels: { id: 10, n: c.level_n },
              },
            })),
            error: null,
          }
          const fluentW: Record<string, unknown> = {}
          // "not": la query de candidatos filtra la espina (variation_index
          // IS NOT NULL — las colgadas no son candidatas). Pass-through.
          const methodsW = ["select", "eq", "in", "not", "order", "limit"]
          for (const m of methodsW) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            fluentW[m] = (..._args: any[]) => {
              if (m === "limit") return Promise.resolve(workoutsResult)
              return fluentW
            }
          }
          return fluentW as unknown
        }

        case "ai_plan_proposals": {
          // Handles all ai_plan_proposals queries:
          //   Phase lock check:  .select(...).eq(...).in(...).limit(1) → [] (no pending)
          //   Accepted meso ctx: .select(...).eq(...).eq(...).order(...).limit(1).maybeSingle() → null
          //   INSERT pending:    .insert(...).select("id").single() → { id: "ppp..." }
          //   UPDATE decision:   .update(...).eq(...) → { data: null, error: null }
          const proposalFluent: Record<string, unknown> = {}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const proposalHandler = (..._args: any[]) => proposalFluent
          for (const m of ["select", "eq", "in", "order", "limit", "update", "insert"]) {
            proposalFluent[m] = proposalHandler
          }
          proposalFluent.single = () =>
            Promise.resolve({
              data: { id: "pppppppp-pppp-4ppp-8ppp-pppppppppppp" },
              error: null,
            })
          proposalFluent.maybeSingle = () =>
            Promise.resolve({ data: null, error: null })
          // Awaitable for the phase lock path (.limit(1) awaited directly)
          proposalFluent.then = (
            onFulfilled?: (v: { data: unknown[]; error: null }) => unknown,
            onRejected?: (e: unknown) => unknown,
          ) => Promise.resolve({ data: [], error: null }).then(onFulfilled, onRejected)
          return proposalFluent as unknown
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

/** LLM result within TSS budget — wrapped in { object, meta, ai_meta } shape */
const validLlmResult = {
  object: {
    assignments: [
      { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 60 },
      { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 80 },
      { scheduled_date: "2026-06-11", workout_id: 303, planned_tss: 70 },
    ],
    rationale: "Se eligieron tres sesiones equilibradas para la semana de carga.",
  },
  meta: { model: "gpt-test", tokens_in: 100, tokens_out: 50, latency_ms: 1200 },
  ai_meta: {
    model_used: "gpt-test",
    escalated: false,
    attempts: 1,
    tokens_in_total: 100,
    tokens_out_total: 50,
    latency_ms_total: 1200,
    estimated_cost_usd: 0.00005,
  },
}

// ---------------------------------------------------------------------------
// Before each: reset mocks
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.resetAllMocks()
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
      object: {
        assignments: [
          { scheduled_date: "2026-06-09", workout_id: 999, planned_tss: 60 }, // 999 not in candidates
          { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 80 },
        ],
        rationale: "Some rationale.",
      },
      meta: { model: "gpt-test", tokens_in: 10, tokens_out: 5, latency_ms: 100 },
      ai_meta: { model_used: "gpt-test", escalated: false, attempts: 1, tokens_in_total: 10, tokens_out_total: 5, latency_ms_total: 100, estimated_cost_usd: 0.000002 },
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
      object: {
        assignments: [
          { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 200 },
          { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 200 },
          { scheduled_date: "2026-06-11", workout_id: 303, planned_tss: 200 }, // sum = 600 > 480
        ],
        rationale: "Too much TSS.",
      },
      meta: { model: "gpt-test", tokens_in: 10, tokens_out: 5, latency_ms: 100 },
      ai_meta: { model_used: "gpt-test", escalated: false, attempts: 1, tokens_in_total: 10, tokens_out_total: 5, latency_ms_total: 100, estimated_cost_usd: 0.000002 },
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
  // Test for modality filter: running_only athlete → only car (run) candidates
  // -------------------------------------------------------------------------

  it("(modality) running_only athlete → bike/swim workouts excluded from candidates", async () => {
    // Build a microcycle row with modality = "running_only"
    const mcRow = {
      ...makeMicrocycleRow(),
      mesocycles: {
        id: MESO_ID,
        periodizations: {
          id: PERIO_ID,
          methodology_id: METH_ID,
          athletes: {
            id: ATHLETE_ID,
            coach_id: COACH_ID,
            modality: "running_only", // ← only "car" discipline should pass
            weekly_hours_target: 10,
            current_ctl: 60,
            athlete_discipline_levels: [{ discipline_id: 3, level_id: 10 }], // 3 = car
          },
        },
      },
    }

    // candidatesFixture has 101(car), 202(cic), 303(nat). running_only → only 101 passes.
    // LLM is called with only the 1 running candidate; if it hallucinates bike/swim it's rejected.
    // The mock returns only workout 101 (the only valid run).
    const llmRunOnly = {
      ...validLlmResult,
      object: {
        assignments: [
          { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 120 },
          { scheduled_date: "2026-06-11", workout_id: 101, planned_tss: 100 }, // same workout, different date
          { scheduled_date: "2026-06-13", workout_id: 101, planned_tss: 80 },
        ],
        rationale: "Solo carrera, modalidad running_only.",
      },
    }

    const supabase = makeFakeSupabase(mcRow)
    // Reset to clear any stale queued mock values from previous tests
    vi.mocked(callOrchestrateLLM).mockReset()

    // Capture the userPrompt to verify discipline filtering
    let capturedUserPrompt = ""
    vi.mocked(callOrchestrateLLM).mockImplementationOnce(async (opts) => {
      capturedUserPrompt = opts.userPrompt
      return llmRunOnly
    })
    vi.mocked(callMicroCommit).mockResolvedValueOnce({
      assignment_ids: [ASSIGN_ID_1, ASSIGN_ID_2, ASSIGN_ID_3],
    })

    const result = await runMicroPipeline(baseInput, supabase, COACH_ID)

    // Verify only "car" discipline was passed to the LLM
    expect(capturedUserPrompt).not.toContain('"cic"')
    expect(capturedUserPrompt).not.toContain('"nat"')
    expect(capturedUserPrompt).toContain('"car"')

    expect(result.assignments).toHaveLength(3)
    // All assignments should be run discipline (car)
    for (const a of result.assignments) {
      expect(a.discipline_code).toBe("car")
    }
  })

  // -------------------------------------------------------------------------
  // Test for catalog_match > 0 when plan uses catalog blocks
  // -------------------------------------------------------------------------

  it("(catalog_match) quality_breakdown contains catalog_match > 0 when assignments use catalog workouts", async () => {
    const supabase = makeFakeSupabase(makeMicrocycleRow())

    // LLM picks workout_id 101 which IS in candidates — catalog_match should be > 0
    const llmWithCatalog = {
      ...validLlmResult,
      object: {
        assignments: [
          { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 60 },
          { scheduled_date: "2026-06-11", workout_id: 101, planned_tss: 80 },
          { scheduled_date: "2026-06-13", workout_id: 101, planned_tss: 70 },
        ],
        rationale: "Tres sesiones de carrera fácil.",
      },
    }

    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce(llmWithCatalog)
    vi.mocked(callMicroCommit).mockResolvedValueOnce({
      assignment_ids: [ASSIGN_ID_1, ASSIGN_ID_2, ASSIGN_ID_3],
    })

    const result = await runMicroPipeline(baseInput, supabase, COACH_ID)

    // catalog_match should be present and > 0 (workouts are in catalog)
    expect(result.quality_breakdown).toHaveProperty("catalog_match")
    expect(result.quality_breakdown.catalog_match).toBeGreaterThan(0)
  })

  // -------------------------------------------------------------------------
  // Test for multi-session per day (triathlon AM+PM doubles)
  // Previously 4c threw 422 "duplicate_date" for any two sessions on the same
  // date. The fix allows two DISTINCT sessions per day (different workout_ids).
  // -------------------------------------------------------------------------

  it("(multi-session) two DISTINCT sessions on same date → allowed (AM swim + PM bike)", async () => {
    const supabase = makeFakeSupabase(makeMicrocycleRow())

    // LLM returns nat+cic on 2026-06-09 (doubles) and car on 2026-06-10
    const llmDoubles = {
      ...validLlmResult,
      object: {
        assignments: [
          { scheduled_date: "2026-06-09", workout_id: 303, planned_tss: 50 }, // swim AM
          { scheduled_date: "2026-06-09", workout_id: 202, planned_tss: 80 }, // bike PM
          { scheduled_date: "2026-06-10", workout_id: 101, planned_tss: 60 }, // run
        ],
        rationale: "Dobla el lunes (natación AM + bici PM), carrera martes.",
      },
    }

    vi.mocked(callOrchestrateLLM).mockReset()
    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce(llmDoubles)
    vi.mocked(callMicroCommit).mockResolvedValueOnce({
      assignment_ids: [ASSIGN_ID_1, ASSIGN_ID_2, ASSIGN_ID_3],
    })

    const result = await runMicroPipeline(baseInput, supabase, COACH_ID)

    // Must NOT throw — doubles are allowed
    expect(result.assignments).toHaveLength(3)
    // Two assignments on 2026-06-09
    const day09 = result.assignments.filter((a) => a.scheduled_date === "2026-06-09")
    expect(day09).toHaveLength(2)
    expect(day09.map((a) => a.workout_id).sort()).toEqual([202, 303].sort())
  })

  it("(multi-session) same workout_id twice on same date → 422 duplicate_workout_on_date", async () => {
    const supabase = makeFakeSupabase(makeMicrocycleRow())

    // LLM returns the same workout_id 101 twice on 2026-06-09 — this is a true duplicate
    vi.mocked(callOrchestrateLLM).mockReset()
    vi.mocked(callOrchestrateLLM).mockResolvedValueOnce({
      object: {
        assignments: [
          { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 60 },
          { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 60 }, // exact duplicate
          { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 80 },
        ],
        rationale: "Duplicado inválido.",
      },
      meta: { model: "gpt-test", tokens_in: 10, tokens_out: 5, latency_ms: 100 },
      ai_meta: { model_used: "gpt-test", escalated: false, attempts: 1, tokens_in_total: 10, tokens_out_total: 5, latency_ms_total: 100, estimated_cost_usd: 0.000002 },
    })

    await expect(
      runMicroPipeline(baseInput, supabase, COACH_ID),
    ).rejects.toMatchObject({
      httpStatus: 422,
      code: "UnprocessableEntity",
      detail: "duplicate_workout_on_date",
    })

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
      object: {
        assignments: [
          { scheduled_date: "2026-06-09", workout_id: 793, planned_tss: 80 }, // not in catalog
          { scheduled_date: "2026-06-10", workout_id: 101, planned_tss: 60 },
        ],
        rationale: "Alucinando un workout que no existe.",
      },
      meta: { model: "gpt-test", tokens_in: 10, tokens_out: 5, latency_ms: 100 },
      ai_meta: { model_used: "gpt-test", escalated: false, attempts: 1, tokens_in_total: 10, tokens_out_total: 5, latency_ms_total: 100, estimated_cost_usd: 0.000002 },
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
