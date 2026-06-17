/**
 * macro-pipeline.ts — runMacroPipeline (Task B, D4.3)
 *
 * 8-step deterministic pipeline for generating a macro plan proposal:
 *   1. Fetch athlete + methodology
 *   2. Validate date range + goal events
 *   3. computeTssInverse
 *   4. Distribute mesocycles (delegates to proposeMesocycleStructure)
 *   5. computePeakWeeks per mesocycle
 *   6. LLM rationale (text only)
 *   7. scorePlanQuality — quality gate
 *   8. INSERT ai_plan_proposals (pending) — NO DB write of mesocycles
 *
 * Mesocycles are materialized only when the coach accepts the proposal
 * via acceptAiProposal (which calls orchestrate_macro_materialize RPC).
 *
 * Throws: OrchestrateError({ httpStatus, code, detail, extra })
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MacroInput, MacroOutput } from "./types";
import { OrchestrateError } from "./db-helpers";
import { resolveAthleteCtl } from "./resolve-athlete-ctl";
import { resolveLevelN } from "./resolve-athlete-context";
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
import {
  proposeMesocycleStructure,
} from "@/lib/methodologies/propose-structure";
import type { MethodologyCode } from "@/lib/methodologies/queries";

// Inline list of valid methodology codes to avoid importing the server-only
// queries module (which carries "server-only" and React cache).
const VALID_METHODOLOGY_CODES: readonly string[] = [
  "polarized_80_20",
  "threshold_sweet_spot",
  "pyramidal",
  "friel",
  "block_issurin",
  "linear_matveyev",
];

// ---------------------------------------------------------------------------
// Internal resolved input shape — all fields required after DB derivation
// ---------------------------------------------------------------------------

export interface MacroInputResolved {
  mode: "macro";
  athlete_id: string;
  /** The existing periodization this macro plan targets. Always set when resolved from DB. */
  periodization_id: string;
  periodization_name: string;
  start_date: string;
  end_date: string;
  ctl_actual: number;
  ctl_objetivo: number;
  goal_events: Array<{
    id: string;
    event_date: string;
    priority: "A" | "B" | "C";
    distance: EventDistance;
  }>;
  methodology_id?: string;
  methodology_description?: string;
  methodology_overrides?: string;
  /**
   * Free-text note from the coach (periodizations.notes).
   * Injected into the LLM prompt so the AI rationale considers it.
   */
  coach_note?: string;
  quality_threshold: number;
  escalation_threshold?: number;
}

// ---------------------------------------------------------------------------
// Sport → distance mapping for athlete_goal_events
// ---------------------------------------------------------------------------

const SPORT_TO_DISTANCE_MAP: Record<string, EventDistance> = {
  triathlon: "70.3",
  run: "marathon",
  bike: "custom",
  swim: "custom",
  duathlon: "custom",
  other: "custom",
};

function sportToDistance(sport: string | null): EventDistance {
  if (!sport) return "custom";
  return SPORT_TO_DISTANCE_MAP[sport] ?? "custom";
}

// ---------------------------------------------------------------------------
// resolveMacroInputFromDb — derives all required fields from periodization_id
// ---------------------------------------------------------------------------

/**
 * Given a `periodization_id` and `athlete_id`, fetches from the DB:
 *  - periodization (name, start_date, end_date, methodology_id)
 *  - athlete (coach_id for ownership check, current_ctl)
 *  - athlete_goal_events (all events for the athlete in the plan window)
 *
 * Throws OrchestrateError on:
 *  - 404 if periodization not found
 *  - 403 if coach does not own the athlete
 *  - 422 if no goal events exist for this athlete
 */
