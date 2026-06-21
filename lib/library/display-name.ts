/**
 * Extracts a display name for a block.
 *
 * Priority (F2-T1 cutover): use the dedicated `name` column when present;
 * fall back to the first non-empty line of `notes` (legacy path); finally
 * return `fallback` when both are null/empty.
 *
 * Pass `name` as the first argument to enable the new path. Omit it (or pass
 * `null`) when only `notes` is available (e.g. RPC rows that haven't been
 * updated to expose `name` yet).
 */
export function extractDisplayName(
  notes: string | null,
  fallback: string,
  name?: string | null,
): string {
  // F2-T1: prefer the dedicated name column when available
  if (name != null && name.trim().length > 0) return name.trim();
  if (!notes) return fallback;
  const lines = notes.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  return fallback;
}
