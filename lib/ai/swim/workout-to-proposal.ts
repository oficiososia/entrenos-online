/**
 * Adaptador: un workout YA GUARDADO en el catálogo (`workouts.structure` +
 * metadatos de su `workout_blocks`) → el shape que espera `reviewSwimSession`
 * (`SwimSessionProposal` + `ExpertReviewContext`).
 *
 * A diferencia de una propuesta recién generada por el copiloto, un workout
 * guardado NO trae `segments` con metadatos por-segmento (role/stroke/mode):
 * esa info vive en el momento de generación, no se persiste tal cual. Este
 * adaptador reconstruye un `segments[]` mínimo (un segmento por hoja de la
 * estructura, con `role` inferido de la ZONA — heurística simple, ver
 * `inferRoleFromZone`) suficiente para que el crítico LLM y el `runExpertChecks`
 * tengan contexto legible. Es deliberadamente conservador: no inventa
 * `rationale` ni `citations` (no existen para un workout ya guardado).
 *
 * PURO (sin I/O): quien llama (la server action) ya hizo la query a Supabase y
 * le pasa los datos crudos.
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { SwimSessionProposal, SwimSegmentMeta, SwimSegmentRole } from "@/lib/ai/swim-generator";
import type { ExpertReviewContext } from "@/lib/ai/swim/expert-review";

/** Metadatos mínimos de un workout guardado necesarios para construir la propuesta. */
export interface StoredSwimWorkout {
  description: string;
  structure: WorkoutStructure;
}

/** Metadatos de catálogo (vía `workout_blocks` + tablas referenciadas) para el contexto de revisión. */
export interface StoredSwimWorkoutMeta {
  zoneCode?: string | null;
  levelN?: number | null;
  objectiveCode?: string | null;
  methodologyCode?: string | null;
  equipmentAvailable?: ExpertReviewContext["equipmentAvailable"];
}

/** Heurística de `role` a partir de la posición (índice) y la zona del paso. */
function inferRoleFromZone(zone: string | null, index: number, total: number): SwimSegmentRole {
  if (index === 0 && (zone === "Z1" || zone === null)) return "warmup";
  if (index === total - 1 && (zone === "Z1" || zone === null)) return "cooldown";
  return "main";
}

/** Aplana la estructura en hojas (`interval`) preservando la multiplicidad de `repeat`. */
function flattenLeaves(structure: WorkoutStructure): Step[] {
  const leaves: Step[] = [];
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval") leaves.push(s);
    }
  };
  visit(structure.steps);
  return leaves;
}

/** Notación mínima de una hoja para mostrar en el crítico (no usa el stringifier completo del parser). */
function leafText(step: Step): string {
  const dist = step.distance_m ? `${step.distance_m}m` : "";
  const zone = step.target?.zone ? step.target.zone : "";
  return [dist, zone].filter(Boolean).join(" ") || "—";
}

/**
 * Construye segmentos mínimos (uno por hoja) a partir de la estructura
 * guardada. No hay agrupación real por rol (esa info no se persiste), así que
 * cada hoja es su propio "segmento" — suficiente para que el crítico lea la
 * sesión, aunque menos legible que la salida fresca del generador.
 */
function segmentsFromStructure(structure: WorkoutStructure): SwimSegmentMeta[] {
  const leaves = flattenLeaves(structure);
  return leaves.map((leaf, idx) => ({
    role: inferRoleFromZone(leaf.target?.zone ?? null, idx, leaves.length),
    text: leafText(leaf),
    stroke: leaf.stroke,
    mode: leaf.mode,
    equipment: leaf.equipment,
  }));
}

/** Volumen (m) en la zona dada, sumando por toda la estructura (multiplicando por reps). */
function zoneVolume(structure: WorkoutStructure, zone: string): number {
  let total = 0;
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m && s.target?.zone === zone) {
        total += s.distance_m * mult;
      }
    }
  };
  visit(structure.steps, 1);
  return total;
}

/**
 * Convierte un workout guardado (+ metadatos de catálogo) en un
 * `SwimSessionProposal` + `ExpertReviewContext` listos para `reviewSwimSession`.
 */
export function workoutToExpertReviewInput(
  workout: StoredSwimWorkout,
  meta: StoredSwimWorkoutMeta = {},
): { session: SwimSessionProposal; ctx: ExpertReviewContext } {
  const { structure } = workout;
  const summary = summarizeWorkload(structure);
  const segments = segmentsFromStructure(structure);
  const mainZoneVolumeM = meta.zoneCode ? zoneVolume(structure, meta.zoneCode) : 0;

  const session: SwimSessionProposal = {
    structure,
    segments,
    rationale: workout.description,
    total_volume_m: summary.total_distance_m,
    main_zone_volume_m: mainZoneVolumeM,
    main_signature: "",
    warnings: [],
    examples_used: 0,
    citations: [],
  };

  const ctx: ExpertReviewContext = {
    declaredZone: meta.zoneCode ?? undefined,
    levelN: meta.levelN ?? undefined,
    equipmentAvailable: meta.equipmentAvailable,
    objectiveCode: meta.objectiveCode ?? undefined,
    methodologyCode: meta.methodologyCode ?? undefined,
  };

  return { session, ctx };
}
