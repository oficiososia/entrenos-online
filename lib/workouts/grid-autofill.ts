/**
 * AUTOCOMPLETADO DE LA CUADRÍCULA — de 1-3 entrenos suyos a una cuadrícula
 * propuesta, casilla a casilla, **con su nivel de confianza**.
 *
 * `lib/workouts/ladder-grammar.ts` sabe recorrer UNA escalera: dadas anclas en
 * niveles distintos de la MISMA columna, construye los peldaños que faltan.
 * Este módulo es la capa de arriba: la cuadrícula tiene DOS ejes y las anclas
 * pueden venir por cualquiera de los dos — o en diagonal, que es lo que el
 * entrenador llamó *"tres entrenos en cualquiera de los sentidos"*.
 *
 *   eje NIVEL     (level 1..10, a variación fija) → rampa de VOLUMEN. corr +0,95.
 *   eje VARIACIÓN (variation 1..N, a nivel fijo)  → repertorio de FORMAS.
 *
 * ## La regla que decide todo: los dos ejes NO son simétricos
 *
 * Medido sobre su catálogo (ver `scripts/tmp-medir-autofill-2d.ts` (archivo 2026-10-11-scripts-temporales)): a lo largo
 * del eje NIVEL la forma se conserva y solo se mueven números, que es
 * exactamente lo que una gramática de números sabe hacer. A lo largo del eje
 * VARIACIÓN la forma CAMBIA — `2x(3x50 c/2')`, `6x50 c/2'`, `2x(3x75 r':1'45")`
 * son la misma casilla en tres variaciones y no hay número que lleve de una a
 * otra. **Por el eje de variación no se extrapola: se declara en blanco.**
 *
 * ## Las tres procedencias, y por qué se distinguen sin adivinar
 *
 *   `ancla`     — texto SUYO, tal cual lo escribió. Nunca se toca.
 *   `propuesta` — la gramática tenía ≥2 anclas de la misma forma en esa columna
 *                 y siguió su pendiente. Es el régimen medido al 27-32%.
 *   `dudosa`    — hay UNA sola ancla en la columna y la pendiente se ha tomado
 *                 PRESTADA de una columna hermana. O un guardarraíl saltó.
 *   `vacia`     — no se puede decir nada. Se declara y se deja en blanco.
 *
 * Una cuadrícula que sale entera llena está mintiendo: el 29% de sus
 * transiciones cambian la forma y ninguna gramática de números las produce.
 *
 * ## Qué NO hace
 *
 * - No escribe en base de datos. Devuelve propuestas; guardarlas es decisión de
 *   quien llame, casilla a casilla.
 * - No toca `hardness.ts` ni `level-volume.ts` (los importa vía la gramática).
 * - No fija doctrina: todo lo del entrenador vive en `LADDER_DOCTRINE` y en
 *   `GRID_DOCTRINE`, marcado como PROPUESTA con el dato que lo respalda.
 */

import {
  LADDER_DOCTRINE,
  buildLadder,
  leverNotch,
  readShape,
  renderShape,
  type LadderDoctrine,
  type Lever,
  type Slot,
  type WorkoutShape,
} from "@/lib/workouts/ladder-grammar";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import {
  checkSendOffRestFloor,
  isRestBelowZoneFloor,
  zoneRestFloorSeconds,
} from "@/lib/ai/swim/session-validity";

/* ========================================================================== */
/* Doctrina propia de la cuadrícula                                            */
/* ========================================================================== */

export interface GridDoctrine {
  /**
   * Cuántos niveles se puede alejar una casilla de su ancla más cercana antes
   * de degradar de `propuesta` a `dudosa`.
   *
   * PROPUESTA: 3. Sale del protocolo medido: con anclas en N1/N4/N7/N10 (huecos
   * de 3) el acierto es 32%; con N1/N5/N10 (huecos de 4-5) baja a 27%. El error
   * mediano de volumen sigue el mismo orden (3,6% vs 6,3%). No es un umbral
   * fisiológico: es dónde empieza a notarse la distancia al dato real.
   */
  trustedSpan: number;

  /**
   * Si el volumen en zona de una casilla propuesta se sale de este factor
   * respecto al que predice la doctrina (`volumeStepRatio ^ nº de peldaños`),
   * la casilla se degrada a `dudosa`.
   *
   * PROPUESTA: 1,6. Contraste, no corrección — nunca reescribe el número: solo
   * avisa. El ×1,20 de `LADDER_DOCTRINE.volumeStepRatio` es mediana de 230
   * escalones reales; la dispersión alrededor es ancha, así que un margen
   * estrecho marcaría dudoso casi todo y el aviso dejaría de informar.
   */
  volumeDriftFactor: number;

