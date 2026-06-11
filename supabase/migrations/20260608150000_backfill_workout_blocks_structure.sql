-- Backfill workout_blocks.structure from workouts.structure
--
-- Context
-- -------
-- The column `workout_blocks.structure` exists and is read by both the block
-- resolver (lib/library/variation-cache.ts) and the AI progression proposer
-- (app/api/ai/propose-progression/route.ts). However a production audit
-- (2026-06-08) found 0/360 rows had it populated — the structure JSON has
-- been stored exclusively on `workouts.structure` (1542 of 2432 rows).
--
-- Without this column, the resolver cannot build per-level/per-week variations
-- and the AI proposer has nothing to anchor progression rules against. The
-- 39 blocks that already have `progression_rules` are particularly affected:
-- they have rules but no base structure to apply them to.
--
-- Source-of-truth selection
-- -------------------------
-- For each block, we pick the workout row with the HIGHEST `variation_index`
-- that has a non-null structure. Design intent: the coach defines the workout
-- at the maximum level (N10), and variation_index is treated as the level
-- proxy. The highest available variation_index is the closest analog to the
-- "max-level template" that the progression system uses as its anchor point.
--
-- Real data (audit 2026-06-08):
--   variation_index 1..10, with 139..187 rows of structure per index, 0 at
--   index = 0. So highest-available is always in [1..10].
--
-- Behavior
-- --------
-- Idempotent: WHERE clause skips rows that already have structure (manual
-- edits are preserved) and skips blocks with no source workout at all.
-- Safe to re-run.

UPDATE workout_blocks b
SET structure = (
  SELECT w.structure
  FROM workouts w
  WHERE w.block_id = b.id
    AND w.structure IS NOT NULL
  ORDER BY w.variation_index DESC
  LIMIT 1
)
WHERE b.structure IS NULL
  AND EXISTS (
    SELECT 1 FROM workouts w
    WHERE w.block_id = b.id
      AND w.structure IS NOT NULL
  );

-- Verify (run manually after applying):
-- SELECT COUNT(*) FILTER (WHERE structure IS NOT NULL) AS filled,
--        COUNT(*)                                      AS total
-- FROM workout_blocks;
