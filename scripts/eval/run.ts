/**
 * run.ts — D4.3 Eval Harness Entry Point
 *
 * Directly calls runMacroPipeline / runMesoPipeline / runMicroPipeline
 * with a service-role Supabase client (bypasses RLS / HTTP layer).
 *
 * Usage:
 *   npx dotenv -e .env.local -- npx tsx scripts/eval/run.ts
 *
 * Or via package.json script:
 *   pnpm eval
 */

// Load env vars: dotenv reads .env by default; for .env.local we rely on
// the npm "eval" script which uses dotenvx to inject vars before tsx runs.
// This import is a fallback for manual invocation with a plain .env file.
import "dotenv/config";
import { format as utilFormat } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

import { runMacroPipeline, type MacroInputResolved } from "@/lib/orchestrator/macro-pipeline";
import { runMesoPipeline } from "@/lib/orchestrator/meso-pipeline";
import { runMicroPipeline } from "@/lib/orchestrator/micro-pipeline";
import { OrchestrateError, callMacroMaterialize } from "@/lib/orchestrator/db-helpers";
import type { MacroOutput, MesoOutput, MicroOutput, ResolvedMesoInput } from "@/lib/orchestrator/types";

import { EVAL_FIXTURES } from "./fixtures";
import {
  SCENARIOS,
  CASCADE_SCENARIO,
  type EvalScenario,
  type MicroScenario,
  type MesoScenario,
  type MacroScenario,
  type NewMesoSpec,
  type NewMicroSpec,
} from "./scenarios";
import {
  checkMicroOutput,
  checkMesoOutput,
  checkMacroOutput,
  checkExpectedError,
  type HardCheckResult,
} from "./validators/hard-checks";
import {
  judgePipelineOutput,
  type JudgeResult,
  type JudgeContext,
} from "./validators/llm-judge";
import { writeReport, saveReport, type ScenarioResult, type EvalSummary } from "./report";
import { runCleanup, createEvalRunContext, type EvalRunContext } from "./cleanup";

// ─── Constants ────────────────────────────────────────────────────────────────

const ATHLETE = EVAL_FIXTURES.athletes.advanced;
const METHODOLOGY = EVAL_FIXTURES.methodology.polarized_80_20;

// ─── Setup ────────────────────────────────────────────────────────────────────

function buildSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing env vars: NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY. " +
        "Create .env.local with these values or export them before running.",
    );
  }

  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false },
  });
}

// ─── Fixture meso creation ────────────────────────────────────────────────────

/**
 * Creates an isolated periodization + mesocycle for one meso scenario.
 *
 * Each scenario gets its own fresh periodization (no ai_plan_proposals rows),
 * so the meso-pipeline phase lock (macro_not_accepted) never fires.
 * Both the new periodization ID and mesocycle ID are registered in ctx so
 * runCleanup can delete them without relying on any name pattern.
 *
 * Returns the new mesocycle ID.
 */
