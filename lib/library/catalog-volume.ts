/**
 * El volumen que enseña una celda del catálogo, en una línea.
 *
 * Vive aparte porque lo pintan DOS superficies (el mapa de la hoja y la
 * pantalla de la celda) y la precedencia no es obvia: manda el volumen
 * CANÓNICO de zona del Excel del entrenador y solo si no hay se cae al
 * objetivo del bloque. Duplicar esa cascada en cada vista es cómo se acaba
 * enseñando dos números distintos para la misma celda.
 *
 * ── LA UNIDAD LA PONE EL BLOQUE, NO LA DISCIPLINA (2026-08-29) ───────────────
 * Hasta hoy `cellVolumeLabel` probaba segundos y LUEGO metros sin mirar nada
 * más, y su propio comentario daba la cascada cross-unidad por buena «para una
 * etiqueta». No lo era. Medido sobre los 502 bloques (service role, paginado,
 * contrastado con `count: exact`): **16 de las 55 celdas con contenido se
 * pintaban en la unidad equivocada o con un arco entre dos unidades** — 9 de
 * carrera y 7 de natación —, y dos de ellas dibujaban literalmente una flecha
 * entre una distancia y un tiempo (`150 m → 2'` en nado·Z8·mantenimiento,
 * `1000 m → 16'` en carrera·Z6·desarrollo_progresion).
 *
 * La regla NO puede ser «cada disciplina tiene su unidad»:
 *   · **carrera es genuinamente mixta** — 82 bloques en metros y 144 en
 *     segundos — y es la disciplina con MÁS celdas mal pintadas (9 de 23).
 *   · dos celdas suyas cambian de unidad ENTRE NIVELES: carrera·Z3·activar va
 *     de `23x300Z3 r=10"Z1` (metros) en N1 a `20x(1'Z3+3'Z1)` (tiempo) en N10.
 *     La unidad es del BLOQUE, no de la celda ni de la disciplina.
 *
 * La unidad de verdad ya estaba medida y guardada: `workouts.measure_unit`, la
 * columna derivada que el parser escribe por peldaño, y que **la propia
 * consulta del mapa ya trae** (`lib/library/queries.ts`, `SHEET_SELECT`). No
 * había que calcularla: había que mirarla. Cobertura hoy: 100 % en carrera,
 * 99 % en ciclismo, 84 % en natación.
 *
 * Y donde no hay unidad medible, la etiqueta CALLA (cadena vacía) en vez de
 * inventar la que le cuadre — regla de la casa del 5-ago, «mejor sin medir que
 * mal medido». Son 27 bloques, 26 de ellos cascarones de natación·Z5 sin un
 * solo peldaño, a los que la cascada vieja les ponía «12'» … «30'».
 */

import {
  formatVolume,
  formatDuration,
  MEDIDA_MINIMA_CREIBLE_M,
  MEDIDA_MINIMA_CREIBLE_S,
} from "@/lib/format";

/** Las dos varas con las que se mide un peldaño. */
export type CellMeasure = "meters" | "seconds";

export interface CellVolumeSource {
  zone_volume_seconds: number | null;
  zone_volume_meters: number | null;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
  /**
   * Los peldaños del bloque, de los que aquí sólo importa su `measure_unit`
   * (`workouts.measure_unit`): la unidad que el parser MIDIÓ en la notación
   * suya, no la que le tocaría por disciplina.
   *
   * Opcional porque `mainAmountForScaling` se llama desde sitios que arman la
   * fila a mano (el resolutor de calentamiento, `reparto-queries`) y allí la
   * unidad se pasa explícita. Sin peldaños no hay unidad medible, y entonces la
   * ETIQUETA calla — que es justo lo que se quiere.
   */
  peldanos?: ReadonlyArray<{ measure_unit?: "s" | "m" | null }>;
}

/**
 * LA UNIDAD REAL DEL BLOQUE, leída de sus peldaños. `null` cuando no hay ni un
 * peldaño con unidad medida — y ese `null` es una respuesta, no un fallo: es la
 * diferencia entre «mide 800 m» y «no se sabe qué mide».
 *
 * Voto por mayoría y no «el primero que haya» porque un peldaño suelto sin
 * parsear no debe arrastrar a los otros nueve; los empates caen a metros, que
 * es la unidad de la notación de piscina donde más se juega.
 */
export function unidadDelBloque(row: CellVolumeSource): CellMeasure | null {
  const unidades = (row.peldanos ?? [])
    .map((p) => p.measure_unit)
    .filter((u): u is "s" | "m" => u === "s" || u === "m");
  if (unidades.length === 0) return null;
  const metros = unidades.filter((u) => u === "m").length;
  return metros >= unidades.length - metros ? "meters" : "seconds";
}

/**
 * La medida del bloque en UNA unidad dada, y de dónde sale. Fuente única de la
 * precedencia «volumen canónico de zona del Excel antes que objetivo del
 * bloque», para que la etiqueta y el escalado no puedan separarse.
 */
