/**
 * Traduce el `sport_type` de Strava a la disciplina interna
 * (`sportToDiscipline`), dice si es fuerza (`esDeporteDeFuerza`) y da una
 * etiqueta legible (`sportLabel`).
 *
 * Lo llaman `lib/carga/coach-queries.ts`, `lib/actividades/metrics.ts`,
 * `lib/carga/volumenes.ts` y `components/carga/activities-table.tsx`.
 */
import type { DisciplineCode } from "@/lib/workouts/stringify";

/**
 * NOTE: This file is duplicated from `entrenos-atleta/lib/actividades/discipline.ts`.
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
    // Aguas abiertas también es nado (28-oct-2026): hasta hoy su TSS iba por
    // pulso como «otro deporte» y no contaba en el PMC de natación. La base
    // ya lo leía así (`private.disciplina_de_deporte`).
    case "OpenWaterSwim":
      return "natacion";
    default:
      return null;
  }
}

/**
 * Los `sport_type` (vocabulario de Strava) que son FUERZA: el gimnasio hecho.
 * `WeightTraining` es lo que guardan las tres fuentes (Strava; TrainingPeaks
 * lo pone a su «Strength», `lib/importacion-tp/deporte.ts`, y a los .FIT de
 * `strength_training`); `Crossfit` es la otra sesión de gimnasio de Strava.
 * No tienen disciplina (`sportToDiscipline` → `null`): el PMC no los cuenta.
 * Lo usa la tabla de volúmenes (`lib/carga/volumenes.ts`), que los pone en la
 * misma columna que el `gimnasio` planificado.
 */
export const DEPORTES_DE_FUERZA: readonly string[] = ["WeightTraining", "Crossfit"];

/** ¿Es una sesión de fuerza (gimnasio)? */
export function esDeporteDeFuerza(sport: string | null | undefined): boolean {
  return sport != null && DEPORTES_DE_FUERZA.includes(sport);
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
    OpenWaterSwim: "Aguas abiertas",
    Walk: "Caminar",
    Hike: "Senderismo",
    WeightTraining: "Fuerza",
    Workout: "Entreno",
    Yoga: "Yoga",
    Transition: "Transición",
  };
  return map[sport] ?? sport;
}