export async function resolveMacroInputFromDb(
  supabase: SupabaseClient,
  periodizationId: string,
  athleteId: string,
  coachId: string,
  overrides: {
    ctl_actual?: number;
    ctl_objetivo?: number;
    quality_threshold: number;
    escalation_threshold?: number;
    methodology_description?: string;
    methodology_overrides?: string;
  },
): Promise<MacroInputResolved> {
  // Fetch periodization with joined athlete and methodology
  const { data: periodizationData, error: periodizationError } = await supabase
    .from("periodizations")
    .select(
      "id, name, start_date, end_date, notes, methodology_id, athlete_id, athletes(id, coach_id, current_ctl)",
    )
    .eq("id", periodizationId)
    .maybeSingle();

  if (periodizationError || !periodizationData) {
    throw new OrchestrateError(
      404,
      "PeriodizationNotFound",
      `Periodization ${periodizationId} not found`,
    );
  }

  const perio = periodizationData as unknown as {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    notes: string | null;
    methodology_id: string | null;
    athlete_id: string;
    athletes: { id: string; coach_id: string; current_ctl: number | null } | null;
  };

  // Ownership: verify the periodization belongs to an athlete owned by this coach
  const athleteFromPeriodization = perio.athletes;
  if (!athleteFromPeriodization) {
    throw new OrchestrateError(
      404,
      "AthleteNotFound",
      "Athlete not found for this periodization",
    );
  }

  // Verify the athlete_id matches what the client sent
  if (perio.athlete_id !== athleteId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "athlete_id does not match this periodization",
    );
  }

  if (athleteFromPeriodization.coach_id !== coachId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "Coach does not own this periodization",
    );
  }

  // Derive CTL values — compute on-demand if not cached in the DB.
  const ctlActual = overrides.ctl_actual !== undefined && overrides.ctl_actual !== null
    ? overrides.ctl_actual
    : await resolveAthleteCtl(supabase, athleteId, athleteFromPeriodization.current_ctl ?? null);

  // ctl_objetivo: if not explicitly provided, use ctl_actual * 1.15 (15% improvement target)
  // This mirrors a safe season progression goal when no explicit target is set.
  const ctlObjetivo = overrides.ctl_objetivo ?? Math.round(ctlActual * 1.15);

  // Fetch athlete's goal events.
  // Strategy: prefer events linked via periodization_id (the unified source of
  // truth after Phase A migration). If none exist, fall back to date-range scan
  // so that pre-migration plans (or manually created events) still work.
  type GoalEventRow = {
    id: string;
    event_date: string;
    priority: string;
    sport: string | null;
    distance: string | null;
  };

  let eventsData: GoalEventRow[] = [];

  {
    const { data: byPeriodization, error: byPeriodizationError } = await supabase
      .from("athlete_goal_events")
      .select("id, event_date, priority, sport, distance")
      .eq("periodization_id", periodizationId)
      .order("event_date", { ascending: true });

    if (byPeriodizationError) {
      throw new OrchestrateError(
        500,
        "DbError",
        `Failed to fetch goal events by periodization_id: ${byPeriodizationError.message}`,
      );
    }

    if (byPeriodization && byPeriodization.length > 0) {
      eventsData = byPeriodization as unknown as GoalEventRow[];
    } else {
      // Fallback: scan by date range (pre-migration or standalone events)
      const { data: byDateRange, error: byDateRangeError } = await supabase
        .from("athlete_goal_events")
        .select("id, event_date, priority, sport, distance")
        .eq("athlete_id", athleteId)
        .gte("event_date", perio.start_date)
        .lte("event_date", perio.end_date)
        .order("event_date", { ascending: true });

      if (byDateRangeError) {
        throw new OrchestrateError(
          500,
          "DbError",
          `Failed to fetch goal events: ${byDateRangeError.message}`,
        );
      }

      eventsData = (byDateRange ?? []) as unknown as GoalEventRow[];
    }
  }

  if (eventsData.length === 0) {
    throw new OrchestrateError(
      422,
      "NoGoalEvents",
      "La periodización no tiene eventos objetivo en su rango de fechas. Añade al menos uno antes de generar el plan.",
    );
  }

  const VALID_EVENT_DISTANCES = new Set<string>([
    "sprint", "olympic", "70.3", "ironman",
    "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
  ]);

  const goalEvents = (eventsData as Array<{
    id: string;
    event_date: string;
    priority: string;
    sport: string | null;
    distance: string | null;
  }>).map((ev) => ({
    id: ev.id,
    event_date: ev.event_date,
    priority: (ev.priority === "A" || ev.priority === "B" || ev.priority === "C"
      ? ev.priority
      : "C") as "A" | "B" | "C",
    // Use the stored distance if valid, otherwise fall back to sport-based approximation
    // (backward compat for rows that existed before the distance column was added).
    distance: (ev.distance && VALID_EVENT_DISTANCES.has(ev.distance)
      ? ev.distance
      : sportToDistance(ev.sport)) as EventDistance,
  }));

  return {
    mode: "macro",
    athlete_id: athleteId,
    periodization_id: periodizationId,
    periodization_name: perio.name,
    start_date: perio.start_date,
    end_date: perio.end_date,
    ctl_actual: ctlActual,
    ctl_objetivo: ctlObjetivo,
    goal_events: goalEvents,
    methodology_id: perio.methodology_id ?? undefined,
    methodology_description: overrides.methodology_description,
    methodology_overrides: overrides.methodology_overrides,
    coach_note: perio.notes ?? undefined,
    quality_threshold: overrides.quality_threshold,
    escalation_threshold: overrides.escalation_threshold,
  };
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface AthleteRow {
  id: string;
  coach_id: string;
  birthdate: string | null;
  weekly_hours_target: number | null;
}

