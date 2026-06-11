/**
 * meso-pipeline.ts — Orchestrator pipeline for mode "meso".
 *
 * Spec: D4.3, Pipeline modo meso — 6 pasos.
 *
 * Paso 1: Fetch mesocycle + periodization + athlete + methodology.
 * Paso 1b: Phase lock — requires accepted macro proposal OR existing periodization
 *          created manually. Returns 409 "macro_not_accepted" if neither exists.
 * Paso 2: Guard — loading_pattern "custom" → 422.
 * Paso 3: computeTssInverse → tss_semanal_promedio.
 * Paso 4: computePeakWeeks → WeekSlot[].
 * Paso 5: LLM rationale (callOrchestrateLLM + MesoRationaleSchema + compact macro context).
 * Paso 6: INSERT ai_plan_proposals (pending) + callMesoCommit → microcycle_ids.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { computeTssInverse } from "@/lib/planning/tss-inverse"
import { computePeakWeeks } from "@/lib/planning/peak-weeks"
import { OrchestrateError, callMesoCommit } from "@/lib/orchestrator/db-helpers"
import { callOrchestrateLLM } from "@/lib/orchestrator/llm-caller"
import {
  buildSystemPrompt,
  buildUserPrompt,
  MesoRationaleSchema,
} from "@/lib/orchestrator/prompts/meso"
import type { MesoInput, MesoOutput } from "@/lib/orchestrator/types"
import { summarizeMacroForMeso } from "@/lib/orchestrator/phase-summary"

// ---------------------------------------------------------------------------
// Date helper — adds N days to a YYYY-MM-DD string without TZ surprises.
// Operates on calendar math only; never touches Date.prototype.getTimezoneOffset.
// ---------------------------------------------------------------------------

/**
 * Adds `days` calendar days to a YYYY-MM-DD date string.
 * Uses UTC arithmetic to avoid DST offset issues.
 */
