/**
 * micro-pipeline.ts — Micro-mode orchestrator pipeline (D4.3 Task D).
 *
 * Implements runMicroPipeline in 5 steps:
 *   1. Fetch + validate microcycle context (ownership, 409 if already has assignments).
 *   2. Select candidate workouts from catalog.
 *   3. LLM selection + rationale.
 *   4. Post-LLM validations (hallucination, TSS budget, duplicate dates, date range).
 *   5. Persist (callMicroCommit) or return dry-run result.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import type { MicroInput, MicroOutput } from "@/lib/orchestrator/types"
import { OrchestrateError } from "@/lib/orchestrator/db-helpers"
import { callMicroCommit } from "@/lib/orchestrator/db-helpers"
import { callOrchestrateLLM } from "@/lib/orchestrator/llm-caller"
import {
  buildSystemPrompt,
  buildUserPrompt,
  MicroPlanSchema,
} from "@/lib/orchestrator/prompts/micro"
// fetchSuggestedWorkouts intentionally NOT imported — it creates its own
// Supabase client via cookies() which crashes outside a request scope.
// The equivalent query is inlined below using the injected `supabase` arg.

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

/** Compact representation of a selected assignment from the LLM output. */
interface ResolvedAssignment {
  scheduled_date: string
  workout_id: number
  planned_tss: number
  discipline_code: string | null
  zone_code: string | null
}

// ---------------------------------------------------------------------------
// DB row shapes returned by the Supabase queries inside the pipeline
// ---------------------------------------------------------------------------

interface MicrocycleContextRow {
  id: string
  week_start: string
  microcycle_type: string | null
  target_tss: number | null
  mesocycles: {
    id: string
    periodizations: {
      id: string
      methodology_id: string | null
      athletes: {
        id: string
        coach_id: string
        modality: string | null
        weekly_hours_target: number | null
        athlete_discipline_levels: Array<{
          discipline_id: number
          level_id: number
        }>
      } | null
    } | null
  } | null
  workout_assignments: Array<{ id: string }>
}

interface MethodologyRow {
  id: string
  code: string
  name: string
  zone_distribution: Record<string, number>
}

interface DisciplineRow {
  id: number
  code: string
}

interface LevelRow {
  id: number
  n: number
}

// ---------------------------------------------------------------------------
// Helper — date offset
// ---------------------------------------------------------------------------

