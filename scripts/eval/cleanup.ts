/**
 * cleanup.ts — Remove ONLY the DB artifacts created during this eval run.
 *
 * Safety contract:
 *   - Cleanup ONLY deletes IDs that the harness explicitly registered in EvalRunContext.
 *   - No name-pattern matching (LIKE 'EVAL-%') — that caused data loss when a real
 *     user periodization happened to share the eval prefix.
 *   - If a candidate ID is not in the tracked set, it is SKIPPED with a warning.
 *
 * Deletion order (dependency-safe):
 *   workout_assignments → microcycles → mesocycles → ai_plan_proposals → periodizations
 */

import type { SupabaseClient } from "@supabase/supabase-js";

// ─── Tracked context ──────────────────────────────────────────────────────────

/**
 * Accumulates every ID created by the eval harness during one run.
 * Pass this to runCleanup; it will delete exactly these rows and nothing else.
 */
export interface EvalRunContext {
  periodization_ids: Set<string>;
  mesocycle_ids: Set<string>;
  microcycle_ids: Set<string>;
  proposal_ids: Set<string>;
  assignment_ids: Set<string>;
}

export function createEvalRunContext(): EvalRunContext {
  return {
    periodization_ids: new Set(),
    mesocycle_ids: new Set(),
    microcycle_ids: new Set(),
    proposal_ids: new Set(),
    assignment_ids: new Set(),
  };
}

// ─── Result ───────────────────────────────────────────────────────────────────

export interface CleanupResult {
  periodizations_deleted: number;
  mesocycles_deleted: number;
  microcycles_deleted: number;
  assignments_deleted: number;
  proposals_deleted: number;
  errors: string[];
  skipped_unknown_ids: string[];
}

// ─── Main cleanup ─────────────────────────────────────────────────────────────

/**
 * Removes all eval artifacts registered in ctx from the database.
 * Only IDs explicitly tracked in ctx are ever deleted.
 * Safe to call even if some artifacts don't exist.
 */
