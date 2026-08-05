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
 *
 * LA ZONA DE LA CELDA (decisión del coach, 2026-08-05). El coach escribe la
 * zona UNA vez — en la coordenada de la celda — y muchas veces no la repite
 * en el texto (`18x50 c/1'` en nado Z7, `2x(3'+2'+1' r=1'30)` en carrera Z4).
 * Hasta hoy ese trabajo mudo contaba como recuperación EN SILENCIO: nado Z7
 * estaba ciega al 80 % (P0-5, revision-catalogo-2026-08-05.md). Decisión:
 * cuando una pieza de TRABAJO no lleva etiqueta de zona, la zona de la CELDA
 * alimenta la medida (`opts.cellZone`, ver `canInheritZone` para las reglas).
 * La herencia es de MEDIDA, no de espina: la `structure` del coach no se
 * reescribe — por eso vive AQUÍ y no en el parser ni en una normalización
 * previa (que fabricarían etiquetas que el coach nunca escribió), ni en
 * computeWorkoutHardnessPatch (que es una capa de traducción sin criterio
 * propio sobre qué es trabajo).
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
 * ¿Pueden los pasos de TRABAJO sin etiqueta de zona heredar la zona declarada
 * por el caller? (la decisión del coach del 2026-08-05: «la zona de la CELDA
 * alimenta la medida»).
 *
 * El criterio exacto — GUARD DE UNANIMIDAD, conservador a propósito:
 *
 *   1. Sin zona declarada (`cellZone`/`targetZone` en opts) NO hay herencia.
 *      La inferencia sola no basta: heredar la zona "inferida" de un texto
 *      mudo sería fabricar medida de la nada, y una llamada a secas debe
 *      medir exactamente igual que siempre.
 *   2. Se hereda SOLO si TODOS los pasos no-rest del entreno que declaran
 *      zona declaran EXACTAMENTE la del caller (vacuamente cierto si ninguno
 *      declara). Un solo paso de trabajo con OTRA zona — `4x300…Z6` en una
 *      celda Z5 (b69), las rotaciones multi-zona de bici Z6 (b155-164) — y no
 *      se hereda NADA: ahí el texto demuestra que etiqueta lo que quiere
 *      etiquetar, y el paso mudo es genuinamente ambiguo (¿técnica? ¿andamio?
 *      ¿la zona de la celda?). Mejor sin medir que mal medido.
 *   3. Una zona irreconocible (`"suave"`, texto libre) en un paso de trabajo
 *      también bloquea: no podemos verificar la unanimidad.
 *   4. Los `rest` no votan ni heredan (regla dura: un descanso es descanso,
 *      diga lo que diga su zona — el arreglo del P0-1 de ayer no se toca).
 *
 * El guard mira el árbol ENTERO, no solo el grupo de hermanos: un `4x25` mudo
 * anidado junto a un `100Z6` en celda Z7 es igual de ambiguo esté al lado o
 * un nivel más arriba, y la regla global es más fácil de razonar y de
 * auditar en SQL. Verificado contra el catálogo (2026-08-05): bloquea 46
 * filas ambiguas (b69-72, b155-164, b255-260) y desbloquea 434 mudas
 * unánimes (nado Z7 entera, bici Z8 entera, `10+9+…+1'` de carrera Z3…).
 */
