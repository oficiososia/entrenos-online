/**
 * Ley dura de una escalera de nado Z6, verificable sobre el texto.
 *
 * Recoge lo que la doctrina declara medido y lo que el molde de la columna
 * `natación × Z6 × mantenimiento` (bloques 142/143/144, mano del entrenador)
 * enseña como firma, para poder comprobarlo en cada `npm test` en vez de
 * confiar en la lectura de un humano:
 *
 *   1. Tope de tramo continuo: 100 m en nado Z6, jamás más
 *      (doctrina-escalera.md §2.1 — medido sobre 20 bloques).
 *   2. Menos de 30 repeticiones en cualquier serie (§2.2).
 *   3. Volumen de zona constante a lo largo de la escalera (`volumen_zona:
 *      "constante"` en la semántica de los tres niveles del molde).
 *   4. LA FIRMA de esta columna, literal de su `perilla`: «los 25s mandan en
 *      v1–v3 y se agotan, los 100s toman el mando de v4 en adelante; la dureza
 *      da un escalón y hace meseta — no hay continuo final».
 *
 * Es PURA: recibe textos, los parsea y los mide con las mismas herramientas
 * que el resto del catálogo. No sabe de base de datos.
 */

import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

/** Tope de tramo continuo en nado Z6 (doctrina §2.1). */
export const NADO_Z6_MAX_BOUT_M = 100;
/** Tope de repeticiones de la ley dura (doctrina §2.2). */
export const MAX_REPS = 30;
/** Último peldaño en el que mandan los 25s/50s antes del escalón. */
export const LAST_LOW_RUNG = 3;
/** La pieza más corta del repertorio de nado: la piscina. */
export const NADO_STEP_M = 25;

/**
 * QUÉ FORMA TIENE LA ESCALERA DE UN NIVEL. No es un gusto: sale de si la dosis
 * de la celda deja sitio para la gramática del molde.
 *
 * - `molde` — diez peldaños con la firma de N8–N10: dos o tres bloques, combos
 *   25/50/100, escalón en el v4, macro-descanso que sube al final. Necesita que
 *   quepan un 100 Y una cola detrás, y varias formas distintas de repartirlo:
 *   de 250 m para arriba.
 * - `rampa_corta` — la escalera de los niveles cuya dosis entera cabe en dos o
 *   tres piezas. NO es el molde encogido: es el calco del OTRO molde del
 *   entrenador, `natación × Z8 × mantenimiento` (bloques 261–266), que a 150 y
 *   200 m escribe TRES peldaños —`6x25 c/1’` · `3x50 c/2` · `3x75 c/3`— y los
 *   ordena por longitud de pieza a volumen fijo, sin descansos entre medias.
 *   Su eje es el de `direccion: 'hacia_continuo'` del contrato de la semántica:
 *   se funden las piezas hasta el seguido. Diez peldaños aquí serían las «filas
 *   degeneradas casi idénticas» contra las que avisa la ley del detector.
 */
export type LadderShape = "molde" | "rampa_corta";

/**
 * Las longitudes de pieza legales para una dosis: 25, 50, 75… hasta la menor
 * entre el tope de la zona y la dosis entera. Es lo que decide CUÁNTOS
 * peldaños distintos puede tener de verdad una `rampa_corta` — a 75 m hay tres
 * (25/50/75) y a 150 m hay cuatro (25/50/75/100), y no hay más que inventar.
 */
export function legalBoutLengths(doseMeters: number): number[] {
  const top = Math.min(NADO_Z6_MAX_BOUT_M, Math.floor(doseMeters / NADO_STEP_M) * NADO_STEP_M);
  const out: number[] = [];
  for (let m = NADO_STEP_M; m <= top; m += NADO_STEP_M) out.push(m);
  return out;
}

export interface MeasuredRung {
  variationIndex: number;
  description: string;
  structure: WorkoutStructure;
  structureStatus: string;
  /** Metros en Z6 (el trabajo de la zona de la celda). */
  zoneMeters: number;
  /** Metros fuera de zona: descansos Z1 y la cola Z5 del primer peldaño. */
  recoveryMeters: number;
  longestBoutMeters: number;
  pieces: number;
  hardness: number;
}

export interface LadderInput {
  level: number;
  doseMeters: number;
  /** Qué ley se le aplica. Ver `LadderShape`. */
  shape: LadderShape;
  rungs: readonly string[];
}

/**
 * Mide los peldaños de un nivel. Lanza en cuanto un texto no parsea limpio o
 * no es medible en metros: una escalera a medio medir no se propone.
 */
