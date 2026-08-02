/**
 * Eje PELDAÑO-SEMANA (docs/specs/autoria-directa-entrenador/doctrina-escalera.md
 * §1): cada peldaño del catálogo (workouts.variation_index) puede tener hasta
 * 3 filas de rampa semanal en `workout_week_steps` (week_in_meso 1..3) que
 * llevan hasta el entreno FINAL — el propio `workouts.description` de ese
 * peldaño, sin cambios.
 *
 * Este módulo mapea, de forma PURA (sin Supabase/Next), entre:
 *   - la forma cruda que sirve la rejilla (`CatalogSheetRow.peldanos`, ver
 *     lib/library/queries.ts) → filas de la tabla 4-columnas del editor
 *     (# | Semana 1 | Semana 2 | Semana 3 | FINAL);
 *   - las filas editadas del panel → el payload de `setCatalogLadder`
 *     (app/(app)/library/catalog-cell-actions.ts).
 *
 * Colocado junto a su test (week-steps.test.ts) — convención del repo
 * (AGENTS.md: "lógica por dominio, pura, separada de use server").
 */

/** Un paso de semana tal y como lo sirve la rejilla (CatalogSheetRow.peldanos[].week_steps). */
export interface RawWeekStep {
  id: number;
  week_in_meso: number;
  description: string;
}

/** Un peldaño crudo tal y como lo sirve la rejilla (CatalogSheetRow.peldanos). */
export interface RawPeldano {
  id: number;
  idx: number;
  text: string;
  peldano_locked: boolean;
  week_steps: RawWeekStep[];
}

/** Fila editable de la tabla 4-columnas del panel. */
export interface PeldanoWeekRow {
  /** workouts.id — 0 para una fila añadida en el cliente y aún no guardada. */
  workoutId: number;
  peldano: number;
  peldano_locked: boolean;
  /** Columna FINAL — workouts.description. */
  final: string;
  /** Columna Semana 1. "" si no hay fila en workout_week_steps. */
  week1: string;
  /** Columna Semana 2. "" si no hay fila en workout_week_steps. */
  week2: string;
  /** Columna Semana 3. "" si no hay fila en workout_week_steps. */
  week3: string;
}

/**
 * Peldaños crudos (rejilla) → filas editables de la tabla 4-columnas.
 * Semanas sin fila en `week_steps` quedan como "" (vacío ≠ error: el coach
 * rellena solo donde quiera, no se fuerzan las 3).
 */
export function buildPeldanoWeekRows(raw: readonly RawPeldano[]): PeldanoWeekRow[] {
  return raw.map((p) => {
    const byWeek = new Map(p.week_steps.map((w) => [w.week_in_meso, w.description]));
    return {
      workoutId: p.id,
      peldano: p.idx,
      peldano_locked: p.peldano_locked,
      final: p.text,
      week1: byWeek.get(1) ?? "",
      week2: byWeek.get(2) ?? "",
      week3: byWeek.get(3) ?? "",
    };
  });
}

/** Un peldaño listo para el payload de setCatalogLadder (con su rampa semanal). */
export interface PeldanoSavePayload {
  peldano: number;
  text: string;
  weeks: Array<{ week_in_meso: 1 | 2 | 3; text: string }>;
}

/**
 * Filas editables → payload de `setCatalogLadder`. Mismo criterio de
 * inclusión que siempre tuvo el editor: solo entran los peldaños con FINAL no
 * vacío (un peldaño sin texto final no es un peldaño). Cada peldaño incluido
 * lleva SIEMPRE sus 3 semanas, vacías o no — el servidor (`writeWeekSteps` en
 * lib/library/catalog-cell-core.ts) hace upsert de las que traen texto y
 * BORRA las vacías, así una semana que el coach limpia y guarda no reaparece
 * fantasma al refrescar. Vacío ≠ error, pero SÍ es una instrucción de
 * borrado explícita cuando antes había algo.
 */
export function buildLadderSavePayload(rows: readonly PeldanoWeekRow[]): PeldanoSavePayload[] {
  return rows
    .map((r) => ({
      peldano: r.peldano,
      text: r.final.trim(),
      weeks: [
        { week_in_meso: 1 as const, text: r.week1.trim() },
        { week_in_meso: 2 as const, text: r.week2.trim() },
        { week_in_meso: 3 as const, text: r.week3.trim() },
      ],
    }))
    .filter((p) => p.text.length > 0);
}

/** Siguiente número de peldaño libre — azúcar para el botón "Añadir peldaño". */
export function nextPeldanoNumber(rows: readonly PeldanoWeekRow[]): number {
  return (rows.length ? Math.max(...rows.map((r) => r.peldano)) : 0) + 1;
}

/** Fila en blanco para un peldaño nuevo aún no guardado (workoutId=0). */
export function blankPeldanoWeekRow(peldano: number): PeldanoWeekRow {
  return {
    workoutId: 0,
    peldano,
    peldano_locked: false,
    final: "",
    week1: "",
    week2: "",
    week3: "",
  };
}
