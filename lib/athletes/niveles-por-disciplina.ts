/**
 * niveles-por-disciplina.ts — cómo se LEE y se ESCRIBE en pantalla el NIVEL de
 * un atleta: el N1-N10 de `athlete_discipline_levels`, por disciplina.
 *
 * Es la ÚNICA fuente del nivel: la que lee el motor (`resolveDisciplineLevels`,
 * `resolveLevelN`) y la que edita la ficha. Hasta el 12-oct convivía con
 * `athletes.current_fitness_level` («Nivel de forma actual», weak/strong), que
 * la Foto rotulaba «Nivel» —el mismo nombre que el N1-N10 con otro
 * significado— y cuyo texto de ayuda prometía un efecto («cuánta base extra
 * se añade entre carreras») que ningún cálculo tenía. Se retiró (migración
 * 20261012200100); quien quiera pintar o contar el nivel lo hace desde aquí.
 *
 * LO LLAMAN: la Foto del plan (fetch-foto-core.ts → periodization-foto.tsx) y el
 * copiloto de alta conversacional (conversational-actions.ts).
 *
 * Pura, sin BD: el caller embebe `NIVELES_EMBED` en su `select` de `athletes`.
 */

/** Embed de PostgREST para traer los niveles junto a la fila de `athletes`. */
export const NIVELES_EMBED = "athlete_discipline_levels ( disciplines ( code ), athlete_levels ( n ) )";

/** Forma cruda del embed (PostgREST puede devolver la relación como objeto o array). */
export interface FilaNivelEmbebida {
  disciplines: { code: string } | Array<{ code: string }> | null;
  athlete_levels: { n: number } | Array<{ n: number }> | null;
}

export interface NivelDeDisciplina {
  /** Código del catálogo: natacion | ciclismo | carrera. */
  disciplina: string;
  /** N1-N10. */
  n: number;
}

const ORDEN = ["natacion", "ciclismo", "carrera"];

const ETIQUETA: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

function uno<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

/** Del embed crudo a la lista ordenada (nado, bici, carrera); descarta filas incompletas. */
export function nivelesPorDisciplina(
  filas: ReadonlyArray<FilaNivelEmbebida> | null | undefined,
): NivelDeDisciplina[] {
  const out: NivelDeDisciplina[] = [];
  for (const f of filas ?? []) {
    const disciplina = uno(f.disciplines)?.code;
    const n = uno(f.athlete_levels)?.n;
    if (disciplina && typeof n === "number" && Number.isFinite(n)) out.push({ disciplina, n });
  }
  const pos = (d: string) => {
    const i = ORDEN.indexOf(d);
    return i === -1 ? ORDEN.length : i;
  };
  return out.sort((a, b) => pos(a.disciplina) - pos(b.disciplina));
}

/** «Natación N5 · Ciclismo N7». `null` si no hay ninguno declarado. */
export function describirNiveles(niveles: ReadonlyArray<NivelDeDisciplina>): string | null {
  if (niveles.length === 0) return null;
  return niveles.map((l) => `${ETIQUETA[l.disciplina] ?? l.disciplina} N${l.n}`).join(" · ");
}
