/**
 * SALUD de la escalera de una celda del catálogo, y GEOMETRÍA de su curva de
 * dureza. Lógica pura, sin React y sin I/O — se prueba sola.
 *
 * Dos preguntas distintas que el coach hace mirando el catálogo:
 *
 *   1. «¿esta escalera progresa de verdad?»  → `classifyLadderHealth`
 *      Un veredicto por celda a partir de lo que YA está medido en BD
 *      (`workout_blocks.hardness_span` y `progression_mechanic`, migración
 *      20260802130000). No recalcula nada: la dureza se mide en
 *      `lib/workouts/hardness.ts` y se persiste; aquí solo se interpreta.
 *
 *   2. «¿por dónde sube, dónde está el salto, qué peldaño se sale?»
 *      → `buildLadderCurve`, que devuelve la curva NORMALIZADA a [0,1]×[0,1]
 *      para que el componente SVG solo tenga que multiplicar por su viewBox.
 *
 * Por qué la geometría vive aquí y no en el componente: es aritmética con
 * casos de borde de verdad (escalera plana, un solo peldaño, dureza nula,
 * celda vacía, huecos a mitad) y todos se verifican sin montar un DOM.
 */

import type { ProgressionMechanic } from "@/lib/workouts/hardness-metrics";

/* -------------------------------------------------------------------------- */
/* Parámetros de doctrina                                                      */
/* -------------------------------------------------------------------------- */

export interface LadderHealthThresholds {
  /**
   * Recorrido de dureza por debajo del cual la escalera «no se mueve».
   *
   * 0,02 NO es un número inventado: es EXACTAMENTE el umbral con el que
   * `classifyProgressionMechanic` (lib/workouts/hardness-metrics.ts) decide
   * que una escalera es `plana`. Usar otro aquí produciría el absurdo de una
   * celda pintada «progresa» y etiquetada `plana` por la BD.
   */
  planaMax: number;
  /**
   * Recorrido a partir del cual la escalera «progresa bien» (verde).
   *
   * 0,20 = el percentil 75 del catálogo real (241 bloques con recorrido
   * medido: p10 −0,019 · p25 0,016 · p50 0,071 · p75 0,200 · p90 0,860). Es
   * decir: verde = el cuarto superior de lo que el coach ya tiene hecho, no
   * un ideal teórico. En dureza absoluta significa que el último peldaño está
   * a un quinto de escala del primero.
   */
  sanaMin: number;
  /**
   * Desviación mínima respecto a la recta ideal para señalar un peldaño como
   * «se sale de la línea». Por debajo, la escalera se considera recta y NO se
   * marca nada: un chivato que salta siempre no informa.
   */
  outlierMin: number;
  /** Salto mínimo entre peldaños consecutivos para señalarlo como EL salto. */
  jumpMin: number;
}

/**
 * Valores por defecto. Son parámetros de doctrina, no constantes de código:
 * se pasan por argumento a todas las funciones para poder recalibrarlos con
 * datos sin tocar la lógica.
 */
export const LADDER_HEALTH_THRESHOLDS: LadderHealthThresholds = {
  planaMax: 0.02,
  sanaMin: 0.2,
  outlierMin: 0.05,
  jumpMin: 0.02,
};

/* -------------------------------------------------------------------------- */
/* Veredicto de salud                                                          */
/* -------------------------------------------------------------------------- */

/** Los cuatro estados del mapa de calor, en orden de mejor a peor. */
export const LADDER_HEALTH_ORDER = ["sana", "floja", "plana", "vacia"] as const;

export type LadderHealth = (typeof LADDER_HEALTH_ORDER)[number];

/**
 * Por QUÉ la celda tiene ese estado. Más fino que el color a propósito: una
 * escalera plana, una que retrocede y una que no se puede medir se pintan
 * igual de rojas pero NO son el mismo problema, y el coach necesita esa
 * distinción en el texto.
 */
export type LadderHealthReason =
  | "progresa"
  | "progresa-poco"
  | "plana"
  | "retrocede"
  | "sin-escalera"
  | "vacia";

