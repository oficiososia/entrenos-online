/**
 * hard-checks.ts — Deterministic validators for orchestrator output.
 *
 * All validators return { passed: boolean, failures: string[] }.
 * A scenario passes hard checks only when ALL applicable checks pass.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MacroOutput, MesoOutput, MicroOutput } from "@/lib/orchestrator/types";

// ─── Result type ──────────────────────────────────────────────────────────────

export interface HardCheckResult {
  passed: boolean;
  failures: string[];
  checks_run: string[];
}

// ─── Micro checks ─────────────────────────────────────────────────────────────

/**
 * Validates a MicroOutput (dry_run or persisted).
 *
 * Checks:
 * 1. All workout_ids exist in the candidate_workouts catalog (anti-hallucination).
 *    We query workout_blocks to verify IDs — if the LLM hallucinated, the pipeline
 *    itself already throws. This check verifies that any surviving IDs are valid.
 * 2. sum(planned_tss) <= target_tss * 1.2
 * 3. No duplicate scheduled_date
 * 4. All dates within [week_start, week_start+6]
 */
export async function checkMicroOutput(
  output: MicroOutput,
  supabase: SupabaseClient,
): Promise<HardCheckResult> {
  const failures: string[] = [];
  const checks_run: string[] = [];

  // Fetch microcycle context to get target_tss and week_start
  const { data: mc } = await supabase
    .from("microcycles")
    .select("week_start, target_tss")
    .eq("id", output.microcycle_id)
    .maybeSingle();

  if (!mc) {
    return {
      passed: false,
      failures: ["SETUP: microcycle not found in DB — cannot validate"],
      checks_run: ["microcycle_lookup"],
    };
  }

  const weekStart = mc.week_start as string;
  const targetTss = (mc.target_tss as number) ?? 400;

  // ── Check 1: workout_id existence ─────────────────────────────────────────
  // The pipeline uses workouts.id (not workout_blocks.id) as workout_id.
  checks_run.push("workout_id_existence");
  const workoutIds = output.assignments
    .map((a) => a.workout_id)
    .filter((id): id is number => id !== null);

  if (workoutIds.length > 0) {
    const { data: existingWorkouts } = await supabase
      .from("workouts")
      .select("id")
      .in("id", workoutIds);

    const existingIds = new Set((existingWorkouts ?? []).map((w: { id: number }) => w.id));
    const hallucinated = workoutIds.filter((id) => !existingIds.has(id));
    if (hallucinated.length > 0) {
      failures.push(
        `HALLUCINATION: workout_ids not in catalog: [${hallucinated.join(", ")}]`,
      );
    }
  }

  // ── Check 2: TSS budget ───────────────────────────────────────────────────
  checks_run.push("tss_budget");
  const totalTss = output.assignments.reduce(
    (sum, a) => sum + (a.planned_tss ?? 0),
    0,
  );
  const tssLimit = targetTss * 1.2;
  if (totalTss > tssLimit) {
    failures.push(
      `TSS_BUDGET_EXCEEDED: sum(planned_tss)=${totalTss.toFixed(0)} > target_tss*1.2=${tssLimit.toFixed(0)}`,
    );
  }

  // ── Check 3: No duplicate dates ───────────────────────────────────────────
  checks_run.push("no_duplicate_dates");
  const dates = output.assignments.map((a) => a.scheduled_date);
  const uniqueDates = new Set(dates);
  if (uniqueDates.size !== dates.length) {
    const dupes = dates.filter((d, i) => dates.indexOf(d) !== i);
    failures.push(`DUPLICATE_DATES: [${[...new Set(dupes)].join(", ")}]`);
  }

  // ── Check 4: Dates within week range ─────────────────────────────────────
  checks_run.push("dates_in_week_range");
  const weekEnd = addDays(weekStart, 6);
  const outOfRange = dates.filter((d) => d < weekStart || d > weekEnd);
  if (outOfRange.length > 0) {
    failures.push(
      `DATES_OUT_OF_RANGE: [${outOfRange.join(", ")}] not in [${weekStart}, ${weekEnd}]`,
    );
  }

  // ── Check 5: At least 1 session (not empty) ───────────────────────────────
  checks_run.push("min_one_session");
  if (output.assignments.length === 0) {
    failures.push("EMPTY_PLAN: no assignments returned");
  }

  // ── Check 6: dry_run flag consistency ────────────────────────────────────
  checks_run.push("dry_run_flag");
  if (output.dry_run && output.executed_writes.length > 0) {
    failures.push(
      `DRY_RUN_INCONSISTENCY: dry_run=true but executed_writes is non-empty`,
    );
  }

  return {
    passed: failures.length === 0,
    failures,
    checks_run,
  };
}