export function measureLadder(input: LadderInput): MeasuredRung[] {
  return input.rungs.map((description, i) => {
    const variationIndex = i + 1;
    const where = `N${input.level} v${variationIndex}`;
    const parsed = parseWorkoutDescription(description, "natacion");
    if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
      throw new Error(`${where} no parsea limpio (${parsed.status}): ${JSON.stringify(description)}`);
    }
    const m = measureHardness(parsed.structure, { cellZone: "Z6" });
    if (!m.measurable || m.unit !== "m") {
      throw new Error(`${where} no es medible en metros: ${JSON.stringify(description)}`);
    }
    return {
      variationIndex,
      description,
      structure: parsed.structure,
      structureStatus: parsed.status,
      zoneMeters: m.zoneSeconds,
      recoveryMeters: m.recoverySeconds,
      longestBoutMeters: m.longestBoutSeconds,
      pieces: m.pieces,
      hardness: m.hardness,
    };
  });
}

/**
 * Comprueba la ley sobre un nivel ya medido. Devuelve la lista de
 * infracciones (vacía = escalera legal), para que quien llame decida si
 * aborta o solo avisa.
 *
 * `volumeTolerance` es la holgura del volumen de zona frente a la dosis
 * nominal. El propio molde del entrenador oscila ±7 % (N8: 675 y 750 sobre
 * 700), así que 0,10 es holgado a propósito: la ley persigue escaleras rotas,
 * no decimales.
 */
export function checkLadderLaw(
  input: LadderInput,
  measured: readonly MeasuredRung[],
  volumeTolerance = 0.1,
): string[] {
  return [
    ...checkCommonLaw(input, measured),
    ...(input.shape === "rampa_corta"
      ? checkShortRampLaw(input, measured, volumeTolerance)
      : checkMouldLaw(input, measured, volumeTolerance)),
  ];
}

/** Lo que se le exige a CUALQUIER escalera de nado Z6, sea de la forma que sea. */
function checkCommonLaw(input: LadderInput, measured: readonly MeasuredRung[]): string[] {
  const problems: string[] = [];
  const at = (r: MeasuredRung) => `N${input.level} v${r.variationIndex}`;

  for (const r of measured) {
    if (r.longestBoutMeters > NADO_Z6_MAX_BOUT_M) {
      problems.push(`${at(r)}: tramo continuo de ${r.longestBoutMeters} m (tope ${NADO_Z6_MAX_BOUT_M})`);
    }
    for (const rep of r.description.matchAll(/(\d+)\s*[x×]/gi)) {
      if (Number(rep[1]) >= MAX_REPS) {
        problems.push(`${at(r)}: ${rep[1]} repeticiones (tope ${MAX_REPS - 1})`);
      }
    }
  }

  // Ningún texto repetido dentro del nivel.
  const seen = new Map<string, number>();
  for (const r of measured) {
    const prev = seen.get(r.description);
    if (prev) problems.push(`N${input.level}: v${r.variationIndex} repite el texto del v${prev}`);
    else seen.set(r.description, r.variationIndex);
  }

  return problems;
}

/**
 * La ley de la `rampa_corta` (N1 y N2), calcada del molde de Z8 · mantenimiento.
 *
 * Aquí NO se aplica la firma del molde grande —no hay escalón en el v4, ni
 * macro-descanso que suba, ni peldaño de zona mixta— porque ninguna de las tres
 * cabe en la dosis. Lo que sí se exige, y es lo que hace honesta a una escalera
 * de tres peldaños en vez de una de diez con relleno:
 *
 *   1. **Volumen exacto en todos.** El eje es la LONGITUD de la pieza; si
 *      además se moviera el volumen, el peldaño estaría subiendo por dos sitios
 *      a la vez y ya no se sabría cuál manda.
 *   2. **La pieza larga crece y no retrocede**, y la dureza con ella: es lo que
 *      significa `direccion: 'hacia_continuo'` — se funden las piezas.
 *   3. **La escalera está COMPLETA y no padeada**: usa exactamente las
 *      longitudes legales de su dosis (`legalBoutLengths`), ni una menos —sería
 *      dejarse un peldaño real— ni una más —no hay ninguna que inventar—.
 */
