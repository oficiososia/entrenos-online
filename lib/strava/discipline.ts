/**
 * Traduce el `sport_type` de Strava a la disciplina interna
 * (`sportToDiscipline`) y a una etiqueta legible (`sportLabel`).
 *
 * Lo llaman `lib/strava/coach-queries.ts`, `lib/strava/metrics.ts` y
 * `components/strava/activities-table.tsx`.
 */
import type { DisciplineCode } from "@/lib/workouts/stringify";

/**
 * NOTE: This file is duplicated from `entrenos-atleta/lib/strava/discipline.ts`.
 * Both repos share the same Supabase backend but no shared package layer yet.
 * Future cleanup: extract to a `@entrenos/shared` workspace package.
 */

/** Mapea sport_type de Strava a la disciplina interna. */
export function sportToDiscipline(
  sport: string | null | undefined,
): DisciplineCode | null {
  if (!sport) return null;
  switch (sport) {
    case "Run":
    case "TrailRun":
    case "VirtualRun":
      return "carrera";
    case "Ride":
    case "VirtualRide":
    case "GravelRide":
    case "MountainBikeRide":
    case "EBikeRide":
    case "EMountainBikeRide":
      return "ciclismo";
    case "Swim":
      return "natacion";
    default:
      return null;
  }
}

/** Etiqueta humana del sport_type de Strava (fallback). */
export function sportLabel(sport: string | null | undefined): string {
  if (!sport) return "Actividad";
  const map: Record<string, string> = {
    Run: "Carrera",
    TrailRun: "Trail",
    VirtualRun: "Carrera virtual",
    Ride: "Bici",
    VirtualRide: "Bici indoor",
    GravelRide: "Gravel",
    MountainBikeRide: "MTB",
    EBikeRide: "E-bike",
    EMountainBikeRide: "E-MTB",
    Swim: "Natación",
    Walk: "Caminar",
    Hike: "Senderismo",
    WeightTraining: "Fuerza",
    Workout: "Entreno",
    Yoga: "Yoga",
  };
  return map[sport] ?? sport;
}
