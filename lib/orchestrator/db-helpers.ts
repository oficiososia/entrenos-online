/**
 * db-helpers.ts — Typed wrappers over supabase.rpc() for the three
 * orchestrator stored procedures (Task F, D4.3).
 *
 * Error mapping:
 *   P0001 → OrchestrateError(403, "Forbidden")
 *   P0002 → OrchestrateError(409, "AssignmentsExist")
 *   Other → re-thrown as OrchestrateError(500, "DbError")
 */

import type { SupabaseClient } from "@supabase/supabase-js"

// ---------------------------------------------------------------------------
// OrchestrateError
// ---------------------------------------------------------------------------

/**
 * Typed error for the orchestrator pipeline. Each pipeline function throws
 * this; the route handler maps httpStatus to the HTTP response status code.
 */
// Error mapping (updated 2026-08-12, supabase/migrations/20260812150000_
// guard_orchestrate_meso_commit_protected_data.sql):
//   P0006 → OrchestrateError(409, "ProtectedDataExists")
export class OrchestrateError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: string,
    public readonly detail?: string,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(detail ?? code)
    this.name = "OrchestrateError"
  }
}

// ---------------------------------------------------------------------------
// Internal helper — maps PG error codes to OrchestrateError
// ---------------------------------------------------------------------------

function mapRpcError(error: { code?: string; message?: string }): OrchestrateError {
  if (error.code === "P0001") {
    return new OrchestrateError(403, "Forbidden", "Coach does not own this resource")
  }
  if (error.code === "P0002") {
    return new OrchestrateError(
      409,
      "AssignmentsExist",
      "Microcycle already has assignments",
    )
  }
  if (error.code === "P0006") {
    // Raised by orchestrate_meso_commit / orchestrate_macro_materialize
    // (20260812150000_guard_orchestrate_meso_commit_protected_data.sql) when
    // the replace-and-recreate would destroy microcycles that already have
    // athlete data (status/RPE/feeling/feedback/actual TSS/completed_at) or a
    // coach's manual edits (is_manual_override). Unlike P0001/P0002 above,
    // error.message IS surfaced here (not replaced by a canned string): the
    // Postgres RAISE EXCEPTION text is a deliberately coach-legible sentence
    // (in Spanish, matching the rest of the product) that names how many
    // microcycles are blocking the operation — losing it would leave the
    // coach stuck without knowing why, the exact risk the migration's header
    // calls out for choosing "abort" over "preserve-and-merge".
    return new OrchestrateError(
      409,
      "ProtectedDataExists",
      error.message ?? "Este mesociclo tiene datos del atleta o del entrenador que se perderían",
    )
  }
  return new OrchestrateError(
    500,
    "DbError",
    error.message ?? "Unexpected database error",
  )
}

// ---------------------------------------------------------------------------
// Parameter types
// ---------------------------------------------------------------------------

export interface MacroMesocycleInput {
  phase_id: number
  start_date: string // YYYY-MM-DD
  end_date: string // YYYY-MM-DD
  order_index: number
  loading_pattern?: string | null
}

export interface MacroCommitParams {
  p_coach_id: string
  p_athlete_id: string
  p_name: string
  p_start_date: string // YYYY-MM-DD
  p_end_date: string // YYYY-MM-DD
  p_mesocycles: MacroMesocycleInput[]
}

export interface MacroCommitResult {
  periodization_id: string
  mesocycle_ids: string[]
}

export interface MesoMicrocycleInput {
  week_start: string // YYYY-MM-DD
  microcycle_type: string // CARGA | IMPACTO | REC
  target_tss?: number | null
  notes?: string | null
}

export interface MesoCommitParams {
  p_coach_id: string
  p_mesocycle_id: string
  p_microcycles: MesoMicrocycleInput[]
}

export interface MesoCommitResult {
  microcycle_ids: string[]
}

export interface MicroAssignmentInput {
  scheduled_date: string // YYYY-MM-DD
  workout_id: number
  planned_tss: number
}

export interface MicroCommitParams {
  p_coach_id: string
  p_microcycle_id: string
  p_assignments: MicroAssignmentInput[]
}

export interface MicroCommitResult {
  assignment_ids: string[]
}

// ---------------------------------------------------------------------------
// callMacroMaterialize — materializes proposed mesocycles into existing perio
// ---------------------------------------------------------------------------

export interface MacroMaterializeParams {
  p_proposal_id: string
  p_coach_id: string
}

export interface MacroMaterializeResult {
  mesocycle_ids: string[]
}

export async function callMacroMaterialize(
  supabase: SupabaseClient,
  params: MacroMaterializeParams,
): Promise<MacroMaterializeResult> {
  const { data, error } = await supabase.rpc("orchestrate_macro_materialize", {
    p_proposal_id: params.p_proposal_id,
    p_coach_id: params.p_coach_id,
  })

  if (error) throw mapRpcError(error)

  const result = data as { mesocycle_ids: string[] }
  return {
    mesocycle_ids: result.mesocycle_ids ?? [],
  }
}

// ---------------------------------------------------------------------------
// callMacroCommit (deprecated — kept for eval scripts; not used by pipeline)
// ---------------------------------------------------------------------------

export async function callMacroCommit(
  supabase: SupabaseClient,
  params: MacroCommitParams,
): Promise<MacroCommitResult> {
  const { data, error } = await supabase.rpc("orchestrate_macro_commit", {
    p_coach_id: params.p_coach_id,
    p_athlete_id: params.p_athlete_id,
    p_name: params.p_name,
    p_start_date: params.p_start_date,
    p_end_date: params.p_end_date,
    // Pass as native array so supabase-js serializes it as jsonb, not as a text string.
    // JSON.stringify() would produce a text "'[...]'" which PG cannot array-iterate.
    p_mesocycles: params.p_mesocycles,
  })

  if (error) throw mapRpcError(error)

  const result = data as { periodization_id: string; mesocycle_ids: string[] }
  return {
    periodization_id: result.periodization_id,
    mesocycle_ids: result.mesocycle_ids ?? [],
  }
}

// ---------------------------------------------------------------------------
// callMesoCommit
// ---------------------------------------------------------------------------

export async function callMesoCommit(
  supabase: SupabaseClient,
  params: MesoCommitParams,
): Promise<MesoCommitResult> {
  const { data, error } = await supabase.rpc("orchestrate_meso_commit", {
    p_coach_id: params.p_coach_id,
    p_mesocycle_id: params.p_mesocycle_id,
    // Pass as native array so supabase-js serializes it as jsonb.
    p_microcycles: params.p_microcycles,
  })

  if (error) throw mapRpcError(error)

  const result = data as { microcycle_ids: string[] }
  return {
    microcycle_ids: result.microcycle_ids ?? [],
  }
}

// ---------------------------------------------------------------------------
// callMicroCommit
// ---------------------------------------------------------------------------

export async function callMicroCommit(
  supabase: SupabaseClient,
  params: MicroCommitParams,
): Promise<MicroCommitResult> {
  const { data, error } = await supabase.rpc("orchestrate_micro_commit", {
    p_coach_id: params.p_coach_id,
    p_microcycle_id: params.p_microcycle_id,
    // Pass as native array so supabase-js serializes it as jsonb.
    p_assignments: params.p_assignments,
  })

  if (error) throw mapRpcError(error)

  const result = data as { assignment_ids: string[] }
  return {
    assignment_ids: result.assignment_ids ?? [],
  }
}