function checkShortRampLaw(
  input: LadderInput,
  measured: readonly MeasuredRung[],
  volumeTolerance: number,
): string[] {
  const problems: string[] = [];
  const at = (r: MeasuredRung) => `N${input.level} v${r.variationIndex}`;

  for (const r of measured) {
    const dev = Math.abs(r.zoneMeters - input.doseMeters) / input.doseMeters;
    if (dev > volumeTolerance) {
      problems.push(
        `${at(r)}: ${r.zoneMeters} m de Z6, fuera de ±${Math.round(volumeTolerance * 100)} % de ${input.doseMeters}`,
      );
    }
  }

  for (let i = 1; i < measured.length; i++) {
    const prev = measured[i - 1]!;
    const cur = measured[i]!;
    if (cur.longestBoutMeters < prev.longestBoutMeters) {
      problems.push(
        `${at(cur)}: la pieza baja de ${prev.longestBoutMeters} a ${cur.longestBoutMeters} m — ` +
          `en una rampa corta la pieza solo crece`,
      );
    }
    if (cur.hardness < prev.hardness) {
      problems.push(
        `${at(cur)}: la dureza baja de ${prev.hardness.toFixed(3)} a ${cur.hardness.toFixed(3)} — ` +
          `en una rampa corta no hay rotación que lo justifique`,
      );
    }
  }

  const legales = legalBoutLengths(input.doseMeters);
  const usadas = [...new Set(measured.map((r) => r.longestBoutMeters))].sort((a, b) => a - b);
  const faltan = legales.filter((m) => !usadas.includes(m));
  const sobran = usadas.filter((m) => !legales.includes(m));
  if (faltan.length > 0) {
    problems.push(
      `N${input.level}: la rampa se deja las piezas de ${faltan.join(", ")} m, que caben en ${input.doseMeters} m`,
    );
  }
  if (sobran.length > 0) {
    problems.push(
      `N${input.level}: la rampa usa piezas de ${sobran.join(", ")} m, que no son múltiplo de ${NADO_STEP_M} o no caben`,
    );
  }

  return problems;
}

/** La ley del molde de N8–N10: diez peldaños con su firma entera. */
function checkMouldLaw(
  input: LadderInput,
  measured: readonly MeasuredRung[],
  volumeTolerance: number,
): string[] {
  const problems: string[] = [];
  const at = (r: MeasuredRung) => `N${input.level} v${r.variationIndex}`;

  if (measured.length !== 10) {
    problems.push(`N${input.level}: ${measured.length} peldaños, se esperaban 10`);
    return problems;
  }

  // Ni un peldaño de una sola pieza: a esta escala la columna NO remata en continuo.
  for (const r of measured) {
    if (r.pieces < 3) {
      problems.push(`${at(r)}: solo ${r.pieces} piezas — la columna no consolida en continuo`);
    }
  }

  // Volumen de zona constante. El v1 queda fuera: es el peldaño de zona mixta
  // (su último tercio va en Z5), así que su Z6 está por debajo de la dosis a
  // propósito — se le exige estar en [60 %, 100 %] de ella.
  const opener = measured[0]!;
  if (opener.zoneMeters > input.doseMeters || opener.zoneMeters < input.doseMeters * 0.6) {
    problems.push(
      `${at(opener)}: el peldaño de zona mixta mide ${opener.zoneMeters} m de Z6 y debería quedar entre ` +
        `${Math.round(input.doseMeters * 0.6)} y ${input.doseMeters}`,
    );
  }
  for (const r of measured.slice(1)) {
    const dev = Math.abs(r.zoneMeters - input.doseMeters) / input.doseMeters;
    if (dev > volumeTolerance) {
      problems.push(
        `${at(r)}: ${r.zoneMeters} m de Z6, fuera de ±${Math.round(volumeTolerance * 100)} % de ${input.doseMeters}`,
      );
    }
  }

  // La firma: los 25/50 mandan hasta el v3, los 100 toman el mando en el v4.
  for (const r of measured.slice(0, LAST_LOW_RUNG)) {
    if (r.longestBoutMeters > 50) {
      problems.push(`${at(r)}: pieza de ${r.longestBoutMeters} m antes del escalón (v1–v${LAST_LOW_RUNG} van a 25/50)`);
    }
  }
  for (const r of measured.slice(LAST_LOW_RUNG)) {
    if (r.longestBoutMeters !== NADO_Z6_MAX_BOUT_M) {
      problems.push(`${at(r)}: pieza mayor de ${r.longestBoutMeters} m — del v4 en adelante mandan los 100`);
    }
  }

  // El escalón de dureza: el peor de la banda baja por debajo del mejor de la alta.
  const low = Math.max(...measured.slice(0, LAST_LOW_RUNG).map((r) => r.hardness));
  const high = Math.min(...measured.slice(LAST_LOW_RUNG).map((r) => r.hardness));
  if (low >= high) {
    problems.push(
      `N${input.level}: no hay escalón — la banda baja llega a ${low.toFixed(3)} y la alta arranca en ${high.toFixed(3)}`,
    );
  }

  return problems;
}
