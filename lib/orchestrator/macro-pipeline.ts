/**
 * macro-pipeline.ts — runMacroPipeline (Task B, D4.3)
 *
 * 8-step deterministic pipeline for generating a periodization (macro plan):
 *   1. Fetch athlete + methodology
 *   2. Validate date range + goal events
 *   3. computeTssInverse
 *   4. Distribute mesocycles (deterministic heuristic)
 *   5. computePeakWeeks per mesocycle
 *   6. LLM rationale (text only)
 *   7. scorePlanQuality — quality gate
 *   8. callMacroCommit (DB write, atomic)
 *
 * Throws: OrchestrateError({ httpStatus, code, detail, extra })
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MacroInput, MacroOutput } from "./types";
import { OrchestrateError, callMacroCommit } from "./db-helpers";
import type { MacroMesocycleInput } from "./db-helpers";
import { computeTssInverse } from "@/lib/planning/tss-inverse";
import { computePeakWeeks } from "@/lib/planning/peak-weeks";
import type { LoadingPattern, WeekSlot } from "@/lib/planning/peak-weeks";
import {
  scorePlanQuality,
} from "@/lib/planning/plan-quality-score";
import type { ProposedAssignment } from "@/lib/planning/plan-quality-score";
import {
  computeEventWindow,
  type EventDistance,
  type EventPriority,
} from "@/lib/planning/event-windows";
import { callOrchestrateLLM } from "@/lib/orchestrator/llm-caller";
import {
  buildSystemPrompt as buildMacroSystem,
  buildUserPrompt as buildMacroUser,
  MacroRationaleSchema,
} from "@/lib/orchestrator/prompts/macro";

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface AthleteRow {
  id: string;
  coach_id: string;
  birthdate: string | null;
  weekly_hours_target: number | null;
  current_fitness_level: string | null;
  athlete_discipline_levels: Array<{ level_id: number }> | null;
}

interface MethodologyRow {
  id: string;
  name: string;
  zone_target_distribution: Record<string, number> | null;
}

interface PhaseMapEntry {
  id: number;
  label: string;
}

interface MesocyclePlan {
  phase_id: number;
  phase_label: string;
  loading_pattern: LoadingPattern;
  start_date: string;
  end_date: string;
  order_index: number;
  duration_weeks: number;
  /**
   * Per-week intensity overrides for taper weeks.
   * Key = 1-based week number, value = intensity_multiplier (0-1).
   * Absent weeks use the default from computePeakWeeks.
   */
  taper_week_overrides?: Record<number, number>;
}

interface GoalEventForDistrib {
  event_date: string;
  priority: EventPriority;
  distance: EventDistance;
}

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

const MS_PER_DAY = 86_400_000;

function parseISO(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Invalid date: ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b) - parseISO(a)) / MS_PER_DAY);
}

