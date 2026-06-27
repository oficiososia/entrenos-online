/**
 * reparse-laps — re-parseo a mano de la NOTACIÓN de los laps de un entreno.
 *
 * Cuando un coach edita a mano la notación de los laps (p.ej. en la tarjeta de
 * split de voz, `WorkoutSplitCard`), hay que volver a convertir ese texto en una
 * `WorkoutStructure` con `parseWorkoutDescription`. Este módulo encapsula esa
 * conversión PURA (sin React) para poder testearla y reutilizarla.
 *
 * GOTCHA — metadatos de natación (stroke/mode/equipment): la notación numérica
 * del coach NO captura estilo/modo/material (eso vive en prosa o lo inyecta el
 * LLM al estructurar). Al re-parsear texto crudo, esos campos se PIERDEN porque
 * el parser no los reconoce. Para no romper la promesa de "preservar lo que el
 * coach no cambió", cuando el texto editado es IDÉNTICO a la notación original
 * (stringify de los laps de partida) devolvemos los laps ORIGINALES tal cual —
 * con su stroke/mode/equipment intactos. Solo cuando el coach cambia de verdad
 * la notación re-parseamos desde cero (y ahí sí se pierden los metadatos que el
 * parser no sabe leer; es una limitación documentada del modelo dual).
 */

import {
  parseWorkoutDescription,
  normalizeNotation,
  type DisciplineCode,
} from "@/lib/workouts/parser";
import { stringifyStructure } from "@/lib/workouts/stringify";
import type { WorkoutStructure } from "@/lib/workouts/structure";

export type LapsStatus = "parsed" | "partial" | "unparsed";

export interface ReparseLapsResult {
  /** Estructura resultante (null si la notación no produce nada utilizable). */
  laps: WorkoutStructure | null;
  /** Estado del parseo, alineado con `parser.ParseResult.status`. */
  status: LapsStatus;
  /** Avisos no bloqueantes del parser (notación parcial, etc.). */
  warnings: string[];
  /** Trozo de texto que el parser no supo descomponer (si lo hay). */
  unparsedRemainder?: string;
  /**
   * `true` si el texto coincide con la notación original y se devolvieron los
   * laps originales SIN re-parsear (metadatos de natación preservados).
   */
  preservedOriginal: boolean;
}

/**
 * Renderiza una estructura como notación legible del coach. Devuelve "" si no
 * hay estructura o si el stringify falla (no debería, pero es defensivo).
 */
export function lapsToNotation(
  laps: WorkoutStructure | null,
  disciplineCode: DisciplineCode,
): string {
  if (!laps || laps.steps.length === 0) return "";
  try {
    return stringifyStructure(laps, disciplineCode).trim();
  } catch {
    return "";
  }
}

/** Normaliza para comparar dos notaciones ignorando espacios/tipografía. */
function canon(text: string): string {
  return normalizeNotation(text).replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Re-parsea la notación editada a mano. Si el texto coincide con la notación
 * original (`originalLaps`), devuelve los laps originales intactos para
 * PRESERVAR los metadatos de natación (stroke/mode/equipment) que el parser no
 * captura. Si el coach cambió la notación, re-parsea desde cero.
 *
 * PURA: sin estado, sin red. Testeable.
 */
export function reparseLaps(
  text: string,
  disciplineCode: DisciplineCode,
  originalLaps: WorkoutStructure | null,
): ReparseLapsResult {
  const trimmed = (text ?? "").trim();
  if (!trimmed) {
    return {
      laps: null,
      status: "unparsed",
      warnings: [],
      preservedOriginal: false,
    };
  }

  // ¿El texto sigue siendo la notación original? Entonces preservamos los laps
  // originales (con sus metadatos de natación) en vez de re-parsear y perderlos.
  if (originalLaps) {
    const originalNotation = lapsToNotation(originalLaps, disciplineCode);
    if (originalNotation && canon(trimmed) === canon(originalNotation)) {
      return {
        laps: originalLaps,
        // Estado honesto: los laps originales podían venir "partial"; si el
        // stringify reproduce la notación, asumimos al menos el mismo estado
        // que produce el parser sobre esa misma notación.
        status: parseWorkoutDescription(normalizeNotation(trimmed), disciplineCode)
          .status,
        warnings: [],
        preservedOriginal: true,
      };
    }
  }

  const r = parseWorkoutDescription(normalizeNotation(trimmed), disciplineCode);
  return {
    laps: r.structure,
    status: r.status,
    warnings: r.warnings,
    unparsedRemainder: r.unparsedRemainder,
    preservedOriginal: false,
  };
}
