/**
 * DUREZA de un entreno a volumen-en-zona constante.
 *
 * El problema, en palabras del coach: sus 10 peldaños de una celda entregan
 * "el mismo volumen en zona pero en formas diferentes" — y no cuestan lo
 * mismo. Hace falta pesar esa diferencia para (a) elegir qué peldaño toca
 * cada semana y (b) situar un entreno de referencia en la escala ("¿este es
 * de base, intermedio o el último?").
 *
 * Sus dos mecánicas, ambas literales en su Excel y ambas a volumen en zona
 * constante, dan las DOS dimensiones que medimos:
 *
 *   DENSIDAD       8x3'Z4 r=2' → r=1'50" → … → r=30"
 *                  el trabajo se congela y el descanso se estrangula.
 *                  Medida: fracción del tiempo TOTAL que se pasa en zona.
 *                  0,60 → 0,86 en el ejemplo.
 *
 *   CONTINUIDAD    9x2' → 7x2'30 → 6x3' → 3x6' → 2x9' → 18' seguidos
 *                  el trabajo se junta en trozos cada vez más grandes.
 *                  Medida: fracción del trabajo que va en el trozo más largo.
 *                  0,11 → 1,00 en el ejemplo.
 *
 * Las dos suben con la dificultad y las dos viven en [0,1], así que se
 * combinan sin escalas arbitrarias. NO se ponderan a ojo: los pesos se
 * contrastan contra el ORDEN QUE EL PROPIO COACH dio a sus 255 escaleras
 * completas (script scripts/eval/hardness-validate.ts) — su orden es la
 * verdad, esto solo intenta reproducirlo.
 *
 * Trabaja sobre `workouts.structure`, no sobre el texto: la estructura ya
 * tiene duraciones, zonas y anidamiento resueltos.
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/** Un tramo plano de trabajo en la zona objetivo, ya con repeticiones aplicadas. */
interface FlatSegment {
  /** true si cuenta como trabajo EN la zona objetivo. */
  inZone: boolean;
  /** Dosis del tramo, en la unidad dominante del entreno (s o m). */
  amount: number;
  /**
   * true si el tramo tenía su dosis en la OTRA unidad (un descanso en tiempo
   * dentro de una sesión en metros). No suma, pero corta la racha.
   */
  crossUnit?: boolean;
}

export interface HardnessMetrics {
  /**
   * Unidad en la que está medido este entreno. La natación y buena parte de
   * carrera van en METROS y no se convierten a tiempo (haría falta el ritmo
   * del atleta, que el catálogo no fija a propósito) — pero densidad y
   * continuidad se calculan igual de bien en metros, así que se miden en su
   * propia unidad en vez de descartarlos.
   */
  unit: "s" | "m" | null;
  /**
   * false cuando el entreno mezcla unidades (trabajo en metros con descansos
   * en tiempo, la notación normal del coach): la recuperación queda
   * infravalorada y `density` sale inflada. En ese caso `hardness` se apoya
   * SOLO en `continuity`, que sigue siendo exacta.
   */
  densityReliable: boolean;
  /** Trabajo en la zona objetivo, en `unit`. */
  zoneSeconds: number;
  /** Fuera de la zona (descansos y tramos de zona menor), en `unit`. */
  recoverySeconds: number;
  /** Tramo continuo más largo en zona, en `unit`. */
  longestBoutSeconds: number;
  /** Nº de trozos separados en zona. */
  pieces: number;
  /**
   * DENSIDAD ∈ [0,1]: zona / (zona + recuperación). 1 = sin descanso.
   * Capta la mecánica de "estrangular el descanso".
   */
  density: number;
  /**
   * CONTINUIDAD ∈ [0,1]: trozo más largo / trabajo total en zona.
   * 1 = una sola pieza continua. Capta la mecánica de "juntar los trozos".
   */
  continuity: number;
  /**
   * DUREZA ∈ [0,1]: media de las dos. Ponderación 50/50 por defecto — la
   * valida (o la corrige) el contraste contra el orden real del coach.
   */
  hardness: number;
  /** false si la estructura no permite medir (sin duraciones, ver notas). */
  measurable: boolean;
}

