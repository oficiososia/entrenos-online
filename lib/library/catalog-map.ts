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
import { asWorkoutSource, esDelEntrenador } from "@/lib/library/version-lineage";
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

  /**
   * N1..N10 → ¿hay ENTRENO? Índice 0 = N1, índice 9 = N10.
   *
   * **Lleno = la fila existe Y lleva al menos un peldaño con texto**, no solo
   * que la fila exista. Ver la nota de `buildCatalogMap` sobre los cascarones.
   */
  filled: boolean[];
  /** Cuántos de los 10 niveles tienen al menos un peldaño. */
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
   * LA MUESTRA: la matriz del nivel canónico escrita en SU notación, del
   * primer peldaño al último. `null` cuando la coordenada no tiene nada.
   *
   * Por qué existe: el mapa pintaba cuatro líneas y las cuatro eran cifras
   * DERIVADAS (nombre, rango, puntos, avisos) mientras los 3.416 peldaños con
   * su notación escrita no llegaban a la pantalla ni uno. Medido el 2026-09-21
   * sobre los 3.416 (SELECT, contrastado con `count(*)`): la notación tiene
   * mediana de 23 caracteres y **máximo 76 en todo el catálogo** — el 83,3 %
   * no pasa de 40. Nunca hizo falta sitio: hacía falta mirarla.
   */
  muestra: CellMuestra | null;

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

/**
 * El arco de la matriz de UN nivel, en la notación del entrenador.
 *
 * Es el mismo criterio que `ladderArcLine` aplica en la hoja compacta —
 * primero → último, y el texto una sola vez cuando no hay progresión que
 * enseñar—, pero sobre los textos CRUDOS: aquí no se recorta el prefijo común
 * porque la casilla del mapa no tiene un segundo renglón donde ponerlo, y un
 * arco de colas sin su prefijo (`100… → 200…` habiéndose comido el `3x(`) no
 * es su notación: es un trozo.
 */
export interface CellMuestra {
  /** `14x50/30" Z6 → 7x200/90"Z6`, o el texto solo si la escalera no progresa. */
  texto: string;
  /** Nivel del que sale: el más alto CON CONTENIDO (el canónico de la celda). */
  nivel: number;
  /** Peldaños con texto de ese nivel. */
  peldanos: number;
  /** No progresa: un solo peldaño, o todos con el mismo texto. */
  plana: boolean;
}

