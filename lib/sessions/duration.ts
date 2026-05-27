/**
 * Helpers de duración para sesiones compuestas.
 *
 * Estos helpers son puros (no usan `server-only`) — pueden importarse desde
 * cliente y servidor.
 */

/**
 * Suma `duration_seconds` de los segmentos (los `null` o ausentes cuentan 0).
 */
export function totalDurationSeconds(
  segments: ReadonlyArray<{ duration_seconds?: number | null }>,
): number {
  let total = 0;
  for (const s of segments) {
    const v = s.duration_seconds;
    if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      total += v;
    }
  }
  return total;
}

/**
 * Formato compacto para la duración total de la sesión.
 *   formatSessionDuration(900)   → "15 min"
 *   formatSessionDuration(3900)  → "1 h 5 min"
 *   formatSessionDuration(3600)  → "1 h"
 *   formatSessionDuration(0)     → "—"
 */
export function formatSessionDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours === 0) {
    return `${minutes} min`;
  }
  if (minutes === 0) {
    return `${hours} h`;
  }
  return `${hours} h ${minutes} min`;
}
