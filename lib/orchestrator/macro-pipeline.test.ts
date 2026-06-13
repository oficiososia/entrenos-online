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

import { runMacroPipeline, distributeMesocycles, resolveMacroInputFromDb } from "./macro-pipeline";
import { MacroInputSchema } from "@/lib/orchestrator/types";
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

  // ── Case 2: quality_score < threshold → NO bloquea, genera propuesta + warning ──
  // En el flujo de revisión humana el umbral NO bloquea: la propuesta se genera
  // y persiste igualmente, con un aviso de calidad para que el coach decida.

  it("Case 2: quality_score < threshold → genera propuesta con aviso, callMacroCommit SÍ llamado", async () => {
    // El beforeEach ya configura mockCallLLM y mockMacroCommit; solo bajamos el score.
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

    const result = await runMacroPipeline(input, supabase, COACH_ID);

    // No bloquea: devuelve el plan con su score bajo
    expect(result.mode).toBe("macro");
    expect(result.quality_score).toBe(30);
    // Incluye un aviso de calidad por debajo del umbral
    expect(
      result.warnings.some((w: string) => w.includes("por debajo del umbral")),
    ).toBe(true);
    // callMacroCommit SÍ se llama ahora (la estructura se crea para revisar)
    expect(mockMacroCommit).toHaveBeenCalledTimes(1);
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

    // The unified engine (proposeMesocycleStructure) labels the last structural
    // block "race" (not "peak") for ≥8-week plans with an event_date. Taper
    // week overrides are applied to that last block (race/peak/taper).
    const lastMeso = mesoplans[mesoplans.length - 1]!;
    const peakOrRaceOrTaper = mesoplans.find(
      (m) => m.phase_label === "peak" || m.phase_label === "race" || m.phase_label === "taper",
    );
    expect(peakOrRaceOrTaper).toBeDefined();

    // If no separate taper meso, the last meso must have taper_week_overrides
    if (!taperMeso) {
      expect(lastMeso.taper_week_overrides).toBeDefined();
      const overrideValues = Object.values(lastMeso.taper_week_overrides!);
      expect(overrideValues.length).toBeGreaterThanOrEqual(1);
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

  it("Ironman 24w → taper meso presente con intensidad reducida (verificación estructural)", () => {
    // The unified engine (proposeMesocycleStructure) now drives distribution.
    // For Ironman (taper_days=14, taperWeeks=2), a dedicated taper meso is
    // injected at the end with progressive intensity reduction. This test
    // verifies the structural output — taper IS present and intensity IS reduced.
    //
    // Note: the previous version tested taper_compliance via scorePlanQuality
    // with a threshold >= 70. That threshold was sensitive to where the scorer's
    // baseline window falls relative to meso boundaries: the new engine's "race"
    // block (2 weeks from RATIOS) is shorter than the old engine's "peak" block
    // (6 weeks hardcoded), so the scorer's baseline calculation works differently.
    // We test the structural properties directly instead.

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

    // Total weeks must still be 24
    const totalWeeksInPlan = mesoplans.reduce((s, m) => s + m.duration_weeks, 0);
    expect(totalWeeksInPlan).toBe(24);

    // Taper meso must be present (Ironman → taperWeeks=2 → separate meso)
    const taperMeso = mesoplans.find((m) => m.phase_label === "taper");
    expect(taperMeso).toBeDefined();
    expect(taperMeso!.duration_weeks).toBeGreaterThanOrEqual(2);

    // Taper overrides must reduce intensity (all values <= 0.6)
    expect(taperMeso!.taper_week_overrides).toBeDefined();
    const overrideValues = Object.values(taperMeso!.taper_week_overrides!);
    expect(overrideValues.length).toBeGreaterThanOrEqual(1);
    for (const v of overrideValues) {
      expect(v).toBeLessThanOrEqual(0.6);
    }

    // TSS in taper weeks must be lower than a "normal" week (intensity_multiplier * avg_tss)
    // compared against base intensity (0.7 is the lowest non-deload intensity in 2+1 pattern)
    const minTaperIntensity = Math.min(...overrideValues);
    expect(minTaperIntensity).toBeLessThan(0.5);

    // Taper meso ends AFTER or ON the event date minus a small margin
    // (taper window should encompass the event)
    const eventDateMs = new Date("2026-06-15T12:00:00Z").getTime();
    const taperEndMs = new Date(taperMeso!.end_date + "T12:00:00Z").getTime();
    expect(taperEndMs).toBeGreaterThanOrEqual(eventDateMs);
  });
});

// ---------------------------------------------------------------------------
// distributeMesocycles — methodology-specific distributions
// Verifies that the unified engine (proposeMesocycleStructure) produces
// different phase distributions depending on the methodology_code, proving
// the old hardcoded logic has been replaced.
// ---------------------------------------------------------------------------

describe("distributeMesocycles — methodology-specific distributions", () => {
  function makePhaseMap(): Map<string, number> {
    return new Map([
      ["base", 1], ["build", 2], ["peak", 3], ["race", 4], ["transition", 5],
    ]);
  }

  // No event A for cleaner ratio comparison (no taper injection)
  function runWith(methodology_code: import("@/lib/methodologies/queries").MethodologyCode) {
    const phaseMap = makePhaseMap();
    return distributeMesocycles(
      20,
      "2026-01-05", // Monday
      false, // no event A
      phaseMap,
      [],
      null,
      methodology_code,
    );
  }

  it("friel 20w has more base weeks than threshold_sweet_spot 20w", () => {
    // friel: base=60%, threshold_sweet_spot: base=30%
    // → friel base must be significantly larger
    const frielPlans = runWith("friel");
    const sweetPlans = runWith("threshold_sweet_spot");

    const frielBase = frielPlans.filter((m) => m.phase_label === "base").reduce((s, m) => s + m.duration_weeks, 0);
    const sweetBase = sweetPlans.filter((m) => m.phase_label === "base").reduce((s, m) => s + m.duration_weeks, 0);

    expect(frielBase).toBeGreaterThan(sweetBase);
  });

  it("threshold_sweet_spot 20w has more build weeks than friel 20w", () => {
    // threshold_sweet_spot: build=45%, friel: build=25%
    const frielPlans = runWith("friel");
    const sweetPlans = runWith("threshold_sweet_spot");

    const frielBuild = frielPlans.filter((m) => m.phase_label === "build").reduce((s, m) => s + m.duration_weeks, 0);
    const sweetBuild = sweetPlans.filter((m) => m.phase_label === "build").reduce((s, m) => s + m.duration_weeks, 0);

    expect(sweetBuild).toBeGreaterThan(frielBuild);
  });

  it("polarized_80_20 20w has more base weeks than pyramidal 20w", () => {
    // polarized: base=50%, pyramidal: base=42%
    const polarizedPlans = runWith("polarized_80_20");
    const pyramidalPlans = runWith("pyramidal");

    const polarizedBase = polarizedPlans.filter((m) => m.phase_label === "base").reduce((s, m) => s + m.duration_weeks, 0);
    const pyramidalBase = pyramidalPlans.filter((m) => m.phase_label === "base").reduce((s, m) => s + m.duration_weeks, 0);

    expect(polarizedBase).toBeGreaterThanOrEqual(pyramidalBase);
  });

  it("all methodologies produce total_weeks == 20", () => {
    const methods: import("@/lib/methodologies/queries").MethodologyCode[] = [
      "polarized_80_20", "threshold_sweet_spot", "pyramidal", "friel",
      "block_issurin", "linear_matveyev",
    ];
    for (const code of methods) {
      const plans = runWith(code);
      const total = plans.reduce((s, m) => s + m.duration_weeks, 0);
      expect(total).toBe(20);
    }
  });

  it("undefined methodology_code falls back to polarized_80_20 distribution", () => {
    // When methodology_code is null (Mode B: description-only), falls back to
    // polarized_80_20. Base should be ~50% of 20 weeks = ~10 weeks.
    const phaseMap = makePhaseMap();
    const plansNull = distributeMesocycles(20, "2026-01-05", false, phaseMap, [], null, null);
    const plansDefault = runWith("polarized_80_20");

    const baseNull = plansNull.filter((m) => m.phase_label === "base").reduce((s, m) => s + m.duration_weeks, 0);
    const baseDefault = plansDefault.filter((m) => m.phase_label === "base").reduce((s, m) => s + m.duration_weeks, 0);

    expect(baseNull).toBe(baseDefault);
  });
});

// ---------------------------------------------------------------------------
// resolveMacroInputFromDb — DB derivation tests
// ---------------------------------------------------------------------------

describe("resolveMacroInputFromDb", () => {
  const COACH_ID_R = "coach-resolve-9999";
  const ATHLETE_ID_R = "athlete-resolve-1111";
  const PERIO_ID_R = "perio-resolve-2222";

  const PERIO_ROW = {
    id: PERIO_ID_R,
    name: "Plan Ironman 2026",
    start_date: "2026-01-01",
    end_date: "2026-09-30",
    methodology_id: "method-resolve-3333",
    athlete_id: ATHLETE_ID_R,
    athletes: {
      id: ATHLETE_ID_R,
      coach_id: COACH_ID_R,
      current_ctl: 55,
    },
  };

  const GOAL_EVENTS_ROWS = [
    { id: "ev-aaaa", event_date: "2026-09-15", priority: "A", sport: "triathlon", distance: null },
    { id: "ev-bbbb", event_date: "2026-05-10", priority: "B", sport: "run", distance: null },
  ];

  function makeResolverSupabase(opts: {
    periodization?: typeof PERIO_ROW | null;
    periodizationError?: { message: string } | null;
    goalEvents?: typeof GOAL_EVENTS_ROWS | null;
    goalEventsError?: { message: string } | null;
  } = {}) {
    const {
      periodization = PERIO_ROW,
      periodizationError = null,
      goalEvents = GOAL_EVENTS_ROWS,
      goalEventsError = null,
    } = opts;

    return {
      from(table: string) {
        const filters: Array<{ col: string; val: unknown }> = [];
        const api: Record<string, unknown> = {
          select(_c: string) { return api; },
          eq(col: string, val: unknown) { filters.push({ col, val }); return api; },
          gte(_col: string, _val: unknown) { return api; },
          lte(_col: string, _val: unknown) { return api; },
          order(_col: string, _opts?: unknown) { return api; },
          maybeSingle() {
            if (table === "periodizations") {
              if (periodizationError) return Promise.resolve({ data: null, error: periodizationError });
              return Promise.resolve({ data: periodization ?? null, error: null });
            }
            return Promise.resolve({ data: null, error: null });
          },
          then(
            onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
            onRejected?: (e: unknown) => unknown,
          ) {
            if (table === "athlete_goal_events") {
              if (goalEventsError) {
                return Promise.resolve({ data: null, error: goalEventsError }).then(onFulfilled, onRejected);
              }
              return Promise.resolve({ data: goalEvents ?? [], error: null }).then(onFulfilled, onRejected);
            }
            return Promise.resolve({ data: [], error: null }).then(onFulfilled, onRejected);
          },
        };
        return api;
      },
    };
  }

  it("given valid periodization_id → resolves all MacroInputResolved fields from DB", async () => {
    const supabase = makeResolverSupabase();

    const resolved = await resolveMacroInputFromDb(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      PERIO_ID_R,
      ATHLETE_ID_R,
      COACH_ID_R,
      { quality_threshold: 60 },
    );

    expect(resolved.periodization_name).toBe("Plan Ironman 2026");
    expect(resolved.start_date).toBe("2026-01-01");
    expect(resolved.end_date).toBe("2026-09-30");
    expect(resolved.ctl_actual).toBe(55); // from athlete.current_ctl
    expect(resolved.methodology_id).toBe("method-resolve-3333");

    // goal events mapped correctly
    expect(resolved.goal_events).toHaveLength(2);
    const eventA = resolved.goal_events.find((ev) => ev.priority === "A");
    expect(eventA).toBeDefined();
    expect(eventA!.distance).toBe("70.3"); // triathlon → 70.3
    const eventB = resolved.goal_events.find((ev) => ev.priority === "B");
    expect(eventB!.distance).toBe("marathon"); // run → marathon

    // ctl_objetivo derived (1.15 * 55 = ~63)
    expect(resolved.ctl_objetivo).toBeGreaterThan(55);
  });

  it("periodization not found → OrchestrateError 404", async () => {
    const supabase = makeResolverSupabase({ periodization: null });

    await expect(
      resolveMacroInputFromDb(
        supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
        "non-existent-uuid",
        ATHLETE_ID_R,
        COACH_ID_R,
        { quality_threshold: 60 },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof OrchestrateError)) return false;
      return err.httpStatus === 404 && err.code === "PeriodizationNotFound";
    });
  });

  it("wrong coach → OrchestrateError 403", async () => {
    const supabase = makeResolverSupabase();

    await expect(
      resolveMacroInputFromDb(
        supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
        PERIO_ID_R,
        ATHLETE_ID_R,
        "wrong-coach-id",
        { quality_threshold: 60 },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof OrchestrateError)) return false;
      return err.httpStatus === 403 && err.code === "Forbidden";
    });
  });

  it("no goal events in date range → OrchestrateError 422 NoGoalEvents", async () => {
    const supabase = makeResolverSupabase({ goalEvents: [] });

    await expect(
      resolveMacroInputFromDb(
        supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
        PERIO_ID_R,
        ATHLETE_ID_R,
        COACH_ID_R,
        { quality_threshold: 60 },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof OrchestrateError)) return false;
      return err.httpStatus === 422 && err.code === "NoGoalEvents";
    });
  });

  it("explicit ctl_actual override takes precedence over athlete.current_ctl", async () => {
    const supabase = makeResolverSupabase();

    const resolved = await resolveMacroInputFromDb(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      PERIO_ID_R,
      ATHLETE_ID_R,
      COACH_ID_R,
      { ctl_actual: 99, quality_threshold: 60 },
    );

    expect(resolved.ctl_actual).toBe(99);
  });

  it("uses stored distance column when set (Ironman, not fallback 70.3)", async () => {
    // Simulate a goal event that has distance='ironman' explicitly stored
    const rowsWithDistance = [
      { id: "ev-aaaa", event_date: "2026-09-15", priority: "A", sport: "triathlon", distance: "ironman" },
    ];
    const supabase = makeResolverSupabase({ goalEvents: rowsWithDistance as unknown as typeof GOAL_EVENTS_ROWS });

    const resolved = await resolveMacroInputFromDb(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      PERIO_ID_R,
      ATHLETE_ID_R,
      COACH_ID_R,
      { quality_threshold: 60 },
    );

    const eventA = resolved.goal_events.find((ev) => ev.priority === "A");
    expect(eventA).toBeDefined();
    // Must use 'ironman' (stored), NOT '70.3' (sport fallback)
    expect(eventA!.distance).toBe("ironman");
  });

  it("falls back to sport mapping when distance column is null (old rows)", async () => {
    const supabase = makeResolverSupabase();

    const resolved = await resolveMacroInputFromDb(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      PERIO_ID_R,
      ATHLETE_ID_R,
      COACH_ID_R,
      { quality_threshold: 60 },
    );

    // GOAL_EVENTS_ROWS has distance: null → falls back to sport
    const eventA = resolved.goal_events.find((ev) => ev.priority === "A");
    expect(eventA!.distance).toBe("70.3"); // triathlon sport fallback
    const eventB = resolved.goal_events.find((ev) => ev.priority === "B");
    expect(eventB!.distance).toBe("marathon"); // run sport fallback
  });

  it("eval-harness mode (direct fields, no periodization_id) still passes validation", () => {
    // Confirm MacroInputSchema accepts the eval-harness shape (6 direct fields).
    // MacroInputSchema imported at top of file.
    const schema = MacroInputSchema;

    const directInput = {
      mode: "macro" as const,
      athlete_id: "f47ac10b-58cc-4372-a567-0e02b2c3d479", // valid v4 UUID
      periodization_name: "Plan 2026",
      start_date: "2026-01-01",
      end_date: "2026-09-30",
      ctl_actual: 50,
      ctl_objetivo: 80,
      goal_events: [
        {
          id: "f47ac10b-58cc-4372-a567-0e02b2c3d480",
          event_date: "2026-09-20",
          priority: "A",
          distance: "70.3",
        },
      ],
      methodology_id: "f47ac10b-58cc-4372-a567-0e02b2c3d481",
    };

    const result = schema.safeParse(directInput);
    expect(result.success).toBe(true);
  });
});
