/**
 * CUÁNTAS SERIES LLEVA UN CALENTAMIENTO DE NATACIÓN.
 *
 * ⚠️ PARÁMETRO DE DOCTRINA — la cifra sale de SU histórico, no de nuestra
 * cabeza. Como el resto de parámetros de doctrina, lo recalibra ÉL.
 *
 * ── EL PROBLEMA QUE CIERRA ───────────────────────────────────────────────────
 * Su queja, literal: *"dentro de los calentamientos de natación hablábamos de
 * que fueran BLOQUES COMPLETOS LLENOS DE SERIES. Lo que veo ahora no me gusta
 * nada y no es nada complejo."* Y tenía razón: de las 34 piezas de borde de
 * natación que el motor de sesiones podía sortear, **las 34 eran de UNA sola
 * serie** (19 preparación + 7 activación + 8 vuelta a la calma, 100% de una
 * serie cada grupo). No era un sesgo del modelo: era el CONTRATO. El prompt de
 * bloque pedía "1-2 segmentos" para todos los papeles por igual.
 *
 * ── LA DISTINCIÓN QUE FALTABA (por PAPEL, no por pieza) ──────────────────────
 * `enforceSingleSeriesPerBlock` ya distingue el caso hermano en su cabecera
 * ("FUERA DE ALCANCE a propósito: las SESIONES completas, donde varios
 * segmentos son la forma normal"). Faltaba la misma distinción DENTRO del
 * bloque:
 *
 *   · ENCADENAR varias series es la forma normal de un CALENTAMIENTO. Se
 *     ejecutan todas, una detrás de otra, y el volumen es su suma — que es
 *     justo lo que él escribe.
 *   · APILAR ALTERNATIVAS (la misma serie con material / sin material) es
 *     dosis doble silenciosa, y sigue prohibido para TODOS los papeles. Esa
 *     regla (R1 de `enforceSingleSeriesPerBlock`) no se toca ni se debilita.
 *
 * Encadenar no es apilar. La primera es su doctrina; la segunda, un bug.
 *
 * ── DE DÓNDE SALE LA CIFRA ───────────────────────────────────────────────────
 * Medido sobre SU corpus crudo (`Desktop/historico-tp/`, temporadas 2425 y
 * 2526), recompuesto serie a serie. Reproducible con
 * `scripts/eval/_series-cal-medir.mjs` (archivo 2026-10-11-scripts-versionados).
 *
 * POBLACIÓN: 74 calentamientos de natación reales. Se descartan 5 que no son
 * prescripciones sino un volumen escrito a secas ("2400 calentamiento",
 * "1000 vr"): no tienen forma que contar, y dejarlos dentro ensuciaba el
 * ajuste (uno de ellos, 2.400 m en "una serie", tiraba del divisor él solo).
 *
 *   · series: mediana 2,5 · media 2,62 · máximo 5
 *   · reparto: 1 serie 7% · 2 series 43% · 3 series 32% · 4 series 16% · 5 → 1%
 *   · 93% llevan 2 o más series; 50% llevan 3 o más
 *   · metros: mediana 1.750
 *   · METROS POR SERIE: mediana 600, media 671
 *
 * CORROBORACIÓN INDEPENDIENTE: las 51 piezas suyas ya sembradas en el catálogo
 * (`piece_kind = 'warmup'`) dan media 2,63 series y mediana 1.600 m — el mismo
 * número por otro camino (su mediana es 3 porque el reparto discreto se
 * amontona entre 2 y 3, no porque escriba más series).
 *
 * ── Y SU LEY DE ESCALADO, MEDIDA ─────────────────────────────────────────────
 * Su ley es que un calentamiento grande se hace AÑADIENDO series, no
 * alargándolas. **Su propio corpus la sostiene**: Pearson r(metros, nº series)
 * = **+0,57**, y por bandas de tamaño la mediana de series va
 *
 *     <1.000 m → 2 | 1.000-1.499 → 2 | 1.500-1.999 → 2,5 | 2.000-2.499 → 4
 *
 * mientras los METROS POR SERIE se quedan casi planos (450 → 600 → 700 → 633).
 * O sea: cuando crece, crece en NÚMERO de series. La ley es suya y está medida.
 *
 * ── SOBRE EL EJE DE NIVEL (3→4→5): lo que NO se puede afirmar ────────────────
 * Hay corroboración externa de que el número de series sube con el nivel
 * (3→4→5). **Su corpus no lo puede confirmar ni desmentir**: sus sesiones no
 * llevan etiqueta de nivel, y sus piezas de calentamiento se sembraron con
 * `level_id` NULL. No se convierte una cifra ajena en doctrina suya.
 *
 * Lo que SÍ se puede decir, y basta: el nivel ya entra por los METROS.
 * `factorNivelCalentamiento` escala el volumen de 0,80 (N1) a 1,10 (N10), y
 * como las series salen de los metros, el número sube solo con el nivel. Sobre
 * su banda objetivo (1.600 m) eso da 2 series en N1 y 3 en N10 — misma
 * dirección que la fuente externa, con pendiente más corta. **No se añade
 * ninguna regla de nivel nueva**: sería contar dos veces la misma variable, el
 * mismo error que `pickTemplateForSegment` ya documenta para la banda de
 * tamaño. Si él quiere la pendiente 3→4→5 es una calibración SUYA: subir la
 * banda de volumen, o bajar `METROS_POR_SERIE`.
 *
 * ── LA VUELTA A LA CALMA NO ENTRA ────────────────────────────────────────────
 * Esto es SOLO del calentamiento. Sus 8 piezas de vuelta a la calma del
 * catálogo son de UNA serie las 8, y su corpus da 7 esqueletos distintos en dos
 * años (`historico-tp/extraccion/patrones.md` §1). Una vuelta a la calma suya
 * ES una pieza plana; inflarla sería inventar doctrina.
 */

