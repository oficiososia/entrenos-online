/**
 * Sin consumidor en producción a 2026-10-11: se conserva porque es doctrina
 * medida (doctrina-escalera.md §2.1-§2.2 y la firma del molde N8–N10) que hoy
 * solo aplica el test de `columna-nado-z6-mantenimiento.ts`; espera enchufe en
 * quien genere o valide escaleras de nado Z6.
 *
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
import { REPETICIONES_MAXIMAS } from "@/lib/workouts/ley-dura";
import { continuousCapFor } from "@/lib/workouts/tope-continuo";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

/** Tope de tramo continuo en nado Z6 (doctrina §2.1): el de la ley dura, leído de `continuousCapFor`. */
export const NADO_Z6_MAX_BOUT_M = continuousCapFor("natacion", "Z6", "m")!.cap;
/** Último peldaño en el que mandan los 25s/50s antes del escalón. */
export const LAST_LOW_RUNG = 3;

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
  rungs: readonly string[];
}

/**
 * Mide los diez peldaños de un nivel. Lanza en cuanto un texto no parsea
 * limpio o no es medible en metros: una escalera a medio medir no se propone.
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
  const problems: string[] = [];
  const at = (r: MeasuredRung) => `N${input.level} v${r.variationIndex}`;

  if (measured.length !== 10) {
    problems.push(`N${input.level}: ${measured.length} peldaños, se esperaban 10`);
    return problems;
  }

  for (const r of measured) {
    if (r.longestBoutMeters > NADO_Z6_MAX_BOUT_M) {
      problems.push(`${at(r)}: tramo continuo de ${r.longestBoutMeters} m (tope ${NADO_Z6_MAX_BOUT_M})`);
    }
    for (const rep of r.description.matchAll(/(\d+)\s*[x×]/gi)) {
      if (Number(rep[1]) > REPETICIONES_MAXIMAS) {
        problems.push(`${at(r)}: ${rep[1]} repeticiones (tope ${REPETICIONES_MAXIMAS})`);
      }
    }
    // Ni un peldaño de una sola pieza: esta columna NO remata en continuo.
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

  // Ningún texto repetido dentro del nivel.
  const seen = new Map<string, number>();
  for (const r of measured) {
    const prev = seen.get(r.description);
    if (prev) problems.push(`N${input.level}: v${r.variationIndex} repite el texto del v${prev}`);
    else seen.set(r.description, r.variationIndex);
  }

  return problems;
}
