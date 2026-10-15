/**
 * LA CELDA QUE SE DERIVA — los datos de una coordenada disciplina × zona ×
 * objetivo (su «bloque») tal como los necesitan el oráculo, la derivación de un
 * nivel y la generación para los diez niveles. Puro, sin BD.
 *
 * Quién lo llama: `oraculo.ts` (P1), `lib/library/derivar-nivel.ts` (P5),
 * `lib/library/generar-diez-niveles.ts` (P8) y `leer-nivel-para-selector.ts`
 * (P9), que la rellena desde la base con `celda-queries.ts`. Diseño:
 * `docs/specs/rejilla-derivada/propuesta.md`.
 *
 * Vocabulario del código (§0): *celda* = disciplina × zona × objetivo;
 * *nivel* = una fila de `workout_blocks`; *peldaño* = una fila de `workouts`,
 * con `variation_index` = su orden en el nivel.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";
import { isCoachOwn } from "@/lib/library/version-lineage";

export interface PeldanoDeCelda {
  workout_id: number;
  nivel: number;
  variation_index: number;
  texto: string;
  source: string | null;
}

export interface NivelDeCelda {
  nivel: number;
  block_id: number | null;
  /** `workout_blocks.zone_volume_meters`. */
  zona_m: number | null;
  /** `workout_blocks.zone_volume_seconds`. */
  zona_s: number | null;
}

export interface CeldaDerivable {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  niveles: NivelDeCelda[];
  /** Todos los peldaños con `variation_index`, suyos y de máquina. */
  peldanos: PeldanoDeCelda[];
}

/** ¿Lo escribió él? (`coach_authored` · `coach_dictated` · `coach_imported`). */
export function esSuyo(p: Pick<PeldanoDeCelda, "source">): boolean {
  return isCoachOwn(p.source);
}

/** Sus peldaños de un nivel, en SU orden. */
export function peldanosDelNivel(celda: CeldaDerivable, nivel: number): PeldanoDeCelda[] {
  return celda.peldanos
    .filter((p) => p.nivel === nivel)
    .sort((a, b) => a.variation_index - b.variation_index);
}

/** El peldaño (nivel, variation_index), si existe. */
export function peldanoEn(celda: CeldaDerivable, nivel: number, vi: number): PeldanoDeCelda | null {
  return celda.peldanos.find((p) => p.nivel === nivel && p.variation_index === vi) ?? null;
}

/**
 * EL ESCALÓN entre dos niveles: volumen de zona del destino / el del origen
 * (`zone_volume_*`, propuesta §2.2). Se usa la unidad que tengan LOS DOS
 * niveles (metros si ambos la tienen; si no, segundos). `null` si no hay dato.
 */
export function escalon(celda: CeldaDerivable, desde: number, hacia: number): number | null {
  const a = celda.niveles.find((n) => n.nivel === desde);
  const b = celda.niveles.find((n) => n.nivel === hacia);
  if (!a || !b) return null;
  if (a.zona_m && b.zona_m) return b.zona_m / a.zona_m;
  if (a.zona_s && b.zona_s) return b.zona_s / a.zona_s;
  return null;
}
