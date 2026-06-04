/**
 * Pure utility functions for the generate-week AI feature.
 *
 * No server-only imports — fully testable in vitest unit environment.
 */

/**
 * Returns the ISO date (YYYY-MM-DD) obtained by adding `days` to the given
 * ISO date string. All arithmetic is done in UTC to avoid DST surprises.
 *
 * Usage:
 *   addDaysISO("2025-06-02", 0) → "2025-06-02"  (Monday = day_of_week 1)
 *   addDaysISO("2025-06-02", 6) → "2025-06-08"  (Sunday = day_of_week 7)
 */
export function addDaysISO(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