  /**
   * ¿Se permite tomar prestada la pendiente de una columna hermana cuando en la
   * columna solo hay UNA ancla?
   *
   * PROPUESTA: sí, pero SIEMPRE marcado `dudosa`. Es la doctrina del propio
   * entrenador ("comparar siempre con la familia hermana") llevada al motor, y
   * es lo único que evita que pegar UN entreno devuelva 99 casillas en blanco.
   */
  allowBorrowedRamp: boolean;
}

export const GRID_DOCTRINE: GridDoctrine = {
  trustedSpan: 3,
  volumeDriftFactor: 1.6,
  allowBorrowedRamp: true,
};

/**
 * ACIERTO MEDIDO de cada procedencia, para que la pantalla lo pueda DECIR en
 * vez de dar a entender que todo lo propuesto vale lo mismo.
 *
 * Medido a ciegas sobre su catálogo con `scripts/tmp-medir-autofill-2d.ts`:
 * 38 celdas y 269 columnas completas de 10 peldaños, corpus de los 2 lotes de
 * origen documentado. `exact` = el texto sale idéntico al suyo; `volume10` =
 * el volumen en zona cae a ±10% del suyo (incluye los idénticos).
 *
 * NO son parámetros: son resultados. Se actualizan volviendo a medir.
 */
export const MEASURED_ACCURACY: Readonly<
  Record<Exclude<CellBasis, "ancla" | "ninguna">, { exact: number; volume10: number; note: string }>
> = {
  interpolacion: {
    exact: 0.33,
    volume10: 0.52,
    note: "entre dos peldaños suyos repartidos (N1, N4, N7, N10)",
  },
  extrapolacion: {
    exact: 0.27,
    volume10: 0.45,
    note: "más allá del último peldaño suyo, siguiendo el ritmo observado",
  },
  "rampa-hermana": {
    exact: 0.26,
    volume10: 0.38,
    note: "pendiente copiada de otra columna de la misma celda; 3 de cada 5 salen mal",
  },
  "eje-variacion": {
    exact: 0.02,
    volume10: 0.08,
    note: "recorriendo el eje de variación: prácticamente ruido, se propone solo para que él lo corrija",
  },
};

/* ========================================================================== */
/* Tipos públicos                                                              */
/* ========================================================================== */

/** Un entreno del entrenador colocado en una coordenada de la cuadrícula. */
export interface GridAnchor {
  /** 1..10 — el eje de VOLUMEN. */
  level: number;
  /** 1..N — el eje de FORMA (`workouts.variation_index`). */
  variation: number;
  description: string;
  /**
   * De dónde salió este texto. `importado` = lo pegó él ahora; `catalogo` = ya
   * estaba guardado. Los dos son SUYOS: la distinción es de trazabilidad, no de
   * confianza.
   */
  origin?: "importado" | "catalogo";
}

export type CellConfidence = "ancla" | "propuesta" | "dudosa" | "vacia";

/** Cómo se produjo el texto de una casilla. Es la PROCEDENCIA, y se enseña. */
export type CellBasis =
  /** Texto del entrenador, intacto. */
  | "ancla"
  /** Entre dos anclas de la misma columna. */
  | "interpolacion"
  /** Más allá del ancla extrema, siguiendo el ritmo observado en esa columna. */
  | "extrapolacion"
  /** Pendiente tomada de una columna hermana (solo había 1 ancla). */
  | "rampa-hermana"
  /** Recorriendo el eje de VARIACIÓN en vez del de nivel. */
  | "eje-variacion"
  /** Nada: la casilla va en blanco. */
  | "ninguna";

export interface GridCell {
  level: number;
  variation: number;
  /** `null` ⇔ `confidence === "vacia"`. Nunca se inventa texto. */
  description: string | null;
  confidence: CellConfidence;
  basis: CellBasis;
  /** Palancas que se mueven respecto al peldaño anterior de su columna. */
  moved: Lever[];
  /** Repite el peldaño anterior a propósito (casilla de consolidación). */
  isPlateau: boolean;
  /** Por qué está vacía, o por qué es dudosa. Siempre poblado si no es propuesta. */
  reason?: string;
  /** Guardarraíles que saltaron (ciencia, no estilo). */
  warnings: string[];
  /**
   * Columna de la que se tomó prestada la pendiente, si `basis ===
   * "rampa-hermana"`. `null` = se midió cruzando columnas (aún menos fiable).
   */
  borrowedFrom?: number | null;
}

export interface GridProposal {
  /** Todas las casillas del rango pedido, en orden (variación, nivel). */
  cells: GridCell[];
  counts: Record<CellConfidence, number>;
  /** Explicación en prosa de lo que el motor pudo y no pudo hacer. Para la pantalla. */
  notes: string[];
}