export function ymdAdd(ymd: string, days: number): string {
  const [yearStr, monthStr, dayStr] = ymd.split("-")
  const year = parseInt(yearStr!, 10)
  const month = parseInt(monthStr!, 10) - 1 // 0-indexed for Date
  const day = parseInt(dayStr!, 10)

  // Use UTC to avoid any local-timezone adjustments
  const d = new Date(Date.UTC(year, month, day))
  d.setUTCDate(d.getUTCDate() + days)

  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(d.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${dd}`
}

// ---------------------------------------------------------------------------
// Internal DB row types
// ---------------------------------------------------------------------------

interface MesocycleRow {
  id: string
  start_date: string
  end_date: string
  loading_pattern: string | null
  periodizations: {
    id: string
    name: string | null
    start_date: string
    end_date: string
    // training_methodologies joins via periodizations.methodology_id (NOT athletes.*)
    training_methodologies: {
      id: string
      name: string
      level_n: number | null
    } | null
    athletes: {
      id: string
      coach_id: string
      current_ctl: number | null
    } | null
  } | null
}

// ---------------------------------------------------------------------------
// runMesoPipeline
// ---------------------------------------------------------------------------

export async function runMesoPipeline(
  input: MesoInput,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MesoOutput> {
  // ── Paso 1: Fetch mesocycle + joins ─────────────────────────────────────────

  const { data: meso, error: fetchError } = await supabase
    .from("mesocycles")
    .select("*, periodizations(*, training_methodologies(*), athletes(*))")
    .eq("id", input.mesocycle_id)
    .maybeSingle()

  if (fetchError) {
    throw new OrchestrateError(500, "DbError", fetchError.message)
  }

  if (!meso) {
    throw new OrchestrateError(
      404,
      "NotFound",
      `Mesocycle ${input.mesocycle_id} not found`,
    )
  }

  const mesoRow = meso as MesocycleRow

  const athlete = mesoRow.periodizations?.athletes
  if (!athlete) {
    throw new OrchestrateError(404, "NotFound", "Athlete not found for this mesocycle")
  }

  // ── Paso 1b: Ownership check ─────────────────────────────────────────────

  if (athlete.coach_id !== coachId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "Coach does not own this mesocycle",
    )
  }

  // ── Paso 1c: Phase lock — macro must be accepted (or periodization exists manually) ──
  // The periodization must exist (it always does if the mesocycle exists). We check that
  // there's either an accepted macro proposal OR no macro proposal at all (manual creation).
  // Manual plans created by the coach count as "accepted" — the lock only applies when
  // an AI macro proposal exists and has not been accepted yet.
  const periodizationId = mesoRow.periodizations?.id

  if (periodizationId) {
    const { data: macroPending, error: macroFetchError } = await supabase
      .from("ai_plan_proposals")
      .select("id, coach_decision")
      .eq("periodization_id", periodizationId)
      .in("coach_decision", ["pending"])
      .limit(1)

    if (!macroFetchError && macroPending && macroPending.length > 0) {
      // There's a pending macro proposal — coach must accept it first
      throw new OrchestrateError(
        409,
        "macro_not_accepted",
        "Accept the macro proposal before generating a meso plan",
      )
    }
  }

  // ── Paso 1d: Derive duration_weeks, loading_pattern, CTL values ──────────

  const startDate = mesoRow.start_date
  const endDate = mesoRow.end_date

  // Calendar diff without TZ surprises.
  // end_date is stored as the last day inclusive, so we add 1 to get the
  // actual span in days before dividing by 7.
  const msPerDay = 1000 * 60 * 60 * 24
  const diffMs =
    new Date(endDate).getTime() - new Date(startDate).getTime()
  const durationWeeks = Math.round((diffMs / msPerDay + 1) / 7)

  if (durationWeeks <= 0) {
    throw new OrchestrateError(
      422,
      "UnprocessableEntity",
      `Mesocycle duration must be at least 1 week (got ${durationWeeks} weeks from ${startDate} to ${endDate})`,
    )
  }

  // Loading pattern: input override takes precedence over DB value
  const loadingPattern: string =
    input.loading_pattern ?? mesoRow.loading_pattern ?? "3+1"

  // CTL: input override takes precedence over athlete's current_ctl
  const ctlActual: number = input.ctl_actual ?? athlete.current_ctl ?? 0

  // CTL objetivo: input override, or throw 422 if neither provided
  let ctlObjetivo: number
  if (input.ctl_objetivo !== undefined && input.ctl_objetivo !== null) {
    ctlObjetivo = input.ctl_objetivo
  } else {
    // Cannot derive from phase without explicit methodology rules here;
    // require explicit value per spec §"ctl_objetivo_required"
    throw new OrchestrateError(
      422,
      "UnprocessableEntity",
      "ctl_objetivo_required",
    )
  }

  // ── Paso 2: Guard — custom loading_pattern ───────────────────────────────

  if (loadingPattern === "custom") {
    throw new OrchestrateError(
      422,
      "UnprocessableEntity",
      "custom_loading_pattern_no_soportado",
    )
  }

  // ── Paso 3: computeTssInverse ─────────────────────────────────────────────

  const tssResult = computeTssInverse({
    ctl_actual: ctlActual,
    ctl_objetivo: ctlObjetivo,
    weeks_total: durationWeeks,
  })

  const { tss_semanal_promedio } = tssResult
  const warnings: string[] = []
  if (tssResult.warning) {
    warnings.push(tssResult.warning)
  }

  // ── Paso 4: computePeakWeeks ──────────────────────────────────────────────

  // computePeakWeeks throws if pattern is "custom" or invalid — already guarded above
  const weekSlots = computePeakWeeks({
    duration_weeks: durationWeeks,
    loading_pattern: loadingPattern as Parameters<typeof computePeakWeeks>[0]["loading_pattern"],
  })

  // ── Paso 5: LLM rationale ─────────────────────────────────────────────────

  // Determine dominant week type (most frequent type wins; tie goes to CARGA)
  const typeCounts = weekSlots.reduce<Record<string, number>>((acc, s) => {
    acc[s.type] = (acc[s.type] ?? 0) + 1
    return acc
  }, {})
  const dominantType =
    (Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] as
      | "CARGA"
      | "IMPACTO"
      | "REC") ?? "CARGA"

  const periodization = mesoRow.periodizations
  const periodizationName = periodization?.name ?? "Periodización"
  const periodizationStart = periodization?.start_date ?? startDate
  const periodizationEnd = periodization?.end_date ?? endDate
  const methodologyName = periodization?.training_methodologies?.name ?? "Coach-defined"

  // Fetch compact macro context from accepted proposal (if any)
  let macroContext: string | undefined
  if (periodizationId) {
    const { data: acceptedMacro } = await supabase
      .from("ai_plan_proposals")
      .select("proposed_payload")
      .eq("periodization_id", periodizationId)
      .eq("coach_decision", "accepted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (acceptedMacro) {
      const payload = (acceptedMacro as { proposed_payload: Record<string, unknown> }).proposed_payload
      macroContext = summarizeMacroForMeso(payload as Parameters<typeof summarizeMacroForMeso>[0])
    }
  }

  const escalationThreshold = input.escalation_threshold ?? 60

  const { object: llmResult, ai_meta: llmAiMeta } = await callOrchestrateLLM({
    task: "mesocycle_refinement",
    schema: MesoRationaleSchema,
    systemPrompt: buildSystemPrompt(dominantType),
    userPrompt: buildUserPrompt({
      mesocycle: {
        phase_label: "general",
        loading_pattern: loadingPattern,
        start_date: startDate,
        end_date: endDate,
        duration_weeks: durationWeeks,
      },
      periodization: {
        name: periodizationName,
        start_date: periodizationStart,
        end_date: periodizationEnd,
      },
      weekSlots: weekSlots.map((s) => ({
        week_number: s.week_number,
        type: s.type,
        intensity_multiplier: s.intensity_multiplier,
        target_tss: Math.round(tss_semanal_promedio * s.intensity_multiplier),
      })),
      tssWeeklyAvg: tss_semanal_promedio,
      methodology_description: macroContext
        ? `${macroContext}\n\n${input.methodology_description ?? ""}`
        : input.methodology_description,
      methodology_overrides: input.methodology_overrides,
    }),
    escalationThreshold,
  })

  // ── Paso 6a: INSERT ai_plan_proposals (pending) ───────────────────────────

  const proposedPayload = {
    mesocycle_id: input.mesocycle_id,
    loading_pattern: loadingPattern,
    duration_weeks: durationWeeks,
    tss_semanal_promedio,
    methodology: methodologyName,
    week_slots: weekSlots.map((s) => ({
      week_number: s.week_number,
      type: s.type,
      target_tss: Math.round(tss_semanal_promedio * s.intensity_multiplier),
      intensity_multiplier: s.intensity_multiplier,
    })),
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
  }

  const { data: proposalRow, error: proposalError } = await supabase
    .from("ai_plan_proposals")
    .insert({
      athlete_id: athlete.id,
      periodization_id: periodizationId ?? null,
      mesocycle_id: input.mesocycle_id,
      ai_model: llmAiMeta.model_used,
      ai_rationale: llmResult.rationale,
      ai_duration_ms: llmAiMeta.latency_ms_total,
      ai_cost_usd: llmAiMeta.estimated_cost_usd,
      input_snapshot: {
        mode: "meso",
        mesocycle_id: input.mesocycle_id,
      } as unknown as Record<string, unknown>,
      proposed_payload: proposedPayload as unknown as Record<string, unknown>,
      quality_score: null,
      score_breakdown: {} as Record<string, unknown>,
      score_warnings: warnings,
      coach_decision: "pending",
      is_gold_standard: false,
    })
    .select("id")
    .single()

  if (proposalError || !proposalRow) {
    console.error("[meso-pipeline] ai_plan_proposals insert failed", proposalError)
  }

  const proposalId = (proposalRow as { id: string } | null)?.id ?? null

  // ── Paso 6b: callMesoCommit ────────────────────────────────────────────────

  const microcyclesPayload = weekSlots.map((slot) => ({
    week_start: ymdAdd(startDate, (slot.week_number - 1) * 7),
    microcycle_type: slot.type,
    target_tss: Math.round(tss_semanal_promedio * slot.intensity_multiplier),
    notes: null as string | null,
  }))

  const commitResult = await callMesoCommit(supabase, {
    p_coach_id: coachId,
    p_mesocycle_id: input.mesocycle_id,
    p_microcycles: microcyclesPayload,
  })

  // ── Construct output ──────────────────────────────────────────────────────

  const weekSlotsResult = weekSlots.map((s, i) => ({
    week_number: s.week_number,
    microcycle_id: commitResult.microcycle_ids[i] ?? "",
    type: s.type,
    target_tss: Math.round(tss_semanal_promedio * s.intensity_multiplier),
    intensity_multiplier: s.intensity_multiplier,
  }))

  console.info(
    "[orchestrate] mode=meso proposal_id=%s model=%s escalated=%s",
    proposalId ?? "none",
    llmAiMeta.model_used,
    llmAiMeta.escalated,
  )

  return {
    mode: "meso",
    proposal_id: proposalId,
    mesocycle_id: input.mesocycle_id,
    microcycle_ids: commitResult.microcycle_ids,
    week_slots: weekSlotsResult,
    rationale: llmResult.rationale,
    warnings,
    executed_writes: [
      { table: "microcycles", ids: commitResult.microcycle_ids },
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
  }
}
