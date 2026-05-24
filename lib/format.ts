/**
 * Helpers de formato de dominio (duración, volumen, etiquetas de disciplina).
 */

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds) || seconds <= 0) return "—";

  const s = Math.round(seconds);

  if (s < 60) {
    return `${s}\"`;
  }

  const minutes = Math.floor(s / 60);
  const remSeconds = s % 60;

  if (minutes < 60) {
    return remSeconds === 0 ? `${minutes}'` : `${minutes}'${remSeconds}\"`;
  }

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;

  return remMinutes === 0 ? `${hours}h` : `${hours}h ${remMinutes}'`;
}

export function formatVolume(meters: number | null | undefined): string {
  if (meters == null || Number.isNaN(meters) || meters <= 0) return "—";
  if (meters >= 1000) {
    const km = meters / 1000;
    // Si es entero, sin decimales; si no, máx 2.
    return Number.isInteger(km) ? `${km}km` : `${km.toFixed(2).replace(/\.?0+$/, "")}km`;
  }
  return `${meters}m`;
}

const DISCIPLINE_LABELS: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

export function disciplineLabel(code: string): string {
  return DISCIPLINE_LABELS[code] ?? code;
}