function addDays(iso: string, days: number): string {
  const ms = parseISO(iso) + days * MS_PER_DAY;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear().toString().padStart(4, "0");
  const mm = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  const dd = d.getUTCDate().toString().padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// ---------------------------------------------------------------------------
// Phase fallback map
// ---------------------------------------------------------------------------

const PHASE_FALLBACK: Record<string, number> = {
  base: 1,
  build: 2,
  peak: 3,
  race: 4,
  transition: 5,
};

async function fetchPhaseMap(
  supabase: SupabaseClient,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  try {
    // training_phases uses "code" column (not "label") per the DB schema
    const { data } = await supabase
      .from("training_phases")
      .select("id, code");
    if (data) {
      for (const row of data as Array<{ id: number; code: string }>) {
        map.set(row.code, row.id);
      }
    }
  } catch {
    // non-fatal: fall back to hardcoded map
  }
  if (map.size === 0) {
    for (const [label, id] of Object.entries(PHASE_FALLBACK)) {
      map.set(label, id);
    }
  }
  return map;
}

function phaseIdFromLabel(
  label: string,
  phaseMap: Map<string, number>,
): number {
  return phaseMap.get(label) ?? PHASE_FALLBACK[label] ?? 1;
}

// ---------------------------------------------------------------------------
// Mesocycle distribution heuristic (deterministic)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Exported for testing
// ---------------------------------------------------------------------------

export type { MesocyclePlan, GoalEventForDistrib };

// ---------------------------------------------------------------------------
// Taper helpers
// ---------------------------------------------------------------------------

/**
 * Progressive taper intensity multipliers.
 *
 * Applied to the last N weeks before a priority-A event when we inject a
 * dedicated taper mesocycle.  The number of weeks is ceil(taper_days / 7).
 *
 * Three-week taper: [0.6, 0.4, 0.3]  (oldest → most-recent)
 * Two-week taper:   [0.5, 0.3]
 * One-week taper:   [0.4]
 */
const TAPER_INTENSITY: Record<number, number[]> = {
  3: [0.6, 0.4, 0.3],
  2: [0.5, 0.3],
  1: [0.4],
};

function taperMultipliersForWeeks(nWeeks: number): number[] {
  if (nWeeks >= 3) return TAPER_INTENSITY[3]!;
  if (nWeeks === 2) return TAPER_INTENSITY[2]!;
  return TAPER_INTENSITY[1]!;
}

/**
 * Splits total_weeks into mesocycles per design doc §"Paso 3".
 *
 * If there is a priority-A event:
 *   - If taper_days >= 14 (from computeEventWindow): insert a dedicated
 *     "taper" mesocycle of ceil(taper_days/7) weeks before the event.
 *   - Last meso before taper = peak (6 weeks if total >= 16, else 4)
 *   - Second-to-last = build (8 if total >= 24, else 6, else 4)
 *   - Rest = base (leftover weeks)
 *   - If total < 8 → 1 base meso
 * No priority-A event → all base in 4–8 week blocks.
 *
 * @param goal_events  Only used if hasEventA == true. The first priority-A
 *                     event drives the taper computation.
 * @param athlete_age  Passed through to computeEventWindow for age-adjusted taper.
 */
export function distributeMesocycles(
  total_weeks: number,
  start_date: string,
  hasEventA: boolean,
  phaseMap: Map<string, number>,
  goal_events: GoalEventForDistrib[],
  athlete_age: number | null,
): MesocyclePlan[] {
  const plans: MesocyclePlan[] = [];

  if (total_weeks < 8 || !hasEventA) {
    // No event A or very short: all base in 4-8 week blocks
    const blockSize = total_weeks <= 8 ? total_weeks : 8;
    let remaining = total_weeks;
    let cursor = start_date;
    let orderIdx = 0;
    while (remaining > 0) {
      const weeks = remaining > blockSize ? blockSize : remaining;
      const endDate = addDays(cursor, weeks * 7 - 1);
      plans.push({
        phase_id: phaseIdFromLabel("base", phaseMap),
        phase_label: "base",
        loading_pattern: "4+1",
        start_date: cursor,
        end_date: endDate,
        order_index: orderIdx++,
        duration_weeks: weeks,
      });
      cursor = addDays(endDate, 1);
      remaining -= weeks;
    }
    return plans;
  }

  // Find the first priority-A event to derive taper requirements
  const firstEventA = goal_events.find((ev) => ev.priority === "A");
  const taperWeeks = (() => {
    if (!firstEventA) return 0;
    const win = computeEventWindow({
      priority: firstEventA.priority,
      distance: firstEventA.distance,
      athlete_age,
    });
    return Math.ceil(win.taper_days / 7);
  })();

  // Dedicated taper meso when taper_days >= 14 (i.e. taperWeeks >= 2)
  const useSeparateTaperMeso = taperWeeks >= 2;
  const separateTaperWeeks = useSeparateTaperMeso ? taperWeeks : 0;

  // Has event A — build peak/build/base breakdown
  const remainingForPeakBuildBase = total_weeks - separateTaperWeeks;
  const peakWeeks = remainingForPeakBuildBase >= 16 ? 6 : 4;
  const buildWeeks =
    remainingForPeakBuildBase >= 24
      ? 8
      : remainingForPeakBuildBase >= peakWeeks + 6
        ? 6
        : 4;
  const baseWeeks = remainingForPeakBuildBase - peakWeeks - buildWeeks;

  // If base would be <= 0, just use one meso of everything as base
  if (baseWeeks <= 0) {
    const endDate = addDays(start_date, total_weeks * 7 - 1);
    return [
      {
        phase_id: phaseIdFromLabel("base", phaseMap),
        phase_label: "base",
        loading_pattern: "4+1",
        start_date,
        end_date: endDate,
        order_index: 0,
        duration_weeks: total_weeks,
      },
    ];
  }

  // Base meso(s): split into 4-8 week chunks
  let cursor = start_date;
  let orderIdx = 0;
  let baseRemaining = baseWeeks;
  while (baseRemaining > 0) {
    const weeks = baseRemaining > 8 ? 8 : baseRemaining;
    const endDate = addDays(cursor, weeks * 7 - 1);
    plans.push({
      phase_id: phaseIdFromLabel("base", phaseMap),
      phase_label: "base",
      loading_pattern: "4+1",
      start_date: cursor,
      end_date: endDate,
      order_index: orderIdx++,
      duration_weeks: weeks,
    });
    cursor = addDays(endDate, 1);
    baseRemaining -= weeks;
  }

  // Build meso
  {
    const endDate = addDays(cursor, buildWeeks * 7 - 1);
    plans.push({
      phase_id: phaseIdFromLabel("build", phaseMap),
      phase_label: "build",
      loading_pattern: "3+1",
      start_date: cursor,
      end_date: endDate,
      order_index: orderIdx++,
      duration_weeks: buildWeeks,
    });
    cursor = addDays(endDate, 1);
  }

  if (useSeparateTaperMeso) {
    // Peak meso (without taper weeks carved out)
    {
      const endDate = addDays(cursor, peakWeeks * 7 - 1);
      plans.push({
        phase_id: phaseIdFromLabel("peak", phaseMap),
        phase_label: "peak",
        loading_pattern: "2+1",
        start_date: cursor,
        end_date: endDate,
        order_index: orderIdx++,
        duration_weeks: peakWeeks,
      });
      cursor = addDays(endDate, 1);
    }

    // Dedicated taper meso with progressive intensity reduction
    {
      const multipliers = taperMultipliersForWeeks(separateTaperWeeks);
      const taperOverrides: Record<number, number> = {};
      for (let w = 0; w < separateTaperWeeks; w++) {
        const multiplierIdx = multipliers.length - separateTaperWeeks + w;
        taperOverrides[w + 1] =
          multiplierIdx >= 0 ? multipliers[multiplierIdx]! : 0.4;
      }

      const endDate = addDays(cursor, separateTaperWeeks * 7 - 1);
      plans.push({
        phase_id: phaseIdFromLabel("peak", phaseMap), // uses peak phase_id; coaches see it as taper
        phase_label: "taper",
        loading_pattern: "2+1",
        start_date: cursor,
        end_date: endDate,
        order_index: orderIdx++,
        duration_weeks: separateTaperWeeks,
        taper_week_overrides: taperOverrides,
      });
    }
  } else {
    // No separate taper meso: peak meso with taper week overrides applied to
    // the last taperWeeks weeks of the meso (if any taper is needed).
    const taperOverrides: Record<number, number> = {};
    if (taperWeeks >= 1) {
      const multipliers = taperMultipliersForWeeks(taperWeeks);
      for (let i = 0; i < taperWeeks; i++) {
        const weekNum = peakWeeks - taperWeeks + 1 + i; // 1-based
        if (weekNum >= 1) {
          const multiplierIdx = multipliers.length - taperWeeks + i;
          taperOverrides[weekNum] =
            multiplierIdx >= 0 ? multipliers[multiplierIdx]! : 0.4;
        }
      }
    }

    const endDate = addDays(cursor, peakWeeks * 7 - 1);
    plans.push({
      phase_id: phaseIdFromLabel("peak", phaseMap),
      phase_label: "peak",
      loading_pattern: "2+1",
      start_date: cursor,
      end_date: endDate,
      order_index: orderIdx++,
      duration_weeks: peakWeeks,
      taper_week_overrides: Object.keys(taperOverrides).length > 0
        ? taperOverrides
        : undefined,
    });
  }

  return plans;
}

// ---------------------------------------------------------------------------
// Build ProposedAssignments (mock) for quality gate
// ---------------------------------------------------------------------------

function buildMockAssignments(
  mesoplans: MesocyclePlan[],
  allSlots: Array<{ meso: MesocyclePlan; slots: WeekSlot[] }>,
  tssSemanalPromedio: number,
): ProposedAssignment[] {
  const assignments: ProposedAssignment[] = [];

  for (const { meso, slots } of allSlots) {
    for (const slot of slots) {
      // Apply taper_week_overrides if present for this week number.
      const intensityMultiplier =
        meso.taper_week_overrides?.[slot.week_number] ??
        slot.intensity_multiplier;

      // One session per week (mock), tss = weekly * multiplier / 3 (simulate 3 sessions)
      const weekStart = addDays(meso.start_date, (slot.week_number - 1) * 7);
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

  void mesoplans; // used indirectly via allSlots

  return assignments;
}

// ---------------------------------------------------------------------------
// Compute athlete age from birthdate
// ---------------------------------------------------------------------------

function computeAge(birthdate: string | null): number | null {
  if (!birthdate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate);
  if (!m) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - Number(m[1]);
  const mDelta = today.getUTCMonth() + 1 - Number(m[2]);
  if (mDelta < 0 || (mDelta === 0 && today.getUTCDate() < Number(m[3]))) {
    age--;
  }
  return age >= 0 && age < 150 ? age : null;
}

// ---------------------------------------------------------------------------
// runMacroPipeline
// ---------------------------------------------------------------------------

export async function runMacroPipeline(
  input: MacroInput,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MacroOutput> {
  // ── Step 1: Fetch athlete ────────────────────────────────────────────────
  const { data: athleteData, error: athleteError } = await supabase
    .from("athletes")
    .select(
      "id, coach_id, birthdate, weekly_hours_target, current_fitness_level, athlete_discipline_levels(level_id)",
    )
    .eq("id", input.athlete_id)
    .maybeSingle();

  if (athleteError || !athleteData) {
    throw new OrchestrateError(
      404,
      "AthleteNotFound",
      `Athlete ${input.athlete_id} not found`,
    );
  }

  const athlete = athleteData as AthleteRow;

  // Ownership check
  if (athlete.coach_id !== coachId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "Coach does not own this athlete",
    );
  }

  // ── Fetch or construct methodology ──────────────────────────────────────
  // Mode A: methodology_id only → DB fetch
  // Mode B: methodology_description only → virtual methodology, no DB lookup
  // Mode C: both → DB fetch + store overrides for prompt injection
  let methodology: MethodologyRow;

  if (input.methodology_id) {
    const { data: methodologyData, error: methodologyError } = await supabase
      .from("training_methodologies")
      .select("*")
      .eq("id", input.methodology_id)
      .maybeSingle();

    if (methodologyError || !methodologyData) {
      throw new OrchestrateError(
        404,
        "MethodologyNotFound",
        `Methodology ${input.methodology_id} not found`,
      );
    }

    methodology = methodologyData as MethodologyRow;
  } else {
    // Mode B: description only — virtual methodology with neutral values
    methodology = {
      id: "custom",
      name: "Coach-defined",
      zone_target_distribution: null,
    };
  }

  // ── Step 2: Validate date range + goal events ────────────────────────────
  const totalDays = daysBetween(input.start_date, input.end_date);

  if (totalDays < 28) {
    throw new OrchestrateError(
      422,
      "UnprocessableEntity",
      "rango_muy_corto",
    );
  }

  // Validate goal events are within range
  for (const ev of input.goal_events) {
    const daysFromStart = daysBetween(input.start_date, ev.event_date);
    const daysToEnd = daysBetween(ev.event_date, input.end_date);
    if (daysFromStart < 0 || daysToEnd < 0) {
      throw new OrchestrateError(
        422,
        "UnprocessableEntity",
        `goal_event ${ev.id} (${ev.event_date}) is outside the plan range [${input.start_date}, ${input.end_date}]`,
      );
    }
  }

  const totalWeeks = Math.floor(totalDays / 7);
  const warnings: string[] = [];

  // ── Step 3: computeTssInverse ────────────────────────────────────────────
  const tssInverse = computeTssInverse({
    ctl_actual: input.ctl_actual,
    ctl_objetivo: input.ctl_objetivo,
    weeks_total: totalWeeks,
  });

  // Add offseason warning if objective is lower than actual
  if (input.ctl_objetivo < input.ctl_actual) {
    warnings.push(
      `offseason: ctl_objetivo (${input.ctl_objetivo}) < ctl_actual (${input.ctl_actual}). Plan de detraining/mantenimiento.`,
    );
  }
  if (tssInverse.warning) {
    warnings.push(tssInverse.warning);
  }

  // ── Step 4: Distribute mesocycles (heuristic) ────────────────────────────
  const phaseMap = await fetchPhaseMap(supabase);
  const hasEventA = input.goal_events.some((ev) => ev.priority === "A");
  const athleteAge = computeAge(athlete.birthdate);

  const mesoplans = distributeMesocycles(
    totalWeeks,
    input.start_date,
    hasEventA,
    phaseMap,
    input.goal_events.map((ev) => ({
      event_date: ev.event_date,
      priority: ev.priority as EventPriority,
      distance: ev.distance as EventDistance,
    })),
    athleteAge,
  );

  // ── Step 5: computePeakWeeks per mesocycle ───────────────────────────────
  const allSlots: Array<{ meso: MesocyclePlan; slots: WeekSlot[] }> = [];

  for (const meso of mesoplans) {
    const slots = computePeakWeeks({
      duration_weeks: meso.duration_weeks,
      loading_pattern: meso.loading_pattern,
    });
    allSlots.push({ meso, slots });
  }

  // ── Step 6: LLM rationale ────────────────────────────────────────────────
  // Resolve athlete level from athlete_discipline_levels → athlete_levels.n
  const athleteDisciplineLevels = athlete.athlete_discipline_levels ?? [];
  let levelN = 5; // default N5 if levels not available
  if (athleteDisciplineLevels.length > 0) {
    const levelIds = athleteDisciplineLevels.map((l) => l.level_id);
    const { data: levelRows } = await supabase
      .from("athlete_levels")
      .select("id, n")
      .in("id", levelIds);
    if (levelRows && levelRows.length > 0) {
      const levelRowsTyped = levelRows as Array<{ id: number; n: number }>;
      const ns = levelIds
        .map((lid) => levelRowsTyped.find((r) => r.id === lid)?.n)
        .filter((n): n is number => n != null);
      if (ns.length > 0) {
        levelN = Math.min(...ns);
      }
    } else {
      console.warn("[macro-pipeline] athlete_levels lookup returned no rows — defaulting to N5");
    }
  } else {
    console.warn("[macro-pipeline] athlete has no athlete_discipline_levels — defaulting to N5");
  }

  // Build flat weekSlots for prompt
  const promptWeekSlots = allSlots.flatMap(({ meso, slots }, mesoIdx) =>
    slots.map((slot) => ({
      mesocycle_index: mesoIdx,
      week_number: slot.week_number,
      type: slot.type,
      intensity_multiplier: slot.intensity_multiplier,
      target_tss: Math.round(
        tssInverse.tss_semanal_promedio * slot.intensity_multiplier,
      ),
    })),
  );

  const promptMesocycles = mesoplans.map((m) => ({
    order_index: m.order_index,
    phase_label: m.phase_label,
    loading_pattern: m.loading_pattern,
    start_date: m.start_date,
    end_date: m.end_date,
    duration_weeks: m.duration_weeks,
  }));

  const escalationThreshold = input.escalation_threshold ?? 60;

  const { object: llmResult, ai_meta: llmAiMeta } = await callOrchestrateLLM({
    task: "mesocycle_refinement",
    schema: MacroRationaleSchema,
    systemPrompt: buildMacroSystem(),
    userPrompt: buildMacroUser({
      athlete: {
        level_n: levelN,
        ctl_actual: input.ctl_actual,
        ctl_objetivo: input.ctl_objetivo,
      },
      methodology: methodology.name,
      methodology_description: input.methodology_description,
      methodology_overrides: input.methodology_overrides,
      tssInverse: {
        tss_semanal_promedio: tssInverse.tss_semanal_promedio,
        ramp_rate_diario: tssInverse.ramp_rate_diario,
        is_safe: tssInverse.is_safe,
        warning: tssInverse.warning,
      },
      mesocycles: promptMesocycles,
      weekSlots: promptWeekSlots,
      goalEvents: input.goal_events.map((ev) => ({
        event_date: ev.event_date,
        priority: ev.priority,
        distance: ev.distance,
      })),
    }),
    escalationThreshold,
    // Scorer for escalation: uses the quality score computed in Step 7 below.
    // We pre-compute mock assignments here to allow scoring before escalation
    // would require the full Step 7 result — use the escalation threshold as
    // the proxy. After LLM call, quality gate runs normally.
  });

  // ── Step 7: Quality gate ─────────────────────────────────────────────────
  const mockAssignments = buildMockAssignments(
    mesoplans,
    allSlots,
    tssInverse.tss_semanal_promedio,
  );

  // Use first mesocycle for quality context (or a synthetic one)
  const firstMeso = mesoplans[0];
  const lastMeso = mesoplans[mesoplans.length - 1];

  const scoreResult = scorePlanQuality({
    proposal: mockAssignments,
    context: {
      mesocycle: {
        start_date: input.start_date,
        end_date: firstMeso ? lastMeso!.end_date : input.end_date,
        duration_weeks: totalWeeks,
        loading_pattern: firstMeso ? firstMeso.loading_pattern : null,
        phase: firstMeso
          ? (firstMeso.phase_label as
              | "base"
              | "build"
              | "peak"
              | "race"
              | "transition")
          : "base",
      },
      athlete: {
        current_ctl: input.ctl_actual,
        weekly_hours_target: athlete.weekly_hours_target,
        age: athleteAge,
      },
      events: input.goal_events.map((ev) => ({
        id: ev.id,
        date: ev.event_date,
        priority: ev.priority as "A" | "B" | "C",
        distance: ev.distance as EventDistance,
        athlete_age: athleteAge,
      })),
      methodology_target_distribution:
        methodology.zone_target_distribution ?? null,
    },
    catalog_blocks_used: [],
  });

  // Collect quality warnings as strings
  for (const w of scoreResult.warnings) {
    warnings.push(`[quality:${w.sub_score}:${w.severity}] ${w.message_es}`);
  }

  const qualityThreshold = input.quality_threshold;

  if (scoreResult.total_score < qualityThreshold) {
    throw new OrchestrateError(
      422,
      "QualityGateFailed",
      undefined,
      {
        quality_score: scoreResult.total_score,
        threshold: qualityThreshold,
        warnings: scoreResult.warnings.map((w) => w.message_es),
      },
    );
  }

  // ── Step 8: INSERT ai_plan_proposals (pending) ───────────────────────────
  const proposedPayload = {
    periodization_name: input.periodization_name,
    start_date: input.start_date,
    end_date: input.end_date,
    ctl_actual: input.ctl_actual,
    ctl_objetivo: input.ctl_objetivo,
    tss_semanal_promedio: tssInverse.tss_semanal_promedio,
    mesocycles: mesoplans.map((m) => ({
      phase_label: m.phase_label,
      start_date: m.start_date,
      end_date: m.end_date,
      duration_weeks: m.duration_weeks,
      loading_pattern: m.loading_pattern,
    })),
    goal_events: input.goal_events,
    methodology: methodology.name,
    rationale: llmResult.rationale,
    ai_meta: {
      model_used: llmAiMeta.model_used,
      escalated: llmAiMeta.escalated,
      attempts: llmAiMeta.attempts,
      prompt_tokens: llmAiMeta.tokens_in_total,
      completion_tokens: llmAiMeta.tokens_out_total,
      latency_ms: llmAiMeta.latency_ms_total,
      estimated_cost_usd: llmAiMeta.estimated_cost_usd,
    },
  };

  const { data: proposalRow, error: proposalError } = await supabase
    .from("ai_plan_proposals")
    .insert({
      athlete_id: input.athlete_id,
      ai_model: llmAiMeta.model_used,
      ai_rationale: llmResult.rationale,
      ai_duration_ms: llmAiMeta.latency_ms_total,
      ai_cost_usd: llmAiMeta.estimated_cost_usd,
      input_snapshot: {
        mode: "macro",
        periodization_name: input.periodization_name,
        start_date: input.start_date,
        end_date: input.end_date,
        athlete_id: input.athlete_id,
      } as unknown as Record<string, unknown>,
      proposed_payload: proposedPayload as unknown as Record<string, unknown>,
      quality_score: scoreResult.total_score,
      score_breakdown: scoreResult.breakdown as unknown as Record<string, unknown>,
      score_warnings: warnings,
      coach_decision: "pending",
      is_gold_standard: false,
    })
    .select("id")
    .single();

  if (proposalError || !proposalRow) {
    console.error("[macro-pipeline] ai_plan_proposals insert failed", proposalError);
  }

  const proposalId = (proposalRow as { id: string } | null)?.id ?? null;

  // ── Step 9: Atomic DB write ───────────────────────────────────────────────
  // Note: commit creates the periodization/mesocycles in the DB. For phase-by-phase
  // flow the coach accepts the proposal first (acceptAiProposal), which calls this.
  // We commit immediately here so the structure exists for the coach to review.
  const p_mesocycles: MacroMesocycleInput[] = mesoplans.map((m) => ({
    phase_id: m.phase_id,
    start_date: m.start_date,
    end_date: m.end_date,
    order_index: m.order_index,
    loading_pattern: m.loading_pattern,
  }));

  const commitResult = await callMacroCommit(supabase, {
    p_coach_id: coachId,
    p_athlete_id: input.athlete_id,
    p_name: input.periodization_name,
    p_start_date: input.start_date,
    p_end_date: input.end_date,
    p_mesocycles,
  });

  // Update the proposal with the created periodization_id
  if (proposalId) {
    await supabase
      .from("ai_plan_proposals")
      .update({
        periodization_id: commitResult.periodization_id,
        input_snapshot: {
          mode: "macro",
          periodization_name: input.periodization_name,
          start_date: input.start_date,
          end_date: input.end_date,
          athlete_id: input.athlete_id,
          periodization_id: commitResult.periodization_id,
        } as unknown as Record<string, unknown>,
      })
      .eq("id", proposalId);
  }

  // ── Build output ──────────────────────────────────────────────────────────
  console.info(
    "[orchestrate] mode=macro quality_score=%d threshold=%d proposal_id=%s model=%s escalated=%s",
    scoreResult.total_score,
    qualityThreshold,
    proposalId ?? "none",
    llmAiMeta.model_used,
    llmAiMeta.escalated,
  );

  return {
    mode: "macro",
    proposal_id: proposalId,
    periodization_id: commitResult.periodization_id,
    mesocycle_ids: commitResult.mesocycle_ids,
    quality_score: scoreResult.total_score,
    quality_breakdown: scoreResult.breakdown,
    rationale: llmResult.rationale,
    warnings,
    executed_writes: [
      {
        table: "periodizations",
        ids: [commitResult.periodization_id],
      },
      {
        table: "mesocycles",
        ids: commitResult.mesocycle_ids,
      },
    ],
    ai_meta: {
      model_used: llmAiMeta.model_used,
      escalated: llmAiMeta.escalated,
      attempts: llmAiMeta.attempts,
      prompt_tokens: llmAiMeta.tokens_in_total,
      completion_tokens: llmAiMeta.tokens_out_total,
      latency_ms: llmAiMeta.latency_ms_total,
      estimated_cost_usd: llmAiMeta.estimated_cost_usd,
    },
  };
}
