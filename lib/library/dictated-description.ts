/**
 * Derivación PURA de la `description` legible de un entreno DICTADO por voz.
 *
 * Vive fuera del módulo `"use server"` (`swim-catalog-actions.ts`) porque ese
 * fichero solo puede exportar funciones async (server actions); este helper es
 * síncrono y unit-testable sin tocar red ni base de datos.
 */

import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { stringifyStructure } from "@/lib/workouts/stringify";
import type { DisciplineCode } from "@/lib/workouts/parser";

/**
 * Deriva la `description` legible de un entreno dictado en CASCADA, para que la
 * celda del catálogo SIEMPRE muestre el entreno real (no un marcador de fallback
 * que pierda el entreno cuando el coach dicta solo notación):
 *   1. `notes` (prosa del coach) si las hay;
 *   2. si no, la notación legible serializada del esqueleto `laps`
 *      (`stringifyStructure`) — clave cuando el coach dicta SOLO notación y la
 *      capa de prosa va vacía;
 *   3. último recurso: marcador "Entreno dictado por voz" (sin prosa ni laps
 *      serializables).
 */
export function deriveDictatedDescription(
  notes: string,
  structure: WorkoutStructure | null | undefined,
  disciplineCode: DisciplineCode,
): string {
  const trimmedNotes = (notes ?? "").trim();
  if (trimmedNotes.length > 0) return trimmedNotes;

  if (structure && isValidStructure(structure)) {
    try {
      const notation = stringifyStructure(structure, disciplineCode).trim();
      if (notation.length > 0) return notation;
    } catch {
      // serialización fallida → caemos al marcador
    }
  }

  return "Entreno dictado por voz";
}