/**
 * Metros de calentamiento por CADA serie encadenada.
 *
 * ⚠️ PARÁMETRO DE DOCTRINA. 675 es el divisor que MEJOR reproduce su corpus
 * (error absoluto medio 0,53 series; acierta el número exacto en el 54% de sus
 * 74 calentamientos y queda a ±1 en el 93%), y coincide con la media de metros
 * por serie que él escribe (671). El óptimo es una MESETA plana entre 650 y
 * 700: moverlo dentro de ese rango no cambia nada, moverlo fuera sí — con 600
 * sobreestima +0,39 series en la banda de 1.500-2.000 m, con 750 subestima.
 */
export const METROS_POR_SERIE = 675;

/** Ningún calentamiento generado baja de aquí: es la queja que se cierra. */
export const MINIMO_SERIES = 2;

/**
 * Techo. Su calentamiento con más series en dos años tiene 5, y es uno solo.
 * No es un límite de seguridad: es el máximo OBSERVADO.
 */
export const MAXIMO_SERIES = 5;

/** Cuántas series encadenadas le tocan a un calentamiento de N metros. */
export interface SeriesDeCalentamiento {
  /** El número central: el que da su corpus para ese metraje. */
  objetivo: number;
  /**
   * Techo del rango que se le pide al modelo. Existe porque su reparto está
   * genuinamente REPARTIDO (en su banda de 1.300-2.100 m: 13 calentamientos de
   * 2 series, 11 de 3 y 6 de 4) — dar un número exacto sería precisión falsa.
   */
  maximo: number;
  /** Metros que le tocan a cada serie si se reparten a partes iguales. */
  metrosPorSerie: number;
}

/**
 * Cuántas series encadenadas debe llevar un calentamiento de `metros`.
 *
 * PURA. La procedencia de cada número, en la cabecera del fichero.
 */
export function seriesDeCalentamiento(metros: number): SeriesDeCalentamiento {
  const m = Number.isFinite(metros) && metros > 0 ? metros : 0;
  const objetivo = Math.max(
    MINIMO_SERIES,
    Math.min(MAXIMO_SERIES, Math.round(m / METROS_POR_SERIE)),
  );
  return {
    objetivo,
    maximo: Math.min(MAXIMO_SERIES, objetivo + 1),
    metrosPorSerie: Math.round(m / objetivo),
  };
}

/**
 * La instrucción de FORMA que se le da al modelo para un calentamiento.
 *
 * Va en el prompt de bloque (`buildSwimBlockPrompt`) en lugar del viejo
 * "como 1-2 segmentos … UNA sola serie", que era el contrato equivocado para
 * este papel. Dice las dos cosas a la vez y en este orden a propósito: primero
 * QUÉ tiene que salir (varias series encadenadas), después qué sigue estando
 * prohibido (apilar la misma serie dos veces).
 */
export function instruccionDeSeries(metros: number): string {
  const { objetivo, maximo, metrosPorSerie } = seriesDeCalentamiento(metros);
  const cuantas = objetivo === maximo ? `${objetivo}` : `${objetivo} o ${maximo}`;
  return (
    `ES UN BLOQUE COMPLETO, NO UNA PIEZA PLANA: emite ${cuantas} SERIES ENCADENADAS, ` +
    `como segmentos SEPARADOS (p.ej. soltar → técnica con material → progresivos), de ~${metrosPorSerie} m ` +
    `cada una, que SUMEN los ${metros} m. Así los escribe el entrenador: su calentamiento típico son 2-3 ` +
    `series y el 93% de los suyos llevan 2 o más. Un "${metros} Z1" plano NO vale. ` +
    `OJO — esto NO contradice la regla de las alternativas: encadenar series DISTINTAS que se hacen TODAS ` +
    `es exactamente lo que se pide; apilar la MISMA serie en dos versiones (con material / sin material, ` +
    `corta / larga) para que el coach elija sigue PROHIBIDO, porque eso sí se sumaría como dosis doble.`
  );
}