export async function runCleanup(
  supabase: SupabaseClient,
  ctx: EvalRunContext,
): Promise<CleanupResult> {
  const result: CleanupResult = {
    periodizations_deleted: 0,
    mesocycles_deleted: 0,
    microcycles_deleted: 0,
    assignments_deleted: 0,
    proposals_deleted: 0,
    errors: [],
    skipped_unknown_ids: [],
  };

  const periodizationIds = [...ctx.periodization_ids];
  const mesocycleIds = [...ctx.mesocycle_ids];
  const microcycleIds = [...ctx.microcycle_ids];
  const proposalIds = [...ctx.proposal_ids];
  const assignmentIds = [...ctx.assignment_ids];

  if (
    periodizationIds.length === 0 &&
    mesocycleIds.length === 0 &&
    microcycleIds.length === 0 &&
    proposalIds.length === 0 &&
    assignmentIds.length === 0
  ) {
    console.log("[cleanup] No eval artifacts registered — nothing to delete.");
    return result;
  }

  console.log(
    `[cleanup] Tracked: ${periodizationIds.length} periodization(s), ` +
    `${mesocycleIds.length} mesocycle(s), ${microcycleIds.length} microcycle(s), ` +
    `${proposalIds.length} proposal(s), ${assignmentIds.length} assignment(s).`,
  );

  try {
    // ── Step 1: Discover child microcycles under tracked mesocycles ───────────
    // The pipeline may create microcycles that were never returned to the caller
    // (e.g. partial runs). Find them all from the tracked mesocycle IDs so we
    // don't leave orphan rows.
    let allMicrocycleIds = new Set(microcycleIds);

    if (mesocycleIds.length > 0) {
      const { data: discoveredMicros, error: discoverErr } = await supabase
        .from("microcycles")
        .select("id")
        .in("mesocycle_id", mesocycleIds);

      if (discoverErr) {
        result.errors.push(`Failed to discover microcycles under tracked mesos: ${discoverErr.message}`);
      } else {
        for (const m of discoveredMicros ?? []) {
          allMicrocycleIds.add(m.id);
        }
      }
    }

    const allMicrocycleIdsArr = [...allMicrocycleIds];

    // ── Step 2: Discover assignments under all microcycles ────────────────────
    let allAssignmentIds = new Set(assignmentIds);

    if (allMicrocycleIdsArr.length > 0) {
      const { data: discoveredAssignments, error: discoverAssignErr } = await supabase
        .from("workout_assignments")
        .select("id")
        .in("microcycle_id", allMicrocycleIdsArr);

      if (discoverAssignErr) {
        result.errors.push(`Failed to discover assignments under tracked microcycles: ${discoverAssignErr.message}`);
      } else {
        for (const a of discoveredAssignments ?? []) {
          allAssignmentIds.add(a.id);
        }
      }
    }

    const allAssignmentIdsArr = [...allAssignmentIds];

    // ── Step 3: Verify nothing outside tracked scope is being deleted ─────────
    // Periodizations are the anchor. Any periodization_id we're about to delete
    // MUST be in the tracked set — reject and warn if not.
    // (Mesocycles/microcycles/assignments discovered via child lookup are fine
    //  because they belong to tracked parents.)
    const trackedPeriodizationIds = ctx.periodization_ids;
    for (const id of periodizationIds) {
      if (!trackedPeriodizationIds.has(id)) {
        const msg = `[cleanup] SAFETY SKIP: periodization ${id} not in tracked set — skipping.`;
        console.warn(msg);
        result.skipped_unknown_ids.push(id);
      }
    }
    const safePeriodicizationIds = periodizationIds.filter((id) =>
      trackedPeriodizationIds.has(id),
    );

    // ── Step 4: Delete workout_assignments ────────────────────────────────────
    if (allAssignmentIdsArr.length > 0) {
      const { data: deletedAssignments, error: aError } = await supabase
        .from("workout_assignments")
        .delete()
        .in("id", allAssignmentIdsArr)
        .select("id");

      if (aError) {
        result.errors.push(`Failed to delete assignments: ${aError.message}`);
      } else {
        result.assignments_deleted = (deletedAssignments ?? []).length;
        console.log(`[cleanup] Deleted ${result.assignments_deleted} workout_assignments.`);
      }
    }

    // ── Step 5: Delete microcycles ────────────────────────────────────────────
    if (allMicrocycleIdsArr.length > 0) {
      const { data: deletedMicros, error: mcDelError } = await supabase
        .from("microcycles")
        .delete()
        .in("id", allMicrocycleIdsArr)
        .select("id");

      if (mcDelError) {
        result.errors.push(`Failed to delete microcycles: ${mcDelError.message}`);
      } else {
        result.microcycles_deleted = (deletedMicros ?? []).length;
        console.log(`[cleanup] Deleted ${result.microcycles_deleted} microcycles.`);
      }
    }

    // ── Step 6: Delete mesocycles ─────────────────────────────────────────────
    if (mesocycleIds.length > 0) {
      const { data: deletedMesos, error: mDelError } = await supabase
        .from("mesocycles")
        .delete()
        .in("id", mesocycleIds)
        .select("id");

      if (mDelError) {
        result.errors.push(`Failed to delete mesocycles: ${mDelError.message}`);
      } else {
        result.mesocycles_deleted = (deletedMesos ?? []).length;
        console.log(`[cleanup] Deleted ${result.mesocycles_deleted} mesocycles.`);
      }
    }

    // ── Step 7: Delete ai_plan_proposals ──────────────────────────────────────
    if (proposalIds.length > 0) {
      const { data: deletedProposals, error: propDelError } = await supabase
        .from("ai_plan_proposals")
        .delete()
        .in("id", proposalIds)
        .select("id");

      if (propDelError) {
        result.errors.push(`Failed to delete proposals: ${propDelError.message}`);
      } else {
        result.proposals_deleted = (deletedProposals ?? []).length;
        console.log(`[cleanup] Deleted ${result.proposals_deleted} ai_plan_proposals.`);
      }
    }

    // ── Step 8: Delete periodizations ─────────────────────────────────────────
    if (safePeriodicizationIds.length > 0) {
      const { data: deletedPeriodizations, error: pDelError } = await supabase
        .from("periodizations")
        .delete()
        .in("id", safePeriodicizationIds)
        .select("id");

      if (pDelError) {
        result.errors.push(`Failed to delete periodizations: ${pDelError.message}`);
      } else {
        result.periodizations_deleted = (deletedPeriodizations ?? []).length;
        console.log(`[cleanup] Deleted ${result.periodizations_deleted} periodizations.`);
      }
    }
  } catch (err) {
    result.errors.push(
      `Unexpected cleanup error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (result.skipped_unknown_ids.length > 0) {
    console.warn(
      `[cleanup] WARNING: ${result.skipped_unknown_ids.length} ID(s) skipped (not in tracked set): ` +
      result.skipped_unknown_ids.join(", "),
    );
  }

  return result;
}
