/**
 * Catalog MAP — la hoja del catálogo COLAPSADA por nivel.
 *
 * La hoja vieja gastaba 10 columnas (N1..N10) en enseñar una *derivación*: una
 * escalera no son 10 piezas, es una pieza canónica más una regla de escalado, y
 * las 10 columnas repetían la misma línea cambiando un número. Aquí el eje de
 * nivel se colapsa a UNA celda por coordenada (zona × objetivo) y los 10
 * niveles se resumen en tres cosas que sí se leen de un vistazo:
 *
 *   · el NOMBRE de la pieza (invisible en la hoja vieja),
 *   · el RANGO N-bajo → N-alto (una línea en vez de diez números),
 *   · qué peldaños de la escalera EXISTEN (los huecos, que es para lo que
 *     existe la hoja: ver dónde falta catálogo).
 *
 * El detalle nivel a nivel vive en su propia pantalla (`/library/celda/...`),
 * no en la rejilla.
 *
 * Módulo PURO: sin React, sin BD, sin formateo (el formato de volumen depende
 * de la disciplina y vive en la vista). Aquí solo se agrega y se cuenta.
 */

import type { ZoneCode } from "@/components/domain/zone-badge";
import type { CatalogSheetRow } from "@/lib/library/queries";
import { summarizeLadder } from "@/lib/library/ladder-summary";
import { unidadDelBloque } from "@/lib/library/catalog-volume";
import { asWorkoutSource, isCoachOwn } from "@/lib/library/version-lineage";
import {
  SCAFFOLD_LEVELS,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_ZONE_CODES,
  type ScaffoldObjective,
} from "@/lib/library/catalog-scaffold";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export interface CatalogMapCell {
  zone: ZoneCode;
  objective: ScaffoldObjective;
  /** Clave estable `${zone}__${objCode}`. */
  key: string;

  /**
   * Nombre de la pieza. Se toma del nivel CANÓNICO (N10) si lo tiene; si no,
   * del nivel más alto que tenga nombre. La doctrina ata los 10 niveles al
   * canónico, así que su nombre es el nombre de la agrupación entera.
   */
  name: string | null;

  /** N1..N10 → ¿hay bloque? Índice 0 = N1, índice 9 = N10. */
  filled: boolean[];
  /** Cuántos de los 10 niveles tienen bloque. */
  filledCount: number;

  /**
   * Extremo izquierdo del arco de volumen: el nivel más bajo **de los que
   * comparten la unidad dominante de la celda** (ver `buildCatalogMap`). Con
   * una escalera que no cambia de unidad —lo normal— es el nivel más bajo a
   * secas; con una que sí, es el más bajo que se mide en la misma vara que el
   * resto, para que el arco no cruce metros con minutos.
   */
  low: CatalogSheetRow | null;
  /** Extremo derecho del arco, con el mismo criterio que `low`. */
  high: CatalogSheetRow | null;

  /** Suma de peldaños (variantes con texto) de todos los niveles. */
  peldanos: number;
  /**
   * Niveles cuya escalera interna NO progresa (un solo peldaño, o todos los
   * textos idénticos). Es la "escalera de mentira" que el coach quiere cazar.
   */
  flatLevels: number;
  /** Alternativas colgadas (variation_index NULL) en toda la agrupación. */
  colgadas: number;

  /**
   * Dureza medida del nivel canónico (o del más alto que la tenga): último
   * peldaño − primero. null cuando no hay dos peldaños medibles.
   */
  hardnessSpan: number | null;

  /**
   * PROCEDENCIA agregada de la celda: cuántos de sus peldaños NO los escribió
   * el entrenador, y cuántos no se sabe de dónde salieron.
   *
   * Existe para que la pregunta «¿qué de este catálogo es mío?» se conteste
   * MIRANDO el mapa, sin abrir 40 celdas. Sin esto, `workouts.source` es una
   * columna que nadie ve — y una columna que nadie ve vuelve a llenarse de
   * mentiras en cuanto alguien tenga prisa.
   */
  provenance: CellProvenance;
}

