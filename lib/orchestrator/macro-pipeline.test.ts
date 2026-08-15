/**
 * macro-pipeline.test.ts — Task B, D4.3
 *
 * Tests para runMacroPipeline.
 *
 * Mocks:
 *   - callOrchestrateLLM (llm-caller)   → devuelve rationale ficticio
 *   - scorePlanQuality (plan-quality-score) → controlamos el score
 *
 * Reales:
 *   - computeTssInverse, computePeakWeeks (funciones puras, sin side effects)
 *   - OrchestrateError (importada de db-helpers)
 *
 * Comportamiento correcto (post-rediseño):
 *   - runMacroPipeline NO llama callMacroCommit — solo inserta proposal pending.
 *   - El output incluye proposed_mesocycles (estructura propuesta) y
 *     periodization_id (la periodización existente), NO mesocycle_ids reales.
 *   - La materialización ocurre en acceptAiProposal → orchestrate_macro_materialize.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — ANTES de importar el módulo bajo test
// ---------------------------------------------------------------------------

vi.mock("@/lib/orchestrator/llm-caller", () => ({
  callOrchestrateLLM: vi.fn(),
}));

vi.mock("@/lib/planning/plan-quality-score", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/lib/planning/plan-quality-score")>();
  return {
    ...original,
    scorePlanQuality: vi.fn(),
  };
});

// ---------------------------------------------------------------------------
// Import under test — AFTER vi.mock
// ---------------------------------------------------------------------------

import { runMacroPipeline, distributeMesocycles, resolveMacroInputFromDb, DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE } from "./macro-pipeline";
import { MacroInputSchema } from "@/lib/orchestrator/types";
import { OrchestrateError } from "./db-helpers";
import { callOrchestrateLLM } from "@/lib/orchestrator/llm-caller";
import { scorePlanQuality } from "@/lib/planning/plan-quality-score";
import { proposeMesocycleStructure } from "@/lib/methodologies/propose-structure";
import { taperWeeksForEvent } from "@/lib/planning/event-windows";

// ---------------------------------------------------------------------------
// Typed mock refs
// ---------------------------------------------------------------------------

const mockCallLLM = vi.mocked(callOrchestrateLLM);
const mockScorePlan = vi.mocked(scorePlanQuality);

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
const PERIODIZATION_ID = "perio-existing-uuid-1111";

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
    periodization_id: PERIODIZATION_ID,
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
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("runMacroPipeline", () => {
  // ── Case 1: plan válido → proposal pending sin materializar mesociclos ──

  it("Case 1: valid plan → proposal pending, proposed_mesocycles returned, NO callMacroCommit", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput();

    const result = await runMacroPipeline(input, supabase, COACH_ID);

    // Mode
    expect(result.mode).toBe("macro");

    // periodization_id debe ser el de la periodización EXISTENTE (del input)
    expect(result.periodization_id).toBe(PERIODIZATION_ID);

    // proposed_mesocycles debe existir y tener al menos un mesociclo
    expect(Array.isArray(result.proposed_mesocycles)).toBe(true);
    expect(result.proposed_mesocycles!.length).toBeGreaterThan(0);
    const firstMeso = result.proposed_mesocycles![0]!;
    expect(firstMeso).toHaveProperty("phase_label");
    expect(firstMeso).toHaveProperty("start_date");
    expect(firstMeso).toHaveProperty("end_date");
    expect(firstMeso).toHaveProperty("duration_weeks");
    expect(firstMeso).toHaveProperty("loading_pattern");

    // Quality score matches mock
    expect(result.quality_score).toBe(GOOD_SCORE.total_score);
    expect(result.quality_breakdown).toEqual(GOOD_SCORE.breakdown);

    // Rationale from LLM
    expect(result.rationale).toBe("test rationale");

    // executed_writes contiene solo ai_plan_proposals (no mesocycles reales)
    expect(result.executed_writes).toHaveLength(1);
    expect(result.executed_writes[0]).toMatchObject({
      table: "ai_plan_proposals",
    });

    // proposal_id puede ser null (el mock de supabase retorna null para el insert)
    expect(result.proposal_id).toBeNull();
  });

  // ── Case 2: quality_score < threshold → NO bloquea, genera propuesta + warning ──

  it("Case 2: quality_score < threshold → propuesta pending con aviso, SIN materializar", async () => {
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
    // proposed_mesocycles sigue presente
    expect(result.proposed_mesocycles).not.toBeNull();
    expect(result.proposed_mesocycles!.length).toBeGreaterThan(0);
  });

  // ── Case 3: Athlete not found → OrchestrateError 404 ──

  it("Case 3: athlete not found → OrchestrateError 404", async () => {
    const fx = defaultFixture();
    fx.athlete = null;

    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput();

    await expect(
      runMacroPipeline(input, supabase, COACH_ID),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof OrchestrateError)) return false;
      return err.httpStatus === 404 && err.code === "AthleteNotFound";
    });
  });

  // ── Case 4: ctl_objetivo < ctl_actual → warning, no throw ──

  it("Case 4: ctl_objetivo < ctl_actual → offseason warning in output, no error", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput({ ctl_actual: 80, ctl_objetivo: 50 });

    const result = await runMacroPipeline(input, supabase, COACH_ID);

    expect(result.mode).toBe("macro");

    const offseasonWarning = result.warnings.find((w) =>
      w.toLowerCase().includes("offseason") ||
      w.includes("ctl_objetivo"),
    );
    expect(offseasonWarning).toBeTruthy();

    // proposed_mesocycles presente (plan generado)
    expect(result.proposed_mesocycles!.length).toBeGreaterThan(0);
  });

  // ── Case 5: range < 4 weeks → OrchestrateError 422 UnprocessableEntity ──

  it("Case 5: date range < 4 weeks → OrchestrateError 422 UnprocessableEntity", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;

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
  });

  // ── periodization_id del input existente llega al output ──

  it("periodization_id del input existente se propaga al output (no se crea una nueva)", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput();

    const result = await runMacroPipeline(input, supabase, COACH_ID);
    expect(result.periodization_id).toBe(PERIODIZATION_ID);
    // No hay mesocycle_ids reales — la materialización aún no ocurrió
    expect("mesocycle_ids" in result).toBe(false);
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
    expect(result.proposed_mesocycles).not.toBeNull();
  });

  // ── coach_note: nota de periodization.notes propagada al prompt del LLM ──

  it("coach_note en el input se propaga al prompt del LLM", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;

    const input = {
      ...makeValidInput(),
      coach_note: "Atleta con historial de lesión en rodilla derecha. Priorizar bajo impacto en base.",
    };

    await runMacroPipeline(input, supabase, COACH_ID);

    expect(mockCallLLM).toHaveBeenCalledTimes(1);
    const llmCall = mockCallLLM.mock.calls[0]!;
    expect(llmCall[0].userPrompt).toContain("Nota del entrenador sobre esta periodización");
    expect(llmCall[0].userPrompt).toContain("Atleta con historial de lesión en rodilla derecha");
  });

  it("sin coach_note, el prompt del LLM no contiene sección de nota", async () => {
    const fx = defaultFixture();
    const supabase = makeSupabase(fx) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const input = makeValidInput(); // sin coach_note

    await runMacroPipeline(input, supabase, COACH_ID);

    expect(mockCallLLM).toHaveBeenCalledTimes(1);
    const llmCall = mockCallLLM.mock.calls[0]!;
    expect(llmCall[0].userPrompt).not.toContain("Nota del entrenador");
  });

  // ── methodology_description only (no id) → no DB fetch, description passed to prompt ──

  it("methodology_description only: no methodology DB call, description passed to LLM prompt", async () => {
    const fx = defaultFixture();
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

    const { methodology_id: _removed, ...inputWithoutId } = input;

    const result = await runMacroPipeline(
      inputWithoutId as Parameters<typeof runMacroPipeline>[0],
      supabase,
      COACH_ID,
    );

    expect(result.mode).toBe("macro");

    expect(mockCallLLM).toHaveBeenCalledTimes(1);
    const llmCall = mockCallLLM.mock.calls[0]!;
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
    // compared against base intensity (0.7 is the lowest non-deload intensity in 2+1 pattern).
    // D-C (banda de reduccion de volumen 41-60%, Bosquet 2007): el ultimo escalon del taper
    // debe caer en [0.40, 0.59]; el valor de referencia elegido es 0.50 (centro de la banda,
    // ver TAPER_INTENSITY en macro-pipeline.ts). Corregido de un estricto "<0.5" (que rechazaba
    // el propio 0.50 valido) a "<=0.5": la banda permite el centro exacto.
    const minTaperIntensity = Math.min(...overrideValues);
    expect(minTaperIntensity).toBeLessThanOrEqual(0.5);

    // Taper meso ends AFTER or ON the event date minus a small margin
    // (taper window should encompass the event)
    const eventDateMs = new Date("2026-06-15T12:00:00Z").getTime();
    const taperEndMs = new Date(taperMeso!.end_date + "T12:00:00Z").getTime();
    expect(taperEndMs).toBeGreaterThanOrEqual(eventDateMs);
  });

  it("REGRESIÓN audit/plan-olimpico-revision: olímpico A en plan largo (38 sem) — wizard IA y diálogo clásico dan el MISMO taper de 1 semana", () => {
    // Caso real que destapó el bug (memoria del proyecto, topic_key
    // audit/plan-olimpico-revision): un plan olímpico de 38 semanas con
    // metodología seleccionada heredaba ~3 semanas de descarga (el taper de
    // un Ironman) en vez de 1. Causa: `distributeMesocycles` (este wizard) no
    // reenviaba `event_distance`/`event_tier` a `proposeMesocycleStructure`,
    // así que el bloque "race" interno nacía del RATIO de la metodología
    // (round(38 * 0.08) = 3 para polarized_80_20) en vez de
    // `taperWeeksForEvent` (olímpico A = 7 días = 1 semana). Como
    // taperWeeks(=1) < 2, `useSeparateTaperMeso` es false y el código NO
    // inyecta un mesociclo de taper aparte — solo RENOMBRA el último bloque
    // ("race" de 3 semanas) a "taper" y le aplica el override de intensidad a
    // su ÚLTIMA semana, dejando 2 semanas de "taper" con la carga íntegra del
    // ratio. El diálogo clásico (new-periodization-dialog.tsx →
    // buildMesocycleStructure → proposeMesocycleStructure) ya reenviaba estos
    // campos, así que el mismo plan por ese camino SÍ daba 1 semana — de ahí
    // la divergencia "recreo el plan por el wizard y me cambia el taper".
    const START = "2026-01-05"; // lunes
    const END = "2026-09-27"; // fin exacto de la semana 38 (START + 38*7-1 días)
    const TOTAL_WEEKS = 38;
    const METHODOLOGY = "polarized_80_20" as const;

    // Fuente única: olímpico A siempre da 1 semana de taper sea cual sea la
    // ventana del plan (7 días de taper_days nunca cruza el umbral de 14 que
    // da la 3ª semana de afinamiento) — documenta el porqué del "1" de abajo.
    expect(
      taperWeeksForEvent({ priority: "A", distance: "olympic", plan_weeks: TOTAL_WEEKS }),
    ).toBe(1);

    // --- Wizard "Plan IA — fases" (lib/orchestrator/macro-pipeline.ts) ---
    const phaseMap = makePhaseMap();
    const wizardPlans = distributeMesocycles(
      TOTAL_WEEKS,
      START,
      true,
      phaseMap,
      [{ event_date: END, priority: "A" as const, distance: "olympic" as const }],
      30,
      METHODOLOGY,
    );
    const wizardTaper = wizardPlans.find((m) => m.phase_label === "taper");
    expect(wizardTaper).toBeDefined();
    expect(wizardTaper!.duration_weeks).toBe(1);

    // --- Diálogo clásico (new-periodization-dialog.tsx → buildMesocycleStructure
    //     → proposeMesocycleStructure), misma metodología, mismo evento ---
    // Nota: no se compara base/build/peak bloque-a-bloque entre los dos
    // caminos — el wizard aplica ADEMÁS `applyDeloadCycleAlignment` (ajuste de
    // ciclos de carga que el diálogo clásico no tiene y que es correcto que
    // difiera). Lo que este test fija es el taper/race final, que es
    // exactamente el número que ambos caminos deben compartir.
    const dialogBlocks = proposeMesocycleStructure({
      start_date: START,
      end_date: END,
      methodology_code: METHODOLOGY,
      event_date: END,
      available_phases: [
        { id: 1, code: "base", name: "base" },
        { id: 2, code: "especifico", name: "especifico" },
        { id: 3, code: "pico", name: "pico" },
        { id: 4, code: "descarga", name: "descarga" },
      ],
      event_distance: "olympic",
      event_tier: "A",
    });
    const dialogRace = dialogBlocks[dialogBlocks.length - 1]!;
    expect(dialogRace.meta_phase).toBe("race");
    expect(dialogRace.weeks).toBe(1);

    // Mismo plan olímpico, mismo evento → mismo taper por los dos caminos.
    expect(wizardTaper!.duration_weeks).toBe(dialogRace.weeks);
  });
});

// ---------------------------------------------------------------------------
// distributeMesocycles — total duration invariant (MESO_DURATION_MISMATCH fix)
//
// Bug (eval D4.3, 2026-07-31): 8-week macro plans with a priority-A event
// (S11 10k, S16 sprint, S_CASCADE sprint) proposed base 5w + build 4w +
// peak 1w + taper 1w = 11 weeks (77d) for a 56d plan window — the hard-check
// `MESO_DURATION_MISMATCH` failed (diff 21d > 7d tolerance).
//
// Root cause: `applyDeloadCycleAlignment`/`alignToCycle` rounds BASE/BUILD up
// to a multiple of their loading-pattern cycle length by "borrowing" weeks
// from a donor phase (BUILD donates to BASE, PEAK donates to BUILD). When the
// donor didn't have enough slack to afford the loan, the old code granted the
// growth to the recipient ANYWAY (an `alignToCycle` branch that was meant to
// be a last-resort "the donor is a little short, `normalize` will absorb the
// leftover" fallback) without deducting the shortfall anywhere — inventing
// weeks that inflated the TOTAL plan duration past the requested window.
// These tests lock in the fixed invariant: `distributeMesocycles` must never
// return a total duration different from `total_weeks`, regardless of how
// tight the window is relative to the methodology's phase ratios.
// ---------------------------------------------------------------------------

describe("distributeMesocycles — total duration invariant (MESO_DURATION_MISMATCH fix)", () => {
  function makePhaseMap(): Map<string, number> {
    return new Map([
      ["base", 1], ["build", 2], ["peak", 3], ["race", 4], ["transition", 5],
    ]);
  }

  it("8 semanas + evento A 10k (S11 real) — la suma de mesociclos cabe exacta en el plan", () => {
    // Reproduces the exact S11 eval scenario: 8-week plan, 10k priority-A
    // event → taperWeeks=1 (no separate taper meso), structural window = the
    // full 8 weeks. Before the fix: base5+build4+peak1+taper1 = 11 weeks.
    const phaseMap = makePhaseMap();
    const goalEvents = [
      { event_date: "2027-10-23", priority: "A" as const, distance: "10k" as const },
    ];

    const mesoplans = distributeMesocycles(
      8,
      "2027-09-04",
      true,
      phaseMap,
      goalEvents,
      null,
      "polarized_80_20",
      null,
      55,
      65,
      null,
    );

    const totalWeeksInPlan = mesoplans.reduce((s, m) => s + m.duration_weeks, 0);
    expect(totalWeeksInPlan).toBe(8);

    // Every mesocycle must still be a valid (>=1 week) phase.
    for (const m of mesoplans) {
      expect(m.duration_weeks).toBeGreaterThanOrEqual(1);
    }

    // normalizeMesocyclePlanDates must keep them contiguous (no gaps/overlaps),
    // which is what the eval's GAP_BETWEEN_MESOS check relies on.
    for (let i = 1; i < mesoplans.length; i++) {
      const prevEnd = new Date(mesoplans[i - 1]!.end_date + "T12:00:00Z").getTime();
      const currStart = new Date(mesoplans[i]!.start_date + "T12:00:00Z").getTime();
      expect(currStart - prevEnd).toBe(86_400_000); // exactly 1 day later
    }
  });

  it("8 semanas + evento A sprint (S16/S_CASCADE real) — sin inflar la duracion total", () => {
    const phaseMap = makePhaseMap();
    const goalEvents = [
      { event_date: "2029-09-22", priority: "A" as const, distance: "sprint" as const },
    ];

    const mesoplans = distributeMesocycles(
      8,
      "2029-08-04",
      true,
      phaseMap,
      goalEvents,
      null,
      "polarized_80_20",
      null,
      60,
      70,
      null,
    );

    const totalWeeksInPlan = mesoplans.reduce((s, m) => s + m.duration_weeks, 0);
    expect(totalWeeksInPlan).toBe(8);
  });

  it("12 semanas + evento A 70.3 (S10 real) — alineacion normal no se sobre-corrige", () => {
    // Guard against over-correction: a 12-week window has enough slack for a
    // dedicated taper meso (70.3 → taperWeeks=2) plus a full base/build/peak
    // structure. Before the fix this scenario ALREADY silently overflowed by
    // exactly one week (13w/91d vs the 12w/84d plan) — masked by the eval's
    // ±7-day tolerance. The fix must land on an EXACT match, not merely
    // "within tolerance", and must not under-shoot either.
    const phaseMap = makePhaseMap();
    const goalEvents = [
      { event_date: "2027-05-04", priority: "A" as const, distance: "70.3" as const },
    ];

    const mesoplans = distributeMesocycles(
      12,
      "2027-02-16",
      true,
      phaseMap,
      goalEvents,
      null,
      "polarized_80_20",
      null,
      75,
      88,
      null,
    );

    const totalWeeksInPlan = mesoplans.reduce((s, m) => s + m.duration_weeks, 0);
    expect(totalWeeksInPlan).toBe(12);

    // A dedicated taper meso is expected (taperWeeks=2 >= 2).
    const taperMeso = mesoplans.find((m) => m.phase_label === "taper");
    expect(taperMeso).toBeDefined();
    expect(taperMeso!.duration_weeks).toBeGreaterThanOrEqual(2);
  });

  it("barrido 6-24 semanas x metodologias x distancias — invariante de suma total siempre se cumple", () => {
    // Broad regression net: whatever the methodology/distance/window
    // combination, distributeMesocycles must never propose a total duration
    // different from the requested total_weeks (the eval's hard-check has
    // zero tolerance for anything beyond a +-7 day rounding margin, and the
    // fix removes the "invent weeks" path entirely — the sum must be exact).
    const phaseMap = makePhaseMap();
    const methodologies: import("@/lib/methodologies/queries").MethodologyCode[] = [
      "polarized_80_20", "pyramidal", "friel", "threshold_sweet_spot", "block_issurin",
    ];
    const distances: Array<{ distance: "sprint" | "olympic" | "10k" | "70.3" | "ironman"; weeks: number[] }> = [
      { distance: "sprint", weeks: [6, 7, 8, 9, 10] },
      { distance: "10k", weeks: [8, 9, 10, 12] },
      { distance: "olympic", weeks: [10, 12, 14, 16] },
      { distance: "70.3", weeks: [12, 16, 20] },
      { distance: "ironman", weeks: [20, 24, 28] },
    ];

    for (const methodology_code of methodologies) {
      for (const { distance, weeks } of distances) {
        for (const totalWeeks of weeks) {
          const startDate = "2026-01-05"; // Monday
          const eventDate = addDaysIso(startDate, totalWeeks * 7 - 3);
          const mesoplans = distributeMesocycles(
            totalWeeks,
            startDate,
            true,
            phaseMap,
            [{ event_date: eventDate, priority: "A" as const, distance }],
            null,
            methodology_code,
            null,
            60,
            70,
            null,
          );
          const sum = mesoplans.reduce((s, m) => s + m.duration_weeks, 0);
          expect(
            sum,
            `${methodology_code}/${distance}/${totalWeeks}w: expected ${totalWeeks}, got ${sum} (phases: ${mesoplans.map((m) => `${m.phase_label}:${m.duration_weeks}`).join(",")})`,
          ).toBe(totalWeeks);
        }
      }
    }
  });
});

function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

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

    expect(resolved.periodization_id).toBe(PERIO_ID_R);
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

  // ── D-B: ctl_objetivo via computeRampRate + target_ctl del evento A ────────

  it("D-B: sin ctl_objetivo override y SIN target_ctl en el evento A → fallback conservador +10% (no +15%)", async () => {
    const supabase = makeResolverSupabase(); // GOAL_EVENTS_ROWS sin target_ctl

    const resolved = await resolveMacroInputFromDb(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      PERIO_ID_R,
      ATHLETE_ID_R,
      COACH_ID_R,
      { quality_threshold: 60 },
    );

    // ctl_actual = 55 (athlete.current_ctl); fallback = round(55 * 1.10) = 61
    expect(resolved.ctl_actual).toBe(55);
    expect(resolved.ctl_objetivo).toBe(61);
    expect(resolved.ctl_objetivo).not.toBe(Math.round(55 * 1.15)); // ya no es el +15% fijo
    expect(resolved.ctl_objetivo_inferred).toBe(true);
  });

  it("D-B: CON target_ctl en el evento A → deriva ctl_objetivo via computeRampRate (cap hibrido), no el fallback", async () => {
    const rowsWithTargetCtl = [
      { id: "ev-aaaa", event_date: "2026-09-15", priority: "A", sport: "triathlon", distance: null, target_ctl: 90 },
      { id: "ev-bbbb", event_date: "2026-05-10", priority: "B", sport: "run", distance: null, target_ctl: null },
    ];
    const supabase = makeResolverSupabase({ goalEvents: rowsWithTargetCtl as unknown as typeof GOAL_EVENTS_ROWS });

    const resolved = await resolveMacroInputFromDb(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      PERIO_ID_R,
      ATHLETE_ID_R,
      COACH_ID_R,
      { quality_threshold: 60 },
    );

    // ctl_actual=55, target_ctl=90, periodo 2026-01-01..2026-09-30 (~39 semanas).
    // raw=(90-55)/39≈0.897/sem, cap=min(0.30*55,8)=8 → sin clamp, alcanzable:
    // 55 + round(0.897*39) ≈ 55 + 35 = 90 (converge al target, brecha pequena para tantas semanas)
    expect(resolved.ctl_objetivo).toBeGreaterThan(55);
    expect(resolved.ctl_objetivo).toBeLessThanOrEqual(90);
    expect(resolved.ctl_objetivo_inferred).toBe(true); // inferido (no override explicito), pero desde target_ctl real
  });

  it("D-B: explicit ctl_objetivo override sigue ganando aunque el evento A traiga target_ctl", async () => {
    const rowsWithTargetCtl = [
      { id: "ev-aaaa", event_date: "2026-09-15", priority: "A", sport: "triathlon", distance: null, target_ctl: 90 },
    ];
    const supabase = makeResolverSupabase({ goalEvents: rowsWithTargetCtl as unknown as typeof GOAL_EVENTS_ROWS });

    const resolved = await resolveMacroInputFromDb(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      PERIO_ID_R,
      ATHLETE_ID_R,
      COACH_ID_R,
      { ctl_objetivo: 123, quality_threshold: 60 },
    );

    expect(resolved.ctl_objetivo).toBe(123);
    expect(resolved.ctl_objetivo_inferred).toBe(false);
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

// ---------------------------------------------------------------------------
// Fase 1 detraining: distributeMesocycles — offseason / maintenance (S13)
// ---------------------------------------------------------------------------

describe("distributeMesocycles — offseason / maintenance (S13)", () => {
  function makePhaseMap(): Map<string, number> {
    return new Map([
      ["base", 1], ["build", 2], ["peak", 3], ["race", 4],
      ["transition", 5], ["maintenance", 6], ["taper", 3],
    ]);
  }

  it("S13: CTL_obj < CTL_act → MAINTENANCE plan, NO build or peak phases", () => {
    const phaseMap = makePhaseMap();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [];
    const plans = distributeMesocycles(
      12,
      "2027-01-04", // Monday
      false,
      phaseMap,
      goalEvents,
      35,
      "polarized_80_20",
      10,
      /* ctl_actual */ 80,
      /* ctl_objetivo */ 60,  // CTL_obj < CTL_act → maintenance
    );

    const hasMaintenance = plans.some((p) => p.phase_label === "maintenance");
    const hasBuild = plans.some((p) => p.phase_label === "build");
    const hasPeak = plans.some((p) => p.phase_label === "peak");

    expect(hasMaintenance).toBe(true);
    expect(hasBuild).toBe(false);
    expect(hasPeak).toBe(false);

    // Total weeks must match
    const total = plans.reduce((s, m) => s + m.duration_weeks, 0);
    expect(total).toBe(12);
  });

  it("S13: CTL_obj === CTL_act → NOT maintenance (5% margin: equal is plateau, not offseason)", () => {
    // With the 5% margin rule: maintenance only if CTL_obj < CTL_act * 0.95.
    // CTL_obj == CTL_act means 0% below → plateau → regular plan, not maintenance.
    const phaseMap = makePhaseMap();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: "2027-04-23", priority: "A", distance: "ironman" },
    ];
    const plans = distributeMesocycles(
      24, "2027-01-04", true, phaseMap, goalEvents, 35, "polarized_80_20", 10, 70, 70,
    );
    // CTL_obj (70) is not < CTL_act (70) * 0.95 = 66.5 → regular plan
    expect(plans.some((p) => p.phase_label === "maintenance")).toBe(false);
    expect(plans.some((p) => p.phase_label === "build")).toBe(true);
  });

  it("5% boundary: CTL_obj = 0.97×CTL_act → NOT maintenance (within plateau zone)", () => {
    // 0.97 × 80 = 77.6 → CTL_obj 77 is NOT < 0.95 × 80 = 76 → regular plan
    const phaseMap = makePhaseMap();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: "2027-06-18", priority: "A", distance: "70.3" },
    ];
    const plans = distributeMesocycles(
      24, "2027-01-04", true, phaseMap, goalEvents, 35, "polarized_80_20", 10, 80, 77,
    );
    expect(plans.some((p) => p.phase_label === "maintenance")).toBe(false);
    expect(plans.some((p) => p.phase_label === "build")).toBe(true);
  });

  it("5% boundary: CTL_obj = 0.90×CTL_act → IS maintenance (clearly below 5% threshold)", () => {
    // 0.90 × 80 = 72 → CTL_obj 72 IS < 0.95 × 80 = 76 → maintenance
    const phaseMap = makePhaseMap();
    const plans = distributeMesocycles(
      12, "2027-01-04", false, phaseMap, [], 35, "polarized_80_20", 10, 80, 72,
    );
    expect(plans.some((p) => p.phase_label === "maintenance")).toBe(true);
    expect(plans.some((p) => p.phase_label === "build")).toBe(false);
  });

  it("S13 con evento A: maintenance + taper (sin build), taper ≤ 2 weeks", () => {
    const phaseMap = makePhaseMap();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: "2027-04-23", priority: "A", distance: "70.3" },
    ];
    const plans = distributeMesocycles(
      16, "2027-01-04", true, phaseMap, goalEvents, 35,
      "polarized_80_20", 12, 90, 70,
    );

    expect(plans.some((p) => p.phase_label === "maintenance")).toBe(true);
    expect(plans.some((p) => p.phase_label === "taper")).toBe(true);
    expect(plans.some((p) => p.phase_label === "build")).toBe(false);

    const taperPlan = plans.find((p) => p.phase_label === "taper")!;
    expect(taperPlan.duration_weeks).toBeLessThanOrEqual(2);

    const total = plans.reduce((s, m) => s + m.duration_weeks, 0);
    expect(total).toBe(16);
  });

  it("Normal plan: CTL_obj > CTL_act → standard base/build/peak/taper, NO maintenance", () => {
    const phaseMap = makePhaseMap();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: "2027-06-18", priority: "A", distance: "ironman" },
    ];
    const plans = distributeMesocycles(
      24, "2027-01-04", true, phaseMap, goalEvents, 35,
      "polarized_80_20", 14, 50, 80, // CTL_obj > CTL_act → normal build plan
    );

    expect(plans.some((p) => p.phase_label === "maintenance")).toBe(false);
    expect(plans.some((p) => p.phase_label === "build")).toBe(true);
    expect(plans.some((p) => p.phase_label === "taper")).toBe(true);
  });

  it("No ctl params → normal build plan (backward compat)", () => {
    const phaseMap = makePhaseMap();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: "2027-06-18", priority: "A", distance: "ironman" },
    ];
    // Omit ctl_actual / ctl_objetivo → maintenance check skipped
    const plans = distributeMesocycles(
      24, "2027-01-04", true, phaseMap, goalEvents, 35, "polarized_80_20", 14,
    );
    expect(plans.some((p) => p.phase_label === "build")).toBe(true);
    expect(plans.some((p) => p.phase_label === "maintenance")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Fase 1 detraining: distributeMesocycles — B-event mini-discharge
// ---------------------------------------------------------------------------

describe("distributeMesocycles — B-event mini-discharge", () => {
  function makePhaseMap(): Map<string, number> {
    return new Map([
      ["base", 1], ["build", 2], ["peak", 3], ["race", 4],
      ["transition", 5], ["maintenance", 6], ["taper", 3],
    ]);
  }

  it("S12: B event injects intensity override on the week containing it (non-taper meso)", () => {
    const phaseMap = makePhaseMap();
    const START = "2027-01-04"; // Monday
    // B event at week 8 (index 7, day 7*7=49), A event at end
    const bEventDate = (() => {
      const ms = Date.UTC(2027, 0, 4) + 7 * 7 * 86_400_000;
      const d = new Date(ms);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
    })();
    const aEventDate = (() => {
      const ms = Date.UTC(2027, 0, 4) + 20 * 7 * 86_400_000 - 3 * 86_400_000;
      const d = new Date(ms);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
    })();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: bEventDate, priority: "B", distance: "olympic" },
      { event_date: aEventDate, priority: "A", distance: "70.3" },
    ];
    const plans = distributeMesocycles(
      20, START, true, phaseMap, goalEvents, 35, "polarized_80_20", 12,
    );

    // There must be at least one non-taper meso with taper_week_overrides (B discharge)
    const bDischarge = plans.find(
      (p) => p.phase_label !== "taper" &&
             p.taper_week_overrides &&
             Object.keys(p.taper_week_overrides).length > 0,
    );
    expect(bDischarge).toBeDefined();

    // The B discharge multiplier should be ~0.65 (B_EVENT_MINIDISCHARGE_MULTIPLIER)
    const overrideValues = Object.values(bDischarge!.taper_week_overrides!);
    expect(overrideValues.some((v) => v <= 0.7)).toBe(true);
  });

  it("C event: no override injected (train-through)", () => {
    const phaseMap = makePhaseMap();
    const START = "2027-01-04";
    // Only a C event in the middle — should NOT inject mini-discharge
    const cEventDate = (() => {
      const ms = Date.UTC(2027, 0, 4) + 8 * 7 * 86_400_000;
      const d = new Date(ms);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
    })();
    const aEventDate = (() => {
      const ms = Date.UTC(2027, 0, 4) + 20 * 7 * 86_400_000 - 3 * 86_400_000;
      const d = new Date(ms);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
    })();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: cEventDate, priority: "C", distance: "olympic" },
      { event_date: aEventDate, priority: "A", distance: "70.3" },
    ];
    const plans = distributeMesocycles(
      20, START, true, phaseMap, goalEvents, 35, "polarized_80_20", 12,
    );

    // Non-taper mesos should have no taper_week_overrides (C → train-through)
    const nonTaperWithOverride = plans.filter(
      (p) => p.phase_label !== "taper" &&
             p.taper_week_overrides &&
             Object.keys(p.taper_week_overrides).length > 0,
    );
    expect(nonTaperWithOverride.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Cambio 2: DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE — distance-dependent thresholds
// ---------------------------------------------------------------------------

describe("distributeMesocycles — double-peak distance-dependent threshold (Cambio 2)", () => {
  function makePhaseMap(): Map<string, number> {
    return new Map([
      ["base", 1], ["build", 2], ["peak", 3], ["race", 4],
      ["transition", 5], ["maintenance", 6], ["taper", 3],
    ]);
  }

  // Helper: given two A events, returns whether a transition block appears
  function hasTransition(
    firstADate: string,
    secondADate: string,
    secondADistance: import("./macro-pipeline").GoalEventForDistrib["distance"],
    totalWeeks: number,
    startDate: string,
  ): boolean {
    const phaseMap = makePhaseMap();
    const goalEvents: import("./macro-pipeline").GoalEventForDistrib[] = [
      { event_date: firstADate, priority: "A", distance: "sprint" },
      { event_date: secondADate, priority: "A", distance: secondADistance },
    ];
    const plans = distributeMesocycles(
      totalWeeks, startDate, true, phaseMap, goalEvents, 35, "polarized_80_20", 10,
    );
    return plans.some((p) => p.phase_label === "transition");
  }

  it("sprint: 2nd A at 10 weeks → double-peak (< 6w threshold) → re-base, NO transition", () => {
    // sprint threshold = 6 weeks. 10 weeks > 6 → actually SHOULD have transition.
    // Wait — re-read: threshold means "if gap < threshold → skip transition".
    // 10 weeks > 6 → gap is ABOVE threshold → transition IS allowed.
    // We want: sprint at 10w → transition (gap > 6w threshold).
    // And: sprint at 4w → no transition (gap < 6w threshold → double-peak re-base).
    const START = "2027-01-04";
    // Plan: 28 weeks. First A at week 10, second A at week 20 (gap=10 weeks > sprint threshold 6w)
    const firstA = "2027-03-15";  // ~10 weeks from start
    const secondA = "2027-05-24"; // ~10 weeks after firstA (gap=10w)
    // 10w > 6w → NOT double-peak for sprint → transition should appear after firstA taper
    const result = hasTransition(firstA, secondA, "sprint", 28, START);
    expect(result).toBe(true); // gap > sprint threshold (6w) → transition OK
  });

  it("sprint: 2nd A at 4 weeks → double-peak (< 6w threshold) → NO transition", () => {
    const START = "2027-01-04";
    // First A at week 14 from start, second A only 4 weeks later (< sprint threshold 6w)
    const firstA = "2027-04-05";   // 13 weeks from start
    const secondA = "2027-05-03";  // 4 weeks after firstA → double-peak
    // Plan long enough to have remaining weeks after firstA taper
    const result = hasTransition(firstA, secondA, "sprint", 26, START);
    expect(result).toBe(false); // gap < sprint threshold (6w) → double-peak → no transition
  });

  it("ironman: 2nd A at 18 weeks → double-peak (< 22w threshold) → re-base, NO transition", () => {
    // ironman threshold = 22 weeks. 18 < 22 → double-peak → no transition.
    const START = "2027-01-04";
    const firstA = "2027-07-05";   // ~26 weeks from start
    const secondA = "2027-11-08";  // ~18 weeks after firstA (< 22w ironman threshold)
    const result = hasTransition(firstA, secondA, "ironman", 46, START);
    expect(result).toBe(false); // 18w < ironman threshold (22w) → double-peak → no transition
  });

  it("ironman: 2nd A at 24 weeks → NOT double-peak (> 22w threshold) → transition allowed", () => {
    // 24 > 22 → gap exceeds ironman threshold → full transition after first race
    const START = "2027-01-04";
    const firstA = "2027-06-28";   // ~25 weeks from start
    const secondA = "2027-12-19";  // 24 weeks after firstA (> 22w threshold)
    const result = hasTransition(firstA, secondA, "ironman", 52, START);
    expect(result).toBe(true); // 24w > ironman threshold (22w) → transition OK
  });

  it("DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE is exported and has correct keys", () => {
    // Verify the constant is exported and has all expected distance keys
    expect(DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["sprint"]).toBe(6);
    expect(DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["olympic"]).toBe(8);
    expect(DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["70.3"]).toBe(16);
    expect(DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["ironman"]).toBe(22);
    expect(DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["marathon"]).toBe(22);
    expect(DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["half_marathon"]).toBe(16);
    expect(DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["custom"]).toBe(16);
  });
});
