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
import { summarizeMesoForMicro } from "@/lib/orchestrator/phase-summary"
import { scorePlanQuality } from "@/lib/planning/plan-quality-score"
import type { ProposedAssignment, CatalogBlock } from "@/lib/planning/plan-quality-score"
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
    phase_id: number | null
    training_phases: { code: string } | null
    periodizations: {
      id: string
      methodology_id: string | null
      athletes: {
        id: string
        coach_id: string
        modality: string | null
        weekly_hours_target: number | null
        current_ctl: number | null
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
        phase_id,
        training_phases ( code ),
        periodizations (
          id, methodology_id,
          athletes!inner (
            id, coach_id, modality, weekly_hours_target, current_ctl,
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

  // Phase lock — meso must be accepted (or microcycle exists without a pending meso proposal).
  // If there is a pending meso proposal for this mesocycle, the coach must accept it first.
  // Microcycles created manually (no meso AI proposal) are not blocked.
  const mesocycleId = mc.mesocycles?.id
  if (mesocycleId) {
    const { data: mesoPending, error: mesoFetchError } = await supabase
      .from("ai_plan_proposals")
      .select("id, coach_decision")
      .eq("mesocycle_id", mesocycleId)
      .in("coach_decision", ["pending"])
      .limit(1)

    if (!mesoFetchError && mesoPending && mesoPending.length > 0) {
      throw new OrchestrateError(
        409,
        "meso_not_accepted",
        "Accept the meso proposal before generating a micro plan",
      )
    }
  }

  const microcycleType = (mc.microcycle_type ?? "CARGA") as
    | "CARGA"
    | "IMPACTO"
    | "REC"
  const weekStart = mc.week_start
  const weekEnd = addDays(weekStart, 6)
  const targetTss = mc.target_tss ?? 400

  // Phase code from mesocycle → training_phases join.
  // Valid codes: base | especifico | pico | descarga | transicion | mantenimiento.
  // Unused by the LLM in this task; available for peldaño selection in a later step.
  const phaseCode: string | null = mc.mesocycles?.training_phases?.code ?? null

  void phaseCode // prevent unused-variable lint errors until wired into selection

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

  // Representative level (lowest available, or N5 default — unified across all pipelines).
  const athleteLevelN =
    Object.values(athleteLevels).length > 0
      ? Math.min(...Object.values(athleteLevels))
      : 5

  // -------------------------------------------------------------------------
  // Step 2 — Select candidate workouts (inline query — no cookies() involved)
  // -------------------------------------------------------------------------

  // Inline equivalent of fetchSuggestedWorkouts but using the injected supabase
  // client so we never touch cookies() or Next.js request scope.

  // Determine allowed discipline codes based on athlete modality.
  // triathlon → swim + bike + run (all); running_only → car only;
  // cycling_only → cic only; swimming_only → nat only; null → all (warn).
  const athleteModality = athlete.modality
  let allowedDisciplineCodes: string[] | null = null // null = no filter (all)
  if (athleteModality === "running_only") {
    allowedDisciplineCodes = ["car"]
  } else if (athleteModality === "cycling_only") {
    allowedDisciplineCodes = ["cic"]
  } else if (athleteModality === "swimming_only") {
    allowedDisciplineCodes = ["nat"]
  } else if (athleteModality === "triathlon") {
    allowedDisciplineCodes = null // all 3 disciplines allowed
  } else if (!athleteModality) {
    console.warn("[micro-pipeline] athlete.modality is null — returning candidates for all disciplines")
  }
  // Any other value falls through to null (all disciplines).

  // Fetch limit raised to 200: we post-filter by level per discipline, so we need
  // enough raw rows to survive both the modality filter and the level window filter
  // without starving any (discipline, zone) combination.
  const workoutsQuery = supabase
    .from("workouts")
    .select(
      `
      id, block_id, variation_index, description, structure, structure_status,
      workout_blocks!inner (
        id, target_duration_seconds, target_volume_meters, progression_rules,
        zone_volume_seconds, zone_volume_meters,
        disciplines!inner ( id, code ),
        zones!inner ( id, code ),
        objectives!inner ( code, name ),
        athlete_levels!inner ( id, n )
      )
    `,
    )
    // Solo la ESPINA (variation_index 1..10): las alternativas colgadas
    // (variation_index NULL, migracion 20260804193000) no son candidatas del
    // plan — ademas romperian el sort por variation_index de selectPeldano.
    .not("variation_index", "is", null)
    .limit(200)

  const { data: workoutData } = await workoutsQuery

  interface WorkoutRowWithIds {
    id: number
    block_id: number
    variation_index: number
    description: string
    structure: unknown | null
    structure_status: string | null
    workout_blocks: {
      id: number
      target_duration_seconds: number | null
      target_volume_meters: number | null
      progression_rules: unknown | null
      zone_volume_seconds: number | null
      zone_volume_meters: number | null
      disciplines: { id: number; code: string } | null
      zones: { id: number; code: string } | null
      objectives: { code: string; name: string } | null
      athlete_levels: { id: number; n: number } | null
    } | null
  }

  const candidatesRaw = ((workoutData ?? []) as unknown as WorkoutRowWithIds[])
    .map((r) => {
      const b = r.workout_blocks
      if (!b || !b.disciplines || !b.zones || !b.objectives || !b.athlete_levels) {
        return null
      }
      return {
        id: r.id,
        block_id: r.block_id,
        variation_index: r.variation_index,
        description: r.description,
        structure: r.structure ?? null,
        structure_status: r.structure_status ?? null,
        disc_code: b.disciplines.code,
        disc_id: b.disciplines.id,
        zone_code: b.zones.code,
        zone_id: b.zones.id,
        level_n: b.athlete_levels.n,
        level_id: b.athlete_levels.id,
        obj_code: b.objectives.code,
        target_duration_seconds: b.target_duration_seconds,
        zone_volume_seconds: b.zone_volume_seconds ?? null,
        zone_volume_meters: b.zone_volume_meters ?? null,
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  // Apply modality filter to reduce prompt size and avoid cross-discipline hallucinations
  const afterModalityFilter = allowedDisciplineCodes !== null
    ? candidatesRaw.filter((c) => allowedDisciplineCodes!.includes(c.disc_code))
    : candidatesRaw

  // ── Per-discipline nearest-level filter ──────────────────────────────────────
  // For each discipline, keep only blocks whose level_n is "near" the athlete's
  // configured level for that discipline. Expanding window:
  //   window=0 → exact match; window=1 → ±1; window=2 → ±2; … up to window=3
  //   If still no blocks for a discipline, include ALL levels for that discipline
  //   (nearest-level fallback guarantees a non-empty set whenever blocks exist).
  //
  // Why TS post-filter (not SQL): each discipline has a different target level N,
  // so a single WHERE clause can't express it. SQL would need dynamic per-row
  // conditions or a lateral join, which is far more complex than a simple TS pass.
  //
  // Default level for disciplines not in athleteLevels: use athleteLevelN (the
  // min across known disciplines, same fallback used for the LLM prompt).
  const DEFAULT_LEVEL_WINDOW = 3 // max radius before we open fully

  const disciplinesInPool = [...new Set(afterModalityFilter.map((c) => c.disc_code))]

  // For each discipline, determine the effective window and collect accepted blocks.
  const levelFilteredByDisc = new Map<string, typeof afterModalityFilter>()
  const levelFallbackDiscs: string[] = []

  for (const disc of disciplinesInPool) {
    const athleteLevel = athleteLevels[disc] ?? athleteLevelN
    const blocksForDisc = afterModalityFilter.filter((c) => c.disc_code === disc)

    let accepted: typeof afterModalityFilter = []
    let window = 0
    while (accepted.length === 0 && window <= DEFAULT_LEVEL_WINDOW) {
      accepted = blocksForDisc.filter(
        (c) => Math.abs(c.level_n - athleteLevel) <= window,
      )
      if (accepted.length === 0) window++
    }

    if (accepted.length === 0) {
      // Absolute fallback: the discipline has no blocks matching any window — include all.
      accepted = blocksForDisc
      if (blocksForDisc.length > 0) {
        levelFallbackDiscs.push(disc)
      }
    } else if (window > 0) {
      levelFallbackDiscs.push(`${disc}(±${window})`)
    }

    levelFilteredByDisc.set(disc, accepted)
  }

  if (levelFallbackDiscs.length > 0) {
    warnings.push(`level_fallback:${levelFallbackDiscs.join(",")}`)
  }

  const candidates = disciplinesInPool.flatMap(
    (disc) => levelFilteredByDisc.get(disc) ?? [],
  )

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

  // Build lookup maps for post-LLM resolution and catalog quality scoring
  const candidateByWorkoutId = new Map(
    candidates.map((c) => [c.id, c] as const),
  )

  // -------------------------------------------------------------------------
  // Step 3 — LLM selection + rationale
  // -------------------------------------------------------------------------

  // Resolve CTL actual: input override > athlete.current_ctl > null
  const resolvedCtlActual: number | null =
    input.ctl_actual !== undefined && input.ctl_actual !== null
      ? input.ctl_actual
      : (athlete.current_ctl ?? null);

  // Fetch compact meso context from accepted proposal (if any)
  let mesoContext: string | undefined
  if (mesocycleId) {
    const { data: acceptedMeso } = await supabase
      .from("ai_plan_proposals")
      .select("proposed_assignments")
      .eq("mesocycle_id", mesocycleId)
      .eq("coach_decision", "accepted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (acceptedMeso) {
      const payload = (acceptedMeso as { proposed_assignments: Record<string, unknown> }).proposed_assignments
      mesoContext = summarizeMesoForMicro(payload as Parameters<typeof summarizeMesoForMicro>[0])
    }
  }

  const escalationThreshold = input.escalation_threshold ?? 60
  const tssRatio = targetTss > 0 ? 1 : 0 // used for scoring in escalation

  const { object: llmResult, meta: llmMeta, ai_meta: llmAiMeta } = await callOrchestrateLLM({
    task: "week_generation",
    schema: MicroPlanSchema,
    systemPrompt: buildSystemPrompt(methodology.code, microcycleType),
    userPrompt: buildUserPrompt({
      athlete_level_n: athleteLevelN,
      ctl_actual: resolvedCtlActual ?? 0,
      methodology_name: methodology.name,
      zone_distribution: methodology.zone_distribution,
      week_start: weekStart,
      week_end: weekEnd,
      week_type: microcycleType,
      intensity_multiplier: microcycleType === "CARGA" ? 1 : microcycleType === "IMPACTO" ? 1.15 : 0.7,
      target_tss: targetTss,
      candidate_workouts: candidateWorkouts,
      methodology_description: mesoContext
        ? `${mesoContext}\n\n${input.methodology_description ?? ""}`
        : input.methodology_description,
      methodology_overrides: input.methodology_overrides,
    }),
    // Micro prompt includes up to 80 candidate workouts — give extra time
    timeoutMs: 60_000,
    escalationThreshold,
    // Micro scoring for escalation: TSS compliance + session count heuristic.
    // Full quality score runs after LLM (Step 5), but we need a fast proxy here.
    scoreResult: (obj) => {
      if (!obj || !Array.isArray(obj.assignments)) return 0
      const total = obj.assignments.reduce(
        (sum: number, a: { planned_tss?: number }) => sum + (a.planned_tss ?? 0),
        0,
      )
      const tssCompliance = targetTss > 0 ? total / targetTss : 1
      const tssScore = Math.round(
        Math.max(0, Math.min(100, 100 - Math.abs(1 - tssCompliance) * 200)),
      )
      const sessionCount = obj.assignments.length
      // Triathlon athletes can have 2 sessions/day (AM+PM), so up to ~14/week.
      // Score 100 for 3-14 sessions, 50 otherwise (too few or unrealistically many).
      const sessionScore =
        sessionCount >= 3 && sessionCount <= 14 ? 100 : 50
      return Math.round(tssScore * 0.7 + sessionScore * 0.3)
    },
  })

  void tssRatio // used for side-effect avoidance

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

  // 4c. No duplicate (scheduled_date + workout_id) — two distinct sessions on
  // the same date are ALLOWED (AM swim + PM bike is normal in triathlon, and
  // the foto prescribes ~11 sessions/week which cannot fit one-per-day in 7 days).
  // We only reject a true conflict: the exact same workout scheduled twice on the
  // same date (would create an identical duplicate entry with no training value).
  const seenDateWorkout = new Set<string>()
  for (const a of llmResult.assignments) {
    const key = `${a.scheduled_date}::${a.workout_id}`
    if (seenDateWorkout.has(key)) {
      throw new OrchestrateError(
        422,
        "UnprocessableEntity",
        "duplicate_workout_on_date",
      )
    }
    seenDateWorkout.add(key)
  }

  // 4c-soft. Sequencing quality warnings — these do NOT block the plan but are
  // surfaced as warnings so the coach sees potential sport-science issues.
  // Hard rule: ≥2 high-intensity (Z4+) sessions on the same day.
  const HIGH_INTENSITY_ZONES = new Set(["Z4", "Z5", "Z6", "Z7"])
  const sessionsByDate = new Map<string, Array<{ workout_id: number; zone_code: string | null }>>()
  for (const a of llmResult.assignments) {
    const candidate = candidateByWorkoutId.get(a.workout_id)
    const zone = candidate?.zone_code ?? null
    const existing = sessionsByDate.get(a.scheduled_date) ?? []
    existing.push({ workout_id: a.workout_id, zone_code: zone })
    sessionsByDate.set(a.scheduled_date, existing)
  }
  for (const [date, sessions] of sessionsByDate) {
    if (sessions.length < 2) continue
    const highCount = sessions.filter((s) => s.zone_code && HIGH_INTENSITY_ZONES.has(s.zone_code)).length
    if (highCount >= 2) {
      warnings.push(`[sequencing:double_high_intensity] ${date}: ${highCount} sesiones Z4+ el mismo día — riesgo de sobreentrenamiento`)
    }
  }

  // 4d. All dates inside [week_start, week_end]
  for (const a of llmResult.assignments) {
    if (a.scheduled_date < weekStart || a.scheduled_date > weekEnd) {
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
      discipline_code: candidate?.disc_code ?? null,
      zone_code: candidate?.zone_code ?? null,
    }
  })

  // -------------------------------------------------------------------------
  // Step 5 — Compute quality score (micro) using scorePlanQuality
  // -------------------------------------------------------------------------
  // Build ProposedAssignment and CatalogBlock arrays from the resolved LLM output.
  // catalog_blocks_used: use the discipline_id and zone_id from the candidate.
  // discipline_id proxy: derive numeric id from disciplineMap (reverse lookup by code).
  const reverseDiscMap = new Map<string, number>()
  for (const [id, code] of disciplineMap.entries()) reverseDiscMap.set(code, id)

  const proposedForScore: ProposedAssignment[] = assignments.map((a) => ({
    date: a.scheduled_date,
    discipline_id: reverseDiscMap.get(a.discipline_code ?? "") ?? 1,
    block_id: a.workout_id, // use workout_id as block_id for catalog matching
    planned_tss: a.planned_tss,
    zone_code: a.zone_code ?? undefined,
  }))

  const catalogBlocksUsed: CatalogBlock[] = assignments
    .flatMap((a): CatalogBlock[] => {
      const candidate = candidateByWorkoutId.get(a.workout_id)
      if (!candidate) return []
      const disciplineId = reverseDiscMap.get(candidate.disc_code) ?? 1
      const block: CatalogBlock = {
        id: candidate.id, // workout_id doubles as block_id for scoring
        discipline_id: disciplineId,
        zone_id: candidate.zone_id,
        zone_code: candidate.zone_code,
        level_id: candidate.level_id,
        objective_code: candidate.obj_code,
        estimated_tss: estimateTss(candidate.target_duration_seconds, candidate.level_n),
      }
      return [block]
    })

  // Microcycle end date = week_start + 6 days
  const weekEndForScore = addDays(weekStart, 6)

  const scoreResult = scorePlanQuality({
    proposal: proposedForScore,
    context: {
      mesocycle: {
        start_date: weekStart,
        end_date: weekEndForScore,
        duration_weeks: 1,
        loading_pattern: null, // micro-level; no loading pattern applies
        phase: "base", // micro doesn't know the macro phase; neutral default
      },
      athlete: {
        current_ctl: resolvedCtlActual ?? 0,
        weekly_hours_target: athlete.weekly_hours_target ?? null,
        age: null,
      },
      events: [], // event proximity not evaluated at micro level
      methodology_target_distribution: Object.keys(methodology.zone_distribution).length > 0
        ? methodology.zone_distribution
        : null,
    },
    catalog_blocks_used: catalogBlocksUsed,
  })

  const qualityScore = scoreResult.total_score;
  const qualityBreakdown: Record<string, number> = scoreResult.breakdown;

  // Collect quality warnings
  for (const w of scoreResult.warnings) {
    warnings.push(`[quality:${w.sub_score}:${w.severity}] ${w.message_es}`)
  }

  // -------------------------------------------------------------------------
  // Step 6 — Persist or dry-run
  // -------------------------------------------------------------------------

  if (!input.persist) {
    return {
      mode: "micro",
      microcycle_id: input.microcycle_id,
      proposal_id: null,
      assignments: assignments.map((a) => ({
        // crypto.randomUUID() avoids breaking the uuid schema validator in types.ts
        id: crypto.randomUUID(),
        scheduled_date: a.scheduled_date,
        workout_id: a.workout_id,
        planned_tss: a.planned_tss,
        discipline_code: a.discipline_code,
        zone_code: a.zone_code,
      })),
      quality_score: qualityScore,
      quality_breakdown: qualityBreakdown,
      rationale: llmResult.rationale,
      warnings,
      executed_writes: [],
      dry_run: true,
      ai_meta: {
        model_used: llmAiMeta.model_used,
        escalated: llmAiMeta.escalated,
        attempts: llmAiMeta.attempts,
        prompt_tokens: llmAiMeta.tokens_in_total,
        completion_tokens: llmAiMeta.tokens_out_total,
        latency_ms: llmAiMeta.latency_ms_total,
        estimated_cost_usd: llmAiMeta.estimated_cost_usd,
      },
    }
  }

  // persist === true — insert proposal first, then optionally commit

  // Derive periodization_id from context
  const periodizationId = mc.mesocycles?.periodizations?.id ?? null
  const athleteId = athlete.id

  // INSERT into ai_plan_proposals
  const proposalInsert = {
    athlete_id: athleteId,
    mesocycle_id: mesocycleId ?? null,
    periodization_id: periodizationId,
    ai_model: llmAiMeta.model_used,
    ai_rationale: llmResult.rationale,
    ai_duration_ms: llmAiMeta.latency_ms_total,
    ai_cost_usd: llmAiMeta.estimated_cost_usd,
    input_snapshot: {
      microcycle_id: input.microcycle_id,
      microcycle_type: microcycleType,
      target_tss: targetTss,
      week_start: weekStart,
      methodology_code: methodology.code,
    } as unknown as Record<string, unknown>,
    proposed_assignments: assignments as unknown as Record<string, unknown>[],
    quality_score: qualityScore,
    score_breakdown: qualityBreakdown as unknown as Record<string, unknown>,
    score_warnings: warnings,
    coach_decision: input.auto_apply ? "accepted_auto" : "pending",
    is_gold_standard: false,
  }

  const { data: proposalRow, error: proposalError } = await supabase
    .from("ai_plan_proposals")
    .insert(proposalInsert)
    .select("id")
    .single()

  if (proposalError || !proposalRow) {
    // Non-fatal: log and continue — don't block the coach's plan
    console.error("[micro-pipeline] ai_plan_proposals insert failed", proposalError)
  }

  const proposalId = (proposalRow as { id: string } | null)?.id ?? null

  if (!input.auto_apply) {
    // Deferred commit — return the proposal for coach review
    return {
      mode: "micro",
      microcycle_id: input.microcycle_id,
      proposal_id: proposalId,
      assignments: assignments.map((a) => ({
        id: crypto.randomUUID(),
        scheduled_date: a.scheduled_date,
        workout_id: a.workout_id,
        planned_tss: a.planned_tss,
        discipline_code: a.discipline_code,
        zone_code: a.zone_code,
      })),
      quality_score: qualityScore,
      quality_breakdown: qualityBreakdown,
      rationale: llmResult.rationale,
      warnings,
      executed_writes: [],
      dry_run: false,
      ai_meta: {
        model_used: llmAiMeta.model_used,
        escalated: llmAiMeta.escalated,
        attempts: llmAiMeta.attempts,
        prompt_tokens: llmAiMeta.tokens_in_total,
        completion_tokens: llmAiMeta.tokens_out_total,
        latency_ms: llmAiMeta.latency_ms_total,
        estimated_cost_usd: llmAiMeta.estimated_cost_usd,
      },
    }
  }

  // auto_apply === true — commit immediately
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
    proposal_id: null,
    assignments: assignments.map((a, i) => ({
      id: rpcResult.assignment_ids[i],
      scheduled_date: a.scheduled_date,
      workout_id: a.workout_id,
      planned_tss: a.planned_tss,
      discipline_code: a.discipline_code,
      zone_code: a.zone_code,
    })),
    quality_score: qualityScore,
    quality_breakdown: qualityBreakdown,
    rationale: llmResult.rationale,
    warnings,
    executed_writes: [
      { table: "workout_assignments", ids: rpcResult.assignment_ids },
    ],
    dry_run: false,
    ai_meta: {
      model_used: llmAiMeta.model_used,
      escalated: llmAiMeta.escalated,
      attempts: llmAiMeta.attempts,
      prompt_tokens: llmAiMeta.tokens_in_total,
      completion_tokens: llmAiMeta.tokens_out_total,
      latency_ms: llmAiMeta.latency_ms_total,
      estimated_cost_usd: llmAiMeta.estimated_cost_usd,
    },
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