function medidaEn(
  row: CellVolumeSource,
  measure: CellMeasure,
): { amount: number; fuente: "zona" | "objetivo" } | null {
  if (measure === "meters") {
    if (row.zone_volume_meters != null && row.zone_volume_meters > 0) {
      return { amount: row.zone_volume_meters, fuente: "zona" };
    }
    if (row.target_volume_meters != null && row.target_volume_meters > 0) {
      return { amount: row.target_volume_meters, fuente: "objetivo" };
    }
    return null;
  }
  if (row.zone_volume_seconds != null && row.zone_volume_seconds > 0) {
    return { amount: row.zone_volume_seconds, fuente: "zona" };
  }
  if (row.target_duration_seconds != null && row.target_duration_seconds > 0) {
    return { amount: row.target_duration_seconds, fuente: "objetivo" };
  }
  return null;
}

/**
 * La etiqueta de volumen de UN bloque, en su propia unidad. Cadena VACÍA cuando
 * no se deja medir — quien pinta decide si eso es una línea que desaparece o un
 * «sin medir» explícito.
 *
 * ── POR QUÉ EL SUELO SÓLO SE APLICA AL OBJETIVO ──────────────────────────────
 * Los suelos de credibilidad (`MEDIDA_MINIMA_CREIBLE_*`, lib/format.ts) se
 * calibraron sobre las columnas de OBJETIVO del bloque, donde vive la basura de
 * importación: 24 bloques con un conteo de repeticiones (1, 4, 6, 8…) metido en
 * `target_volume_meters`. Aplicarlos también al volumen de ZONA taparía dato
 * CIERTO: medidos hoy, los 14 bloques con `zone_volume_seconds` por debajo de
 * los 120 s son 13 de Z7/Z8 —60 s en zona de sprint es un juego de series real,
 * no un error— y uno de nado·Z6 que esta misma función ya arregla por la
 * unidad. Un suelo plano sobre la columna canónica habría borrado 13 medidas
 * buenas para tapar una mala.
 */
export function cellVolumeLabel(row: CellVolumeSource): string {
  const measure = unidadDelBloque(row);
  if (measure == null) return "";

  const medida = medidaEn(row, measure);
  if (medida == null) return "";

  if (medida.fuente === "objetivo") {
    const suelo =
      measure === "meters" ? MEDIDA_MINIMA_CREIBLE_M : MEDIDA_MINIMA_CREIBLE_S;
    if (medida.amount < suelo) return "";
  }

  // Por `formatVolume`/`formatDuration` y no a mano: las dos ramas salen de la
  // MISMA función, y con dos escrituras distintas la misma tabla pintaba
  // «1500m» en una celda y «2350 m» en la de al lado.
  return measure === "meters"
    ? formatVolume(medida.amount)
    : formatDuration(medida.amount);
}

/**
 * El arco de la escalera: `1.500 m → 3.000 m`. Si los dos extremos son el mismo
 * nivel (o miden igual) devuelve un solo valor — una flecha entre dos números
 * idénticos es ruido que finge progresión.
 *
 * Y **nunca cruza unidades**: una flecha entre una distancia y un tiempo no es
 * una progresión, es dos ejes distintos pegados con un símbolo que promete que
 * son comparables. Quien elige los extremos (`buildCatalogMap`) ya los toma
 * dentro de una sola unidad; esta guarda existe porque la función es pública y
 * un extremo suelto no debería poder reintroducir el `150 m → 2'`.
 */
export function cellVolumeRange(
  low: CellVolumeSource | null,
  high: CellVolumeSource | null,
): string {
  if (!low && !high) return "";
  const a = low ? cellVolumeLabel(low) : "";
  const b = high ? cellVolumeLabel(high) : "";
  if (!a) return b;
  if (!b || a === b) return a;
  if (low && high && unidadDelBloque(low) !== unidadDelBloque(high)) return "";
  return `${a} → ${b}`;
}

/**
 * El volumen del PRINCIPAL de una celda, como NÚMERO crudo (no etiqueta) y en
 * la unidad que pide la disciplina — el `mainAmount` que
 * `lib/library/warmup-cooldown-resolver.ts` necesita para escalar el
 * calentamiento/vuelta a la calma asociados al tamaño real de ESTE peldaño.
 *
 * MISMA precedencia que `cellVolumeLabel` — hoy literalmente la misma función
 * (`medidaEn`), no una copia — con dos diferencias deliberadas:
 *
 *   · la unidad se pide explícita (`measure`) en vez de leerse de los peldaños,
 *     porque quien escala ya sabe en qué eje trabaja y a veces arma la fila a
 *     mano, sin peldaños;
 *   · NO se aplica el suelo de credibilidad. El suelo existe para no ENSEÑAR
 *     una medida imposible; recortar aquí cambiaría el tamaño del calentamiento
 *     que se genera, que es otra cosa. Escalar sobre un dato dudoso es problema
 *     del dato, y se arregla en la base.
 *
 * Lo que esta función nunca hizo —y `cellVolumeLabel` hacía hasta hoy— es
 * probar segundos y LUEGO metros: mezclar segundos de una fila y metros de otra
 * da un ratio sin sentido.
 */
export function mainAmountForScaling(
  row: CellVolumeSource,
  measure: CellMeasure,
): number | null {
  return medidaEn(row, measure)?.amount ?? null;
}