export interface CellProvenance {
  /** Peldaños con texto de la celda (denominador de los dos siguientes). */
  total: number;
  /**
   * Peldaños que el entrenador NO escribió: máquina, aprobados por él, **y los
   * de procedencia desconocida** — todo lo que `isCoachOwn` niega. Es decir,
   * los «propuestos» del vocabulario que él aprobó, ya sumados.
   */
  notCoach: number;
  /**
   * Peldaños cuya procedencia no se pudo determinar (`unknown`/NULL).
   *
   * **ES UN SUBCONJUNTO de `notCoach`, no un sumando.** Se guarda aparte porque
   * no es lo mismo saber que lo hizo la máquina que no saberlo, pero
   * `notCoach + unknown` cuenta dos veces lo que no consta: `catalog-map.tsx`
   * lo sumaba así y pintaba «22 propuestos por la IA» sobre 11 peldaños en
   * natación·Z4. Para «cuántos son propuestos» usa `propuestosDe`
   * (lib/library/filtro-de-origen.ts), que es la lectura única.
   */
  unknown: number;
}

export interface CatalogMapCoverage {
  /** Coordenadas (zona × objetivo) con al menos un nivel lleno. */
  coordsFilled: number;
  /** Coordenadas totales del scaffold: 8 × 5 = 40. */
  coordsTotal: number;
  /** Peldaños de nivel llenos: el 162/400 de antes. */
  levelsFilled: number;
  /** Peldaños de nivel totales: 40 × 10 = 400. */
  levelsTotal: number;
}

/* -------------------------------------------------------------------------- */
/* Claves                                                                      */
/* -------------------------------------------------------------------------- */

export function catalogMapKey(zone: string, objCode: string): string {
  return `${zone}__${objCode}`;
}

/* -------------------------------------------------------------------------- */
/* Agregación                                                                  */
/* -------------------------------------------------------------------------- */

const LEVEL_COUNT = SCAFFOLD_LEVELS.length;

/** Índice 0-based de un nivel N1..N10 dentro de `filled`. -1 si está fuera. */
function levelIndex(n: number): number {
  const i = SCAFFOLD_LEVELS.indexOf(n);
  return i;
}

/**
 * Agrupa las filas de la hoja (una por zona × objetivo × nivel) en las 40
 * celdas del mapa. Devuelve SIEMPRE las 40, llenas o vacías: el scaffold fijo
 * es lo que hace visibles los huecos, igual que en la hoja vieja.
 */