export interface CellProvenance {
  /** Peldaños con texto de la celda (denominador de los dos siguientes). */
  total: number;
  /**
   * Peldaños que el entrenador NO escribió: máquina, aprobados por él, **y los
   * de procedencia desconocida** — todo lo que `esDelEntrenador` niega. Es decir,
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
   * natación·Z4. Para «cuántos son propuestos» usa `notCoach` a secas — nunca
   * `notCoach + unknown`.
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

/**
 * La muestra de un nivel: su matriz del primero al último peldaño.
 *
 * `null` cuando el nivel no existe o es un CASCARÓN (fila sin un solo peldaño
 * con texto) — misma regla que el resto del módulo: un cascarón no presta nada
 * a la celda, ni nombre, ni extremo del arco, ni muestra.
 */
export function muestraDelNivel(row: CatalogSheetRow | null): CellMuestra | null {
  if (!row) return null;
  const textos = (row.peldanos ?? [])
    .map((p) => (p.text ?? "").trim())
    .filter((t) => t.length > 0);
  if (textos.length === 0) return null;

  const primero = textos[0]!;
  const ultimo = textos[textos.length - 1]!;
  // `isDegenerate` es la MISMA lectura que usa el aviso «sin variantes» de la
  // casilla: un peldaño, o varios con el texto repetido. Si se calculara aquí
  // aparte, la muestra podría pintar una flecha sobre una celda que el aviso
  // de al lado llama plana.
  const plana = summarizeLadder(row.peldanos ?? []).isDegenerate;

  return {
    texto: plana || primero === ultimo ? primero : `${primero} → ${ultimo}`,
    nivel: row.level_n,
    peldanos: textos.length,
    plana,
  };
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
 *
 * ── LLENO ES TENER ENTRENO, NO TENER FILA (2026-08-30) ──────────────────────
 * Esto marcaba `filled[i]` con que EXISTIERA la fila de `workout_blocks`, sin
 * mirar si llevaba algo dentro. Y hay filas vacías: un `insert` que reserva la
 * coordenada y nunca se rellena deja un CASCARÓN — fila sí, cero peldaños.
 *
 * El efecto no era cosmético. En natación, `Z5 · Activar y recuperar` y
 * `Z5 · Mantenimiento` tienen sus diez filas y **cero peldaños las veinte**, y
 * la barra del mapa lucía `10/10` llena mientras la hoja, dos clics más allá,
 * ponía «· 0 peldaños» en cada casilla. La pantalla se desmentía sola, y Z5
 * pasaba por la segunda zona mejor cubierta siendo la más vacía.
 *
 * Medido sobre el volcado auditado del catálogo entero —502 bloques, 3.419
 * entrenos, paginado y contrastado con `count: exact`
 * (`scripts/eval/_malmedido-dump.ts` (archivo 2026-10-11-scripts-versionados))— los cascarones son 27 y **26 de ellos
 * son de natación, todos en Z5**: los 10 de Z5·Activar, los 10 de
 * Z5·Mantenimiento y los N1–N6 de Z5·Habilidad. El 27º es ciclismo
 * Z5·Mantenimiento, que también se queda sin coordenada.
 *
 *   niveles       natación  162 → 136   ·  ciclismo 114 → 113  ·  carrera 226 = 226
 *   coordenadas   natación   17 →  15   ·  ciclismo  15 →  14  ·  carrera  23 =  23
 *
 * De aquí sale que un cascarón tampoco pueda ser el extremo del arco de
 * volumen, ni contar como «escalera plana»: `summarizeLadder([])` devuelve
 * `isDegenerate: true` con cero peldaños, y de ahí salía un aviso rojo de «sin
 * variantes» sobre una coordenada que no tiene ninguna escalera que juzgar.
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
        const summary = summarizeLadder(row.peldanos ?? []);
        // Un CASCARÓN (fila sin un solo peldaño con texto) no llena su nivel,
        // no suma en la cobertura y no es una escalera plana: no hay escalera.
        const tieneEntreno = summary.count > 0;

        const i = levelIndex(row.level_n);
        if (i >= 0 && tieneEntreno) filled[i] = true;

        peldanos += summary.count;
        if (tieneEntreno && summary.isDegenerate) flatLevels += 1;
        colgadas += row.colgadas?.length ?? 0;

        for (const p of row.peldanos ?? []) {
          provenance.total += 1;
          const s = asWorkoutSource(p.source);
          if (s === "unknown") provenance.unknown += 1;
          if (!esDelEntrenador(p.source)) provenance.notCoach += 1;
        }
      }

      /* Los niveles que CUENTAN: dentro del scaffold y con algún peldaño. De
         aquí salen el arco de volumen, el nombre y la dureza — y por eso un
         cascarón no puede prestarle ni su nombre ni su extremo a una celda que,
         según el mapa, no tiene nada en ese nivel. */
      const present = levelRows.filter(
        (r) =>
          levelIndex(r.level_n) >= 0 && summarizeLadder(r.peldanos ?? []).count > 0,
      );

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

      /* LA MUESTRA SALE DEL CANÓNICO, igual que el nombre y la dureza: es el
         nivel más alto CON CONTENIDO. La doctrina ata los diez niveles al
         canónico, así que su matriz es la que describe la agrupación entera —
         y es además el nivel que la pantalla de coordenada abre por defecto,
         de modo que lo que él ve en el mapa es lo que se va a encontrar al
         pinchar. */
      const muestra = muestraDelNivel(present[present.length - 1] ?? null);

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
        muestra,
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
