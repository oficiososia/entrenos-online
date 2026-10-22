/**
 * catalogo-del-indice.ts — SU CATÁLOGO A SU NIVEL, para `adaptarPorLesion`,
 * sacado del índice del catálogo que ya leen «Aplicar», «Poner la semana» y
 * «Duplicar» (`CatalogBlockRow[]`, `cargarIndiceDelCatalogo`). Puro.
 *
 * La regla, sin invención: un entreno SUYO (del índice) de esa disciplina, esa
 * zona y el NIVEL del atleta en esa disciplina. Entre varios, el del mismo
 * peldaño que la sesión de partida (posición en su escalera); si no, el
 * primero de su escalera (el más suave) — para la larga, el de más duración.
 * Es una regla de elección a VALIDAR con él (no hay doctrina suya de qué
 * entreno sustituye a cuál). Sin entreno a su nivel → `null`: la función de
 * adaptación dice «sin propuesta» en vez de inventar.
 *
 * Lo usa `lib/grupos/aplicar-plan.ts`; lo usarán los caminos de la fase L3.
 */

import type { CatalogoParaSustituir } from "@/lib/athletes/lesiones/adaptar";
import { collectFamilyRungs } from "@/lib/periodization/assign-catalog-workouts";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";

export interface EntradaDelCatalogo {
  index: readonly CatalogBlockRow[];
  /** `athlete_levels.n` → id. */
  levelIdByN: ReadonlyMap<number, number>;
  /** id de disciplina → código. */
  discCodigoPorId: ReadonlyMap<number, string>;
  /** Su nivel N por código de disciplina; sin entrada = `nivelPorDefecto`. */
  niveles: Readonly<Partial<Record<string, number>>>;
  nivelPorDefecto: number;
  /** El peldaño (1-based) de la sesión de partida, para elegir el mismo puesto. */
  peldanoDePartida?: number | null;
  /** Nombres de familias (para el porqué), si se tienen. */
  nombresDeFamilias?: ReadonlyMap<string, string>;
}

function escalera(index: readonly CatalogBlockRow[], familyId: string, levelId: number): CatalogBlockRow[] {
  const sintetico = { familyId, levelId } as CatalogBlockRow;
  return [...collectFamilyRungs(index, sintetico)].sort(
    (a, b) => (a.variationIndex ?? 0) - (b.variationIndex ?? 0) || a.workoutId - b.workoutId,
  );
}

/** El catálogo para sustituir de UN atleta. PURO. */
export function catalogoDelIndice(e: EntradaDelCatalogo): CatalogoParaSustituir {
  const idPorCodigo = new Map([...e.discCodigoPorId].map(([id, c]) => [c, id] as const));
  const nivelDe = (disciplina: string) => e.levelIdByN.get(e.niveles[disciplina] ?? e.nivelPorDefecto) ?? null;
  return {
    elegir: ({ disciplina, zona, tipo }) => {
      const disc = idPorCodigo.get(disciplina);
      const nivel = nivelDe(disciplina);
      if (disc == null || nivel == null) return null;
      const candidatos = e.index
        .filter((r) => r.disciplineId === disc && r.levelId === nivel && r.zoneCode === zona)
        .sort(
          (a, b) =>
            (a.familyId ?? "").localeCompare(b.familyId ?? "") ||
            (a.variationIndex ?? 0) - (b.variationIndex ?? 0) ||
            a.workoutId - b.workoutId,
        );
      if (candidatos.length === 0) return null;
      if (tipo === "larga") {
        const largo = [...candidatos].sort((a, b) => (b.targetDurationS ?? 0) - (a.targetDurationS ?? 0) || a.workoutId - b.workoutId)[0]!;
        return { workoutId: largo.workoutId, titulo: null };
      }
      const p = e.peldanoDePartida ?? null;
      const mismo = p != null ? candidatos.find((r) => r.variationIndex === p) : undefined;
      return { workoutId: (mismo ?? candidatos[0]!).workoutId, titulo: null };
    },
    peldanoDeVuelta: (familyId, n) => {
      const fila = e.index.find((r) => r.familyId === familyId);
      if (!fila) return null;
      const disc = e.discCodigoPorId.get(fila.disciplineId);
      const nivel = disc ? nivelDe(disc) : null;
      const es = nivel != null ? escalera(e.index, familyId, nivel) : [];
      // Sin la escalera a su nivel, la del nivel en el que esté.
      const usada = es.length > 0 ? es : escalera(e.index, familyId, fila.levelId);
      if (usada.length === 0) return null;
      const k = Math.min(Math.max(n, 1), usada.length);
      return { workoutId: usada[k - 1]!.workoutId, titulo: null, total: usada.length };
    },
    disciplinaDeFamilia: (familyId) => {
      const fila = e.index.find((r) => r.familyId === familyId);
      return fila ? (e.discCodigoPorId.get(fila.disciplineId) ?? null) : null;
    },
    nombreDeFamilia: (familyId) => e.nombresDeFamilias?.get(familyId) ?? null,
  };
}