export function buildCatalogMap(rows: readonly CatalogSheetRow[]): CatalogMapCell[] {
  const byCoord = new Map<string, CatalogSheetRow[]>();
  for (const row of rows) {
    const key = catalogMapKey(row.zone_code, row.obj_code);
    const list = byCoord.get(key);
    if (list) list.push(row);
    else byCoord.set(key, [row]);
  }

  const cells: CatalogMapCell[] = [];

  for (const zone of SCAFFOLD_ZONE_CODES) {
    for (const objective of SCAFFOLD_OBJECTIVES) {
      const key = catalogMapKey(zone, objective.code);
      // Orden ascendente por nivel: el resto del cálculo lo da por hecho.
      const levelRows = (byCoord.get(key) ?? [])
        .slice()
        .sort((a, b) => a.level_n - b.level_n);

      const filled = new Array<boolean>(LEVEL_COUNT).fill(false);
      let peldanos = 0;
      let flatLevels = 0;
      let colgadas = 0;
      const provenance: CellProvenance = { total: 0, notCoach: 0, unknown: 0 };

      for (const row of levelRows) {
        const i = levelIndex(row.level_n);
        if (i >= 0) filled[i] = true;

        const summary = summarizeLadder(row.peldanos ?? []);
        peldanos += summary.count;
        if (summary.isDegenerate) flatLevels += 1;
        colgadas += row.colgadas?.length ?? 0;

        for (const p of row.peldanos ?? []) {
          provenance.total += 1;
          const s = asWorkoutSource(p.source);
          if (s === "unknown") provenance.unknown += 1;
          if (!isCoachOwn(p.source)) provenance.notCoach += 1;
        }
      }

      const present = levelRows.filter((r) => levelIndex(r.level_n) >= 0);

      /* ── LOS EXTREMOS DEL ARCO, DENTRO DE UNA SOLA UNIDAD (2026-08-29) ─────
         `low`/`high` alimentan el arco de volumen del mapa (`cellVolumeRange`),
         y una escalera puede CAMBIAR de unidad entre niveles: carrera·Z3·
         activar va de `23x300Z3 r=10"Z1` (metros) en N1 a `20x(1'Z3+3'Z1)`
         (tiempo) en N10. Tomando el nivel más bajo y el más alto a secas, el
         arco salía «7.000 m → 80'»: una flecha entre dos ejes distintos.

         Así que los extremos se toman entre los niveles que comparten la unidad
         DOMINANTE de la celda — el arco mide entonces la escalera en su propia
         vara, y el nivel que va en otra unidad se lee en la pantalla de la
         celda, que es donde vive el detalle.

         Si NINGÚN nivel tiene unidad medible se cae a los extremos de siempre:
         la etiqueta callará por su cuenta (`cellVolumeLabel` devuelve vacío),
         pero `low`/`high` siguen siendo «el nivel más bajo y el más alto», que
         es lo que su nombre promete a cualquier otro consumidor. */
      const conUnidad = present.filter((r) => unidadDelBloque(r) != null);
      let arco = present;
      if (conUnidad.length > 0) {
        const enMetros = conUnidad.filter(
          (r) => unidadDelBloque(r) === "meters",
        );
        const dominante =
          enMetros.length >= conUnidad.length - enMetros.length
            ? "meters"
            : "seconds";
        arco = conUnidad.filter((r) => unidadDelBloque(r) === dominante);
      }

      const low = arco[0] ?? null;
      const high = arco[arco.length - 1] ?? null;

      // Nombre y dureza: del canónico hacia abajo (N10 → N1).
      let name: string | null = null;
      let hardnessSpan: number | null = null;
      for (let i = present.length - 1; i >= 0; i--) {
        const row = present[i]!;
        if (name == null && row.name != null && row.name.trim().length > 0) {
          name = row.name.trim();
        }
        if (hardnessSpan == null && row.hardness_span != null) {
          hardnessSpan = row.hardness_span;
        }
        if (name != null && hardnessSpan != null) break;
      }

      cells.push({
        zone,
        objective,
        key,
        name,
        filled,
        filledCount: filled.filter(Boolean).length,
        low,
        high,
        peldanos,
        flatLevels,
        colgadas,
        hardnessSpan,
        provenance,
      });
    }
  }

  return cells;
}

/* -------------------------------------------------------------------------- */
/* Cobertura                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Los dos contadores que el coach necesita a la vez: cuántas COORDENADAS tienen
 * algo (la lectura nueva: 23/40) y cuántos PELDAÑOS de nivel están llenos (el
 * 162/400 de siempre, que sigue siendo la deuda real del catálogo).
 */
export function catalogMapCoverage(
  cells: readonly CatalogMapCell[],
): CatalogMapCoverage {
  let coordsFilled = 0;
  let levelsFilled = 0;
  for (const cell of cells) {
    if (cell.filledCount > 0) coordsFilled += 1;
    levelsFilled += cell.filledCount;
  }
  return {
    coordsFilled,
    coordsTotal: cells.length,
    levelsFilled,
    levelsTotal: cells.length * LEVEL_COUNT,
  };
}

/* -------------------------------------------------------------------------- */
/* Huecos de la escalera                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Los tramos de niveles que faltan, en lenguaje del coach: `[[1,3],[7,7]]` →
 * "faltan N1–N3 y N7". Vacío cuando la escalera está completa (o la celda no
 * tiene nada, donde el hueco es la celda entera y se dice de otra forma).
 */
export function missingLevelRanges(
  cell: Pick<CatalogMapCell, "filled">,
): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let start: number | null = null;

  for (let i = 0; i < cell.filled.length; i++) {
    const isHole = !cell.filled[i];
    if (isHole && start == null) start = i;
    if (!isHole && start != null) {
      ranges.push([SCAFFOLD_LEVELS[start]!, SCAFFOLD_LEVELS[i - 1]!]);
      start = null;
    }
  }
  if (start != null) {
    ranges.push([
      SCAFFOLD_LEVELS[start]!,
      SCAFFOLD_LEVELS[cell.filled.length - 1]!,
    ]);
  }
  return ranges;
}

/** `[[1,3],[7,7]]` → "N1–N3 · N7". "" si no falta nada. */
export function formatMissingLevels(ranges: Array<[number, number]>): string {
  return ranges
    .map(([a, b]) => (a === b ? `N${a}` : `N${a}–N${b}`))
    .join(" · ");
}