/** Pesos de la combinación. Expuestos para poder recalibrarlos con datos. */
export interface HardnessWeights {
  density: number;
  continuity: number;
}

/**
 * ENTRENOS MIXTOS — hipótesis probada y DESCARTADA con datos.
 *
 * Muchas sesiones combinan dos zonas duras: `4x(60"Z6 r'=60"Z1 + 40"Z7) R'=3'`
 * es Z6 Y Z7. Contando solo la zona más alta (Z7) como trabajo, ese minuto a
 * Z6 cuenta como recuperación — que parecía un error obvio, porque un minuto
 * a Z6 no es descansar. La hipótesis era que contar la zona adyacente como
 * trabajo arreglaría esas escaleras (eran las que peor reproducían el orden
 * del coach, ρ≈0,48).
 *
 * Se midió. Es FALSA, y de forma rotunda (163 escaleras, de ellas 25 mixtas;
 * scripts/eval/hardness-validate.ts):
 *
 *   tolerancia 0 (solo la zona exacta) → todas 0,673 · MIXTAS 0,669
 *   tolerancia 1 (la adyacente cuenta) → todas 0,636 · MIXTAS 0,426
 *   tolerancia 2                       → todas 0,637 · MIXTAS 0,426
 *
 * La lectura de método: en un entreno mixto el coach PROGRESA LA ZONA ALTA;
 * el tramo de la zona inferior es sostén/andamio, no la dosis que mueve. Al
 * meterlo en el saco del trabajo, todos los peldaños se parecen y la medida
 * pierde la capacidad de distinguirlos — que es justo lo contrario de lo que
 * se buscaba.
 *
 * El parámetro se conserva (ya está medido y podría servir para otra
 * disciplina o para un análisis puntual), pero el DEFECTO es 0: solo la zona
 * objetivo es trabajo.
 */
export const DEFAULT_WORK_TOLERANCE = 0;

/**
 * CALIBRADOS contra el orden real del coach (163 escaleras completas de su
 * catálogo, scripts/eval/hardness-validate.ts): barriendo el peso, el que
 * mejor reproduce su criterio es ~0,3 densidad / 0,7 continuidad. Es decir:
 * en su cabeza pesa MÁS juntar los trozos que estrangular el descanso.
 *
 * Se probó una tercera dimensión (el volumen en zona, la R3 del histórico) y
 * NO mejora: el mejor peso para ella sale 0. Coherente con su regla — dentro
 * de una celda el volumen en zona es constante por diseño y lo que progresa
 * es la forma.
 */
export const DEFAULT_HARDNESS_WEIGHTS: HardnessWeights = {
  density: 0.3,
  continuity: 0.7,
};

/**
 * Zona objetivo de un entreno: la de MAYOR intensidad que aparece. Es la que
 * da nombre a la celda (una sesión "Z4" tiene tramos Z1 de recuperación, pero
 * es una sesión de Z4). Devuelve null si ningún tramo declara zona.
 */
export function inferTargetZone(structure: WorkoutStructure): string | null {
  let best: number | null = null;
  const visit = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.children) visit(s.children);
      const z = s.target?.zone;
      if (typeof z === "string") {
        const n = zoneRank(z);
        if (n !== null && (best === null || n > best)) best = n;
      }
    }
  };
  visit(structure.steps ?? []);
  return best === null ? null : `Z${best}`;
}

