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

/**
 * Formatea un pace en segundos como `mm:ss /unidad`.
 *   formatPace(120, "100m") → "2:00 /100m"
 *   formatPace(360, "km")   → "6:00 /km"
 */
export function formatPace(
  seconds: number | null | undefined,
  unit: "100m" | "km",
): string {
  if (seconds == null || Number.isNaN(seconds) || seconds <= 0) return "—";
  const s = Math.round(seconds);
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${String(ss).padStart(2, "0")} /${unit}`;
}

/**
 * Ciclismo: W/kg sostenibles en una zona (Z4 = umbral funcional / FTP,
 * Z6 = VO2max).
 */
export function formatCyclingPower(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return "—";
  return `${v.toFixed(2)} W/kg`;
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

/** Campos de objetivo de un `workout_blocks` — forma estructural mínima. */
export interface BlockTarget {
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
}

/**
 * Objetivo LEGIBLE de un bloque: la DISTANCIA cuando el bloque la fija
 * (`target_volume_meters` → "19km" / "800m"), si no la DURACIÓN
 * (`target_duration_seconds` → "1h 30'"). `null` cuando no hay bloque o el
 * bloque no fija ninguna de las dos — ahí quien llama decide su fallback.
 *
 * Fuente ÚNICA del criterio distancia-antes-que-duración: lo usan la tarjeta
 * del calendario (`assignment-card.tsx`, y su fantasma de drag) y la celda del
 * calendario por día (`plan-day-calendar.tsx`). Esta última pintaba en su lugar
 * el `description` CRUDO del catálogo, cuya notación pega medida y zona sin
 * espacio en metros crudos ("400Z3", legible en piscina) — en carrera/ciclismo
 * eso degeneraba en "19000Z3": sin unidad y repitiendo la zona que la cabecera
 * de la celda ya anuncia.
 */
export function formatBlockTarget(
  block: BlockTarget | null | undefined,
): string | null {
  if (!block) return null;
  const meters = block.target_volume_meters;
  if (meters != null && meters > 0) return formatVolume(meters);
  const seconds = block.target_duration_seconds;
  if (seconds != null && seconds > 0) return formatDuration(seconds);
  return null;
}

const DISCIPLINE_LABELS: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

export function disciplineLabel(code: string): string {
  return DISCIPLINE_LABELS[code] ?? code;
}

/* -------------------------------------------------------------------------- */
/* Disponibilidad atleta                                                      */
/* -------------------------------------------------------------------------- */

/** Iniciales de día (1=L .. 7=D), índice 0 = L, índice 6 = D. */
export const WEEKDAY_LABELS = ["L", "M", "X", "J", "V", "S", "D"] as const;

/** Días de la semana ordenados (1..7). */
export const WEEKDAYS: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 7];

/** Formatea un array de días disponibles como "L · M · J". */
export function formatDays(days: number[]): string {
  return WEEKDAYS.filter((d) => days.includes(d))
    .map((d) => WEEKDAY_LABELS[d - 1])
    .join(" · ");
}

/* -------------------------------------------------------------------------- */
/* Eventos de periodización                                                   */
/* -------------------------------------------------------------------------- */

export type EventTypeCode = "sprint" | "olimpico" | "medio" | "iron" | "otro";

export const EVENT_TYPE_CODES: ReadonlyArray<EventTypeCode> = [
  "sprint",
  "olimpico",
  "medio",
  "iron",
  "otro",
];

export function eventTypeLabel(code: string | null): string {
  switch (code) {
    case "sprint":
      return "Sprint";
    case "olimpico":
      return "Olímpico";
    case "medio":
      return "Medio";
    case "iron":
      return "Ironman";
    case "otro":
      return "Otro";
    default:
      return "Sin especificar";
  }
}

/**
 * Devuelve clases utilitarias del tema para cada tipo de evento.
 * El tema es monocromo, así que diferenciamos mediante intensidad y borde.
 */
export function eventTypeBadgeClass(code: string | null): string {
  switch (code) {
    case "sprint":
    case "olimpico":
    case "medio":
    case "iron":
      return "bg-secondary text-secondary-foreground border-border";
    case "otro":
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}