export interface LadderHealthVerdict {
  health: LadderHealth;
  reason: LadderHealthReason;
  /** Recorrido de dureza tal cual está en BD (con signo). null = no medible. */
  span: number | null;
  mechanic: ProgressionMechanic | null;
  /** Nº de peldaños con texto de la celda. */
  rungs: number;
  /** Etiqueta corta que se PINTA en la celda: el recorrido, o `—` / `?`. */
  chip: string;
  /** Frase completa para `title` y `aria-label`. */
  label: string;
}

export interface LadderHealthInput {
  /** Nº de peldaños con texto. 0 ⇒ celda vacía (no hay bloque, o está en blanco). */
  rungs: number;
  /** `workout_blocks.hardness_span`. null cuando hay < 2 peldaños MEDIBLES. */
  span: number | null;
  /** `workout_blocks.progression_mechanic`. */
  mechanic: ProgressionMechanic | null;
}

/**
 * Recorrido formateado para caber en una celda de ~60px: sin el cero de la
 * izquierda y con dos decimales (`.38`, `−.05`, `0`).
 */
export function formatSpan(span: number): string {
  const rounded = Math.round(span * 100) / 100;
  if (rounded === 0) return "0";
  const sign = rounded < 0 ? "−" : "";
  const body = Math.abs(rounded).toFixed(2).replace(/^0/, "");
  return `${sign}${body}`;
}

/**
 * El veredicto de una celda. El orden de las reglas importa: «no se puede
 * medir» va ANTES que cualquier comparación numérica, y «retrocede» antes que
 * «plana» para no esconder una escalera que baja dentro del saco de las que
 * no se mueven.
 */
export function classifyLadderHealth(
  input: LadderHealthInput,
  thresholds: LadderHealthThresholds = LADDER_HEALTH_THRESHOLDS,
): LadderHealthVerdict {
  const { rungs, span, mechanic } = input;
  const base = { span, mechanic, rungs } as const;

  if (rungs <= 0) {
    return {
      ...base,
      health: "vacia",
      reason: "vacia",
      chip: "—",
      label: "Celda vacía — no hay entreno",
    };
  }

  if (span === null || !Number.isFinite(span)) {
    return {
      ...base,
      span: null,
      health: "plana",
      reason: "sin-escalera",
      chip: "?",
      label:
        rungs === 1
          ? "Sin escalera — un solo peldaño, no hay recorrido que medir"
          : `Sin escalera medible — ${rungs} peldaños, menos de 2 con estructura medible`,
    };
  }

  const spanText = formatSpan(span);

  if (span < -thresholds.planaMax) {
    return {
      ...base,
      health: "plana",
      reason: "retrocede",
      chip: spanText,
      label: `Retrocede — el último peldaño es MÁS blando que el primero (${spanText})`,
    };
  }

  if (Math.abs(span) <= thresholds.planaMax || mechanic === "plana") {
    return {
      ...base,
      health: "plana",
      reason: "plana",
      chip: spanText,
      label: `Plana — la escalera no progresa (recorrido ${spanText})`,
    };
  }

  if (span < thresholds.sanaMin) {
    return {
      ...base,
      health: "floja",
      reason: "progresa-poco",
      chip: spanText,
      label: `Progresa poco — recorrido ${spanText} (verde a partir de ${formatSpan(thresholds.sanaMin)})`,
    };
  }

  return {
    ...base,
    health: "sana",
    reason: "progresa",
    chip: spanText,
    label: `Progresa — recorrido de dureza ${spanText}`,
  };
}

/**
 * Conteo por estado, para la leyenda del mapa. Devuelve SIEMPRE las cuatro
 * claves (a 0 si no hay ninguna) para que la leyenda no cambie de tamaño al
 * cambiar de disciplina.
 */
export function countHealth(
  verdicts: readonly { health: LadderHealth }[],
): Record<LadderHealth, number> {
  const counts = { sana: 0, floja: 0, plana: 0, vacia: 0 } satisfies Record<
    LadderHealth,
    number
  >;
  for (const v of verdicts) counts[v.health] += 1;
  return counts;
}

