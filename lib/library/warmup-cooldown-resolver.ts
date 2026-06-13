/**
 * Pure functions for warmup/cooldown resolution.
 *
 * Precedence (highest to lowest):
 *   1. Override on the assignment (per-athlete)
 *   2. Default on the block (from catalog)
 *   3. null (none)
 *
 * These are zero-dependency pure functions — safe to test without DB.
 */

export interface WarmupCooldownResolution {
  warmup_session_id: string | null;
  cooldown_session_id: string | null;
  warmup_source: "override" | "block_default" | "none";
  cooldown_source: "override" | "block_default" | "none";
}

/**
 * Resolves the effective warmup and cooldown session IDs for an assignment.
 *
 * @param overrideWarmupId   - from workout_assignments.override_warmup_session_id
 * @param overrideCooldownId - from workout_assignments.override_cooldown_session_id
 * @param blockWarmupId      - from workout_blocks.default_warmup_session_id (via the workout's block)
 * @param blockCooldownId    - from workout_blocks.default_cooldown_session_id
 */
export function resolveWarmupCooldown(
  overrideWarmupId: string | null | undefined,
  overrideCooldownId: string | null | undefined,
  blockWarmupId: string | null | undefined,
  blockCooldownId: string | null | undefined,
): WarmupCooldownResolution {
  const warmupId = overrideWarmupId ?? blockWarmupId ?? null;
  const cooldownId = overrideCooldownId ?? blockCooldownId ?? null;

  const warmupSource: WarmupCooldownResolution["warmup_source"] =
    overrideWarmupId != null
      ? "override"
      : blockWarmupId != null
        ? "block_default"
        : "none";

  const cooldownSource: WarmupCooldownResolution["cooldown_source"] =
    overrideCooldownId != null
      ? "override"
      : blockCooldownId != null
        ? "block_default"
        : "none";

  return {
    warmup_session_id: warmupId,
    cooldown_session_id: cooldownId,
    warmup_source: warmupSource,
    cooldown_source: cooldownSource,
  };
}
