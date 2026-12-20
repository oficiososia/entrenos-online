/**
 * Catalog scaffold — single source of truth for the "Hoja del catálogo" grid.
 *
 * The catalog sheet is a fixed Excel-like scaffold: EVERY (zone × objective ×
 * level) coordinate is a cell, rendered whether or not a block exists yet. This
 * lets the coach fill the catalog cell-by-cell.
 *
 * The axes here MUST match the canonical reference data seeded in the DB:
 *   - zones:      Z1..Z8 (per discipline, same codes across the 3 disciplines)
 *   - objectives: the 5 codes below (shared across disciplines)
 *   - levels:     N1..N10 (athlete_levels.n)
 *
 * A cell is uniquely identified by (discipline, zone, objective, level) — which
 * is exactly the UNIQUE constraint on workout_blocks
 * (discipline_id, zone_id, objective_id, level_id). One cell ⇒ at most one block.
 */

import type { ZoneCode } from "@/components/domain/zone-badge";

/* -------------------------------------------------------------------------- */
/* Zones                                                                       */
/* -------------------------------------------------------------------------- */

export const SCAFFOLD_ZONE_CODES: readonly ZoneCode[] = [
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
] as const;

/* -------------------------------------------------------------------------- */
/* Objectives                                                                  */
/* -------------------------------------------------------------------------- */

export type ObjectiveParent = "desarrollo" | "mantenimiento";

export interface ScaffoldObjective {
  /** Stable code — matches objectives.code in the DB. */
  code: string;
  /** Parent bucket — matches objectives.parent_code. */
  parent: ObjectiveParent;
  /** Display name — matches objectives.name (coach Excel vocabulary). */
  name: string;
  /** Short label for dense column headers. */
  short: string;
}

/**
 * The 5 canonical objectives, in display order: the four "Desarrollo" sub-codes
 * first (grouped under one Desarrollo band), then "Mantenimiento".
 */
export const SCAFFOLD_OBJECTIVES: readonly ScaffoldObjective[] = [
  {
    code: "desarrollo_activar",
    parent: "desarrollo",
    name: "Activar y recuperar",
    short: "Activar",
  },
  {
    code: "desarrollo_habilidad",
    parent: "desarrollo",
    name: "Habilidad de mantener",
    short: "Habilidad",
  },
  {
    code: "desarrollo_progresion",
    parent: "desarrollo",
    name: "Progresión a máximo volumen de zona",
    short: "Progresión",
  },
  {
    code: "desarrollo_generico",
    parent: "desarrollo",
    name: "Desarrollo",
    short: "Desarrollo",
  },
  {
    code: "mantenimiento",
    parent: "mantenimiento",
    name: "Mantenimiento",
    short: "Mant.",
  },
] as const;

/* -------------------------------------------------------------------------- */
/* Levels                                                                      */
/* -------------------------------------------------------------------------- */

export const SCAFFOLD_LEVELS: readonly number[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
] as const;

/**
 * El nivel de referencia (N10): donde él escribe y desde donde se baja a los
 * demás. UNA definición para la biblioteca (20-dic: había cuatro). La copia de
 * `lib/periodization/selector-del-hueco.ts` es de periodización y se une en la
 * limpieza.
 */
export const NIVEL_DE_REFERENCIA = 10;

/* -------------------------------------------------------------------------- */
/* Columns (zone × objective)                                                  */
/* -------------------------------------------------------------------------- */

export interface ScaffoldColumn {
  zone: ZoneCode;
  zoneIndex: number;
  objective: ScaffoldObjective;
  /** Stable key for React / cell lookup: `${zone}__${obj.code}`. */
  key: string;
}

/**
 * Full ordered list of columns: every zone × every objective.
 * 8 zones × 5 objectives = 40 columns.
 */
export function buildScaffoldColumns(): ScaffoldColumn[] {
  const columns: ScaffoldColumn[] = [];
  SCAFFOLD_ZONE_CODES.forEach((zone, zoneIndex) => {
    for (const objective of SCAFFOLD_OBJECTIVES) {
      columns.push({
        zone,
        zoneIndex,
        objective,
        key: `${zone}__${objective.code}`,
      });
    }
  });
  return columns;
}

/** Cell lookup key shared by query rows and the grid. */
export function cellKey(
  zone: string,
  objCode: string,
  level: number,
): string {
  return `${zone}__${objCode}__${level}`;
}

export const OBJECTIVES_PER_ZONE = SCAFFOLD_OBJECTIVES.length;

/* -------------------------------------------------------------------------- */
/* Coordinate validation (pure)                                                */
/* -------------------------------------------------------------------------- */

/** Coordenada mínima de una pieza de catálogo (sin disciplina, que es fija). */
export interface ScaffoldCoord {
  zone_code: string | null;
  objective_code: string | null;
  level_n: number | null;
}

/**
 * Valida que una coordenada parcial (la que arma un selector) sea completa y
 * apunte a ejes existentes del scaffold. PURA — la usan tanto el selector de la
 * tarjeta de dictado como sus tests. Devuelve la primera coordenada que falta o
 * es inválida (en español), o null si todo encaja.
 */
export function validateScaffoldCoord(coord: ScaffoldCoord): string | null {
  if (!coord.zone_code) return "Selecciona una zona.";
  if (!SCAFFOLD_ZONE_CODES.includes(coord.zone_code as ZoneCode)) {
    return `Zona ${coord.zone_code} no válida.`;
  }
  if (!coord.objective_code) return "Selecciona un objetivo.";
  if (!SCAFFOLD_OBJECTIVES.some((o) => o.code === coord.objective_code)) {
    return "Objetivo no válido.";
  }
  if (coord.level_n == null) return "Selecciona un nivel.";
  if (!SCAFFOLD_LEVELS.includes(coord.level_n)) {
    return "Nivel fuera de rango.";
  }
  return null;
}

/** ¿La coordenada parcial está completa y es válida? Conveniencia booleana. */
export function isScaffoldCoordComplete(coord: ScaffoldCoord): boolean {
  return validateScaffoldCoord(coord) === null;
}