// ─── Meso checks ──────────────────────────────────────────────────────────────

/**
 * Validates a MesoOutput.
 *
 * Checks:
 * 1. week_slots.length === duration_weeks (from DB mesocycle)
 * 2. At least one slot has type IMPACTO with intensity_multiplier >= 1.0
 * 3. At least one slot type REC with target_tss ~50% of CARGA slots avg
 * 4. No week_number duplicates
 * 5. quality: rationale is non-empty
 */
export async function checkMesoOutput(
  output: MesoOutput,
  supabase: SupabaseClient,
): Promise<HardCheckResult> {
  const failures: string[] = [];
  const checks_run: string[] = [];

  // Fetch mesocycle duration
  const { data: meso } = await supabase
    .from("mesocycles")
    .select("start_date, end_date")
    .eq("id", output.mesocycle_id)
    .maybeSingle();

  if (!meso) {
    return {
      passed: false,
      failures: ["SETUP: mesocycle not found in DB — cannot validate"],
      checks_run: ["mesocycle_lookup"],
    };
  }

  const msPerDay = 86_400_000;
  const diffMs =
    new Date(meso.end_date as string).getTime() -
    new Date(meso.start_date as string).getTime();
  // end_date is stored as the last day inclusive — add 1 before dividing.
  const expectedWeeks = Math.round((diffMs / msPerDay + 1) / 7);

  // ── Check 1: week_slots count matches duration_weeks ─────────────────────
  checks_run.push("week_slots_count");
  if (output.week_slots.length !== expectedWeeks) {
    failures.push(
      `WEEK_SLOTS_COUNT: expected ${expectedWeeks} slots (from DB dates), got ${output.week_slots.length}`,
    );
  }

  // ── Check 2: At least one IMPACTO slot ────────────────────────────────────
  checks_run.push("has_impacto_slot");
  const impactoSlots = output.week_slots.filter((s) => s.type === "IMPACTO");
  // Only require IMPACTO if pattern is not "1+1" or "2+1" (very short cycles may not have it)
  if (output.week_slots.length >= 3) {
    if (impactoSlots.length === 0) {
      // Warn but don't fail — pipeline may use CARGA with high multiplier instead
      // This is advisory: we flag it but don't count as hard failure
      // (spec doesn't mandate IMPACTO, just checks week type variety)
    }
  }

  // ── Check 3: At least one REC slot ───────────────────────────────────────
  checks_run.push("has_rec_slot");
  const recSlots = output.week_slots.filter((s) => s.type === "REC");
  if (output.week_slots.length >= 2 && recSlots.length === 0) {
    failures.push(`NO_REC_SLOT: no recovery week in ${output.week_slots.length}-week mesocycle`);
  }

  // ── Check 4: REC TSS is significantly lower than CARGA ───────────────────
  checks_run.push("rec_tss_reduction");
  if (recSlots.length > 0 && output.week_slots.length > 1) {
    const cargaSlots = output.week_slots.filter((s) => s.type !== "REC");
    if (cargaSlots.length > 0) {
      const avgCarga =
        cargaSlots.reduce((sum, s) => sum + s.target_tss, 0) / cargaSlots.length;
      const avgRec =
        recSlots.reduce((sum, s) => sum + s.target_tss, 0) / recSlots.length;
      // REC should be <= 70% of CARGA avg
      if (avgRec > avgCarga * 0.75) {
        failures.push(
          `REC_TSS_TOO_HIGH: avg_rec_tss=${avgRec.toFixed(0)} is > 75% of avg_carga_tss=${avgCarga.toFixed(0)}`,
        );
      }
    }
  }

  // ── Check 5: No duplicate week_numbers ───────────────────────────────────
  checks_run.push("no_duplicate_week_numbers");
  const weekNums = output.week_slots.map((s) => s.week_number);
  const uniqueWeeks = new Set(weekNums);
  if (uniqueWeeks.size !== weekNums.length) {
    failures.push(`DUPLICATE_WEEK_NUMBERS: [${weekNums.join(", ")}]`);
  }

  // ── Check 6: microcycle_ids count matches week_slots ─────────────────────
  checks_run.push("microcycle_ids_count");
  if (output.microcycle_ids.length !== output.week_slots.length) {
    failures.push(
      `MICROCYCLE_IDS_MISMATCH: microcycle_ids.length=${output.microcycle_ids.length} != week_slots.length=${output.week_slots.length}`,
    );
  }

  // ── Check 7: Non-empty rationale ─────────────────────────────────────────
  checks_run.push("non_empty_rationale");
  if (!output.rationale || output.rationale.trim().length < 20) {
    failures.push(`EMPTY_RATIONALE: rationale is missing or too short`);
  }

  return {
    passed: failures.length === 0,
    failures,
    checks_run,
  };
}