/** "Z4" → 4. Devuelve null para cualquier otra cosa. */
function zoneRank(zone: string): number | null {
  const m = /^Z(\d+)$/i.exec(zone.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Aplana la estructura a tramos, aplicando las repeticiones. Cada repetición
 * de un `repeat` se expande de verdad (no se multiplica el total) porque el
 * TROZO MÁS LARGO depende de si los tramos son consecutivos o no.
 *
 * NOTA sobre distancia: los tramos en metros (natación, series de carrera por
 * distancia) no se convierten a tiempo — haría falta el ritmo del atleta, que
 * es justo lo que el catálogo NO fija (los peldaños son zona-relativos). Para
 * esos, `measurable` sale false y la dureza se deja sin calcular en vez de
 * inventar un ritmo. Medir la mitad del catálogo bien es mejor que medirlo
 * todo mal.
 */
function flatten(
  steps: readonly Step[],
  targetZone: string,
  unit: "s" | "m",
  out: FlatSegment[],
  workTolerance: number,
): void {
  for (const s of steps) {
    if (s.type === "repeat" && s.children) {
      const reps = Math.max(1, s.reps ?? 1);
      for (let i = 0; i < reps; i++) flatten(s.children, targetZone, unit, out, workTolerance);
      continue;
    }
    if (s.children && s.children.length > 0) {
      flatten(s.children, targetZone, unit, out, workTolerance);
      continue;
    }
    // Un entreno se mide ENTERO en su unidad dominante: sumar metros con
    // segundos daría un número sin sentido.
    //
    // PERO un tramo en la OTRA unidad no se puede IGNORAR. `11x1000Z4 r=1'30"`
    // es trabajo en metros con descansos en tiempo — la notación normal del
    // coach. Al saltarse esos descansos, las 11 repeticiones se fusionaban en
    // una sola tirada continua sin recuperación: densidad 1,00 y continuidad
    // 1,00 en el 61% de los entrenos por distancia (536 de 881). Salían como
    // "escaleras planas" cuando en realidad estaban mal medidas.
    //
    // Solución: el tramo en la otra unidad NO suma dosis (no se puede) pero SÍ
    // CORTA la racha, que es su efecto real. Y marca la medida: con la
    // recuperación infravalorada, la densidad deja de ser fiable — la
    // continuidad, que solo depende de dónde se corta, sigue siendo exacta.
    const amount = unit === "s" ? (s.duration_s ?? 0) : (s.distance_m ?? 0);
    const otherUnitAmount = unit === "s" ? (s.distance_m ?? 0) : (s.duration_s ?? 0);
    if (amount <= 0) {
      if (otherUnitAmount > 0) out.push({ inZone: false, amount: 0, crossUnit: true });
      continue; // sin dosis en ninguna unidad: no es un tramo real
    }
    const zone = s.target?.zone;
    // Un `rest` explícito NUNCA es trabajo, diga la zona que diga. Para el
    // resto, cuenta como trabajo si su zona está a `workTolerance` escalones o
    // menos por debajo de la objetivo (ver DEFAULT_WORK_TOLERANCE: los mixtos).
    const targetRank = zoneRank(targetZone);
    const segRank = typeof zone === "string" ? zoneRank(zone) : null;
    const inZone =
      s.type !== "rest" &&
      segRank !== null &&
      targetRank !== null &&
      segRank <= targetRank &&
      targetRank - segRank <= workTolerance;
    out.push({ inZone, amount });
  }
}

/**
 * ¿En qué unidad está escrito este entreno? La que más dosis acumula. La
 * natación va siempre en metros y la bici siempre en minutos; carrera mezcla
 * según la zona (ver doctrina §2.7), y algún entreno suelto combina ambas.
 */
function dominantUnit(steps: readonly Step[]): "s" | "m" | null {
  let s = 0;
  let m = 0;
  const visit = (list: readonly Step[], mult: number) => {
    for (const st of list) {
      const k = st.type === "repeat" ? Math.max(1, st.reps ?? 1) : 1;
      if (st.children) visit(st.children, mult * k);
      s += (st.duration_s ?? 0) * mult;
      m += (st.distance_m ?? 0) * mult;
    }
  };
  visit(steps, 1);
  if (s === 0 && m === 0) return null;
  // Sin escala común entre unidades: gana la que tenga presencia. Si hay de
  // las dos, manda la del mayor número de tramos… que en la práctica es la
  // dominante en dosis dentro de su propia escala.
  return m > 0 && s === 0 ? "m" : s > 0 && m === 0 ? "s" : m > s ? "m" : "s";
}

/**
 * Mide la dureza de una estructura. `targetZone` opcional: si no se pasa, se
 * infiere como la zona más alta presente.
 */
export function measureHardness(
  structure: WorkoutStructure | null | undefined,
  opts?: { targetZone?: string; weights?: HardnessWeights; workTolerance?: number },
): HardnessMetrics {
  const empty: HardnessMetrics = {
    unit: null,
    densityReliable: false,
    zoneSeconds: 0,
    recoverySeconds: 0,
    longestBoutSeconds: 0,
    pieces: 0,
    density: 0,
    continuity: 0,
    hardness: 0,
    measurable: false,
  };
  if (!structure || !Array.isArray(structure.steps) || structure.steps.length === 0) return empty;

  const targetZone = opts?.targetZone ?? inferTargetZone(structure);
  if (!targetZone) return empty;

  const unit = dominantUnit(structure.steps);
  if (!unit) return empty;

  const flat: FlatSegment[] = [];
  flatten(structure.steps, targetZone, unit, flat, opts?.workTolerance ?? DEFAULT_WORK_TOLERANCE);
  if (flat.length === 0) return empty;

  let zoneSeconds = 0;
  let recoverySeconds = 0;
  let pieces = 0;
  let longestBout = 0;
  let currentBout = 0;
  let hasCrossUnit = false;
  for (const seg of flat) {
    if (seg.crossUnit) {
      // Dosis en la otra unidad: no suma, pero corta la racha (es un descanso
      // real). Deja la recuperación infravalorada → la densidad no es fiable.
      hasCrossUnit = true;
      currentBout = 0;
      continue;
    }
    if (seg.inZone) {
      if (currentBout === 0) pieces += 1;
      currentBout += seg.amount;
      zoneSeconds += seg.amount;
      if (currentBout > longestBout) longestBout = currentBout;
    } else {
      recoverySeconds += seg.amount;
      currentBout = 0; // el descanso corta la racha
    }
  }

  if (zoneSeconds <= 0) return empty;

  const total = zoneSeconds + recoverySeconds;
  const density = total > 0 ? zoneSeconds / total : 0;
  const continuity = longestBout / zoneSeconds;
  const w = opts?.weights ?? DEFAULT_HARDNESS_WEIGHTS;
  // Con descansos en la otra unidad la densidad está inflada (falta la
  // recuperación que no se pudo sumar). En ese caso la dureza se apoya SOLO en
  // la continuidad, que sí es exacta porque solo depende de dónde se corta.
  // Mentir con un número redondo sería peor que apoyarse en lo que sí se sabe.
  const densityReliable = !hasCrossUnit;
  const wSum = densityReliable ? w.density + w.continuity : w.continuity;
  const hardness =
    wSum > 0
      ? ((densityReliable ? density * w.density : 0) + continuity * w.continuity) / wSum
      : 0;

  return {
    unit,
    densityReliable,
    zoneSeconds,
    recoverySeconds,
    longestBoutSeconds: longestBout,
    pieces,
    density,
    continuity,
    hardness,
    measurable: true,
  };
}

/**
 * Dureza en la escala 1-10 que usa el coach (el índice del peldaño). Útil
 * para situar un entreno de referencia: "esto es un peldaño ~7".
 */
export function hardnessToRung(hardness: number): number {
  const clamped = Math.min(1, Math.max(0, hardness));
  return Math.min(10, Math.max(1, Math.round(clamped * 9) + 1));
}
