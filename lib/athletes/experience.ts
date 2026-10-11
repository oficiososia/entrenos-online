/**
 * Experiencia del atleta: AÑOS POR DISCIPLINA (`athlete_discipline_levels.years_experience`).
 *
 * Decisión del dueño (11-oct): los años se piden «solo por disciplina». El
 * campo global `athletes.years_training` sale de la interfaz — la columna se
 * queda en la base hasta el lote de limpieza de BD, pero ya nadie la escribe
 * ni la lee —, porque no distingue al triatleta con 12 años de natación y 2
 * de carrera, y pedir los años dos veces era pedir el mismo dato con dos
 * respuestas posibles.
 *
 * El formulario de la ficha manda un campo por disciplina con nombre
 * `years_experience_<discipline_id>`; vacío = «sin declarar» (null), nunca 0.
 * Puro: sin Supabase, para poder probarlo sin red.
 */

export const YEARS_EXPERIENCE_FIELD_PREFIX = "years_experience_";

export const YEARS_EXPERIENCE_MAX = 80;

export interface YearsExperienceValue {
  disciplineId: number;
  /** `null` = sin declarar. */
  years: number | null;
}

export type ParseYearsExperienceResult =
  | { ok: true; values: YearsExperienceValue[] }
  | { ok: false; error: string };

/** Nombre del campo del formulario para una disciplina. */
export function yearsExperienceFieldName(disciplineId: number): string {
  return `${YEARS_EXPERIENCE_FIELD_PREFIX}${disciplineId}`;
}

/**
 * Lee del formulario los años por disciplina. Solo devuelve las disciplinas
 * que el formulario ENVIÓ: las que no tienen nivel declarado no pintan input
 * (sus años cuelgan de esa fila) y por tanto no se tocan.
 */
export function parseYearsExperienceFields(
  entries: Iterable<[string, FormDataEntryValue]>,
): ParseYearsExperienceResult {
  const values: YearsExperienceValue[] = [];
  for (const [name, raw] of entries) {
    if (!name.startsWith(YEARS_EXPERIENCE_FIELD_PREFIX)) continue;
    const disciplineId = Number(name.slice(YEARS_EXPERIENCE_FIELD_PREFIX.length));
    if (!Number.isInteger(disciplineId) || disciplineId <= 0) continue;

    const text = typeof raw === "string" ? raw.trim() : "";
    if (text === "") {
      values.push({ disciplineId, years: null });
      continue;
    }
    const years = Number(text.replace(",", "."));
    if (!Number.isInteger(years) || years < 0 || years > YEARS_EXPERIENCE_MAX) {
      return {
        ok: false,
        error: `Los años de experiencia son un número entero entre 0 y ${YEARS_EXPERIENCE_MAX}.`,
      };
    }
    values.push({ disciplineId, years });
  }
  return { ok: true, values };
}