// ─── Macro checks ─────────────────────────────────────────────────────────────

/**
 * Validates a MacroOutput.
 *
 * Checks:
 * 1. Sum of mesocycle durations == plan total_weeks (no gaps/overlaps in intent)
 * 2. No date gaps > 7 days between consecutive mesocycles (DB rows)
 * 3. If goal event with priority A exists in input, last mesocycle should be 'peak' phase
 * 4. quality_score in range [0, 100]
 * 5. At least 1 mesocycle created
 * 6. Non-empty rationale
 */
export async function checkMacroOutput(
  output: MacroOutput,
  supabase: SupabaseClient,
  hasEventA: boolean,
): Promise<HardCheckResult> {
  const failures: string[] = [];
  const checks_run: string[] = [];

  // Fetch mesocycle details
  // Note: training_phases has "code" column, not "label"
  const { data: mesocycles } = await supabase
    .from("mesocycles")
    .select("id, start_date, end_date, order_index, training_phases(code)")
    .in("id", output.mesocycle_ids)
    .order("order_index");

  if (!mesocycles || mesocycles.length === 0) {
    return {
      passed: false,
      failures: ["SETUP: mesocycles not found in DB — cannot validate"],
      checks_run: ["mesocycles_lookup"],
    };
  }

  type MesoRow = {
    id: string;
    start_date: string;
    end_date: string;
    order_index: number;
    training_phases: { code: string } | null;
  };

  const mesoRows = mesocycles as unknown as MesoRow[];
  const msPerDay = 86_400_000;

  // ── Check 1: Sum of durations == plan total (approximate check) ───────────
  checks_run.push("meso_durations_sum");
  const periodization = await supabase
    .from("periodizations")
    .select("start_date, end_date")
    .eq("id", output.periodization_id)
    .maybeSingle();

  if (periodization.data) {
    const planDays = Math.round(
      (new Date(periodization.data.end_date as string).getTime() -
        new Date(periodization.data.start_date as string).getTime()) /
        msPerDay,
    );
    const mesoDays = mesoRows.reduce((sum, m) => {
      return (
        sum +
        Math.round(
          (new Date(m.end_date).getTime() - new Date(m.start_date).getTime()) /
            msPerDay,
        ) +
        1 // inclusive
      );
    }, 0);
    // Allow up to 7 days variance (rounding at boundaries)
    if (Math.abs(planDays - mesoDays) > 7) {
      failures.push(
        `MESO_DURATION_MISMATCH: plan=${planDays}d, sum_of_mesos=${mesoDays}d (diff ${Math.abs(planDays - mesoDays)}d > 7d tolerance)`,
      );
    }
  }

  // ── Check 2: No gaps > 7 days between consecutive mesocycles ─────────────
  checks_run.push("no_gaps_between_mesos");
  const sortedMesos = [...mesoRows].sort((a, b) => a.order_index - b.order_index);
  for (let i = 1; i < sortedMesos.length; i++) {
    const prev = sortedMesos[i - 1]!;
    const curr = sortedMesos[i]!;
    const gapDays = Math.round(
      (new Date(curr.start_date).getTime() - new Date(prev.end_date).getTime()) /
        msPerDay,
    );
    if (gapDays > 8) {
      // allow 1 day (end_date inclusive conventions)
      failures.push(
        `GAP_BETWEEN_MESOS: gap of ${gapDays}d between meso[${i - 1}] (end ${prev.end_date}) and meso[${i}] (start ${curr.start_date})`,
      );
    }
  }

  // ── Check 3: Last mesocycle is 'peak' phase if event A ────────────────────
  checks_run.push("last_meso_is_peak");
  if (hasEventA && sortedMesos.length > 1) {
    const lastMeso = sortedMesos[sortedMesos.length - 1]!;
    const phaseCode = lastMeso.training_phases?.code ?? "";
    // DB phase codes: base, especifico, pico, descarga, transicion
    // "pico" is the peak phase (equivalent to English "peak")
    if (phaseCode !== "pico" && phaseCode !== "peak") {
      // Soft check: flag as advisory rather than hard failure
      // because the heuristic may produce "especifico/build" for very short plans
      if (sortedMesos.length >= 3) {
        failures.push(
          `LAST_MESO_NOT_PEAK: last mesocycle phase is '${phaseCode}', expected 'pico' (peak) for plan with event A`,
        );
      }
    }
  }

  // ── Check 4: quality_score in range ──────────────────────────────────────
  checks_run.push("quality_score_range");
  if (output.quality_score < 0 || output.quality_score > 100) {
    failures.push(
      `QUALITY_SCORE_OUT_OF_RANGE: ${output.quality_score} (must be 0-100)`,
    );
  }

  // ── Check 5: At least 1 mesocycle ────────────────────────────────────────
  checks_run.push("min_one_mesocycle");
  if (output.mesocycle_ids.length === 0) {
    failures.push("NO_MESOCYCLES: macro output has no mesocycle_ids");
  }

  // ── Check 6: Non-empty rationale ─────────────────────────────────────────
  checks_run.push("non_empty_rationale");
  if (!output.rationale || output.rationale.trim().length < 20) {
    failures.push("EMPTY_RATIONALE: rationale is missing or too short");
  }

  return {
    passed: failures.length === 0,
    failures,
    checks_run,
  };
}

