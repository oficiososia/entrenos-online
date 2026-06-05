/**
 * Pure helper to auto-repair the total week count of a mesocycle list
 * returned by the AI, ensuring it matches the expected total exactly.
 *
 * Rules:
 * - If the sum is correct → return as-is.
 * - If off by delta → adjust the last item's `weeks` by `delta`.
 * - If after adjustment the last item has weeks ≤ 0, throw an error
 *   (adjustment would leave a degenerate mesocycle).
 */

export interface MesocycleWeekEntry {
  weeks: number;
  [key: string]: unknown;
}

/**
 * Adjust the last mesocycle so that the total week count matches
 * `expectedWeeks`. Mutates the last item's `weeks` field.
 *
 * @throws Error when the fix would leave any mesocycle with weeks ≤ 0.
 */
export function repairMesocycleWeeks<T extends MesocycleWeekEntry>(
  mesocycles: T[],
  expectedWeeks: number,
): T[] {
  if (mesocycles.length === 0) {
    throw new Error("repairMesocycleWeeks: empty mesocycle list");
  }

  const actual = mesocycles.reduce((sum, m) => sum + m.weeks, 0);
  // Always return a new array (immutable contract), even when no adjustment is needed
  if (actual === expectedWeeks) return mesocycles.map((m) => ({ ...m }) as T);

  const delta = expectedWeeks - actual; // positive → need more weeks, negative → too many

  const repaired = mesocycles.map((m, i) => ({ ...m }) as T);
  const last = repaired[repaired.length - 1];
  const newLastWeeks = last.weeks + delta;

  if (newLastWeeks <= 0) {
    throw new Error(
      `repairMesocycleWeeks: adjustment would leave last mesocycle with ${newLastWeeks} weeks (minimum is 1). ` +
        `Expected ${expectedWeeks} total weeks, got ${actual} from AI.`,
    );
  }

  repaired[repaired.length - 1] = { ...last, weeks: newLastWeeks };
  return repaired;
}

/**
 * Compute how many ISO weeks (Monday-aligned) span from start_date to end_date.
 * Rounds to nearest integer.
 */
export function totalWeeksBetween(startDate: string, endDate: string): number {
  const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;
  const start = new Date(startDate + "T12:00:00Z");
  const end = new Date(endDate + "T12:00:00Z");
  return Math.round((end.getTime() - start.getTime()) / MS_PER_WEEK);
}
