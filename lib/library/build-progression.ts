/**
 * build-progression.ts — "Progresión de entrenos" del copiloto de biblioteca.
 *
 * Toma UNA sesión base (su estructura) y produce su TRAYECTORIA semana a semana
 * dentro de un mesociclo: sobrecarga progresiva + descarga. Es puro y
 * determinista — reutiliza `resolveWithRule` (escala la dimensión por semana y
 * aplica la descarga) y `defaultScalingRule` (regla por zona), sin reinventar
 * nada ni llamar al LLM.
 *
 * Es el backbone de "que el sistema proponga una progresión de entrenamientos"
 * (copiloto de biblioteca, docs/specs/planificacion-3-capas): el coach genera o
 * elige una sesión base, y aquí ve CÓMO progresa (semana 1→2→3 más carga,
 * descarga en la 4). La variedad "una sesión DISTINTA cada semana" es la capa
 * posterior (alimentar el objetivo de carga de cada semana a `generateSwimSession`
 * con `avoid_signatures`); esta capa fija la TRAYECTORIA, que es determinista.
 */

import type { Json } from "@/lib/database.types";
import { resolveWithRule, type ProgressionRules } from "./block-resolver";
import { defaultScalingRule } from "./default-scaling-rule";

export interface ProgressionWeek {
  /** Semana dentro del mesociclo (1..rule.weeks). */
  week: number;
  /** ¿Es la semana de descarga? */
  isDeload: boolean;
  /** Estructura de la sesión con la dimensión progresada para esta semana. */
  structure: Json | null;
  /** Valor efectivo aplicado (reps, segundos o metros, según rule.dimension). 0 si el nivel no está en la regla. */
  computedValue: number;
  /** Metros totales (solo si dimension = distance_m). */
  volumeMeters?: number;
  /** Segundos totales (solo si dimension = duration_s). */
  durationSeconds?: number;
  /** Etiqueta corta para la UI ("Semana 3" / "Semana 4 · descarga"). */
  label: string;
}

/**
 * Progresión semana a semana de una sesión base según una regla EXPLÍCITA.
 * Devuelve `rule.weeks` pasos (1..weeks); el paso `rule.deload_week` es descarga.
 * Determinista: mismo (structure, levelN, rule) → misma progresión.
 */
export function buildWorkoutProgression(
  structure: Json | null,
  levelN: number,
  rule: ProgressionRules,
): ProgressionWeek[] {
  const weeks: ProgressionWeek[] = [];
  for (let week = 1; week <= rule.weeks; week++) {
    const r = resolveWithRule(structure, levelN, week, rule);
    weeks.push({
      week,
      isDeload: r.is_deload,
      structure: r.structure,
      computedValue: r.computed_value,
      ...(r.volume_meters != null ? { volumeMeters: r.volume_meters } : {}),
      ...(r.duration_seconds != null ? { durationSeconds: r.duration_seconds } : {}),
      label: r.is_deload ? `Semana ${week} · descarga` : `Semana ${week}`,
    });
  }
  return weeks;
}

/**
 * Igual que `buildWorkoutProgression` pero construyendo la regla por defecto de
 * la ZONA (curva de escalado por tier + descarga en la 4ª semana). Los argumentos
 * de regla son EXACTAMENTE los de `defaultScalingRule(zoneCode, methodology?, phase?)`.
 */
export function buildWorkoutProgressionForZone(
  structure: Json | null,
  levelN: number,
  ...ruleArgs: Parameters<typeof defaultScalingRule>
): ProgressionWeek[] {
  return buildWorkoutProgression(structure, levelN, defaultScalingRule(...ruleArgs));
}