/* -------------------------------------------------------------------------- */
/* Fiabilidad de la densidad                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Un peldaño con sus métricas persistidas (`workouts`, migración
 * 20260802130000). Todo nullable: una estructura no medible deja las nueve
 * columnas en NULL a propósito (información honesta, no un cero falso).
 */
export interface LadderRungMetrics {
  idx: number;
  hardness: number | null;
  density: number | null;
  continuity: number | null;
  pieces: number | null;
  recovery_amount: number | null;
}

/** Tolerancia de coma flotante para el ida y vuelta a `numeric` de Postgres. */
const EPS = 1e-9;

/**
 * ¿La DENSIDAD entró de verdad en la dureza de este peldaño?
 *
 * `measureHardness` marca `densityReliable=false` cuando el entreno mezcla
 * unidades (trabajo en metros con descansos en tiempo — la notación normal
 * del coach): la recuperación queda infravalorada, así que la dureza se apoya
 * SOLO en la continuidad. Ese booleano NO se persiste; se reconstruye:
 *
 *   a) `recovery_amount = 0` con `pieces > 1`. Sólido en una dirección: la
 *      racha únicamente se corta con un descanso (que sumaría recuperación) o
 *      con un tramo en la otra unidad (que no suma). Si hay varias piezas y
 *      cero recuperación, hubo mezcla de unidades. Contrastado contra BD:
 *      426 peldaños, CERO falsos positivos.
 *
 *   b) `hardness == continuity` con `density != continuity`. Es la fórmula al
 *      revés: con densidad fiable la dureza es 0,3·d + 0,7·c, y solo colapsa
 *      a la continuidad cuando la densidad se descarta. Pilla también los
 *      casos que (a) deja escapar — los que TAMBIÉN tienen descansos en la
 *      unidad buena, así que su `recovery_amount` no es 0.
 *
 * Contra la BD real: (a) sola marca 426 peldaños; (a)+(b) marcan 504 de 2.189
 * medibles (un 23%), sin ningún caso que (a) marque y (b) contradiga. Se
 * quedan fuera 245 peldaños con `density == continuity`, donde las dos
 * fórmulas dan el MISMO número y por tanto no hay nada que avisar.
 */
export function densityIsReliable(rung: LadderRungMetrics): boolean {
  const { hardness, density, continuity, pieces, recovery_amount } = rung;

  // Sin medida no hay nada que declarar poco fiable.
  if (hardness === null) return true;

  if (recovery_amount === 0 && pieces !== null && pieces > 1) return false;

  if (density !== null && continuity !== null) {
    const collapsedToContinuity = Math.abs(hardness - continuity) < EPS;
    const ambiguous = Math.abs(density - continuity) < EPS;
    if (collapsedToContinuity && !ambiguous) return false;
  }

  return true;
}

/* -------------------------------------------------------------------------- */
/* Geometría de la curva                                                       */
/* -------------------------------------------------------------------------- */

export interface LadderCurvePoint {
  /** Peldaño 1..N, tal cual viene (no se reindexa). */
  idx: number;
  /** Posición horizontal normalizada [0,1]. Con un único peldaño va centrado. */
  x: number;
  /** Posición vertical normalizada [0,1] = la dureza. SIN invertir (0 = suelo). */
  y: number;
  hardness: number | null;
  measured: boolean;
  /** false ⇒ la dureza de ESTE peldaño se apoya solo en la continuidad. */
  densityReliable: boolean;
  /** Desviación con signo respecto a la recta ideal primero→último. 0 si no medido. */
  deviation: number;
}

export interface LadderCurve {
  points: LadderCurvePoint[];
  /**
   * Tramos CONTIGUOS de peldaños medidos. Los huecos no se puentean: una
   * línea que atraviesa un peldaño sin medir insinúa un dato que no existe.
   */
  segments: LadderCurvePoint[][];
  measuredCount: number;
  /** Dureza del último medido − la del primero. null con menos de 2 medidos. */
  span: number | null;
  /** La recta ideal, en coordenadas normalizadas. null con menos de 2 medidos. */
  trend: { x1: number; y1: number; x2: number; y2: number } | null;
  /** El salto más grande entre peldaños medidos consecutivos. */
  biggestJump: { fromIdx: number; toIdx: number; delta: number } | null;
  /** El peldaño que MÁS se sale de la recta, si se sale lo suficiente. */
  outlier: { idx: number; deviation: number } | null;
  /** Peldaños cuya densidad no es fiable (ver `densityIsReliable`). */
  unreliableIdx: number[];
}