function addDays(iso: string, days: number): string {
  const d = new Date(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// runMicroPipeline
// ---------------------------------------------------------------------------

export async function runMicroPipeline(
  input: MicroInput,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MicroOutput> {
  const warnings: string[] = []

  // -------------------------------------------------------------------------
  // Step 1 — Fetch microcycle + mesocycle + periodization + athlete + methodology
  // -------------------------------------------------------------------------

  const { data: mcRaw, error: mcError } = await supabase
    .from("microcycles")
    .select(
      `
      id, week_start, microcycle_type, target_tss,
      mesocycles (
        id,
        periodizations (
          id, methodology_id,
          athletes!inner (
            id, coach_id, modality, weekly_hours_target,
            athlete_discipline_levels ( discipline_id, level_id )
          )
        )
      ),
      workout_assignments ( id )
    `,
    )
    .eq("id", input.microcycle_id)
    .maybeSingle()

  if (mcError) {
    throw new OrchestrateError(500, "DbError", mcError.message)
  }
  if (!mcRaw) {
    throw new OrchestrateError(404, "NotFound", "Microcycle not found")
  }

  const mc = mcRaw as unknown as MicrocycleContextRow

  // Ownership check
  const athlete = mc.mesocycles?.periodizations?.athletes
  if (!athlete || athlete.coach_id !== coachId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "Coach does not own this microcycle",
    )
  }

  // 409 guard — only when persist is requested
  if (input.persist && mc.workout_assignments && mc.workout_assignments.length > 0) {
    throw new OrchestrateError(
      409,
      "AssignmentsExist",
      "Microcycle already has assignments",
    )
  }

  const microcycleType = (mc.microcycle_type ?? "CARGA") as
    | "CARGA"
    | "IMPACTO"
    | "REC"
  const weekStart = mc.week_start
  const weekEnd = addDays(weekStart, 6)
  const targetTss = mc.target_tss ?? 400

  // Fetch methodology (if set)
  const methodologyId = mc.mesocycles?.periodizations?.methodology_id

  let methodology: MethodologyRow = {
    id: methodologyId ?? "",
    code: "polarizado",
    name: "Polarizado",
    zone_distribution: { Z1: 0.8, Z2: 0.05, Z3: 0.15 },
  }

  if (methodologyId) {
    const { data: meth, error: methError } = await supabase
      .from("training_methodologies")
      .select("id, code, name")
      .eq("id", methodologyId)
      .maybeSingle()

    if (methError) {
      warnings.push("methodology_fetch_error")
    } else if (meth) {
      // Fetch zone distribution from methodology_zone_templates
      const { data: zoneRows } = await supabase
        .from("methodology_zone_templates")
        .select("zone_code, target_pct")
        .eq("methodology_id", methodologyId)

      const zoneDist: Record<string, number> = {}
      for (const z of zoneRows ?? []) {
        const row = z as { zone_code: string; target_pct: number }
        zoneDist[row.zone_code] = Number(row.target_pct)
      }

      methodology = {
        id: (meth as { id: string }).id,
        code: (meth as { code: string }).code,
        name: (meth as { name: string }).name,
        zone_distribution: Object.keys(zoneDist).length > 0
          ? zoneDist
          : { Z1: 0.8, Z2: 0.05, Z3: 0.15 },
      }
    }
  }

  // Athlete levels — map discipline code → level_n
  const [disciplinesResult, levelsResult] = await Promise.all([
    supabase.from("disciplines").select("id, code"),
    supabase.from("athlete_levels").select("id, n"),
  ])
  const disciplineMap = new Map<number, string>()
  for (const d of (disciplinesResult.data ?? []) as DisciplineRow[]) {
    disciplineMap.set(d.id, d.code)
  }
  const levelMap = new Map<number, number>()
  for (const l of (levelsResult.data ?? []) as LevelRow[]) {
    levelMap.set(l.id, l.n)
  }

  const athleteLevels: Record<string, number> = {}
  for (const lvl of athlete.athlete_discipline_levels ?? []) {
    const code = disciplineMap.get(lvl.discipline_id)
    const n = levelMap.get(lvl.level_id)
    if (code && n != null) athleteLevels[code] = n
  }

  // Representative level (lowest available, or 3 default)
  const athleteLevelN =
    Object.values(athleteLevels).length > 0
      ? Math.min(...Object.values(athleteLevels))
      : 3

  // -------------------------------------------------------------------------
  // Step 2 — Select candidate workouts (inline query — no cookies() involved)
  // -------------------------------------------------------------------------

  // Inline equivalent of fetchSuggestedWorkouts but using the injected supabase
  // client so we never touch cookies() or Next.js request scope.
  interface WorkoutRow {
    id: number
    variation_index: number
    description: string
    workout_blocks: {
      target_duration_seconds: number | null
      target_volume_meters: number | null
      progression_rules: unknown | null
      disciplines: { code: string } | null
      zones: { code: string } | null
      objectives: { code: string; name: string } | null
      athlete_levels: { n: number } | null
    } | null
  }

  const { data: workoutData } = await supabase
    .from("workouts")
    .select(
      `
      id, variation_index, description,
      workout_blocks!inner (
        target_duration_seconds, target_volume_meters, progression_rules,
        disciplines!inner ( code ),
        zones!inner ( code ),
        objectives!inner ( code, name ),
        athlete_levels!inner ( n )
      )
    `,
    )
    .limit(80)

  const candidates = ((workoutData ?? []) as unknown as WorkoutRow[])
    .map((r) => {
      const b = r.workout_blocks
      if (!b || !b.disciplines || !b.zones || !b.objectives || !b.athlete_levels) {
        return null
      }
      return {
        id: r.id,
        description: r.description,
        disc_code: b.disciplines.code,
        zone_code: b.zones.code,
        level_n: b.athlete_levels.n,
        target_duration_seconds: b.target_duration_seconds,
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  if (candidates.length < 3) {
    warnings.push("catalog_sparse")
  }

  // Build CandidateWorkout shape expected by the prompts
  const candidateWorkouts = candidates.map((c) => ({
    workout_id: c.id,
    name: c.description,
    discipline_code: c.disc_code,
    zone_code: c.zone_code,
    tss_estimate: estimateTss(c.target_duration_seconds, c.level_n),
    level_n: c.level_n,
  }))

  const candidateIdSet = new Set(candidateWorkouts.map((c) => c.workout_id))

  // Build lookup maps for post-LLM resolution
  const candidateByWorkoutId = new Map(
    candidateWorkouts.map((c) => [c.workout_id, c] as const),
  )

  // -------------------------------------------------------------------------
  // Step 3 — LLM selection + rationale
  // -------------------------------------------------------------------------

  const llmResult = await callOrchestrateLLM({
    task: "week_generation",
    schema: MicroPlanSchema,
    systemPrompt: buildSystemPrompt(methodology.code, microcycleType),
    userPrompt: buildUserPrompt({
      athlete_level_n: athleteLevelN,
      ctl_actual: 0, // CTL not in MicroInput — pass 0; prompts use it only for context
      methodology_name: methodology.name,
      zone_distribution: methodology.zone_distribution,
      week_start: weekStart,
      week_end: weekEnd,
      week_type: microcycleType,
      intensity_multiplier: microcycleType === "CARGA" ? 1 : microcycleType === "IMPACTO" ? 1.15 : 0.7,
      target_tss: targetTss,
      candidate_workouts: candidateWorkouts,
      methodology_description: input.methodology_description,
      methodology_overrides: input.methodology_overrides,
    }),
    // Micro prompt includes up to 80 candidate workouts — give extra time
    timeoutMs: 60_000,
  })

  // -------------------------------------------------------------------------
  // Step 4 — Post-LLM validations
  // -------------------------------------------------------------------------

  // 4a. All workout_ids must exist in candidates (anti-hallucination)
  for (const a of llmResult.assignments) {
    if (!candidateIdSet.has(a.workout_id)) {
      throw new OrchestrateError(
        422,
        "UnprocessableEntity",
        "hallucination_detected",
      )
    }
  }

  // 4b. TSS budget — sum(planned_tss) <= target_tss × 1.2
  const totalTss = llmResult.assignments.reduce(
    (sum, a) => sum + a.planned_tss,
    0,
  )
  if (totalTss > targetTss * 1.2) {
    throw new OrchestrateError(
      422,
      "UnprocessableEntity",
      "tss_budget_exceeded",
    )
  }

  // 4c. No duplicate scheduled_date
  const dates = llmResult.assignments.map((a) => a.scheduled_date)
  if (new Set(dates).size !== dates.length) {
    throw new OrchestrateError(
      422,
      "UnprocessableEntity",
      "duplicate_date",
    )
  }

  // 4d. All dates inside [week_start, week_end]
  for (const d of dates) {
    if (d < weekStart || d > weekEnd) {
      throw new OrchestrateError(
        422,
        "UnprocessableEntity",
        "date_out_of_range",
      )
    }
  }

  // Build resolved assignments
  const assignments: ResolvedAssignment[] = llmResult.assignments.map((a) => {
    const candidate = candidateByWorkoutId.get(a.workout_id)
    return {
      scheduled_date: a.scheduled_date,
      workout_id: a.workout_id,
      planned_tss: a.planned_tss,
      discipline_code: candidate?.discipline_code ?? null,
      zone_code: candidate?.zone_code ?? null,
    }
  })

  // -------------------------------------------------------------------------
  // Step 5 — Persist or dry-run
  // -------------------------------------------------------------------------

  if (!input.persist) {
    return {
      mode: "micro",
      microcycle_id: input.microcycle_id,
      assignments: assignments.map((a) => ({
        // crypto.randomUUID() avoids breaking the uuid schema validator in types.ts
        id: crypto.randomUUID(),
        scheduled_date: a.scheduled_date,
        workout_id: a.workout_id,
        planned_tss: a.planned_tss,
        discipline_code: a.discipline_code,
        zone_code: a.zone_code,
      })),
      rationale: llmResult.rationale,
      warnings,
      executed_writes: [],
      dry_run: true,
    }
  }

  // persist === true
  const rpcResult = await callMicroCommit(supabase, {
    p_coach_id: coachId,
    p_microcycle_id: input.microcycle_id,
    p_assignments: assignments.map((a) => ({
      scheduled_date: a.scheduled_date,
      workout_id: a.workout_id,
      planned_tss: a.planned_tss,
    })),
  })

  return {
    mode: "micro",
    microcycle_id: input.microcycle_id,
    assignments: assignments.map((a, i) => ({
      id: rpcResult.assignment_ids[i],
      scheduled_date: a.scheduled_date,
      workout_id: a.workout_id,
      planned_tss: a.planned_tss,
      discipline_code: a.discipline_code,
      zone_code: a.zone_code,
    })),
    rationale: llmResult.rationale,
    warnings,
    executed_writes: [
      { table: "workout_assignments", ids: rpcResult.assignment_ids },
    ],
    dry_run: false,
  }
}

// ---------------------------------------------------------------------------
// Internal helper — TSS estimate from duration + level
// ---------------------------------------------------------------------------

/**
 * Very rough TSS estimate: (duration_s / 3600) * 65 * (0.8 + level_n * 0.1).
 * Used only to give the LLM a tss_estimate field; actual planned_tss comes
 * from the LLM itself.
 */
function estimateTss(
  durationSeconds: number | null,
  levelN: number,
): number {
  if (!durationSeconds || durationSeconds <= 0) return 50
  const hours = durationSeconds / 3600
  return Math.round(hours * 65 * (0.8 + levelN * 0.1))
}
