/**
 * Extracts a display name from the notes field.
 * Returns the first non-empty line, or fallback if none.
 */
export function extractDisplayName(notes: string | null, fallback: string): string {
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