export interface BuildGridOptions {
  discipline: DisciplineCode;
  /** Zona de la celda (`"Z4"`…). Se pasa tal cual a los medidores existentes. */
  cellZone?: string;
  levels?: { from: number; to: number };
  variations?: { from: number; to: number };
  /**
   * Columnas que YA existen en el catálogo para esta celda. No se proponen
   * (son suyas), pero sí se usan como DONANTES de pendiente. Es el mecanismo
   * "compara con la familia hermana".
   */
  siblings?: readonly GridAnchor[];
  doctrine?: Partial<LadderDoctrine>;
  gridDoctrine?: Partial<GridDoctrine>;
  /**
   * Ritmo (s/100 m) de la zona de la celda POR NIVEL — lo que hace falta para
   * traducir una SALIDA (`c/2'30"`) en descanso real y compararla con el piso
   * de la zona. Se construye con `zonePaceSecondsPer100`
   * (`lib/ai/swim/session-validity.ts`) a partir de
   * `level_thresholds.z4_pace_seconds` y la banda de `zone_definitions` — el
   * mismo camino que usó el arreglo de la familia de nado Z3.
   *
   * Si NO se pasa, el guardarraíl de la salida no aprueba en silencio: deja un
   * aviso en la casilla diciendo que no puede saberlo.
   */
  zonePaceSecondsPer100ByLevel?: ReadonlyMap<number, number>;
}

/* ========================================================================== */
/* Rampas: medir el ritmo de una columna en SALTOS NATURALES                   */
/* ========================================================================== */

/**
 * Clave de emparejamiento de una palanca entre dos formas distintas: la palanca
 * más su ordinal entre las de su mismo tipo. `3x(100Z6 r=100Z1 + 6x25 C/45")`
 * tiene dos `descanso`; sin el ordinal, transferir una rampa los confundiría.
 */
type LeverKey = string;

function leverKeys(shape: WorkoutShape): LeverKey[] {
  const seen = new Map<Lever, number>();
  return shape.slots.map((s) => {
    const n = seen.get(s.lever) ?? 0;
    seen.set(s.lever, n + 1);
    return `${s.lever}#${n}`;
  });
}

/**
 * El ritmo de una progresión, medido en SALTOS NATURALES por peldaño
 * (`notchByLever`) y no en unidades brutas — para que al transferirlo el
 * continuo siga saltando de 50 en 50 y las repeticiones de 1 en 1.
 *
 * Es la misma mecánica con la que `buildLadder()` extrapola por encima del
 * ancla más alta (`extend()`), extraída para poder PRESTARLA a otra columna.
 */
interface Ramp {
  /** Variación de la que se midió. `null` = se midió cruzando columnas. */
  variation: number | null;
  /**
   * Saltos naturales POR PELDAÑO, promediados entre los extremos. Siempre
   * disponible; es lo único que hay cuando el donante solo tiene dos peldaños
   * separados.
   */
  rate: ReadonlyMap<LeverKey, number>;
  /**
   * El ritmo peldaño a peldaño, cuando el donante tiene niveles ADYACENTES.
   * Clave = nivel de origen de la transición (l → l+1).
   *
   * Vale mucho más que el promedio y por eso se prefiere: conserva las MESETAS.
   * Su escalera no sube a ritmo constante — N2 repite a N1 el 87% de las veces
   * y los movimientos se sesgan a los peldaños impares. Un promedio reparte el
   * movimiento a partes iguales y se come justo esa firma. Medido: usar el
   * ritmo real en vez del promedio sube el acierto del 17% al 26% cuando se
   * presta la pendiente de una columna hermana.
   */
  steps: ReadonlyMap<number, ReadonlyMap<LeverKey, number>> | null;
  /** Palancas que el donante movió pero que NO se transfieren (`salida`, `descanso`). */
  untransferable: ReadonlySet<LeverKey>;
  /** Separación de niveles de la que se midió: más separación, medida más fiable. */
  span: number;
  crossColumn: boolean;
}

/**
 * Mide el ritmo entre dos entrenos de la MISMA forma. Devuelve `null` si no
 * comparten esqueleto — el 12% de las transiciones del eje de nivel y el 63%
 * de las del eje de variación, medido.
 */