async function createFixtureMeso(
  supabase: SupabaseClient<Database>,
  spec: NewMesoSpec,
  ctx: EvalRunContext,
): Promise<string> {
  const phaseCode = spec.order_index === 0 ? "base" : spec.order_index === 1 ? "build" : "peak";

  const { data: phases } = await supabase
    .from("training_phases")
    .select("id, code")
    .eq("code", phaseCode)
    .limit(1);

  const phaseId = (phases as Array<{ id: number; code: string }> | null)?.[0]?.id ?? 1;

  // Create an isolated periodization so no pending ai_plan_proposals exist for it.
  const { data: period, error: periodError } = await supabase
    .from("periodizations")
    .insert({
      athlete_id: EVAL_FIXTURES.athletes.advanced.athlete_id,
      name: `EVAL-D4.3-${spec.name_suffix}`,
      start_date: spec.start_date,
      end_date: spec.end_date,
      methodology_id: EVAL_FIXTURES.methodology.polarized_80_20.id,
    })
    .select("id")
    .single();

  if (periodError || !period) {
    throw new Error(
      `Failed to create fixture periodization for '${spec.name_suffix}': ${periodError?.message ?? "unknown"}`,
    );
  }

  const periodizationId = (period as { id: string }).id;
  ctx.periodization_ids.add(periodizationId);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data, error } = await sb
    .from("mesocycles")
    .insert({
      periodization_id: periodizationId,
      phase_id: phaseId,
      start_date: spec.start_date,
      end_date: spec.end_date,
      loading_pattern: spec.loading_pattern,
      order_index: spec.order_index,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(
      `Failed to create fixture meso '${spec.name_suffix}': ${error?.message ?? "unknown"}`,
    );
  }

  ctx.mesocycle_ids.add(data.id);
  console.log(
    `[setup] Created fixture periodization ${periodizationId} + mesocycle ${data.id} for ${spec.name_suffix}`,
  );
  return data.id;
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ─── Fixture micro creation ───────────────────────────────────────────────────

/**
 * Creates an isolated periodization + mesocycle + microcycle for one micro
 * scenario. Mirrors `createFixtureMeso` one level deeper.
 *
 * Why this exists (eval D4.3, 2026-07-31): S1-S5 and S14 used to reference
 * hand-picked "reference_microcycle_ids" hardcoded in fixtures.ts, generated
 * once and assumed permanent. They rotted — this harness's OWN cleanup step
 * deletes every periodization/mesocycle/microcycle it creates at the end of
 * each run, so any fixture NOT created (and re-created) by the run itself is
 * living on borrowed time. The rows were gone, and every micro scenario
 * failed `OrchestrateError(404, NotFound): Microcycle not found` in under
 * 1.2s — before the pipeline (and therefore the LLM) ever ran.
 *
 * Fix: create a fresh, fully isolated chain per scenario (own periodization →
 * own mesocycle → own microcycle), exactly like meso/macro scenarios already
 * do. This also means the microcycle has zero ai_plan_proposals against its
 * mesocycle, so the meso-pipeline phase lock (`meso_not_accepted`) never
 * fires. All three created IDs are registered in `ctx` so `runCleanup`
 * removes them after this run — nothing is left to rot for the next one.
 *
 * Returns the new microcycle ID.
 */
async function createFixtureMicro(
  supabase: SupabaseClient<Database>,
  spec: NewMicroSpec,
  ctx: EvalRunContext,
): Promise<string> {
  const { data: phases } = await supabase
    .from("training_phases")
    .select("id, code")
    .eq("code", "base")
    .limit(1);

  const phaseId = (phases as Array<{ id: number; code: string }> | null)?.[0]?.id ?? 1;
  const weekEnd = addDaysIso(spec.week_start, 6);

  const { data: period, error: periodError } = await supabase
    .from("periodizations")
    .insert({
      athlete_id: EVAL_FIXTURES.athletes.advanced.athlete_id,
      name: `EVAL-D4.3-${spec.name_suffix}`,
      start_date: spec.week_start,
      end_date: weekEnd,
      methodology_id: EVAL_FIXTURES.methodology.polarized_80_20.id,
    })
    .select("id")
    .single();

  if (periodError || !period) {
    throw new Error(
      `Failed to create fixture periodization for '${spec.name_suffix}': ${periodError?.message ?? "unknown"}`,
    );
  }

  const periodizationId = (period as { id: string }).id;
  ctx.periodization_ids.add(periodizationId);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data: meso, error: mesoError } = await sb
    .from("mesocycles")
    .insert({
      periodization_id: periodizationId,
      phase_id: phaseId,
      start_date: spec.week_start,
      end_date: weekEnd,
      loading_pattern: "3+1",
      order_index: 0,
    })
    .select("id")
    .single();

  if (mesoError || !meso) {
    throw new Error(
      `Failed to create fixture mesocycle for '${spec.name_suffix}': ${mesoError?.message ?? "unknown"}`,
    );
  }

  const mesocycleId = (meso as { id: string }).id;
  ctx.mesocycle_ids.add(mesocycleId);

  const { data: micro, error: microError } = await sb
    .from("microcycles")
    .insert({
      mesocycle_id: mesocycleId,
      week_start: spec.week_start,
      microcycle_type: spec.microcycle_type,
      target_tss: spec.target_tss,
    })
    .select("id")
    .single();

  if (microError || !micro) {
    throw new Error(
      `Failed to create fixture microcycle for '${spec.name_suffix}': ${microError?.message ?? "unknown"}`,
    );
  }

  const microcycleId = (micro as { id: string }).id;
  ctx.microcycle_ids.add(microcycleId);
  console.log(
    `[setup] Created fixture periodization ${periodizationId} + mesocycle ${mesocycleId} + microcycle ${microcycleId} for ${spec.name_suffix}`,
  );
  return microcycleId;
}