function canInheritZone(steps: readonly Step[], declaredZone: string | undefined): boolean {
  if (!declaredZone) return false;
  const declaredRank = zoneRank(declaredZone);
  if (declaredRank === null) return false;
  let unanimous = true;
  const visit = (list: readonly Step[]) => {
    for (const s of list) {
      if (!unanimous) return;
      if (s.type !== "rest") {
        const z = s.target?.zone;
        // zoneRank(z) !== declaredRank cubre a la vez "otra zona" y "zona
        // irreconocible" (null !== número).
        if (typeof z === "string" && zoneRank(z) !== declaredRank) {
          unanimous = false;
          return;
        }
      }
      if (s.children) visit(s.children);
    }
  };
  visit(steps);
  return unanimous;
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
  inheritZone: boolean,
): void {
  for (const s of steps) {
    if (s.type === "repeat" && s.children) {
      const reps = Math.max(1, s.reps ?? 1);
      for (let i = 0; i < reps; i++) flatten(s.children, targetZone, unit, out, workTolerance, inheritZone);
      continue;
    }
    if (s.children && s.children.length > 0) {
      flatten(s.children, targetZone, unit, out, workTolerance, inheritZone);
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
    //
    // Un paso de trabajo SIN etiqueta de zona (target.zone ausente — puede
    // llevar pct/modificador, como el `al 100%` de bici Z8) hereda la zona
    // declarada por el caller si `canInheritZone` dio permiso (la decisión de
    // la zona de la celda, P0-5). Antes caía a `inZone=false` y contaba como
    // recuperación EN SILENCIO. Un paso con etiqueta que no parsea ("suave")
    // sigue fuera de zona, como siempre — la herencia es solo para los mudos.
    const targetRank = zoneRank(targetZone);
    const segRank = typeof zone === "string" ? zoneRank(zone) : null;
    const inZone =
      s.type !== "rest" &&
      (typeof zone !== "string"
        ? inheritZone
        : segRank !== null &&
          targetRank !== null &&
          segRank <= targetRank &&
          targetRank - segRank <= workTolerance);
    out.push({ inZone, amount });
    // La SALIDA de natación (`c/…` → `send_off_s`) lleva el descanso DENTRO
    // del ciclo: se nada la pieza y se ESPERA hasta el siguiente arranque. La
    // convención del repo es que el send-off NO emite paso `rest` (el
    // publicador ya cuenta la salida; un rest extra doblaría el descanso —
    // parser.test.ts «c/ (send_off) NO se confunde con /rest»), así que el
    // corte tiene que ocurrir AQUÍ. Sin él las repeticiones quedaban
    // adyacentes y se fundían: `9x100 Z7 c/4'` medido como 900 m SEGUIDOS a
    // Z7, dureza 1,000 — 74 peldaños de nado (P0-1, revisión 2026-08-05).
    // Ese descanso existe pero NO está cuantificado (depende del ritmo real
    // del atleta): mismo tratamiento que la dosis en la otra unidad — no
    // suma, corta la racha y deja la densidad sin fiar.
    if (typeof s.send_off_s === "number" && s.send_off_s > 0) {
      out.push({ inZone: false, amount: 0, crossUnit: true });
    }
  }
}

/**
 * ¿En qué unidad está escrito este entreno? La del TRABAJO. La natación va
 * siempre en metros y la bici siempre en minutos; carrera mezcla según la zona
 * (ver doctrina §2.7), y algún entreno suelto combina ambas.
 *
 * Los DESCANSOS no votan, y esa es la corrección importante. Comparar metros
 * con segundos no significa nada (son escalas distintas), así que un descanso
 * generoso escrito en tiempo podía "ganar" a un trabajo escrito en metros y
 * arrastrar todo el entreno a la unidad equivocada: entonces el trabajo cae en
 * la otra unidad, no suma nada, `zoneSeconds` sale 0 y el entreno se declara NO
 * MEDIBLE. Medido en el catálogo: 34 filas, todas series por distancia con
 * recuperación larga en tiempo (`3x75 Z7 r=1'30"` → 225 m de trabajo contra
 * 270 s de descanso, `2x(3x100Z8 r=2')R=5'Z1` → 600 m contra 1020 s). Con la
 * unidad tomada del trabajo, la recuperación en la otra unidad sigue tratándose
 * como siempre (no suma dosis pero CORTA la racha, ver `flatten`).
 *
 * Si no hay trabajo cuantificado se mira la estructura entera, para no perder
 * el caso degenerado de un entreno que solo tiene descansos.
 */
function dominantUnit(steps: readonly Step[]): "s" | "m" | null {
  const tally = (workOnly: boolean) => {
    let s = 0;
    let m = 0;
    const visit = (list: readonly Step[], mult: number) => {
      for (const st of list) {
        const k = st.type === "repeat" ? Math.max(1, st.reps ?? 1) : 1;
        if (st.children) visit(st.children, mult * k);
        if (workOnly && st.type === "rest") continue;
        s += (st.duration_s ?? 0) * mult;
        m += (st.distance_m ?? 0) * mult;
      }
    };
    visit(steps, 1);
    return { s, m };
  };

  let { s, m } = tally(true);
  if (s === 0 && m === 0) ({ s, m } = tally(false));
  if (s === 0 && m === 0) return null;
  // Sin escala común entre unidades: gana la que tenga presencia. Si el propio
  // TRABAJO mezcla las dos (raro), el desempate por magnitud sigue siendo
  // arbitrario — pero ya no puede decidirlo un descanso.
  return m > 0 && s === 0 ? "m" : s > 0 && m === 0 ? "s" : m > s ? "m" : "s";
}

/**
 * Mide la dureza de una estructura.
 *
 * - `targetZone` opcional: zona objetivo IMPUESTA por el caller — pisa la
 *   inferencia (así miden el generador de peldaños y las alternativas, que
 *   evalúan candidatos CONTRA la zona de su celda).
 * - `cellZone` opcional: la zona de la CELDA del catálogo
 *   (`workout_blocks.zone` → la pasan los caminos de PERSISTENCIA). NO pisa
 *   la inferencia — un entreno mixto se sigue midiendo contra su zona más
 *   alta, la doctrina de DEFAULT_WORK_TOLERANCE — pero (a) sirve de objetivo
 *   cuando el texto no declara ninguna zona, y (b) habilita la herencia de
 *   zona para pasos de trabajo mudos (`canInheritZone`).
 * - Sin ninguna de las dos, se infiere la zona más alta presente y NO hay
 *   herencia: una llamada a secas mide exactamente igual que siempre.
 */
export function measureHardness(
  structure: WorkoutStructure | null | undefined,
  opts?: {
    targetZone?: string;
    cellZone?: string;
    weights?: HardnessWeights;
    workTolerance?: number;
  },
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

  // Prioridad del objetivo: la imposición del caller > lo que el texto declara
  // > la celda como último recurso (un texto totalmente mudo en una celda
  // conocida — el corazón del P0-5). La celda NUNCA pisa la inferencia.
  const targetZone = opts?.targetZone ?? inferTargetZone(structure) ?? opts?.cellZone ?? null;
  if (!targetZone) return empty;

  const unit = dominantUnit(structure.steps);
  if (!unit) return empty;

  // La herencia se evalúa contra la zona DECLARADA por el caller (celda u
  // objetivo impuesto), nunca contra la inferida — ver canInheritZone.
  const inheritZone = canInheritZone(structure.steps, opts?.cellZone ?? opts?.targetZone);

  const flat: FlatSegment[] = [];
  flatten(
    structure.steps,
    targetZone,
    unit,
    flat,
    opts?.workTolerance ?? DEFAULT_WORK_TOLERANCE,
    inheritZone,
  );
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
