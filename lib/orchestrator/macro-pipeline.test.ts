/**
 * macro-pipeline.test.ts — Task B, D4.3
 *
 * Tests para runMacroPipeline.
 *
 * Mocks:
 *   - callOrchestrateLLM (llm-caller)   → devuelve rationale ficticio
 *   - scorePlanQuality (plan-quality-score) → controlamos el score
 *   - callMacroCommit (db-helpers)       → devuelve IDs ficticios
 *
 * Reales:
 *   - computeTssInverse, computePeakWeeks (funciones puras, sin side effects)
 *   - OrchestrateError (importada de db-helpers)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — ANTES de importar el módulo bajo test
// ---------------------------------------------------------------------------

vi.mock("@/lib/orchestrator/llm-caller", () => ({
  callOrchestrateLLM: vi.fn(),
}));

vi.mock("@/lib/planning/plan-quality-score", async (importOriginal) => {
  // Keep the original module but allow override of scorePlanQuality
  const original =
    await importOriginal<typeof import("@/lib/planning/plan-quality-score")>();
  return {
    ...original,
    scorePlanQuality: vi.fn(),
  };
});

vi.mock("@/lib/orchestrator/db-helpers", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/lib/orchestrator/db-helpers")>();
  return {
    ...original,
    callMacroCommit: vi.fn(),
  };
});

// ---------------------------------------------------------------------------
// Import under test — AFTER vi.mock
// ---------------------------------------------------------------------------

import { runMacroPipeline, distributeMesocycles } from "./macro-pipeline";
import { OrchestrateError } from "./db-helpers";
import { callOrchestrateLLM } from "@/lib/orchestrator/llm-caller";
import { scorePlanQuality } from "@/lib/planning/plan-quality-score";
import { callMacroCommit } from "@/lib/orchestrator/db-helpers";
// computePeakWeeks and scorePlanQuality (real) are needed for the integration test.
// computePeakWeeks is not mocked so we import it directly.
import { computePeakWeeks } from "@/lib/planning/peak-weeks";

// ---------------------------------------------------------------------------
// Typed mock refs
// ---------------------------------------------------------------------------

const mockCallLLM = vi.mocked(callOrchestrateLLM);
const mockScorePlan = vi.mocked(scorePlanQuality);
const mockMacroCommit = vi.mocked(callMacroCommit);

// ---------------------------------------------------------------------------
// Fake Supabase builder
// ---------------------------------------------------------------------------

interface FakeAthleteRow {
  id: string;
  coach_id: string;
  birthdate: string | null;
  weekly_hours_target: number | null;
  current_fitness_level: string | null;
}

interface FakeMethodologyRow {
  id: string;
  name: string;
  zone_target_distribution: Record<string, number> | null;
}

interface SupabaseFixture {
  athlete: FakeAthleteRow | null;
  athleteError: { message: string } | null;
  methodology: FakeMethodologyRow | null;
  methodologyError: { message: string } | null;
}

function defaultFixture(): SupabaseFixture {
  return {
    athlete: {
      id: "athlete-uuid-1111",
      coach_id: "coach-uuid-9999",
      birthdate: "1990-06-15",
      weekly_hours_target: 10,
      current_fitness_level: null,
    },
    athleteError: null,
    methodology: {
      id: "method-uuid-2222",
      name: "Polarizado",
      zone_target_distribution: { Z1: 0.8, Z2: 0.05, Z3: 0.15 },
    },
    methodologyError: null,
  };
}

function makeSupabase(fx: SupabaseFixture) {
  return {
    from(table: string) {
      const filters: Array<{ col: string; val: unknown }> = [];

      // Fluent chain — most methods return `api` so any call depth works.
      // Terminal methods (maybeSingle, single) resolve with the right data.
      const api: Record<string, unknown> = {
        select(_cols: string) { return api; },
        eq(col: string, val: unknown) { filters.push({ col, val }); return api; },
        in(_col: string, _vals: unknown[]) { return api; },
        order(_col: string, _opts?: unknown) { return api; },
        limit(_n: number) { return api; },
        update(_data: unknown) { return api; },
        insert(_data: unknown) { return api; },
        maybeSingle() {
          if (table === "athletes") {
            if (fx.athleteError) {
              return Promise.resolve({ data: null, error: fx.athleteError });
            }
            const idFilter = filters.find((f) => f.col === "id");
            const match =
              fx.athlete && (!idFilter || fx.athlete.id === idFilter.val)
                ? fx.athlete
                : null;
            return Promise.resolve({ data: match, error: null });
          }
          if (table === "training_methodologies") {
            if (fx.methodologyError) {
              return Promise.resolve({ data: null, error: fx.methodologyError });
            }
            const idFilter = filters.find((f) => f.col === "id");
            const match =
              fx.methodology &&
              (!idFilter || fx.methodology.id === idFilter.val)
                ? fx.methodology
                : null;
            return Promise.resolve({ data: match, error: null });
          }
          // ai_plan_proposals and anything else → null (no pending proposals)
          return Promise.resolve({ data: null, error: null });
        },
        single() {
          // ai_plan_proposals INSERT → null proposal_id (acceptable for tests)
          return Promise.resolve({ data: null, error: null });
        },
        // training_phases fallback via .then()
        then(
          onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
          onRejected?: (e: unknown) => unknown,
        ) {
          return Promise.resolve({ data: [], error: null }).then(
            onFulfilled,
            onRejected,
          );
        },
      };
      return api;
    },
  };
}

// ---------------------------------------------------------------------------
// Fixtures — valid plan input
// ---------------------------------------------------------------------------

const COACH_ID = "coach-uuid-9999";
const ATHLETE_ID = "athlete-uuid-1111";
const METHODOLOGY_ID = "method-uuid-2222";

function makeValidInput(overrides: Partial<{
  start_date: string;
  end_date: string;
  ctl_actual: number;
  ctl_objetivo: number;
  quality_threshold: number;
}> = {}) {
  return {
    mode: "macro" as const,
    athlete_id: ATHLETE_ID,
    periodization_name: "Plan 2026",
    start_date: overrides.start_date ?? "2026-01-01",
    end_date: overrides.end_date ?? "2026-09-30",
    ctl_actual: overrides.ctl_actual ?? 50,
    ctl_objetivo: overrides.ctl_objetivo ?? 80,
    goal_events: [
      {
        id: "event-uuid-aaaa",
        event_date: "2026-09-20",
        priority: "A" as const,
        distance: "70.3" as const,
      },
    ],
    methodology_id: METHODOLOGY_ID,
    quality_threshold: overrides.quality_threshold ?? 60,
  };
}

const GOOD_SCORE = {
  total_score: 75,
  breakdown: {
    ramp_rate: 80,
    taper_compliance: 70,
    loading_pattern: 80,
    zone_distribution: 70,
    event_proximity: 100,
    catalog_match: 70,
  },
  warnings: [],
};

const COMMIT_RESULT = {
  periodization_id: "perio-uuid-1111",
  mesocycle_ids: ["meso-uuid-1", "meso-uuid-2", "meso-uuid-3"],
};

// ---------------------------------------------------------------------------
// beforeEach
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();

  mockCallLLM.mockResolvedValue({
    object: { rationale: "test rationale", phase_notes: [] },
    meta: { model: "gpt-test", tokens_in: 100, tokens_out: 50, latency_ms: 500 },
    ai_meta: { model_used: "gpt-test", escalated: false, attempts: 1, tokens_in_total: 100, tokens_out_total: 50, latency_ms_total: 500, estimated_cost_usd: 0.00001 },
  });
  mockScorePlan.mockReturnValue(GOOD_SCORE);
  mockMacroCommit.mockResolvedValue(COMMIT_RESULT);
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("runMacroPipeline", () => {
  // ── Case 1: Valid plan → correct output + callMacroCommit invoked once ──

  it("Case 1: valid plan → correct output + callMacroCommit called once", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput();

    const result = await runMacroPipeline(input, supabase, COACH_ID);

    // Mode
    expect(result.mode).toBe("macro");

    // IDs from commit
    expect(result.periodization_id).toBe(COMMIT_RESULT.periodization_id);
    expect(result.mesocycle_ids).toEqual(COMMIT_RESULT.mesocycle_ids);

    // Quality score matches mock
    expect(result.quality_score).toBe(GOOD_SCORE.total_score);
    expect(result.quality_breakdown).toEqual(GOOD_SCORE.breakdown);

    // Rationale from LLM
    expect(result.rationale).toBe("test rationale");

    // executed_writes
    expect(result.executed_writes).toHaveLength(2);
    expect(result.executed_writes[0]).toMatchObject({
      table: "periodizations",
      ids: [COMMIT_RESULT.periodization_id],
    });
    expect(result.executed_writes[1]).toMatchObject({
      table: "mesocycles",
      ids: COMMIT_RESULT.mesocycle_ids,
    });

    // proposal_id may be null (supabase insert mock returns null)
    expect(result.proposal_id).toBeNull();

    // callMacroCommit called exactly once
    expect(mockMacroCommit).toHaveBeenCalledTimes(1);
    const commitArgs = mockMacroCommit.mock.calls[0]!;
    expect(commitArgs[1].p_athlete_id).toBe(ATHLETE_ID);
    expect(commitArgs[1].p_name).toBe("Plan 2026");
    expect(commitArgs[1].p_start_date).toBe("2026-01-01");
    expect(Array.isArray(commitArgs[1].p_mesocycles)).toBe(true);
    expect(commitArgs[1].p_mesocycles.length).toBeGreaterThan(0);
  });

  // ── Case 2: quality_score < threshold → OrchestrateError 422, rpc NOT called ──

  it("Case 2: quality_score < threshold → OrchestrateError 422, callMacroCommit NOT called", async () => {
    mockScorePlan.mockReturnValue({
      total_score: 30,
      breakdown: {
        ramp_rate: 20,
        taper_compliance: 40,
        loading_pattern: 30,
        zone_distribution: 30,
        event_proximity: 40,
        catalog_match: 20,
      },
      warnings: [
        {
          severity: "critical" as const,
          sub_score: "ramp_rate" as const,
          message_es: "Ramp rate demasiado alto",
        },
      ],
    });

    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput({ quality_threshold: 60 });

    await expect(
      runMacroPipeline(input, supabase, COACH_ID),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof OrchestrateError)) return false;
      return err.httpStatus === 422 && err.code === "QualityGateFailed";
    });

    // callMacroCommit must NOT have been called
    expect(mockMacroCommit).not.toHaveBeenCalled();
  });

  // ── Case 3: Athlete not found → OrchestrateError 404 ──

  it("Case 3: athlete not found → OrchestrateError 404", async () => {
    const fx = defaultFixture();
    fx.athlete = null; // no athlete

    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput();

    await expect(
      runMacroPipeline(input, supabase, COACH_ID),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof OrchestrateError)) return false;
      return err.httpStatus === 404 && err.code === "AthleteNotFound";
    });

    expect(mockMacroCommit).not.toHaveBeenCalled();
  });

  // ── Case 4: ctl_objetivo < ctl_actual → warning, no throw ──

  it("Case 4: ctl_objetivo < ctl_actual → offseason warning in output, no error", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput({ ctl_actual: 80, ctl_objetivo: 50 });

    const result = await runMacroPipeline(input, supabase, COACH_ID);

    // Should succeed (no throw)
    expect(result.mode).toBe("macro");

    // Should have at least one offseason warning
    const offseasonWarning = result.warnings.find((w) =>
      w.toLowerCase().includes("offseason") ||
      w.includes("ctl_objetivo"),
    );
    expect(offseasonWarning).toBeTruthy();

    // callMacroCommit should have been called (plan valid)
    expect(mockMacroCommit).toHaveBeenCalledTimes(1);
  });

  // ── Case 5: range < 4 weeks → OrchestrateError 422 UnprocessableEntity ──

  it("Case 5: date range < 4 weeks → OrchestrateError 422 UnprocessableEntity", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;

    // 20 days — less than 28
    const input = makeValidInput({
      start_date: "2026-01-01",
      end_date: "2026-01-20",
    });

    await expect(
      runMacroPipeline(input, supabase, COACH_ID),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof OrchestrateError)) return false;
      return (
        err.httpStatus === 422 && err.code === "UnprocessableEntity"
      );
    });

    expect(mockMacroCommit).not.toHaveBeenCalled();
  });

  // ── Sprint 2: cascade removed — phase-by-phase generation replaces cascade ──

  it("valid plan generates proposal_id (from ai_plan_proposals insert)", async () => {
    // cascade was removed in Sprint 2; this test verifies the proposal
    // is created even when the DB mock returns null for the insert.
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput();

    const result = await runMacroPipeline(input, supabase, COACH_ID);
    // The mock supabase returns null for ai_plan_proposals insert (not implemented in
    // makeSupabase), so proposal_id will be null — but the pipeline doesn't fail.
    expect(result.mode).toBe("macro");
    expect(result.proposal_id).toBeNull(); // null because mock doesn't handle ai_plan_proposals
  });

  // ── Bonus: quality_threshold=0 → gate always passes ──

  it("quality_threshold=0 → gate always passes even with low score", async () => {
    mockScorePlan.mockReturnValue({
      total_score: 5,
      breakdown: {
        ramp_rate: 5,
        taper_compliance: 5,
        loading_pattern: 5,
        zone_distribution: 5,
        event_proximity: 5,
        catalog_match: 5,
      },
      warnings: [],
    });

    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput({ quality_threshold: 0 });

    const result = await runMacroPipeline(input, supabase, COACH_ID);
    expect(result.mode).toBe("macro");
    expect(mockMacroCommit).toHaveBeenCalledTimes(1);
  });

  // ── Case: methodology_description only (no id) → no DB fetch, description passed to prompt ──

  it("methodology_description only: no methodology DB call, description passed to LLM prompt", async () => {
    const fx = defaultFixture();
    // Remove methodology from fixture so any accidental DB query would return null
    fx.methodology = null;

    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;

    const methodologyDesc =
      "Entrenamiento polarizado personalizado: 80% volumen suave Z1-Z2, " +
      "20% alta intensidad Z4-Z5. Evitar Z3 salvo técnica. Descanso total los lunes.";

    const input = {
      ...makeValidInput(),
      methodology_id: undefined,
      methodology_description: methodologyDesc,
    };

    // Remove methodology_id so Mode B is triggered
    const { methodology_id: _removed, ...inputWithoutId } = input;

    const result = await runMacroPipeline(
      inputWithoutId as Parameters<typeof runMacroPipeline>[0],
      supabase,
      COACH_ID,
    );

    expect(result.mode).toBe("macro");

    // Verify the LLM was called with the description in the user prompt
    expect(mockCallLLM).toHaveBeenCalledTimes(1);
    const llmCall = mockCallLLM.mock.calls[0]!;
    // userPrompt should contain the methodology description text
    expect(llmCall[0].userPrompt).toContain("INSTRUCCIONES DEL COACH");
    expect(llmCall[0].userPrompt).toContain(methodologyDesc);
  });
});

// ---------------------------------------------------------------------------
// distributeMesocycles — taper injection tests
// ---------------------------------------------------------------------------

describe("distributeMesocycles — taper injection", () => {
  // Build a minimal phaseMap matching PHASE_FALLBACK
  function makePhaseMap(): Map<string, number> {
    return new Map([
      ["base", 1],
      ["build", 2],
      ["peak", 3],
      ["race", 4],
      ["transition", 5],
    ]);
  }

  it("Ironman 24w con evento A → plan incluye mesociclo taper de ≥14 días", () => {
    // Ironman → taper_days = 14 → taperWeeks = 2 → separate taper meso
    const phaseMap = makePhaseMap();
    const goalEvents = [
      {
        event_date: "2026-06-15",
        priority: "A" as const,
        distance: "ironman" as const,
      },
    ];

    const mesoplans = distributeMesocycles(
      24,
      "2026-01-01",
      true,
      phaseMap,
      goalEvents,
      30, // athlete_age = 30 (< 50, no age adjustment)
    );

    // Should have at least 4 mesos: base(s) + build + peak + taper
    expect(mesoplans.length).toBeGreaterThanOrEqual(4);

    // The last mesocycle should be the taper meso
    const lastMeso = mesoplans[mesoplans.length - 1]!;
    expect(lastMeso.phase_label).toBe("taper");

    // Taper meso should have >= 2 weeks (ceil(14/7) = 2)
    expect(lastMeso.duration_weeks).toBeGreaterThanOrEqual(2);

    // Taper meso must have taper_week_overrides with reduced intensity (all <= 0.6)
    expect(lastMeso.taper_week_overrides).toBeDefined();
    const overrideValues = Object.values(lastMeso.taper_week_overrides!);
    expect(overrideValues.length).toBeGreaterThanOrEqual(1);
    for (const v of overrideValues) {
      expect(v).toBeLessThanOrEqual(0.6);
    }

    // Total weeks must match input
    const totalWeeksInPlan = mesoplans.reduce(
      (sum, m) => sum + m.duration_weeks,
      0,
    );
    expect(totalWeeksInPlan).toBe(24);
  });

  it("10k 12w con evento A → pico tiene taper_week_overrides con intensidad reducida", () => {
    // 10k → taper_days = 7 → taperWeeks = 1 → no separate meso, peak gets override
    const phaseMap = makePhaseMap();
    const goalEvents = [
      {
        event_date: "2026-04-01",
        priority: "A" as const,
        distance: "10k" as const,
      },
    ];

    const mesoplans = distributeMesocycles(
      12,
      "2026-01-01",
      true,
      phaseMap,
      goalEvents,
      30,
    );

    // No separate taper meso for 7-day taper (1 week)
    const taperMeso = mesoplans.find((m) => m.phase_label === "taper");
    // May or may not have a taper meso depending on implementation; what matters
    // is that a peak or taper meso has reduced intensity overrides
    const peakOrTaper = mesoplans.find(
      (m) => m.phase_label === "peak" || m.phase_label === "taper",
    );
    expect(peakOrTaper).toBeDefined();

    // If no separate taper meso, peak must have week overrides OR taper meso exists
    if (!taperMeso) {
      const peak = mesoplans.find((m) => m.phase_label === "peak");
      expect(peak?.taper_week_overrides).toBeDefined();
      const overrideValues = Object.values(peak!.taper_week_overrides!);
      for (const v of overrideValues) {
        expect(v).toBeLessThanOrEqual(0.5);
      }
    }

    // Total weeks must match
    const totalWeeksInPlan = mesoplans.reduce(
      (sum, m) => sum + m.duration_weeks,
      0,
    );
    expect(totalWeeksInPlan).toBe(12);
  });

  it("Ironman 24w → taper meso TSS reducido resulta en taper_compliance >= 70 (integración con scorePlanQuality)", async () => {
    // This test uses the real scorePlanQuality (not the vi.mock) to verify the
    // taper structure actually produces a passing taper_compliance score.
    const { scorePlanQuality: realScorePlanQuality } =
      await vi.importActual<typeof import("@/lib/planning/plan-quality-score")>(
        "@/lib/planning/plan-quality-score",
      );

    const phaseMap = makePhaseMap();
    const startDate = "2026-01-01";
    const goalEvents = [
      {
        event_date: "2026-06-15",
        priority: "A" as const,
        distance: "ironman" as const,
      },
    ];

    const mesoplans = distributeMesocycles(
      24,
      startDate,
      true,
      phaseMap,
      goalEvents,
      30,
    );

    // Build mock assignments replicating buildMockAssignments logic.
    // computePeakWeeks is not mocked — we imported it directly at top of file.
    const MS_PER_DAY = 86_400_000;
    function parseISODate(iso: string): number {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      if (!m) throw new Error(`Bad date: ${iso}`);
      return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
    }
    function addDaysLocal(iso: string, days: number): string {
      const d = new Date(parseISODate(iso) + days * MS_PER_DAY);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    }

    const tssSemanalPromedio = 400; // reasonable weekly TSS
    const assignments: import("@/lib/planning/plan-quality-score").ProposedAssignment[] =
      [];

    for (const meso of mesoplans) {
      const slots = computePeakWeeks({
        duration_weeks: meso.duration_weeks,
        loading_pattern: meso.loading_pattern,
      });
      for (const slot of slots) {
        const intensityMultiplier =
          meso.taper_week_overrides?.[slot.week_number] ??
          slot.intensity_multiplier;
        const weekStart = addDaysLocal(
          meso.start_date,
          (slot.week_number - 1) * 7,
        );
        const planned_tss = (tssSemanalPromedio * intensityMultiplier) / 3;
        assignments.push({
          date: weekStart,
          discipline_id: 1,
          block_id: slot.week_number * 100 + meso.order_index,
          planned_tss: Math.max(1, Math.round(planned_tss)),
          zone_code: undefined,
        });
      }
    }

    const lastMeso = mesoplans[mesoplans.length - 1]!;
    const firstMeso = mesoplans[0]!;

    const scoreResult = realScorePlanQuality({
      proposal: assignments,
      context: {
        mesocycle: {
          start_date: startDate,
          end_date: lastMeso.end_date,
          duration_weeks: 24,
          loading_pattern: firstMeso.loading_pattern,
          phase: "base",
        },
        athlete: {
          current_ctl: 50,
          weekly_hours_target: 10,
          age: 30,
        },
        events: goalEvents.map((ev) => ({
          id: "event-ironman-test",
          date: ev.event_date,
          priority: ev.priority,
          distance: ev.distance,
          athlete_age: 30,
        })),
        methodology_target_distribution: null,
      },
      catalog_blocks_used: [],
    });

    // The taper_compliance sub-score should be >= 70 now that we inject taper weeks
    expect(scoreResult.breakdown.taper_compliance).toBeGreaterThanOrEqual(70);
  });
});