// ─── Token tracking ───────────────────────────────────────────────────────────

let _totalTokensIn = 0;
let _totalTokensOut = 0;

// Intercept console.info to capture token counts from llm-caller.
// llm-caller emits printf-style args: console.info("[...] tokens_in=%d ...", N, M, L)
// args.join(" ") produces "tokens_in=%d" — the regex never matches.
// Use util.format() to expand %d placeholders before applying the regex.
const _originalConsoleInfo = console.info;
console.info = (...args: unknown[]) => {
  _originalConsoleInfo(...args);
  const msg = typeof args[0] === "string" && args.length > 1
    ? utilFormat(...(args as Parameters<typeof utilFormat>))
    : args.join(" ");
  const inMatch = /tokens_in=(\d+)/.exec(msg);
  const outMatch = /tokens_out=(\d+)/.exec(msg);
  if (inMatch) _totalTokensIn += parseInt(inMatch[1]!, 10);
  if (outMatch) _totalTokensOut += parseInt(outMatch[1]!, 10);
};

// ─── Scenario runners ─────────────────────────────────────────────────────────

async function runMicroScenario(
  scenario: MicroScenario,
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
): Promise<ScenarioResult> {
  const start = Date.now();
  let output: MicroOutput | undefined;
  let error: string | undefined;
  let hardChecks: HardCheckResult = { passed: false, failures: [], checks_run: [] };
  let judge: JudgeResult | null = null;
  let errorScenarioPassed = false;

  const tokensBefore = { in: _totalTokensIn, out: _totalTokensOut };

  // Resolve fixture microcycle ID — mirrors runMesoScenario's fixture-meso
  // resolution. Each micro scenario gets its own isolated periodization +
  // mesocycle + microcycle (see createFixtureMicro) instead of depending on
  // hand-picked "reference" IDs that rot once the DB (or this harness's own
  // cleanup) removes them.
  const input = { ...scenario.input };
  if (scenario.needs_fixture_micro && scenario.fixture_micro_spec) {
    try {
      const fixtureId = await createFixtureMicro(
        supabase,
        scenario.fixture_micro_spec,
        ctx,
      );
      input.microcycle_id = fixtureId;
    } catch (err) {
      return {
        id: scenario.id,
        mode: "micro",
        description: scenario.description,
        tags: scenario.tags,
        input,
        output: undefined,
        hard_checks: {
          passed: false,
          failures: [`FIXTURE_SETUP_FAILED: ${err instanceof Error ? err.message : String(err)}`],
          checks_run: ["fixture_setup"],
        },
        judge: null,
        latency_ms: Date.now() - start,
        tokens_in: 0,
        tokens_out: 0,
        error: `Fixture setup failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  try {
    output = await runMicroPipeline(input, supabase, ATHLETE.coach_id);

    // Register any persisted artifacts so cleanup can target them precisely.
    if (output) {
      if (output.proposal_id) ctx.proposal_ids.add(output.proposal_id);
      // assignments are only persisted when persist:true; track them regardless.
      for (const a of output.assignments ?? []) {
        if (a.id) ctx.assignment_ids.add(a.id);
      }
    }

    if (scenario.expected_error_code) {
      // Expected an error but got success
      hardChecks = checkExpectedError(undefined, scenario.expected_error_code);
    } else {
      hardChecks = await checkMicroOutput(output, supabase);

      // LLM judge
      const judgeCtx: JudgeContext = {
        scenario_id: scenario.id,
        mode: "micro",
        input,
        output,
        athlete: {
          name: ATHLETE.name,
          modality: ATHLETE.modality,
          current_levels: { ...ATHLETE.current_levels },
        },
        methodology: METHODOLOGY,
        hard_check_failures: hardChecks.failures,
      };
      judge = await judgePipelineOutput(judgeCtx);
    }
  } catch (err) {
    if (scenario.expected_error_code) {
      hardChecks = checkExpectedError(err, scenario.expected_error_code);
      errorScenarioPassed = hardChecks.passed;
    } else {
      error = err instanceof OrchestrateError
        ? `OrchestrateError(${err.httpStatus}, ${err.code}): ${err.detail ?? ""}`
        : err instanceof Error
          ? err.message
          : String(err);
      hardChecks = {
        passed: false,
        failures: [`PIPELINE_ERROR: ${error}`],
        checks_run: ["pipeline_execution"],
      };
    }
  }

  const latency = Date.now() - start;
  return {
    id: scenario.id,
    mode: "micro",
    description: scenario.description,
    tags: scenario.tags,
    input,
    output,
    hard_checks: hardChecks,
    judge,
    latency_ms: latency,
    tokens_in: _totalTokensIn - tokensBefore.in,
    tokens_out: _totalTokensOut - tokensBefore.out,
    error,
    expected_error: scenario.expected_error_code,
    error_scenario_passed: errorScenarioPassed,
  };
}

async function runMesoScenario(
  scenario: MesoScenario,
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
): Promise<ScenarioResult> {
  const start = Date.now();
  let output: MesoOutput | undefined;
  let error: string | undefined;
  let hardChecks: HardCheckResult = { passed: false, failures: [], checks_run: [] };
  let judge: JudgeResult | null = null;
  let errorScenarioPassed = false;

  const tokensBefore = { in: _totalTokensIn, out: _totalTokensOut };

  // Resolve fixture mesocycle ID
  const input = { ...scenario.input };
  if (scenario.needs_fixture_meso && scenario.fixture_meso_spec) {
    try {
      const fixtureId = await createFixtureMeso(
        supabase,
        scenario.fixture_meso_spec,
        ctx,
      );
      input.mesocycle_id = fixtureId;
    } catch (err) {
      return {
        id: scenario.id,
        mode: "meso",
        description: scenario.description,
        tags: scenario.tags,
        input,
        output: undefined,
        hard_checks: {
          passed: false,
          failures: [`FIXTURE_SETUP_FAILED: ${err instanceof Error ? err.message : String(err)}`],
          checks_run: ["fixture_setup"],
        },
        judge: null,
        latency_ms: Date.now() - start,
        tokens_in: 0,
        tokens_out: 0,
        error: `Fixture setup failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  try {
    output = await runMesoPipeline(input as ResolvedMesoInput, supabase, ATHLETE.coach_id);

    // Register persisted artifacts for targeted cleanup.
    if (output) {
      if (output.proposal_id) ctx.proposal_ids.add(output.proposal_id);
      for (const id of output.microcycle_ids ?? []) {
        ctx.microcycle_ids.add(id);
      }
    }

    if (scenario.expected_error_code) {
      hardChecks = checkExpectedError(undefined, scenario.expected_error_code);
    } else {
      hardChecks = await checkMesoOutput(output, supabase);

      const judgeCtx: JudgeContext = {
        scenario_id: scenario.id,
        mode: "meso",
        input,
        output,
        athlete: {
          name: ATHLETE.name,
          modality: ATHLETE.modality,
          current_levels: { ...ATHLETE.current_levels },
          ctl_actual: input.ctl_actual,
        },
        methodology: METHODOLOGY,
        hard_check_failures: hardChecks.failures,
      };
      judge = await judgePipelineOutput(judgeCtx);
    }
  } catch (err) {
    if (scenario.expected_error_code) {
      hardChecks = checkExpectedError(err, scenario.expected_error_code);
      errorScenarioPassed = hardChecks.passed;
    } else {
      error = err instanceof OrchestrateError
        ? `OrchestrateError(${err.httpStatus}, ${err.code}): ${err.detail ?? ""}`
        : err instanceof Error
          ? err.message
          : String(err);
      hardChecks = {
        passed: false,
        failures: [`PIPELINE_ERROR: ${error}`],
        checks_run: ["pipeline_execution"],
      };
    }
  }

  const latency = Date.now() - start;
  return {
    id: scenario.id,
    mode: "meso",
    description: scenario.description,
    tags: scenario.tags,
    input,
    output,
    hard_checks: hardChecks,
    judge,
    latency_ms: latency,
    tokens_in: _totalTokensIn - tokensBefore.in,
    tokens_out: _totalTokensOut - tokensBefore.out,
    error,
    expected_error: scenario.expected_error_code,
    error_scenario_passed: errorScenarioPassed,
  };
}

// Materializes a generated macro proposal (the real accept path) and asserts the
// DB structure. This closes the gap where the eval validated the proposal payload
// but never ran orchestrate_macro_materialize — the RPC that broke in prod on the
// stale Z1-Z5 zone constraint. Returns failure strings (empty = pass). Registers
// created mesocycle/microcycle IDs in ctx so cleanup removes them.
async function materializeAndCheckMacro(
  output: MacroOutput,
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
): Promise<string[]> {
  if (!output.proposal_id) return ["MATERIALIZE_SKIPPED: macro output has no proposal_id"];

  try {
    await callMacroMaterialize(supabase, {
      p_proposal_id: output.proposal_id,
      p_coach_id: ATHLETE.coach_id,
    });
  } catch (err) {
    return [
      `MATERIALIZE_THREW: ${
        err instanceof OrchestrateError
          ? `${err.code}: ${err.detail ?? ""}`
          : err instanceof Error
            ? err.message
            : String(err)
      }`,
    ];
  }

  const failures: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;

  const { data: mesoRows } = await sb
    .from("mesocycles")
    .select("id")
    .eq("periodization_id", output.periodization_id);
  const mesoIds = (mesoRows ?? []).map((r: { id: string }) => r.id);
  mesoIds.forEach((id: string) => ctx.mesocycle_ids.add(id));
  if (mesoIds.length === 0) failures.push("MATERIALIZE_NO_MESOS: 0 mesocycles in DB after accept");

  let microIds: string[] = [];
  if (mesoIds.length > 0) {
    const { data: micRows } = await sb
      .from("microcycles")
      .select("id")
      .in("mesocycle_id", mesoIds);
    microIds = (micRows ?? []).map((r: { id: string }) => r.id);
    microIds.forEach((id: string) => ctx.microcycle_ids.add(id));
  }
  if (microIds.length === 0) failures.push("MATERIALIZE_NO_MICROS: 0 microcycles in DB after accept");

  if (microIds.length > 0) {
    const valid = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];
    const { data: ztRows } = await sb
      .from("microcycle_zone_targets")
      .select("zone_code")
      .in("microcycle_id", microIds);
    const bad = (ztRows ?? [])
      .map((r: { zone_code: string }) => r.zone_code)
      .filter((z: string) => !valid.includes(z));
    if (bad.length > 0) {
      failures.push(`MATERIALIZE_BAD_ZONES: [${[...new Set(bad)].join(", ")}]`);
    }
  }

  return failures;
}

/**
 * Eval macro scenarios predate the periodization_id-first flow (their inputs
 * carry name/dates but no periodization_id). Create a real periodization so the
 * proposal stores a valid periodization_id and orchestrate_macro_materialize can
 * attach the mesocycles to it. Idempotent: skips if periodization_id is set.
 */
async function ensureMacroPeriodization(
  scenario: MacroScenario,
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
): Promise<void> {
  const input = scenario.input as MacroInputResolved;
  if (input.periodization_id) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data, error } = await sb
    .from("periodizations")
    .insert({
      athlete_id: input.athlete_id ?? ATHLETE.athlete_id,
      name: input.periodization_name ?? `EVAL-D4.3-${scenario.id}`,
      start_date: input.start_date,
      end_date: input.end_date,
      methodology_id: input.methodology_id ?? METHODOLOGY.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    throw new Error(
      `Failed to create periodization for ${scenario.id}: ${error?.message ?? "unknown"}`,
    );
  }
  input.periodization_id = (data as { id: string }).id;
  ctx.periodization_ids.add(input.periodization_id);
}

async function runMacroScenario(
  scenario: MacroScenario,
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
): Promise<ScenarioResult> {
  const start = Date.now();
  let output: MacroOutput | undefined;
  let error: string | undefined;
  let hardChecks: HardCheckResult = { passed: false, failures: [], checks_run: [] };
  let judge: JudgeResult | null = null;
  let errorScenarioPassed = false;

  const tokensBefore = { in: _totalTokensIn, out: _totalTokensOut };
  const hasEventA = (scenario.input.goal_events ?? []).some((ev) => ev.priority === "A");

  try {
    // Seed a real periodization so the proposal carries a valid periodization_id
    // (eval scenarios predate the periodization_id-first flow → materialize fails).
    await ensureMacroPeriodization(scenario, supabase, ctx);

    output = await runMacroPipeline(
      scenario.input as MacroInputResolved,
      supabase,
      ATHLETE.coach_id,
    );

    // Register persisted artifacts for targeted cleanup.
    if (output) {
      ctx.periodization_ids.add(output.periodization_id);
      if (output.proposal_id) ctx.proposal_ids.add(output.proposal_id);
    }

    if (scenario.expected_error_code) {
      hardChecks = checkExpectedError(undefined, scenario.expected_error_code);
    } else {
      hardChecks = await checkMacroOutput(output, supabase, hasEventA);

      // Accept + materialize the proposal and assert the DB structure (real RPC).
      const matFailures = await materializeAndCheckMacro(output, supabase, ctx);
      hardChecks.checks_run.push("macro_materialize");
      if (matFailures.length > 0) {
        hardChecks.failures.push(...matFailures);
        hardChecks.passed = false;
      }

      const judgeCtx: JudgeContext = {
        scenario_id: scenario.id,
        mode: "macro",
        input: scenario.input,
        output,
        athlete: {
          name: ATHLETE.name,
          modality: ATHLETE.modality,
          current_levels: { ...ATHLETE.current_levels },
          ctl_actual: scenario.input.ctl_actual,
        },
        methodology: METHODOLOGY,
        hard_check_failures: hardChecks.failures,
      };
      judge = await judgePipelineOutput(judgeCtx);
    }
  } catch (err) {
    if (scenario.expected_error_code) {
      hardChecks = checkExpectedError(err, scenario.expected_error_code);
      errorScenarioPassed = hardChecks.passed;
    } else {
      error = err instanceof OrchestrateError
        ? `OrchestrateError(${err.httpStatus}, ${err.code}): ${err.detail ?? ""}`
        : err instanceof Error
          ? err.message
          : String(err);
      hardChecks = {
        passed: false,
        failures: [`PIPELINE_ERROR: ${error}`],
        checks_run: ["pipeline_execution"],
      };
    }
  }

  const latency = Date.now() - start;
  return {
    id: scenario.id,
    mode: "macro",
    description: scenario.description,
    tags: scenario.tags,
    input: scenario.input,
    output,
    hard_checks: hardChecks,
    judge,
    latency_ms: latency,
    tokens_in: _totalTokensIn - tokensBefore.in,
    tokens_out: _totalTokensOut - tokensBefore.out,
    error,
    expected_error: scenario.expected_error_code,
    error_scenario_passed: errorScenarioPassed,
  };
}

// ─── Integration macro scenario ───────────────────────────────────────────────
//
// S_CASCADE was renamed to the macro integration scenario in Sprint 2.
// Cascade generation (macro→meso→micro in one shot) was removed; generation is
// now phase-by-phase with manual coach acceptance between phases.
// This runner validates the macro leg only — same as runMacroScenario.

async function runMacroIntegrationScenario(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
): Promise<ScenarioResult> {
  console.log(`\n[eval] Running ${CASCADE_SCENARIO.id}: ${CASCADE_SCENARIO.description}...`);
  return runMacroScenario(CASCADE_SCENARIO, supabase, ctx);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=== D4.3 Eval Harness ===");
  console.log(`Running ${SCENARIOS.length + 1} scenarios\n`);

  const supabase = buildSupabaseClient();
  const ctx = createEvalRunContext();
  const results: ScenarioResult[] = [];
  const totalStart = Date.now();

  // ── Run standard scenarios ─────────────────────────────────────────────────
  for (const scenario of SCENARIOS) {
    console.log(`\n[eval] Running ${scenario.id}: ${scenario.description}...`);

    let result: ScenarioResult;

    if (scenario.mode === "micro") {
      result = await runMicroScenario(scenario as MicroScenario, supabase, ctx);
    } else if (scenario.mode === "meso") {
      result = await runMesoScenario(scenario as MesoScenario, supabase, ctx);
    } else {
      result = await runMacroScenario(scenario as MacroScenario, supabase, ctx);
    }

    const status = result.error_scenario_passed
      ? "PASS (expected error)"
      : result.hard_checks.passed
        ? `PASS (judge: ${result.judge?.overall ?? "N/A"}/10)`
        : `FAIL: ${result.hard_checks.failures[0] ?? "unknown"}`;

    console.log(`  -> ${status} [${(result.latency_ms / 1000).toFixed(1)}s]`);
    results.push(result);
  }

  // ── Run macro integration scenario (formerly S_CASCADE) ──────────────────
  // Cascade was removed in Sprint 2; this now validates the macro leg only.
  const cascadeResult = await runMacroIntegrationScenario(supabase, ctx);
  const cascadeStatus = cascadeResult.error_scenario_passed
    ? "PASS (expected error)"
    : cascadeResult.hard_checks.passed
      ? `PASS (judge: ${cascadeResult.judge?.overall ?? "N/A"}/10)`
      : `FAIL: ${cascadeResult.hard_checks.failures[0] ?? "unknown"}`;
  console.log(`  -> ${cascadeResult.id}: ${cascadeStatus} [${(cascadeResult.latency_ms / 1000).toFixed(1)}s]`);
  results.push(cascadeResult);

  // ── Cleanup ────────────────────────────────────────────────────────────────
  // Only IDs registered in ctx during this run are deleted.
  // No name-pattern matching — prevents accidental deletion of user data.
  console.log("\n[eval] Running cleanup...");
  const cleanup = await runCleanup(supabase, ctx);

  // ── Generate report ────────────────────────────────────────────────────────
  const timestamp = new Date()
    .toISOString()
    .replace("T", " ")
    .slice(0, 16);

  const summary: EvalSummary = {
    timestamp,
    scenarios: results,
    total_latency_ms: Date.now() - totalStart,
    total_tokens_in: _totalTokensIn,
    total_tokens_out: _totalTokensOut,
    cleanup,
  };

  const reportContent = writeReport(summary);
  const reportPath = saveReport(reportContent, timestamp);

  console.log(`\n=== Done ===`);
  console.log(`Report saved to: ${reportPath}`);
  console.log(
    `Results: ${results.filter((r) => r.hard_checks.passed || r.error_scenario_passed).length}/${results.length} passed`,
  );
  console.log(`Total latency: ${(summary.total_latency_ms / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error("Fatal eval error:", err);
  process.exit(1);
});
