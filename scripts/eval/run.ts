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
import { OrchestrateError } from "@/lib/orchestrator/db-helpers";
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
import { runCleanup, cleanupFixtureMesos } from "./cleanup";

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
 * Creates a temporary mesocycle under the reference periodization.
 * Used for S6/S7/S8 which need a fresh mesocycle to run runMesoPipeline on.
 *
 * Decision: we INSERT directly via service-role instead of going through
 * runMacroPipeline because these scenarios specifically test meso mode.
 * The mesocycle is created with a predictable name so cleanup can find it.
 */
async function createFixtureMeso(
  supabase: SupabaseClient<Database>,
  spec: NewMesoSpec,
): Promise<string> {
  // Fetch a phase_id for "base" (order_index 0 scenarios use base phase)
  // Note: training_phases uses "code" column, not "label"
  const { data: phases } = await supabase
    .from("training_phases")
    .select("id, code")
    .eq("code", "base")
    .limit(1);

  const phaseId = (phases as Array<{ id: number; code: string }> | null)?.[0]?.id ?? 1;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data, error } = await sb
    .from("mesocycles")
    .insert({
      periodization_id: EVAL_FIXTURES.reference_periodization_id,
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

  console.log(
    `[setup] Created fixture mesocycle ${data.id} for ${spec.name_suffix}`,
  );
  return data.id;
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
): Promise<ScenarioResult> {
  const start = Date.now();
  let output: MicroOutput | undefined;
  let error: string | undefined;
  let hardChecks: HardCheckResult = { passed: false, failures: [], checks_run: [] };
  let judge: JudgeResult | null = null;
  let errorScenarioPassed = false;

  const tokensBefore = { in: _totalTokensIn, out: _totalTokensOut };

  try {
    output = await runMicroPipeline(scenario.input, supabase, ATHLETE.coach_id);

    if (scenario.expected_error_code) {
      // Expected an error but got success
      hardChecks = checkExpectedError(undefined, scenario.expected_error_code);
    } else {
      hardChecks = await checkMicroOutput(output, supabase);

      // LLM judge
      const judgeCtx: JudgeContext = {
        scenario_id: scenario.id,
        mode: "micro",
        input: scenario.input,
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

async function runMesoScenario(
  scenario: MesoScenario,
  supabase: SupabaseClient<Database>,
  fixtureMesoIds: string[],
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
      );
      fixtureMesoIds.push(fixtureId);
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

async function runMacroScenario(
  scenario: MacroScenario,
  supabase: SupabaseClient<Database>,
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
    output = await runMacroPipeline(
      scenario.input as MacroInputResolved,
      supabase,
      ATHLETE.coach_id,
    );

    if (scenario.expected_error_code) {
      hardChecks = checkExpectedError(undefined, scenario.expected_error_code);
    } else {
      hardChecks = await checkMacroOutput(output, supabase, hasEventA);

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

// ─── Cascade scenario ─────────────────────────────────────────────────────────

async function runCascadeScenario(
  supabase: SupabaseClient<Database>,
): Promise<ScenarioResult> {
  const start = Date.now();
  const scenario = CASCADE_SCENARIO;
  const tokensBefore = { in: _totalTokensIn, out: _totalTokensOut };

  console.log(`\n[eval] Running CASCADE scenario ${scenario.id}...`);

  const cascadeOutput: {
    macro: MacroOutput | null;
    mesos: MesoOutput[];
    micros: MicroOutput[];
    errors: string[];
  } = { macro: null, mesos: [], micros: [], errors: [] };

  let hardChecks: HardCheckResult = { passed: false, failures: [], checks_run: [] };
  let judge: JudgeResult | null = null;
  let error: string | undefined;

  try {
    // Step 1: Macro
    const macroOut = await runMacroPipeline(
      scenario.input as MacroInputResolved,
      supabase,
      ATHLETE.coach_id,
    );
    cascadeOutput.macro = macroOut;
    const proposedMesos = macroOut.proposed_mesocycles ?? [];
    console.log(
      `  [cascade] macro done — ${proposedMesos.length} proposed mesos (pending), quality_score=${macroOut.quality_score}`,
    );

    // NOTE: In the new flow, mesocycles are not materialized until the coach accepts.
    // The eval harness cascade is approximated here: mesos are proposed but not yet
    // in DB. For eval purposes we skip the meso/micro cascade loop.
    // TODO: update eval harness to accept the proposal and then cascade meso/micro.
    for (const mesoId of ([] as string[])) { // no real meso IDs available yet
      try {
        const mesoOut = await runMesoPipeline(
          {
            mode: "meso",
            mesocycle_id: mesoId,
            athlete_id: ATHLETE.athlete_id,
            ctl_actual: scenario.input.ctl_actual,
            ctl_objetivo: scenario.input.ctl_objetivo,
          },
          supabase,
          ATHLETE.coach_id,
        );
        cascadeOutput.mesos.push(mesoOut);
        console.log(
          `  [cascade] meso ${mesoId} done — ${mesoOut.microcycle_ids.length} micros`,
        );

        // Step 3: For each micro → runMicroPipeline (persist: false — dry run)
        for (const microId of mesoOut.microcycle_ids) {
          try {
            const microOut = await runMicroPipeline(
              {
                mode: "micro",
                microcycle_id: microId,
                athlete_id: ATHLETE.athlete_id,
                persist: false,
                auto_apply: false,
              },
              supabase,
              ATHLETE.coach_id,
            );
            cascadeOutput.micros.push(microOut);
          } catch (microErr) {
            const msg =
              microErr instanceof OrchestrateError
                ? `OrchestrateError(${microErr.code}): ${microErr.detail}`
                : microErr instanceof Error
                  ? microErr.message
                  : String(microErr);
            cascadeOutput.errors.push(`micro ${microId}: ${msg}`);
          }
        }
      } catch (mesoErr) {
        const msg =
          mesoErr instanceof OrchestrateError
            ? `OrchestrateError(${mesoErr.code}): ${mesoErr.detail}`
            : mesoErr instanceof Error
              ? mesoErr.message
              : String(mesoErr);
        cascadeOutput.errors.push(`meso ${mesoId}: ${msg}`);
      }
    }

    // Hard checks on cascade
    const failures: string[] = [];
    const checks_run: string[] = [];

    checks_run.push("macro_quality_score");
    if (cascadeOutput.macro.quality_score < scenario.input.quality_threshold) {
      failures.push(
        `QUALITY_GATE: quality_score=${cascadeOutput.macro.quality_score} < threshold=${scenario.input.quality_threshold}`,
      );
    }

    checks_run.push("cascade_meso_count");
    const proposedMesoCount = cascadeOutput.macro.proposed_mesocycles?.length ?? 0;
    if (cascadeOutput.mesos.length !== proposedMesoCount) {
      failures.push(
        `CASCADE_MESO_COUNT: ran ${cascadeOutput.mesos.length}/${proposedMesoCount} proposed mesos`,
      );
    }

    checks_run.push("cascade_micro_errors");
    if (cascadeOutput.errors.length > 0) {
      failures.push(
        `CASCADE_ERRORS: ${cascadeOutput.errors.length} error(s) — ${cascadeOutput.errors[0]}`,
      );
    }

    checks_run.push("micro_plans_generated");
    if (cascadeOutput.micros.length === 0 && cascadeOutput.errors.length === 0) {
      failures.push("NO_MICRO_PLANS: cascade ran but produced 0 micro plans");
    }

    // Per-micro hard checks (sample first 3 micros for performance)
    const microsToCheck = cascadeOutput.micros.slice(0, 3);
    for (const micro of microsToCheck) {
      const microCheck = await checkMicroOutput(micro, supabase);
      if (!microCheck.passed) {
        failures.push(
          ...microCheck.failures.map(
            (f) => `micro[${micro.microcycle_id.slice(0, 8)}]: ${f}`,
          ),
        );
      }
    }

    hardChecks = { passed: failures.length === 0, failures, checks_run };

    // Judge on macro output
    const judgeCtx: JudgeContext = {
      scenario_id: scenario.id,
      mode: "macro",
      input: scenario.input,
      output: {
        ...cascadeOutput.macro,
        cascade_meso_count: cascadeOutput.mesos.length,
        cascade_micro_count: cascadeOutput.micros.length,
        cascade_errors: cascadeOutput.errors,
      },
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
  } catch (err) {
    error = err instanceof OrchestrateError
      ? `OrchestrateError(${err.httpStatus}, ${err.code}): ${err.detail ?? ""}`
      : err instanceof Error
        ? err.message
        : String(err);
    hardChecks = {
      passed: false,
      failures: [`CASCADE_PIPELINE_ERROR: ${error}`],
      checks_run: ["pipeline_execution"],
    };
  }

  const latency = Date.now() - start;
  return {
    id: scenario.id,
    mode: "macro",
    description: scenario.description,
    tags: scenario.tags,
    input: scenario.input,
    output: cascadeOutput,
    hard_checks: hardChecks,
    judge,
    latency_ms: latency,
    tokens_in: _totalTokensIn - tokensBefore.in,
    tokens_out: _totalTokensOut - tokensBefore.out,
    error,
  };
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=== D4.3 Eval Harness ===");
  console.log(`Running ${SCENARIOS.length + 1} scenarios\n`);

  const supabase = buildSupabaseClient();
  const results: ScenarioResult[] = [];
  const fixtureMesoIds: string[] = [];
  const totalStart = Date.now();

  // ── Run standard scenarios ─────────────────────────────────────────────────
  for (const scenario of SCENARIOS) {
    console.log(`\n[eval] Running ${scenario.id}: ${scenario.description}...`);

    let result: ScenarioResult;

    if (scenario.mode === "micro") {
      result = await runMicroScenario(scenario as MicroScenario, supabase);
    } else if (scenario.mode === "meso") {
      result = await runMesoScenario(
        scenario as MesoScenario,
        supabase,
        fixtureMesoIds,
      );
    } else {
      result = await runMacroScenario(scenario as MacroScenario, supabase);
    }

    const status = result.error_scenario_passed
      ? "PASS (expected error)"
      : result.hard_checks.passed
        ? `PASS (judge: ${result.judge?.overall ?? "N/A"}/10)`
        : `FAIL: ${result.hard_checks.failures[0] ?? "unknown"}`;

    console.log(`  -> ${status} [${(result.latency_ms / 1000).toFixed(1)}s]`);
    results.push(result);
  }

  // ── Run cascade scenario ───────────────────────────────────────────────────
  const cascadeResult = await runCascadeScenario(supabase);
  const cascadeStatus = cascadeResult.hard_checks.passed
    ? `PASS (judge: ${cascadeResult.judge?.overall ?? "N/A"}/10)`
    : `FAIL: ${cascadeResult.hard_checks.failures[0] ?? "unknown"}`;
  console.log(`  -> S_CASCADE: ${cascadeStatus} [${(cascadeResult.latency_ms / 1000).toFixed(1)}s]`);
  results.push(cascadeResult);

  // ── Cleanup ────────────────────────────────────────────────────────────────
  console.log("\n[eval] Running cleanup...");
  const cleanup = await runCleanup(supabase);

  // Also cleanup fixture mesos (S6/S7/S8) that weren't under EVAL-D4.3-* periodizations
  if (fixtureMesoIds.length > 0) {
    await cleanupFixtureMesos(supabase, fixtureMesoIds);
  }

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