function rampBetween(lo: GridAnchor, hi: GridAnchor, doc: LadderDoctrine): Ramp | null {
  const span = hi.level - lo.level;
  if (span === 0) return null;
  const sa = readShape(lo.description);
  const sb = readShape(hi.description);
  if (sa.shapeKey !== sb.shapeKey || sa.slots.length !== sb.slots.length) return null;
  const keys = leverKeys(sa);
  const rate = new Map<LeverKey, number>();
  const untransferable = new Set<LeverKey>();
  for (let j = 0; j < sa.slots.length; j++) {
    const delta = sb.slots[j].value - sa.slots[j].value;
    if (delta === 0) continue;
    const q = leverNotch(sa.slots[j], doc);
    if (q === null || q <= 0) {
      // `salida` y `descanso` se REDEFINEN de golpe, no se incrementan.
      // Transferirlas a otra columna produce basura: se declaran y no se mueven.
      untransferable.add(keys[j]);
      continue;
    }
    rate.set(keys[j], delta / q / span);
  }
  if (rate.size === 0) return null;
  return {
    variation: lo.variation === hi.variation ? lo.variation : null,
    rate,
    steps: null,
    untransferable,
    span: Math.abs(span),
    crossColumn: lo.variation !== hi.variation,
  };
}

/**
 * Rampa de una COLUMNA entera: además del promedio entre extremos, guarda el
 * ritmo transición a transición allí donde los niveles son adyacentes.
 */
function rampOfColumn(column: readonly GridAnchor[], doc: LadderDoctrine): Ramp | null {
  const sorted = [...column].sort((a, b) => a.level - b.level);
  if (sorted.length < 2) return null;
  const base = rampBetween(sorted[0], sorted.at(-1)!, doc);
  if (!base) return null;
  const steps = new Map<number, ReadonlyMap<LeverKey, number>>();
  for (let i = 0; i + 1 < sorted.length; i++) {
    if (sorted[i + 1].level - sorted[i].level !== 1) continue;
    const r = rampBetween(sorted[i], sorted[i + 1], doc);
    // Una transición legible SIN movimiento transferible es una MESETA: hay que
    // guardarla como mapa vacío, no descartarla. `rampBetween` devuelve `null`
    // en ese caso, así que la meseta se registra aquí explícitamente.
    const sa = readShape(sorted[i].description);
    const sb = readShape(sorted[i + 1].description);
    if (sa.shapeKey !== sb.shapeKey || sa.slots.length !== sb.slots.length) continue;
    steps.set(sorted[i].level, r?.rate ?? new Map());
  }
  return { ...base, steps: steps.size > 0 ? steps : null };
}

/** Todas las rampas medibles de un conjunto de anclas, mejores primero. */
function findRamps(anchors: readonly GridAnchor[], doc: LadderDoctrine): Ramp[] {
  const out: Ramp[] = [];
  const byVar = new Map<number, GridAnchor[]>();
  for (const a of anchors) {
    if (!byVar.has(a.variation)) byVar.set(a.variation, []);
    byVar.get(a.variation)!.push(a);
  }
  for (const col of byVar.values()) {
    const r = rampOfColumn(col, doc);
    if (r) out.push(r);
  }
  // Cruzadas: solo como último recurso, cuando ninguna columna tiene dos anclas.
  for (let i = 0; i < anchors.length; i++) {
    for (let j = i + 1; j < anchors.length; j++) {
      if (anchors[i].variation === anchors[j].variation) continue;
      const [lo, hi] =
        anchors[i].level <= anchors[j].level ? [anchors[i], anchors[j]] : [anchors[j], anchors[i]];
      const r = rampBetween(lo, hi, doc);
      if (r) out.push(r);
    }
  }
  // Preferir: ritmo real antes que promedio; misma columna antes que cruzada;
  // y a igualdad, la de más recorrido.
  return out.sort(
    (a, b) =>
      Number(a.steps === null) - Number(b.steps === null) ||
      Number(a.crossColumn) - Number(b.crossColumn) ||
      b.span - a.span,
  );
}

/**
 * Aplica el ritmo de una rampa a la forma de un ancla suelta, peldaño a
 * peldaño, en las dos direcciones. Misma mecánica de acarreo que `extend()` de
 * la gramática: los movimientos fraccionarios se acumulan hasta completar un
 * salto natural, así que un ritmo de 0,5 saltos/peldaño mueve el número cada
 * dos peldaños en vez de escribir medio número.
 */