interface MethodologyRow {
  id: string;
  code: string | null;
  name: string;
  /** Populated after fetching from methodology_zone_templates (not a DB column). */
  zone_target_distribution: Record<string, number> | null;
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

// ---------------------------------------------------------------------------
// Loading pattern per meta-phase
// ---------------------------------------------------------------------------

const LOADING_PATTERN_BY_META: Record<string, LoadingPattern> = {
  base: "4+1",
  build: "3+1",
  peak: "2+1",
  race: "2+1",
  taper: "2+1",
};

// ---------------------------------------------------------------------------
// weekly_hours_target multipliers per meta-phase
// (base hours target * multiplier = phase target)
// ---------------------------------------------------------------------------

const HOURS_MULTIPLIER_BY_META: Record<string, number> = {
  base: 0.80,
  build: 1.00,
  peak: 0.90,
  race: 0.60,
};

// ---------------------------------------------------------------------------
// Adapt available phases from phaseMap for proposeMesocycleStructure
// ---------------------------------------------------------------------------

function phaseMapToAvailablePhases(
  phaseMap: Map<string, number>,
): Array<{ id: number | string; code: string; name: string }> {
  const result: Array<{ id: number | string; code: string; name: string }> = [];
  for (const [code, id] of phaseMap.entries()) {
    result.push({ id, code, name: code });
  }
  // If phaseMap is empty (shouldn't happen after fetchPhaseMap), use PHASE_FALLBACK
  if (result.length === 0) {
    for (const [code, id] of Object.entries(PHASE_FALLBACK)) {
      result.push({ id, code, name: code });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Normalize a methodology code string → MethodologyCode | null
// Returns null for "custom" or unrecognized codes (Mode B: description only).
// ---------------------------------------------------------------------------

function normalizeMethodologyCode(code: string | null | undefined): MethodologyCode | null {
  if (!code) return null;
  const lower = code.toLowerCase();
  return VALID_METHODOLOGY_CODES.includes(lower) ? (lower as MethodologyCode) : null;
}

// ---------------------------------------------------------------------------
// distributeMesocycles — unified engine
//
// Delegates phase distribution to proposeMesocycleStructure (uses RATIOS per
// methodology), then adapts the result to MesocyclePlan[] and applies taper
// week overrides derived from computeEventWindow.
//
// Preserved behaviours from the old heuristic:
//   - If no event A or total < 8 weeks: proposeMesocycleStructure returns a
//     short-plan structure (base + race, or base + build + race). These are
//     adapted directly; no taper overrides are injected.
//   - Taper overrides (per-week intensity) are still applied when a priority-A
//     event is present: taperWeeks >= 2 → separate taper meso (phase_label=
//     "taper"); taperWeeks == 1 → taper_week_overrides on the last mesocycle.
//   - methodology_code is optional; when null (Mode B: description only) the
//     function falls back to "polarized_80_20" for structural distribution only
//     (not for zone targets, which are passed separately to the LLM).
// ---------------------------------------------------------------------------

export function distributeMesocycles(
  total_weeks: number,
  start_date: string,
  hasEventA: boolean,
  phaseMap: Map<string, number>,
  goal_events: GoalEventForDistrib[],
  athlete_age: number | null,
  methodology_code?: MethodologyCode | null,
  weekly_hours_target?: number | null,
): MesocyclePlan[] {
  const effectiveMethodology: MethodologyCode = methodology_code ?? "polarized_80_20";
  const availablePhases = phaseMapToAvailablePhases(phaseMap);

  // Derive event_date for anchoring (first priority-A event, if present)
  const firstEventA = goal_events.find((ev) => ev.priority === "A");
  const eventDateForAnchor = hasEventA && firstEventA ? firstEventA.event_date : null;

  // Compute taper requirements (only when there is a priority-A event)
  const taperWeeks = (() => {
    if (!hasEventA || !firstEventA) return 0;
    const win = computeEventWindow({
      priority: firstEventA.priority,
      distance: firstEventA.distance,
      athlete_age,
    });
    return Math.ceil(win.taper_days / 7);
  })();

  const useSeparateTaperMeso = taperWeeks >= 2;

  // Structural weeks = the portion given to proposeMesocycleStructure.
  // When a separate taper meso will be injected, we carve out those weeks here
  // so that structuralWeeks + taperWeeks == total_weeks exactly.
  const structuralWeeks = useSeparateTaperMeso
    ? total_weeks - taperWeeks
    : total_weeks;

  // End date for the structural portion: always derived from structuralWeeks
  // relative to start_date, ignoring the Monday alignment inside
  // proposeMesocycleStructure (which can shrink the window by a few days).
  // This guarantees structuralWeeks + taperWeeks == total_weeks.
  const structuralEndDateFull = addDays(start_date, structuralWeeks * 7 - 1);

  // Call the canonical engine
  const proposed = proposeMesocycleStructure({
    start_date,
    end_date: structuralEndDateFull,
    methodology_code: effectiveMethodology,
    // Pass event_date anchor only when NOT using a separate taper meso.
    // When we use a separate taper meso, the structural end already stops
    // before the taper window; no additional anchoring is needed.
    event_date: useSeparateTaperMeso ? null : eventDateForAnchor,
    available_phases: availablePhases,
  });

  // Adapt ProposedMesocycle[] → MesocyclePlan[]
  const plans: MesocyclePlan[] = [];

  for (let i = 0; i < proposed.length; i++) {
    const p = proposed[i]!;
    const meta = p.meta_phase;

    // weekly_hours_target for this phase (stored for future use; MesocyclePlan
    // doesn't carry it yet — follow-up: expose on MesocyclePlan and wire to DB).
    const phaseHoursTarget =
      weekly_hours_target != null
        ? Math.round((weekly_hours_target * (HOURS_MULTIPLIER_BY_META[meta] ?? 1.0)) * 10) / 10
        : null;
    void phaseHoursTarget;

    plans.push({
      phase_id: phaseIdFromLabel(p.phase_code, phaseMap),
      phase_label: meta,
      loading_pattern: LOADING_PATTERN_BY_META[meta] ?? "4+1",
      start_date: p.start_date,
      end_date: p.end_date,
      order_index: i,
      duration_weeks: p.weeks,
    });
  }

  // If the structural distribution produced nothing (edge case: dates collapsed),
  // emit a single base mesocycle as the old code did.
  if (plans.length === 0) {
    const endDate = addDays(start_date, Math.max(1, structuralWeeks) * 7 - 1);
    plans.push({
      phase_id: phaseIdFromLabel("base", phaseMap),
      phase_label: "base",
      loading_pattern: "4+1",
      start_date,
      end_date: endDate,
      order_index: 0,
      duration_weeks: Math.max(1, structuralWeeks),
    });
  }

  // Apply taper overrides
  if (hasEventA && taperWeeks >= 1) {
    if (useSeparateTaperMeso) {
      // The structural distribution ends with a short "race" block; with a
      // dedicated taper meso about to be injected, that race block is redundant
      // (race-prep IS the taper). Fold it into the previous phase so the sequence
      // is the clean base→build→peak→taper, not base→build→peak→race→taper.
      const tail = plans[plans.length - 1];
      if (tail && tail.phase_label === "race" && plans.length >= 2) {
        const prev = plans[plans.length - 2]!;
        prev.duration_weeks += tail.duration_weeks;
        prev.end_date = tail.end_date;
        plans.pop();
      }
      // Inject a dedicated taper mesocycle after the structural blocks
      const lastPlan = plans[plans.length - 1]!;
      const taperStart = addDays(lastPlan.end_date, 1);
      const taperEnd = addDays(taperStart, taperWeeks * 7 - 1);
      const multipliers = taperMultipliersForWeeks(taperWeeks);
      const taperOverrides: Record<number, number> = {};
      for (let w = 0; w < taperWeeks; w++) {
        const multiplierIdx = multipliers.length - taperWeeks + w;
        taperOverrides[w + 1] =
          multiplierIdx >= 0 ? multipliers[multiplierIdx]! : 0.4;
      }
      plans.push({
        phase_id: phaseIdFromLabel("peak", phaseMap), // uses peak phase_id; coaches see it as taper
        phase_label: "taper",
        loading_pattern: "2+1",
        start_date: taperStart,
        end_date: taperEnd,
        order_index: plans.length,
        duration_weeks: taperWeeks,
        taper_week_overrides: taperOverrides,
      });
    } else {
      // Apply taper_week_overrides to the last mesocycle (race / peak block)
      const lastPlan = plans[plans.length - 1]!;
      const multipliers = taperMultipliersForWeeks(taperWeeks);
      const taperOverrides: Record<number, number> = {};
      for (let i = 0; i < taperWeeks; i++) {
        const weekNum = lastPlan.duration_weeks - taperWeeks + 1 + i; // 1-based
        if (weekNum >= 1) {
          const multiplierIdx = multipliers.length - taperWeeks + i;
          taperOverrides[weekNum] =
            multiplierIdx >= 0 ? multipliers[multiplierIdx]! : 0.4;
        }
      }
      if (Object.keys(taperOverrides).length > 0) {
        // The trailing "race" block IS the taper for short events (taper ≤ 1 wk):
        // relabel it so coaches see a clear taper instead of a phantom "race".
        const isRace = lastPlan.phase_label === "race";
        plans[plans.length - 1] = {
          ...lastPlan,
          phase_label: isRace ? "taper" : lastPlan.phase_label,
          phase_id: isRace ? phaseIdFromLabel("peak", phaseMap) : lastPlan.phase_id,
          taper_week_overrides: taperOverrides,
        };
      }
    }
  }

  return normalizeMesocyclePlanDates(plans);
}

/**
 * Finalizes the mesocycle blocks: contiguous, valid, non-overlapping dates +
 * sequential order_index. Each block starts the day after the previous ends and
 * spans exactly duration_weeks*7 days. Fixes inverted (end < start), overlapping
 * or gapped dates that the upstream phase carving can emit when phases are
 * squeezed into a short window (observed: 8-week plans with several 1-week
 * phases). The first block keeps its (Monday-aligned) start.
 */
export function normalizeMesocyclePlanDates(plans: MesocyclePlan[]): MesocyclePlan[] {
  const out: MesocyclePlan[] = [];
  let prevEnd: string | null = null;
  for (const p of plans) {
    const weeks = Math.max(1, Math.round(p.duration_weeks));
    const start = prevEnd ? addDays(prevEnd, 1) : p.start_date;
    const end = addDays(start, weeks * 7 - 1);
    out.push({
      ...p,
      start_date: start,
      end_date: end,
      duration_weeks: weeks,
      order_index: out.length,
    });
    prevEnd = end;
  }
  return out;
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
  input: MacroInputResolved,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MacroOutput> {
  // ── Step 1: Fetch athlete ────────────────────────────────────────────────
  const { data: athleteData, error: athleteError } = await supabase
    .from("athletes")
    .select(
      "id, coach_id, birthdate, weekly_hours_target",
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
      .select("id, code, name")
      .eq("id", input.methodology_id)
      .maybeSingle();

    if (methodologyError || !methodologyData) {
      throw new OrchestrateError(
        404,
        "MethodologyNotFound",
        `Methodology ${input.methodology_id} not found`,
      );
    }

    // Fetch zone distribution from methodology_zone_templates (same pattern as micro-pipeline).
    const { data: zoneRows } = await supabase
      .from("methodology_zone_templates")
      .select("zone_code, target_pct")
      .eq("methodology_id", input.methodology_id);

    const zoneDist: Record<string, number> = {};
    for (const z of zoneRows ?? []) {
      const row = z as { zone_code: string; target_pct: number };
      zoneDist[row.zone_code] = Number(row.target_pct);
    }

    methodology = {
      id: (methodologyData as { id: string }).id,
      code: (methodologyData as { code: string | null }).code,
      name: (methodologyData as { name: string }).name,
      zone_target_distribution: Object.keys(zoneDist).length > 0 ? zoneDist : null,
    };
  } else {
    // Mode B: description only — virtual methodology with neutral values
    methodology = {
      id: "custom",
      code: null,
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

  // ── Step 4: Distribute mesocycles via proposeMesocycleStructure ──────────
  const phaseMap = await fetchPhaseMap(supabase);
  const hasEventA = input.goal_events.some((ev) => ev.priority === "A");
  const athleteAge = computeAge(athlete.birthdate);
  const methodologyCode = normalizeMethodologyCode(methodology.code);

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
    methodologyCode,
    athlete.weekly_hours_target,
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
  // Resolve athlete level via shared resolver (athlete_discipline_levels → athlete_levels.n)
  const levelN = await resolveLevelN(supabase, input.athlete_id);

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
      coach_note: input.coach_note,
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
      macro_phases: mesoplans.map((m) => ({
        phase_label: m.phase_label,
        duration_weeks: m.duration_weeks,
      })),
    },
    catalog_blocks_used: [],
    scope: "macro",
  });

  // Collect quality warnings as strings
  for (const w of scoreResult.warnings) {
    warnings.push(`[quality:${w.sub_score}:${w.severity}] ${w.message_es}`);
  }

  const qualityThreshold = input.quality_threshold;

  // El umbral de calidad NO bloquea en el flujo de revisión humana: la propuesta
  // se genera y persiste igualmente para que el coach la revise y decida al ver
  // el score. Si está por debajo del umbral recomendado, se antepone un aviso.
  if (scoreResult.total_score < qualityThreshold) {
    warnings.unshift(
      `[quality:overall:warning] Calidad ${scoreResult.total_score}/100 por debajo del umbral recomendado (${qualityThreshold}). Revisa el plan con atención antes de aceptar.`,
    );
  }

  // ── Step 8: INSERT ai_plan_proposals (pending) — NO mesocycle materialization ─
  // The proposed mesocycle structure is stored in proposed_assignments so the
  // coach can review it. Mesocycles are materialized only when the coach calls
  // acceptAiProposal, which invokes orchestrate_macro_materialize RPC.
  const proposedPayload = {
    periodization_name: input.periodization_name,
    start_date: input.start_date,
    end_date: input.end_date,
    ctl_actual: input.ctl_actual,
    ctl_objetivo: input.ctl_objetivo,
    tss_semanal_promedio: tssInverse.tss_semanal_promedio,
    mesocycles: mesoplans.map((m) => ({
      phase_id: m.phase_id,
      phase_label: m.phase_label,
      start_date: m.start_date,
      end_date: m.end_date,
      duration_weeks: m.duration_weeks,
      loading_pattern: m.loading_pattern,
      order_index: m.order_index,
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
      periodization_id: input.periodization_id,
      ai_model: llmAiMeta.model_used,
      ai_rationale: llmResult.rationale,
      ai_duration_ms: llmAiMeta.latency_ms_total,
      ai_cost_usd: llmAiMeta.estimated_cost_usd,
      input_snapshot: {
        mode: "macro",
        periodization_id: input.periodization_id,
        periodization_name: input.periodization_name,
        start_date: input.start_date,
        end_date: input.end_date,
        athlete_id: input.athlete_id,
      } as unknown as Record<string, unknown>,
      proposed_assignments: proposedPayload as unknown as Record<string, unknown>,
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

  // ── Build output ──────────────────────────────────────────────────────────
  console.info(
    "[orchestrate] mode=macro quality_score=%d threshold=%d proposal_id=%s model=%s escalated=%s periodization_id=%s",
    scoreResult.total_score,
    qualityThreshold,
    proposalId ?? "none",
    llmAiMeta.model_used,
    llmAiMeta.escalated,
    input.periodization_id,
  );

  const proposedMesocycles = mesoplans.map((m) => ({
    phase_label: m.phase_label,
    start_date: m.start_date,
    end_date: m.end_date,
    duration_weeks: m.duration_weeks,
    loading_pattern: m.loading_pattern,
  }));

  return {
    mode: "macro",
    proposal_id: proposalId,
    periodization_id: input.periodization_id,
    proposed_mesocycles: proposedMesocycles,
    quality_score: scoreResult.total_score,
    quality_breakdown: scoreResult.breakdown,
    rationale: llmResult.rationale,
    warnings,
    executed_writes: [
      {
        table: "ai_plan_proposals",
        ids: proposalId ? [proposalId] : [],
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
