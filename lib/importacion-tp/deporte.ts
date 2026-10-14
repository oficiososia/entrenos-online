/**
 * EL DEPORTE DE UNA SESIÓN DE TRAININGPEAKS — de su `WorkoutType` al
 * `sport_type` en el vocabulario de Strava, que es el que entiende todo lo de
 * aguas abajo (`sportToDiscipline`, `familiaDeporte`, las etiquetas, el TSS).
 *
 * Lo llamará el que escribe lo hecho como actividades
 * (`trainingpeaks_activities.sport_type`, fase 2b del importador). Puro.
 *
 * | WorkoutType de TP            | sport_type          | por qué                              |
 * |------------------------------|---------------------|--------------------------------------|
 * | Bike                         | `Ride`              | bici                                 |
 * | Run                          | `Run`               | carrera                              |
 * | Swim                         | `Swim`              | natación                             |
 * | Strength                     | `WeightTraining`    | gimnasio: el CTL no lo cuenta (igual que con Strava) |
 * | MTB                          | `MountainBikeRide`  | bici de montaña (familia bici)       |
 * | Walk                         | `Walk`              | caminar (familia carrera, como en Strava) |
 * | XC-Ski                       | `NordicSki`         | esquí de fondo                       |
 * | Rowing                       | `Rowing`            | remo                                 |
 * | Brick, Custom, Other, otros  | `Workout`           | sin disciplina: TSS solo por pulso   |
 * | Day Off                      | `null`              | no es una sesión: no entra           |
 *
 * Medido en dos temporadas reales de un atleta (14-oct-2026): Brick y Custom
 * tienen 0 sesiones HECHAS (solo planificadas); Strength tiene 30, y el CTL no
 * las cuenta porque `sportToDiscipline("WeightTraining")` es `null`, como hoy
 * con Strava. Un tipo que TrainingPeaks añada mañana cae en `Workout`: la
 * sesión entra, sin disciplina, en vez de perderse.
 */

import { esDayOff } from "./filas";

/** `WorkoutType` (sin espacios y en minúsculas) → `sport_type`. */
const DEPORTE_DE_TIPO: Readonly<Record<string, string>> = {
  bike: "Ride",
  run: "Run",
  swim: "Swim",
  strength: "WeightTraining",
  mtb: "MountainBikeRide",
  walk: "Walk",
  "xc-ski": "NordicSki",
  xcski: "NordicSki",
  rowing: "Rowing",
};

/** El `sport_type` que se guarda para lo que no se reconoce (Brick, Custom, Other…). */
export const DEPORTE_GENERICO = "Workout";

/**
 * `sport_type` de una sesión de TrainingPeaks, o `null` si el `WorkoutType`
 * es «Day Off» (no es una sesión).
 */
export function deporteDeTp(workoutType: string): string | null {
  if (esDayOff(workoutType)) return null;
  const clave = workoutType.replace(/\s+/g, "").toLowerCase();
  return DEPORTE_DE_TIPO[clave] ?? DEPORTE_GENERICO;
}