function applyRamp(
  anchor: GridAnchor,
  ramp: Ramp,
  target: { from: number; to: number },
  doc: LadderDoctrine,
): Map<number, { text: string; moved: Lever[]; plateau: boolean }> {
  const out = new Map<number, { text: string; moved: Lever[]; plateau: boolean }>();
  const shape = readShape(anchor.description);
  const indexOf = new Map<LeverKey, number>(leverKeys(shape).map((k, j) => [k, j]));

  const walk = (dir: 1 | -1, limit: number) => {
    let cur = shape.slots.map((s) => s.value);
    const carry = shape.slots.map(() => 0);
    for (let l = anchor.level + dir; dir > 0 ? l <= limit : l >= limit; l += dir) {
      const moved: Lever[] = [];
      // Ritmo real de esa transición si el donante lo tiene; si no, el promedio.
      // La transición que lleva de `l-dir` a `l` es la de `l-1` subiendo y la de
      // `l` bajando: es la misma arista recorrida al revés.
      const step = ramp.steps?.get(dir > 0 ? l - 1 : l) ?? ramp.rate;
      for (const [key, perStep] of step) {
        const j = indexOf.get(key);
        if (j === undefined) continue; // el donante movió una palanca que esta forma no tiene
        const q = leverNotch(shape.slots[j], doc);
        if (q === null || q <= 0) continue;
        carry[j] += perStep * dir;
        const n = Math.trunc(carry[j] + 1e-9 * (carry[j] >= 0 ? 1 : -1));
        if (n === 0) continue;
        carry[j] -= n;
        cur = cur.map((v, k) => (k === j ? Math.max(q, v + n * q) : v));
        moved.push(shape.slots[j].lever);
      }
      out.set(l, { text: renderShape(shape, cur), moved, plateau: moved.length === 0 });
    }
  };

  walk(1, target.to);
  walk(-1, target.from);
  return out;
}

/* ========================================================================== */
/* Guardarraíles — la ciencia, antes de proponer nada                          */
/* ========================================================================== */

/**
 * Comprueba una propuesta contra los límites que NO son de estilo.
 *
 * 1. **Piso de descanso por zona** (`isRestBelowZoneFloor`, de
 *    `lib/ai/swim/session-validity.ts`, respaldado por Maglischo vía
 *    `docs/metodologias/umbral-natacion-z4.md` §5): si un `descanso` explícito
 *    cae por debajo del piso de la zona, la repe no se puede nadar EN esa zona.
 *    El peldaño es inválido — se descarta, no se "arregla" en silencio. Es el
 *    guardarraíl que existe justo porque una familia real de nado Z3 llegó a
 *    tener descansos negativos.
 * 1b. **El mismo piso, pero para una SALIDA** (`checkSendOffRestFloor`). Una
 *    salida (`c/2'30"`) NO es un descanso: es tiempo de ciclo. Comparar la
 *    salida entera contra el piso da "ok" siempre — que es justo por lo que la
 *    familia de nado Z3 pasó el guardarraíl del punto 1 con descansos
 *    negativos. Hace falta el RITMO de la zona para ese nivel
 *    (`zonePaceSecondsPer100ByLevel`); sin él, este chequeo NO aprueba: avisa
 *    de que no puede saberlo. Un guardarraíl que aprueba por defecto es peor
 *    que ninguno.
 * 2. **Números imposibles**: ninguna palanca puede quedar en cero o negativa.
 * 3. **Deriva de volumen**: contraste contra `volumeStepRatio` — avisa, no
 *    corrige (`docs/metodologias/cuantificacion-dureza.md`: el volumen es
 *    innegociable en la métrica, pero su ritmo es doctrina del entrenador, no
 *    un número de la literatura).
 */
function checkRung(
  text: string,
  opts: BuildGridOptions,
  level: number,
): { fatal: string | null; warnings: string[] } {
  const warnings: string[] = [];
  const shape = readShape(text);

  for (const s of shape.slots) {
    if (s.value <= 0) {
      return { fatal: `un número quedaría en ${s.value} (palanca «${s.lever}»)`, warnings };
    }
  }

  const zone = opts.cellZone;
  if (zone && opts.discipline === "natacion") {
    for (const s of shape.slots) {
      if (s.lever !== "descanso" || !s.isTime) continue;
      if (isRestBelowZoneFloor(s.value, zone)) {
        return {
          fatal: `el descanso quedaría en ${s.value}s, por debajo del piso de ${zone} (${zoneRestFloorSeconds(zone)}s): no se puede nadar en esa zona`,
          warnings,
        };
      }
    }

    /* Salidas. La distancia de la repe es el último tamaño escrito ANTES de la
       salida (`10x100Z3 c/2'` → `100`): las ranuras salen en orden de texto. */
    const pace = opts.zonePaceSecondsPer100ByLevel?.get(level) ?? null;
    for (let i = 0; i < shape.slots.length; i++) {
      const s = shape.slots[i]!;
      if (s.lever !== "salida" || !s.isTime) continue;
      let repDistanceM: number | null = null;
      for (let j = i - 1; j >= 0; j--) {
        const prev = shape.slots[j]!;
        if (!prev.isTime && (prev.lever === "repSize" || prev.lever === "continuo")) {
          repDistanceM = prev.value;
          break;
        }
      }
      const verdict = checkSendOffRestFloor({
        sendOffS: s.value,
        repDistanceM,
        zone,
        zonePaceSecondsPer100: pace,
      });
      if (verdict.verdict === "below_floor") return { fatal: verdict.reason, warnings };
      if (verdict.verdict === "unknown") warnings.push(`salida sin verificar: ${verdict.reason}`);
    }
  }

  return { fatal: null, warnings };
}

