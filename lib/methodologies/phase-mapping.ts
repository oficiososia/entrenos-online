/**
 * Maps a training_phases.code string (from the DB catalogue) to the
 * methodology zone-template phase_code ('base' | 'build' | 'peak' | 'race').
 *
 * Canonical training_phases.code values (from migrations):
 *   base, especifico, pico, descarga, transicion, mantenimiento
 *
 * Mapping rationale:
 *   - especifico  → build  (specific preparation, equivalent to build distribution)
 *   - pico        → peak   (race sharpening)
 *   - descarga    → race   (TAPER pre-carrera: buildDefaultMacro crea el meso
 *                           descarga como afilamiento final. Doctrina del taper
 *                           [evidencia] Bosquet 2007/Mujika: se recorta el
 *                           VOLUMEN 41-60% MANTENIENDO la intensidad — el
 *                           recorte de volumen ya lo hacen PHASE_VOLUME_FACTOR
 *                           .taper y taperWeekPlan; la DISTRIBUCIÓN de
 *                           intensidad debe ser la de competición (race), no la
 *                           aeróbica fácil de base. Antes mapeaba a "base" (la
 *                           semana de recuperación intra-bloque), pero ese rol
 *                           lo cubren los microciclos REC dentro de cada meso,
 *                           no una fase entera.)
 *   - transicion  → base   (low-intensity recovery; base is the safest low-load pattern)
 *   - mantenimiento → base (holding block; base pattern with light load)
 *
 * Pure function — no I/O, fully testable.
 * Defaults to 'base' for any unrecognised code.
 */
export function toMethodologyPhaseCode(
  phaseCode: string,
): "base" | "build" | "peak" | "race" {
  const lower = phaseCode.toLowerCase();

  // Canonical real-phase codes (from training_phases table)
  if (lower === "especifico") return "build";
  if (lower === "pico") return "peak";
  if (lower === "descarga") return "race"; // taper → distribución de competición (volumen ya recortado)
  if (lower === "transicion") return "base"; // post-race recovery → low-load base
  if (lower === "mantenimiento") return "base"; // holding block → base pattern

  // Legacy / alternative codes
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
  // base / preparatorio_general / prep → 'base'
  return "base";
}