const EMPTY_CURVE: LadderCurve = {
  points: [],
  segments: [],
  measuredCount: 0,
  span: null,
  trend: null,
  biggestJump: null,
  outlier: null,
  unreliableIdx: [],
};

/**
 * Convierte los peldaños de una celda en la curva normalizada que pinta el
 * SVG. Nunca lanza: una celda vacía devuelve la curva vacía.
 *
 * El eje Y es ABSOLUTO (dureza 0..1), no autoescalado. Es deliberado: si cada
 * celda se escalara a su propio rango, una escalera que se mueve 0,01 se
 * vería igual de empinada que una que se mueve 0,9 — justo la mentira que
 * esta vista existe para deshacer.
 */
export function buildLadderCurve(
  rungs: readonly LadderRungMetrics[],
  thresholds: LadderHealthThresholds = LADDER_HEALTH_THRESHOLDS,
): LadderCurve {
  if (rungs.length === 0) return EMPTY_CURVE;

  const n = rungs.length;
  const xOf = (i: number) => (n === 1 ? 0.5 : i / (n - 1));

  const points: LadderCurvePoint[] = rungs.map((r, i) => ({
    idx: r.idx,
    x: xOf(i),
    y: r.hardness ?? 0,
    hardness: r.hardness,
    measured: r.hardness !== null && Number.isFinite(r.hardness),
    densityReliable: densityIsReliable(r),
    deviation: 0,
  }));

  const measured = points.filter((p) => p.measured);
  const unreliableIdx = points
    .filter((p) => p.measured && !p.densityReliable)
    .map((p) => p.idx);

  // Tramos contiguos de medidos — un `polyline` por tramo.
  const segments: LadderCurvePoint[][] = [];
  let current: LadderCurvePoint[] = [];
  for (const p of points) {
    if (p.measured) {
      current.push(p);
    } else if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length > 0) segments.push(current);

  if (measured.length < 2) {
    return {
      ...EMPTY_CURVE,
      points,
      segments,
      measuredCount: measured.length,
      unreliableIdx,
    };
  }

  const first = measured[0]!;
  const last = measured[measured.length - 1]!;
  const span = (last.hardness as number) - (first.hardness as number);
  const trend = { x1: first.x, y1: first.y, x2: last.x, y2: last.y };

  // Desviación de cada peldaño respecto a la recta ideal.
  const dx = trend.x2 - trend.x1;
  for (const p of points) {
    if (!p.measured) continue;
    const t = dx === 0 ? 0 : (p.x - trend.x1) / dx;
    p.deviation = p.y - (trend.y1 + t * (trend.y2 - trend.y1));
  }

  let outlier: LadderCurve["outlier"] = null;
  for (const p of points) {
    if (!p.measured) continue;
    if (Math.abs(p.deviation) < thresholds.outlierMin) continue;
    if (outlier === null || Math.abs(p.deviation) > Math.abs(outlier.deviation)) {
      outlier = { idx: p.idx, deviation: p.deviation };
    }
  }

  let biggestJump: LadderCurve["biggestJump"] = null;
  for (let i = 1; i < measured.length; i++) {
    const a = measured[i - 1]!;
    const b = measured[i]!;
    const delta = (b.hardness as number) - (a.hardness as number);
    if (Math.abs(delta) < thresholds.jumpMin) continue;
    if (biggestJump === null || Math.abs(delta) > Math.abs(biggestJump.delta)) {
      biggestJump = { fromIdx: a.idx, toIdx: b.idx, delta };
    }
  }

  return {
    points,
    segments,
    measuredCount: measured.length,
    span,
    trend,
    biggestJump,
    outlier,
    unreliableIdx,
  };
}