function workAmountOf(text: string, opts: { discipline: DisciplineCode; cellZone?: string }): number | null {
  try {
    const parsed = parseWorkoutDescription(text, opts.discipline);
    const m = measureLevelVolume(parsed.structure, { cellZone: opts.cellZone });
    return m.measurable ? m.workAmount : null;
  } catch {
    return null;
  }
}

/* ========================================================================== */
/* El constructor                                                              */
/* ========================================================================== */

/**
 * Dadas 1..N anclas del entrenador colocadas en la cuadrícula, propone el resto
 * de casillas con su nivel de confianza.
 *
 * No escribe nada. No rellena por rellenar: cuando no puede decir nada, deja la
 * casilla en blanco y explica por qué en `reason`.
 */
export function buildGrid(anchors: readonly GridAnchor[], opts: BuildGridOptions): GridProposal {
  const doc: LadderDoctrine = { ...LADDER_DOCTRINE, ...opts.doctrine };
  const gdoc: GridDoctrine = { ...GRID_DOCTRINE, ...opts.gridDoctrine };
  const levels = opts.levels ?? { from: 1, to: 10 };
  const notes: string[] = [];

  const anchorVariations = [...new Set(anchors.map((a) => a.variation))].sort((a, b) => a - b);
  const variations =
    opts.variations ??
    (anchorVariations.length > 0
      ? { from: Math.min(...anchorVariations), to: Math.max(...anchorVariations) }
      : { from: 1, to: 1 });

  const byVariation = new Map<number, GridAnchor[]>();
  for (const a of anchors) {
    if (!byVariation.has(a.variation)) byVariation.set(a.variation, []);
    byVariation.get(a.variation)!.push(a);
  }

  /* --- Donantes de pendiente ---------------------------------------------
   * Por orden de preferencia: una columna hermana YA guardada en el catálogo
   * (es contenido suyo, la mejor evidencia), luego las propias anclas. Es la
   * doctrina que él dictó — "comparar siempre con la familia hermana" — hecha
   * mecanismo.                                                              */
  const donors = [...findRamps(opts.siblings ?? [], doc), ...findRamps(anchors, doc)];

  const cells: GridCell[] = [];

  /* --- Paso previo: el eje de VARIACIÓN ----------------------------------
   * Si en un mismo NIVEL hay ≥2 anclas en variaciones distintas Y comparten
   * forma, la gramática puede recorrer ese eje igual que el de nivel: es el
   * `mode: "variants"` que ya existe en la pantalla de creación. Medido: solo
   * el 37% de las columnas contiguas comparten forma, así que esto acierta
   * poco y se marca dudoso — pero cuando aplica, es información real.        */
  const byLevelRow = new Map<number, GridAnchor[]>();
  for (const a of anchors) {
    if (!byLevelRow.has(a.level)) byLevelRow.set(a.level, []);
    byLevelRow.get(a.level)!.push(a);
  }
  const fromVariationAxis = new Map<string, { text: string; moved: Lever[]; plateau: boolean }>();
  for (const [lvl, row] of byLevelRow) {
    if (row.length < 2) continue;
    const sorted = [...row].sort((a, b) => a.variation - b.variation);
    const rungs = buildLadder(
      sorted.map((a) => ({ level: a.variation, description: a.description })),
      {
        doctrine: opts.doctrine,
        levels: { from: variations.from, to: variations.to },
        discipline: opts.discipline,
        cellZone: opts.cellZone,
      },
    );
    for (const r of rungs) {
      if (r.isAnchor || !r.description) continue;
      fromVariationAxis.set(`${lvl}|${r.level}`, {
        text: r.description,
        moved: r.moved,
        plateau: r.isPlateau,
      });
    }
  }

  for (let v = variations.from; v <= variations.to; v++) {
    const col = byVariation.get(v) ?? [];
    const colSorted = [...col].sort((a, b) => a.level - b.level);
    const anchorLevels = new Set(colSorted.map((a) => a.level));

    /* ---- Caso 1: ≥2 anclas en la columna → la gramática, tal cual --------- */
    let built: Map<number, { text: string | null; moved: Lever[]; plateau: boolean; reason?: string }> | null =
      null;
    let basisByLevel = new Map<number, CellBasis>();
    let borrowedFrom: number | null | undefined;

    if (colSorted.length >= 2) {
      const rungs = buildLadder(
        colSorted.map((a) => ({ level: a.level, description: a.description })),
        { doctrine: opts.doctrine, levels, discipline: opts.discipline, cellZone: opts.cellZone },
      );
      built = new Map();
      const lo = colSorted[0].level;
      const hi = colSorted.at(-1)!.level;
      for (const r of rungs) {
        built.set(r.level, {
          text: r.description,
          moved: r.moved,
          plateau: r.isPlateau,
          reason: r.reason,
        });
        basisByLevel.set(r.level, r.level > lo && r.level < hi ? "interpolacion" : "extrapolacion");
      }
    } else if (colSorted.length === 1 && gdoc.allowBorrowedRamp) {
      /* ---- Caso 2: 1 ancla → pedir prestada la pendiente ------------------
       * Preferimos una rampa que NO sea de esta misma columna (no hay: solo
       * tiene un ancla) y, entre las que hay, la de columna propia antes que
       * la cruzada — `findRamps` ya las devuelve en ese orden.                */
      const donor = donors[0];
      if (donor) {
        const applied = applyRamp(colSorted[0], donor, levels, doc);
        built = new Map();
        basisByLevel = new Map();
        for (const [l, r] of applied) {
          built.set(l, { text: r.text, moved: r.moved, plateau: r.plateau });
          basisByLevel.set(l, "rampa-hermana");
        }
        borrowedFrom = donor.variation;
      }
    }

    for (let l = levels.from; l <= levels.to; l++) {
      const anchor = colSorted.find((a) => a.level === l);
      if (anchor) {
        /*
         * Su texto NUNCA se descarta ni se corrige — es contenido del
         * entrenador. Pero sí se MIDE contra el guardarraíl y se avisa: si el
         * entreno que importa ya trae un descanso por debajo del piso de su
         * zona, todo lo que se derive de él lo hereda. Es literalmente lo que
         * pasó con la familia de nado Z3 (bloques 512/524-532), que acabó con
         * descansos negativos en los 10 niveles.
         */
        const own = checkRung(anchor.description, opts, l);
        cells.push({
          level: l,
          variation: v,
          description: readShape(anchor.description).text,
          confidence: "ancla",
          basis: "ancla",
          moved: [],
          isPlateau: false,
          warnings: own.fatal ? [own.fatal, ...own.warnings] : own.warnings,
        });
        continue;
      }

      let b = built?.get(l);
      let viaVariationAxis = false;
      if (!b || !b.text) {
        // Segunda oportunidad: ¿lo sabe el eje de VARIACIÓN para esta casilla?
        const alt = fromVariationAxis.get(`${l}|${v}`);
        if (alt) {
          b = { text: alt.text, moved: alt.moved, plateau: alt.plateau };
          viaVariationAxis = true;
        }
      }
      if (!b || !b.text) {
        cells.push({
          level: l,
          variation: v,
          description: null,
          confidence: "vacia",
          basis: "ninguna",
          moved: [],
          isPlateau: false,
          warnings: [],
          reason:
            built?.get(l)?.reason ??
            (colSorted.length === 0
              ? "no hay ningún entreno suyo en esta variación, y ninguna forma conocida llega hasta aquí: por el eje de variación cambia la FORMA (63% de las columnas contiguas), y una gramática de números no la inventa"
              : colSorted.length === 1
                ? "una sola ancla en la columna y ninguna rampa legible de la que copiar la pendiente"
                : "las anclas no comparten forma: cambio de esqueleto, fuera del alcance de la gramática de números"),
        });
        continue;
      }

      /* ---- Guardarraíles ------------------------------------------------- */
      const check = checkRung(b.text, opts, l);
      if (check.fatal) {
        cells.push({
          level: l,
          variation: v,
          description: null,
          confidence: "vacia",
          basis: "ninguna",
          moved: b.moved,
          isPlateau: b.plateau,
          warnings: check.warnings,
          reason: `descartado por guardarraíl: ${check.fatal}`,
        });
        continue;
      }

      const warnings = [...check.warnings];
      const basis: CellBasis = viaVariationAxis ? "eje-variacion" : (basisByLevel.get(l) ?? "extrapolacion");
      let confidence: CellConfidence = "propuesta";
      let reason: string | undefined;

      if (basis === "eje-variacion") {
        confidence = "dudosa";
        reason =
          "construido recorriendo el eje de VARIACIÓN, no el de nivel: solo el 37% de las variaciones contiguas comparten forma, así que aquí el motor va más a ciegas";
      } else if (basis === "rampa-hermana") {
        confidence = "dudosa";
        reason =
          borrowedFrom === null || borrowedFrom === undefined
            ? "pendiente copiada de otra columna de la celda: en ésta solo hay un entreno suyo"
            : `pendiente copiada de la variación ${borrowedFrom}: en esta columna solo hay un entreno suyo`;
      } else {
        const nearest = Math.min(...[...anchorLevels].map((al) => Math.abs(al - l)));
        if (nearest > gdoc.trustedSpan) {
          confidence = "dudosa";
          reason = `a ${nearest} peldaños del ancla más cercana: el acierto medido cae al alejarse`;
        }
      }

      /* ---- Contraste de volumen contra su ×1,20 --------------------------- */
      const mine = workAmountOf(b.text, opts);
      const ref = colSorted
        .map((a) => ({ level: a.level, work: workAmountOf(a.description, opts) }))
        .filter((x): x is { level: number; work: number } => x.work !== null)
        .sort((a, b2) => Math.abs(a.level - l) - Math.abs(b2.level - l))[0];
      if (mine !== null && ref && ref.work > 0) {
        const expected = ref.work * Math.pow(doc.volumeStepRatio, l - ref.level);
        const drift = mine / expected;
        if (drift > gdoc.volumeDriftFactor || drift < 1 / gdoc.volumeDriftFactor) {
          warnings.push(
            `volumen ${Math.round(mine)} frente a ${Math.round(expected)} que predice su ×${doc.volumeStepRatio} desde N${ref.level}`,
          );
          if (confidence === "propuesta") {
            confidence = "dudosa";
            reason = "el volumen se sale del ritmo con el que él sube de peldaño";
          }
        }
      }

      cells.push({
        level: l,
        variation: v,
        description: b.text,
        confidence,
        basis,
        moved: b.moved,
        isPlateau: b.plateau,
        warnings,
        reason,
        borrowedFrom: basis === "rampa-hermana" ? borrowedFrom : undefined,
      });
    }
  }

  const counts: Record<CellConfidence, number> = { ancla: 0, propuesta: 0, dudosa: 0, vacia: 0 };
  for (const c of cells) counts[c.confidence]++;

  /* --- Prosa para la pantalla: qué pudo y qué no ------------------------- */
  if (anchorVariations.length > 1 && anchors.length <= anchorVariations.length) {
    notes.push(
      `Los ${anchors.length} entrenos están en variaciones distintas (${anchorVariations.join(", ")}): ninguna columna tiene dos, así que no hay pendiente propia en ninguna. Todo lo propuesto es pendiente prestada.`,
    );
  }
  if (anchorVariations.length === 1 && anchors.length >= 2) {
    const ls = [...new Set(anchors.map((a) => a.level))].sort((a, b) => a - b);
    const gaps = ls.slice(1).map((x, i) => x - ls[i]);
    if (gaps.every((g) => g === 1)) {
      notes.push(
        `Los ${anchors.length} entrenos son niveles seguidos (N${ls.join(", N")}). Medido sobre 269 escaleras suyas, tres peldaños seguidos aciertan el 4% — porque su N2 repite al N1 el 87% de las veces, así que los tres son UN dato, no tres. Repartidos (N1, N4, N7, N10) el acierto sube al 32%.`,
      );
    }
  }
  if (counts.vacia > 0) {
    notes.push(
      `${counts.vacia} casillas se quedan en blanco a propósito. El 29% de sus transiciones cambian la FORMA, no los números, y este motor no las inventa.`,
    );
  }

  return { cells, counts, notes };
}

/**
 * Sugiere en qué variación cae un entreno recién pegado, comparando su forma
 * con la de las columnas que ya existen en la celda. Si su forma coincide con
 * la de una columna, es esa columna; si no, es una columna NUEVA.
 *
 * Devuelve `null` para "no hay con qué comparar".
 */
export function suggestVariation(
  description: string,
  siblings: readonly GridAnchor[],
): { variation: number; isNew: boolean; matchedLevel: number | null } | null {
  const key = readShape(description).shapeKey;
  const text = readShape(description).text;
  let best: { variation: number; matchedLevel: number | null } | null = null;
  for (const s of siblings) {
    const sk = readShape(s.description);
    if (sk.text === text) return { variation: s.variation, isNew: false, matchedLevel: s.level };
    if (sk.shapeKey === key && best === null) best = { variation: s.variation, matchedLevel: null };
  }
  if (best) return { ...best, isNew: false };
  if (siblings.length === 0) return null;
  const used = new Set(siblings.map((s) => s.variation));
  let v = 1;
  while (used.has(v)) v++;
  return { variation: v, isNew: true, matchedLevel: null };
}

export type { Slot, WorkoutShape };
