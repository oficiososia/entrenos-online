/**
 * Maps a training_phases.code string (from the DB catalogue) to the
 * methodology zone-template phase_code ('base' | 'build' | 'peak' | 'race').
 *
 * Pure function — no I/O, fully testable.
 * Defaults to 'base' for any unrecognised code.
 */
export function toMethodologyPhaseCode(
  phaseCode: string,
): "base" | "build" | "peak" | "race" {
  const lower = phaseCode.toLowerCase();
  if (
    lower.includes("build") ||
    lower.includes("preparatorio_especial") ||
    lower.includes("specific")
  ) {
    return "build";
  }
  if (
    lower.includes("peak") ||
    lower.includes("pico") ||
    lower.includes("afilamiento") ||
    lower.includes("pre_competi")
  ) {
    return "peak";
  }
  if (
    lower.includes("race") ||
    lower.includes("competi")
  ) {
    return "race";
  }
  // base / preparatorio_general / prep / transicion / descarga → 'base'
  return "base";
}
