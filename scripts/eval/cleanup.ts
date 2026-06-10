/**
 * cleanup.ts — Remove all DB artifacts created during D4.3 eval.
 *
 * Deletes in dependency order:
 *   workout_assignments → microcycles → mesocycles → periodizations
 *
 * Target: anything created by the eval (names LIKE 'EVAL-D4.3-%').
 * Also handles ad-hoc mesocycles created for S6/S7/S8.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export interface CleanupResult {
  periodizations_deleted: number;
  mesocycles_deleted: number;
  microcycles_deleted: number;
  assignments_deleted: number;
  errors: string[];
}

/**
 * Removes all eval artifacts from the database.
 * Safe to call even if some artifacts don't exist.
 */
export async function runCleanup(
  supabase: SupabaseClient,
): Promise<CleanupResult> {
  const result: CleanupResult = {
    periodizations_deleted: 0,
    mesocycles_deleted: 0,
    microcycles_deleted: 0,
    assignments_deleted: 0,
    errors: [],
  };

  try {
    // ── Step 1: Find all eval periodizations ──────────────────────────────
    const { data: periodizations, error: pError } = await supabase
      .from("periodizations")
      .select("id")
      .like("name", "EVAL-D4.3-%");

    if (pError) {
      result.errors.push(`Failed to fetch eval periodizations: ${pError.message}`);
      return result;
    }

    if (!periodizations || periodizations.length === 0) {
      console.log("[cleanup] No EVAL-D4.3-* periodizations found — nothing to delete.");
      return result;
    }

    const periodizationIds = periodizations.map((p: { id: string }) => p.id);
    console.log(`[cleanup] Found ${periodizationIds.length} eval periodization(s) to delete.`);

    // ── Step 2: Find all mesocycles under those periodizations ────────────
    const { data: mesocycles, error: mError } = await supabase
      .from("mesocycles")
      .select("id")
      .in("periodization_id", periodizationIds);

    if (mError) {
      result.errors.push(`Failed to fetch mesocycles: ${mError.message}`);
      return result;
    }

    const mesocycleIds = (mesocycles ?? []).map((m: { id: string }) => m.id);

    // ── Step 3: Find all microcycles under those mesocycles ───────────────
    let microcycleIds: string[] = [];

    if (mesocycleIds.length > 0) {
      const { data: microcycles, error: mcError } = await supabase
        .from("microcycles")
        .select("id")
        .in("mesocycle_id", mesocycleIds);

      if (mcError) {
        result.errors.push(`Failed to fetch microcycles: ${mcError.message}`);
        // Continue — try to delete mesocycles anyway
      } else {
        microcycleIds = (microcycles ?? []).map((mc: { id: string }) => mc.id);
      }
    }

    // ── Step 4: Delete workout_assignments ────────────────────────────────
    if (microcycleIds.length > 0) {
      const { data: deletedAssignments, error: aError } = await supabase
        .from("workout_assignments")
        .delete()
        .in("microcycle_id", microcycleIds)
        .select("id");

      if (aError) {
        result.errors.push(`Failed to delete assignments: ${aError.message}`);
      } else {
        result.assignments_deleted = (deletedAssignments ?? []).length;
        console.log(`[cleanup] Deleted ${result.assignments_deleted} workout_assignments.`);
      }
    }

    // ── Step 5: Delete microcycles ────────────────────────────────────────
    if (microcycleIds.length > 0) {
      const { data: deletedMicros, error: mcDelError } = await supabase
        .from("microcycles")
        .delete()
        .in("id", microcycleIds)
        .select("id");

      if (mcDelError) {
        result.errors.push(`Failed to delete microcycles: ${mcDelError.message}`);
      } else {
        result.microcycles_deleted = (deletedMicros ?? []).length;
        console.log(`[cleanup] Deleted ${result.microcycles_deleted} microcycles.`);
      }
    }

    // ── Step 6: Delete mesocycles ─────────────────────────────────────────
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

    // ── Step 7: Delete periodizations ─────────────────────────────────────
    const { data: deletedPeriodizations, error: pDelError } = await supabase
      .from("periodizations")
      .delete()
      .in("id", periodizationIds)
      .select("id");

    if (pDelError) {
      result.errors.push(`Failed to delete periodizations: ${pDelError.message}`);
    } else {
      result.periodizations_deleted = (deletedPeriodizations ?? []).length;
      console.log(`[cleanup] Deleted ${result.periodizations_deleted} periodizations.`);
    }
  } catch (err) {
    result.errors.push(`Unexpected cleanup error: ${err instanceof Error ? err.message : String(err)}`);
  }

  return result;
}

/**
 * Cleanup for a specific set of mesocycle IDs (used for ad-hoc fixture mesos).
 */
export async function cleanupFixtureMesos(
  supabase: SupabaseClient,
  mesocycleIds: string[],
): Promise<void> {
  if (mesocycleIds.length === 0) return;

  // Find microcycles
  const { data: micros } = await supabase
    .from("microcycles")
    .select("id")
    .in("mesocycle_id", mesocycleIds);

  const microIds = (micros ?? []).map((m: { id: string }) => m.id);

  // Delete assignments
  if (microIds.length > 0) {
    await supabase
      .from("workout_assignments")
      .delete()
      .in("microcycle_id", microIds);

    await supabase.from("microcycles").delete().in("id", microIds);
  }

  await supabase.from("mesocycles").delete().in("id", mesocycleIds);
  console.log(`[cleanup] Deleted ${mesocycleIds.length} fixture meso(s).`);
}