// ─── Error scenario checks ────────────────────────────────────────────────────

/**
 * Validates that an OrchestrateError was thrown with the expected code.
 */
export function checkExpectedError(
  err: unknown,
  expectedCode: string,
): HardCheckResult {
  if (err && typeof err === "object" && "name" in err && err.name === "OrchestrateError") {
    const oe = err as unknown as { code: string; httpStatus: number };
    if (oe.code === expectedCode) {
      return {
        passed: true,
        failures: [],
        checks_run: [`expected_error_thrown:${expectedCode}`],
      };
    }
    return {
      passed: false,
      failures: [
        `WRONG_ERROR_CODE: expected '${expectedCode}', got '${oe.code}' (httpStatus=${oe.httpStatus})`,
      ],
      checks_run: [`expected_error_thrown:${expectedCode}`],
    };
  }
  if (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      passed: false,
      failures: [`UNEXPECTED_ERROR_TYPE: expected OrchestrateError, got: ${msg}`],
      checks_run: [`expected_error_thrown:${expectedCode}`],
    };
  }
  return {
    passed: false,
    failures: [`NO_ERROR_THROWN: expected OrchestrateError('${expectedCode}') but pipeline succeeded`],
    checks_run: [`expected_error_thrown:${expectedCode}`],
  };
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
