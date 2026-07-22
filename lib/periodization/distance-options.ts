/**
 * Tabla compartida deporte -> distancias válidas para el evento objetivo.
 *
 * Extraída de components/periodization/new-periodization-dialog.tsx para poder
 * reutilizarla desde el extractor conversacional (conversational-actions.ts) sin
 * duplicar la lógica. El comportamiento es idéntico al del diálogo.
 */

import type {
  GoalDistance,
  GoalSport,
} from "@/lib/periodization/goal-events-queries";

export interface DistanceOption {
  value: GoalDistance;
  label: string;
  /** Deportes para los que aplica. Vacío = válida para cualquier deporte. */
  sports: GoalSport[];
}

export const ALL_DISTANCE_OPTIONS: DistanceOption[] = [
  { value: "sprint", label: "Sprint", sports: ["triathlon", "duathlon"] },
  { value: "olympic", label: "Olímpico", sports: ["triathlon", "duathlon"] },
  { value: "70.3", label: "Medio Ironman (70.3)", sports: ["triathlon"] },
  { value: "ironman", label: "Ironman", sports: ["triathlon"] },
  { value: "5k", label: "5K", sports: ["run"] },
  { value: "10k", label: "10K", sports: ["run"] },
  { value: "half_marathon", label: "Media maratón", sports: ["run"] },
  { value: "marathon", label: "Maratón", sports: ["run"] },
  { value: "ultra", label: "Ultra", sports: ["run"] },
  { value: "custom", label: "Personalizada", sports: [] },
];

/** Distancias válidas para un deporte. Sin deporte => todas. */
export function getDistanceOptions(sport: GoalSport | ""): DistanceOption[] {
  if (!sport) return ALL_DISTANCE_OPTIONS;
  return ALL_DISTANCE_OPTIONS.filter(
    (opt) => opt.sports.length === 0 || opt.sports.includes(sport as GoalSport),
  );
}

/**
 * Etiqueta legible de una distancia ("olympic" -> "Olímpico").
 *
 * La necesitan los triggers de `<Select>`: @base-ui `<SelectValue>` sin children
 * pinta el `value` CRUDO en el estado cerrado (el código, o la sentinela
 * `__none__` que se usa porque no acepta `value=""`). Cae al propio código si la
 * distancia no está en la tabla.
 */
export function distanceLabel(distance: GoalDistance): string {
  return ALL_DISTANCE_OPTIONS.find((o) => o.value === distance)?.label ?? distance;
}

/** ¿Encaja la distancia con el deporte? (custom siempre encaja). */
export function isDistanceValidForSport(
  distance: GoalDistance,
  sport: GoalSport,
): boolean {
  return getDistanceOptions(sport).some((o) => o.value === distance);
}
