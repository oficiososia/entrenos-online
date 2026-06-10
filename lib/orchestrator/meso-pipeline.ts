/**
 * meso-pipeline.ts — Orchestrator pipeline for mode "meso".
 *
 * Spec: D4.3, Pipeline modo meso — 6 pasos.
 *
 * Paso 1: Fetch mesocycle + periodization + athlete + methodology.
 * Paso 2: Guard — loading_pattern "custom" → 422.
 * Paso 3: computeTssInverse → tss_semanal_promedio.
 * Paso 4: computePeakWeeks → WeekSlot[].
 * Paso 5: LLM rationale (callOrchestrateLLM + MesoRationaleSchema).
 * Paso 6: callMesoCommit → microcycle_ids.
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

  // ── Paso 1c: Derive duration_weeks, loading_pattern, CTL values ──────────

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

  // Also catch cascade with custom (per spec — same 422 path)
  if (input.cascade) {
    throw new OrchestrateError(
      422,
      "CascadeNotImplemented",
      "Task E cabrea la cascada",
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

  const llmResult = await callOrchestrateLLM({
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
      methodology_description: input.methodology_description,
      methodology_overrides: input.methodology_overrides,
    }),
  })

  // ── Paso 6: callMesoCommit ────────────────────────────────────────────────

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

  return {
    mode: "meso",
    mesocycle_id: input.mesocycle_id,
    microcycle_ids: commitResult.microcycle_ids,
    week_slots: weekSlotsResult,
    rationale: llmResult.rationale,
    warnings,
    executed_writes: [
      { table: "microcycles", ids: commitResult.microcycle_ids },
    ],
  }
}
