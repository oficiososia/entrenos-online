/**
 * select-rung-by-hardness.ts — QUÉ PELDAÑO toca esta semana, medido en DUREZA.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EL FALLO QUE ESTO CIERRA
 * ─────────────────────────────────────────────────────────────────────────────
 * Hasta aquí la escalera semanal avanzaba UN ÍNDICE (`stepLadderByIndex`, abajo,
 * el paso de siempre): +1 en semana de carga, −1 en
 * descarga, tope arriba. Ese paso ignora lo que el peldaño CUESTA, y el catálogo
 * real demuestra que el índice y la dureza no tienen nada que ver. Dos celdas
 * medidas del plan real (block 8 y block 30, `workouts.hardness`):
 *
 *   carrera Z3 (bl.8)  0,04 0,05 0,08 0,11 0,13 0,16 0,21 0,53 0,63 1,00
 *   carrera Z4 (bl.30) 0,26 0,27 0,28 0,28 0,29 0,30 0,30 0,31 0,32 0,33
 *
 * En la primera, subir del peldaño 7 al 8 es +0,32 de dureza (brutal) y del 3 al
 * 4 es +0,03 (nada). En la segunda, TODA la escalera cabe en 0,067. El motor
 * viejo trataba los dos saltos igual — y por eso el plan real de 38 semanas se
 * pasaba la vida entre los peldaños 1 y 4 de bl.8 (recorrido de dureza
 * ENTREGADO: 0,064 sobre 0,958 disponibles) mientras en bl.30 cambiaba de
 * peldaño sin cambiar de dureza.
 *
 * Desde D4.3 la dureza está MEDIDA y PERSISTIDA (`workouts.hardness`,
 * `workout_blocks.hardness_span` — migración 20260802130000, medida
 * `lib/workouts/hardness.ts` calibrada contra el orden real del coach, Spearman
 * 0,652 en 163 escaleras). Este módulo la usa para elegir el peldaño por
 * OBJETIVO DE DUREZA en vez de por índice.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA REGLA, Y DE DÓNDE SALE CADA PIEZA
 * ─────────────────────────────────────────────────────────────────────────────
 *  1. VENTANA DE LA FASE (techo). Los peldaños se ordenan POR DUREZA y la fase
 *     dice qué fracción de ellos está permitida (`ceilingByPhase`): en base no
 *     se toca lo más duro. Además el peldaño MÁS DURO de la celda se reserva
 *     para pico (`topRungPhases`) y con cupo (`maxTopRungUses`): el histórico
 *     dice que lo más duro de una coordenada aparece una mediana de ~2,5 veces
 *     al AÑO ("se hará poco", palabras del coach). Rango, no umbral de dureza
 *     absoluto: es robusto a curvas degeneradas como la de bl.8, donde el 96%
 *     del recorrido vive en los 3 últimos peldaños.
 *
 *  2. PASO SEMANAL = recorrido de la VENTANA / semanas de CARGA del mesociclo.
 *     Es el "hardness_span repartido entre las semanas del bloque" — pero medido
 *     sobre lo que esta fase puede alcanzar, no sobre el recorrido total, porque
 *     si no el objetivo se sale de la ventana en la primera semana y satura (en
 *     bl.8/base el paso saldría 0,319 sobre una ventana de 0,12: la escalera
 *     saltaría del peldaño 1 al 6 de golpe). En pico la ventana ES la celda
 *     entera, así que ahí el paso coincide literalmente con `hardness_span/N`.
 *
 *  3. EL OBJETIVO ES ACUMULATIVO, no relativo a lo entregado. La semana n apunta
 *     a `objetivo(n-1) ± paso`, no a `dureza_entregada(n-1) ± paso`. Sin esto,
 *     una celda con una meseta (varios peldaños de la misma dureza) se queda
 *     CLAVADA para siempre: entrega la meseta, el objetivo vuelve a ser
 *     meseta+paso, y nunca acumula lo suficiente para salir. Con el objetivo
 *     acumulado, la intención rampa aunque el catálogo no pueda seguirla, y en
 *     cuanto hay un peldaño que la alcanza, se coge.
 *
 *  4. DESCARGA QUE BAJA DE VERDAD (doctrina-escalera.md §2.6, R5: el 82% de las
 *     escaleras reales terminan con freno). En REC/RECU/AJUSTE el objetivo BAJA
 *     y, además, hay una GARANTÍA DURA: si existe algún peldaño permitido
 *     estrictamente MENOS duro que el de la semana anterior, se entrega ese. No
 *     vale "bajar de índice" sin bajar de dureza — que es justo lo que pasaba en
 *     bl.30 (peldaño 3→2 = −0,01) y en bl.21 (10 peldaños, dureza 1,00 todos).
 *
 *  5. EMPATES Y HUECOS. Si ninguna dureza cuadra con el objetivo se coge la MÁS
 *     CERCANA y se devuelve el DESVÍO (`deviation`) más el porqué (`reason`,
 *     `rationale`). Nunca se falla en silencio. En empate manda la dirección de
 *     la semana: el peldaño contiguo hacia arriba en carga, hacia abajo en
 *     descarga (conserva la textura de consolidación de R1 cuando la dureza no
 *     sabe desempatar).
 *
 *  6. SIN DUREZA MEDIDA → EL COMPORTAMIENTO DE SIEMPRE. 170 de los 411 bloques
 *     del catálogo no tienen mecánica (menos de 2 peldaños medibles) y 18 son
 *     PLANOS (`hardness_span` 0). Ahí la dureza no puede discriminar y el paso
 *     cae a `stepLadderByIndex`, marcándolo en `mode:"index"` con su razón. No
 *     se rompe nada y se sabe por qué.
 *
 * PURO: sin Supabase, sin LLM, sin fechas. Genérico sobre `RungLike` para poder
 * testearlo sin arrastrar `CatalogBlockRow`.
 *
 * Doctrina: `docs/specs/autoria-directa-entrenador/doctrina-escalera.md`
 * (§1 los dos ejes del peldaño, §2.6 el freno final, §5.4 "los parámetros van en
 * config, no hardcodeados" — de ahí que TODO número de esta regla viva en
 * `HARDNESS_LADDER_DOCTRINE` y sea sobreescribible por llamada).
 */

import { formatNumber } from "@/lib/format";
import type { PlanPhase } from "./discipline-volume";

/* -------------------------------------------------------------------------- */
/* Entradas                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Lo mínimo que este módulo necesita saber de un peldaño. `CatalogBlockRow` lo
 * cumple, pero el módulo no lo importa: así se testea con fixtures de 3 campos.
 */
export interface RungLike {
  workoutId: number;
  /** `workouts.variation_index` (1..N). null/ausente ⇒ el peldaño no participa. */
  variationIndex?: number | null;
  /**
   * `workouts.hardness` ∈ [0,1] (medida de `lib/workouts/hardness.ts`).
   * null/ausente = NO MEDIBLE — información honesta, no un cero: ese peldaño
   * queda fuera del objetivo por dureza (no se puede apuntar a lo que no se
   * sabe medir), y si quedan menos de `minMeasuredRungs` medibles, la celda
   * entera cae al paso por índice.
   */
  hardness?: number | null;
}

/** Resultado del paso por ÍNDICE (el contrato histórico de la escalera). */
export interface LadderRungStep<T> {
  /** Peldaño ENTREGADO (base + desplazamiento por repetición). */
  rung: T;
  /** Peldaño de la SEMANA (la base, sin desplazamiento): es el que mueve el cursor. */
  weekVariationIndex: number;
}

/* -------------------------------------------------------------------------- */
/* Doctrina configurable                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Los VALORES de la regla. Doctrina §5.4: los parámetros de doctrina son
 * variables, no constantes escritas en el código. Todo lo de aquí se puede
 * sobreescribir por llamada (`RungSelectionInput.doctrine`) y, el día que exista
 * la tabla de doctrina, cargarse de BD sin tocar el algoritmo.
 */
export interface HardnessLadderDoctrine {
  /**
   * Fracción de los peldaños de la celda (ordenados POR DUREZA, de menos a más)
   * que la fase permite alcanzar. 0,6 en base = "solo los 6 más fáciles de 10".
   *
   * Por qué por RANGO y no por umbral de dureza: las curvas reales están muy
   * sesgadas (bl.8 mete 0,79 de sus 0,958 en los 3 últimos peldaños), así que
   * un techo "hMin + 0,6·span" dejaría pasar el peldaño 9 en base. El rango es
   * la lectura que hace el coach: "en base no le pongas los últimos".
   */
  ceilingByPhase: Readonly<Record<PlanPhase, number>>;
  /**
   * Fases en las que el peldaño MÁS DURO de la celda está permitido. Fuera de
   * ellas se retira del pool aunque el techo de la fase lo dejara pasar.
   */
  topRungPhases: readonly PlanPhase[];
  /**
   * Cuántas veces, como mucho, una misma celda entrega su peldaño más duro en
   * TODO el plan. Default 3 ≈ la mediana medida de ~2,5 apariciones al año de lo
   * más duro de una coordenada ("se hará poco"). El contador lo lleva el caller
   * (`topRungUses`), que es quien recorre el plan entero en orden.
   */
  maxTopRungUses: number;
  /** Cuánto BAJA el objetivo en semana de descarga, en múltiplos del paso semanal. */
  deloadDropSteps: number;
  /**
   * Semanas de carga que se asumen cuando el bloque no declara ninguna (bloque
   * de 1 semana, datos incompletos). Evita dividir por 0 y que el paso salga ∞.
   */
  minLoadWeeks: number;
  /**
   * Recorrido de dureza por debajo del cual la celda se considera PLANA (no hay
   * nada que progresar) y el paso cae al índice. 0,02 es el MISMO umbral con el
   * que `classifyProgressionMechanic` (lib/workouts/hardness-metrics.ts) declara
   * `progression_mechanic='plana'`: una sola definición de "esto no se mueve".
   */
  flatSpanThreshold: number;
  /**
   * Peldaños MEDIBLES mínimos para fiarse de la dureza. Con 2 puntos (y más si
   * uno es el tope reservado) el pool permitido se queda en uno y la escalera se
   * congelaría — peor que el índice, que al menos da variedad.
   */
  minMeasuredRungs: number;
  /**
   * Opciones mínimas que la ventana de la fase debe dejar. Si el techo dejara
   * menos, se ensancha a los `minWindowRungs` más fáciles (nunca hacia arriba:
   * la disciplina de fase se conserva, lo que se evita es la ventana de 1).
   */
  minWindowRungs: number;
  /** Tolerancia al comparar distancias al objetivo (empate práctico). */
  tieEpsilon: number;
}

export const HARDNESS_LADDER_DOCTRINE: HardnessLadderDoctrine = {
  ceilingByPhase: {
    base: 0.6,
    build: 0.85,
    peak: 1.0,
    // El taper FRENA (§2.6): se mantiene calidad pero no se estrena lo más duro.
    taper: 0.7,
    maintenance: 0.7,
    transition: 0.4,
  },
  topRungPhases: ["peak"],
  maxTopRungUses: 3,
  deloadDropSteps: 1,
  minLoadWeeks: 1,
  flatSpanThreshold: 0.02,
  minMeasuredRungs: 3,
  minWindowRungs: 2,
  tieEpsilon: 1e-6,
};

/* -------------------------------------------------------------------------- */
/* Salida                                                                      */
/* -------------------------------------------------------------------------- */

/** Cómo se eligió: por dureza medida, o por el índice de siempre. */
export type RungSelectionMode = "hardness" | "index";

/**
 * POR QUÉ salió ese peldaño. Códigos estables (para contar y para tests); el
 * texto para humanos va en `rationale`.
 */
export type RungSelectionReason =
  /** Primera vez que esta familia sale en el plan → suelo de la ventana. */
  | "estreno"
  /** Semana de carga: el objetivo subió un paso y había peldaño para alcanzarlo. */
  | "progresa"
  /** Semana de descarga: el objetivo bajó y se entregó un peldaño menos duro. */
  | "descarga"
  /** El objetivo chocó con el techo de la fase (o con el tope de la celda). */
  | "techo-fase"
  /** El objetivo chocó con el suelo de la ventana: ya no se puede bajar más. */
  | "suelo"
  /** Menos de `minMeasuredRungs` peldaños con dureza medida → paso por índice. */
  | "sin-dureza"
  /** Recorrido de dureza ≈ 0 (celda plana) → paso por índice. */
  | "celda-plana";

export interface RungSelection<T> {
  /** Peldaño ENTREGADO para esta ocurrencia (base + desplazamiento por repetición). */
  rung: T;
  /** Peldaño de la SEMANA (la base): el que mueve el cursor de la familia. */
  weekVariationIndex: number;
  mode: RungSelectionMode;
  reason: RungSelectionReason;
  /** Dureza a la que apuntaba la SEMANA. null en modo índice. */
  targetHardness: number | null;
  /** Dureza REAL del peldaño entregado. null si no es medible / modo índice. */
  deliveredHardness: number | null;
  /**
   * `deliveredHardness − targetHardness`. 0 = clavado, ≠0 = el catálogo no tenía
   * el peldaño que tocaba y se cogió el más cercano. NUNCA se falla en silencio:
   * este número es la señal de que la celda no da lo que el plan pide.
   */
  deviation: number | null;
  /** Objetivo de la SEMANA a guardar en el cursor (no el de esta ocurrencia). */
  weekTargetHardness: number | null;
  /** Paso semanal usado (recorrido de la ventana / semanas de carga). */
  step: number | null;
  /**
   * ¿La dureza ENTREGADA se movió en la dirección de la semana respecto a la de
   * la semana anterior? true = subió en carga / bajó en descarga; false = no se
   * movió (o fue al revés); null = no había semana anterior medible con la que
   * comparar. Separado de `reason` a propósito: `reason` es la INTENCIÓN, esto
   * es lo que el catálogo pudo entregar. Un `false` con `deviation` grande es la
   * señal de "esta celda no da lo que el plan pide".
   */
  advancedHardness: boolean | null;
  /** true si el peldaño de la SEMANA es el más duro de la celda (consume cupo). */
  usedTopRung: boolean;
  /** Peldaños con dureza medida en la celda (para telemetría honesta). */
  measuredRungs: number;
  /** Frase en español con los números — para logs, avisos y depuración. */
  rationale: string;
}

/** Entrada de `selectRungByHardness`. */
export interface RungSelectionInput<T extends RungLike> {
  /** Todos los peldaños de la escalera (familia × nivel). */
  rungs: readonly T[];
  /** ¿Es semana de descarga? (REC/RECU/AJUSTE — lo clasifica el caller.) */
  deload: boolean;
  /** Fase del mesociclo al que pertenece la semana. */
  phase: PlanPhase;
  /**
   * Semanas de CARGA del mesociclo (las que NO son descarga). Es el denominador
   * del paso: el recorrido de la ventana se reparte entre ellas.
   */
  loadWeeksInBlock: number;
  /** Posición 1-based de la semana dentro de su mesociclo (informativa). */
  weekInBlock?: number;
  /**
   * CUÁNTOS pasos semanales separan esta semana del ancla. Por defecto **1**,
   * que es el motor de siempre y no se toca: al sembrar, el cursor de la
   * familia arrastra el objetivo de la semana ANTERIOR
   * (`assignCatalogWorkouts` guarda `weekTargetHardness`), así que un paso por
   * semana YA acumula la rampa y multiplicar aquí la contaría dos veces.
   *
   * Lo pasa el caller que NO tiene cursor: "duplicar y progresar"
   * (`proyectarFila`) proyecta la MISMA semana base sobre cada semana destino,
   * así que su ancla es siempre h(P₀) y la distancia hay que decirla —
   * `weekInBlock − 1`. Sin esto las semanas 2 y 3 del bloque aterrizan en el
   * MISMO peldaño: una meseta donde el diseño pide una rampa
   * (docs/specs/semana-base-progresiones/propuesta.md §3.2).
   *
   * **0 es el caso literal "su peldaño exacto"**: el objetivo ES el ancla y, si
   * el peldaño anclado cabe en la ventana de la fase, se entrega ESE y no un
   * hermano que mida lo mismo (la pantalla lo promete con esas palabras). Si la
   * fase no lo admite, manda el techo y se declara `techo-fase`.
   */
  stepsFromAnchor?: number;
  /** Peldaño que esta familia entregó la última vez. null = estrena. */
  previousVariationIndex: number | null;
  /**
   * Objetivo de dureza de la última vez que esta familia salió. null = estrena,
   * o venía del modo índice: entonces se ancla en la dureza del peldaño anterior
   * si es medible, y si no, en el suelo de la ventana.
   */
  previousTargetHardness: number | null;
  /** Veces que esta celda YA entregó su peldaño más duro en este plan. */
  topRungUses?: number;
  /** Repetición dentro de la MISMA semana (0 = la primera). Da variedad. */
  occurrence?: number;
  /** Sobreescritura puntual de la doctrina (tests, A/B, futura tabla de config). */
  doctrine?: Partial<HardnessLadderDoctrine>;
  /**
   * `workout_blocks.hardness_span` persistido de la celda, si se conoce. Se usa
   * como recorrido de referencia SOLO cuando la ventana de la fase es la celda
   * entera; si es null, ≤0 o menor que el umbral de planitud se ignora y manda
   * el recorrido MEDIDO de la ventana. (El persistido es `último − primero` con
   * signo: en una escalera que pica a la mitad y baja sale ~0 o negativo, y con
   * él el paso sería 0 y la escalera se congelaría. Ver el comentario de la
   * columna en la migración 20260802130000.)
   */
  cellHardnessSpan?: number | null;
}

/* -------------------------------------------------------------------------- */
/* Paso por ÍNDICE (el de siempre) — fuente única                              */
/* -------------------------------------------------------------------------- */

/** Peldaños utilizables, ordenados por `variation_index` (desempate por id). */
function sortedRungs<T extends RungLike>(rungs: readonly T[]): T[] {
  return rungs
    .filter((r) => r.variationIndex != null)
    .sort((a, b) => a.variationIndex! - b.variationIndex! || a.workoutId - b.workoutId);
}

/**
 * UN PASO DE ESCALERA POR ÍNDICE (R1/R3/R5). Puro y determinista. Es el
 * algoritmo histórico de la escalera (vivía en assign-catalog-workouts.ts), movido
 * aquí para que exista UNA sola copia: el modo por dureza lo usa como red de
 * seguridad cuando la celda no está medida, y el bucle de asignación lo llama
 * directamente.
 *
 *   · `previousVariationIndex == null` → el peldaño MÁS BAJO (la escalera de un
 *     plan nuevo empieza abajo: la mediana del histórico es 21 días / 3-5
 *     peldaños, la escalera ES el mesociclo).
 *   · carga    → el inmediatamente POR ENCIMA; en el tope, se queda en el tope.
 *   · descarga → el inmediatamente POR DEBAJO; en el suelo, se queda abajo.
 *
 * `occurrence` desplaza por REPETICIÓN dentro de la misma semana (variedad, P1
 * it05 "el mismo rodaje ×36") sin mover el peldaño de la semana.
 */
export function stepLadderByIndex<T extends RungLike>(
  rungs: readonly T[],
  previousVariationIndex: number | null,
  deload: boolean,
  occurrence = 0,
  /**
   * CUÁNTOS peldaños separan esta semana del ancla. **1 por defecto** — el paso
   * de siempre, y el motor no cambia: al sembrar, el cursor de la familia ya
   * arrastra el peldaño de la semana anterior y un paso por semana acumula la
   * rampa solo. Lo pasa el caller SIN cursor ("duplicar y progresar", que
   * proyecta la misma semana base sobre cada destino): 0 = su peldaño exacto,
   * 2 = dos peldaños por encima del suyo. Ver `stepsFromAnchor`.
   */
  steps = 1,
): LadderRungStep<T> | null {
  const sorted = sortedRungs(rungs);
  if (sorted.length === 0) return null;
  const pasos = Math.max(0, Number.isFinite(steps) ? Math.floor(steps) : 1);

  let baseIdx: number;
  if (previousVariationIndex == null) {
    baseIdx = 0;
  } else if (deload) {
    // El más alto ESTRICTAMENTE por debajo del anterior; si no hay, el suelo.
    const below = sorted
      .map((r, i) => ({ r, i }))
      .filter((x) => x.r.variationIndex! < previousVariationIndex);
    baseIdx = below.length > 0 ? below[below.length - 1]!.i : 0;
  } else if (pasos === 0) {
    // Cero pasos = SU peldaño, tal cual. Si el anterior ya no está en la
    // escalera se cae al inmediatamente superior, que es lo mejor que hay.
    const atIdx = sorted.findIndex((r) => r.variationIndex === previousVariationIndex);
    const aboveIdx = sorted.findIndex((r) => r.variationIndex! > previousVariationIndex);
    baseIdx = atIdx >= 0 ? atIdx : aboveIdx >= 0 ? aboveIdx : sorted.length - 1;
  } else {
    // El más bajo ESTRICTAMENTE por encima del anterior, más los pasos que
    // falten; si no hay ninguno por encima, el tope.
    const aboveIdx = sorted.findIndex((r) => r.variationIndex! > previousVariationIndex);
    baseIdx = aboveIdx >= 0 ? Math.min(aboveIdx + pasos - 1, sorted.length - 1) : sorted.length - 1;
  }

  // La repetición dentro de la semana AFLOJA en descarga y aprieta en carga: si
  // en descarga se desplazara hacia arriba desharía el peldaño que la descarga
  // acaba de bajar (misma avería que en el paso por dureza, justo debajo).
  const offsetIdx = deload
    ? Math.max(baseIdx - Math.max(0, occurrence), 0)
    : Math.min(baseIdx + Math.max(0, occurrence), sorted.length - 1);
  return { rung: sorted[offsetIdx]!, weekVariationIndex: sorted[baseIdx]!.variationIndex! };
}

/* -------------------------------------------------------------------------- */
/* Paso por DUREZA                                                             */
/* -------------------------------------------------------------------------- */

/** ¿Es una dureza utilizable? (numérica, finita y dentro de [0,1]). */
function usableHardness(h: number | null | undefined): h is number {
  return typeof h === "number" && Number.isFinite(h) && h >= 0 && h <= 1;
}

/** Redondeo a 3 decimales SOLO para el texto del `rationale` (nunca para decidir). */
function fmt(n: number): string {
  return formatNumber(n, 3);
}

/**
 * Elige el peldaño de la semana por OBJETIVO DE DUREZA. Ver la cabecera del
 * módulo para la regla completa y de dónde sale cada pieza.
 *
 * Devuelve `null` SOLO si no hay ningún peldaño utilizable (ni siquiera para el
 * paso por índice) — el caller conserva entonces lo que eligió la rotación,
 * exactamente igual que antes.
 *
 * Nunca lanza: cualquier dato raro (dureza fuera de rango, semanas de carga 0,
 * fase desconocida) degrada a un comportamiento definido y lo declara en
 * `reason`/`rationale`.
 */
export function selectRungByHardness<T extends RungLike>(
  input: RungSelectionInput<T>,
): RungSelection<T> | null {
  const d: HardnessLadderDoctrine = { ...HARDNESS_LADDER_DOCTRINE, ...input.doctrine };
  const occurrence = Math.max(0, input.occurrence ?? 0);
  const sorted = sortedRungs(input.rungs);
  if (sorted.length === 0) return null;

  const measured = sorted.filter((r) => usableHardness(r.hardness));
  const measuredRungs = measured.length;

  /** Salida en modo ÍNDICE (celda sin dureza utilizable), con su porqué. */
  const byIndex = (reason: RungSelectionReason, rationale: string): RungSelection<T> | null => {
    const step = stepLadderByIndex(
      sorted,
      input.previousVariationIndex,
      input.deload,
      occurrence,
      // La meseta también existía aquí: una celda sin dureza medida o plana
      // avanzaba UN índice fuera cual fuera la semana del bloque.
      input.stepsFromAnchor,
    );
    if (!step) return null;
    return {
      rung: step.rung,
      weekVariationIndex: step.weekVariationIndex,
      mode: "index",
      reason,
      targetHardness: null,
      deliveredHardness: usableHardness(step.rung.hardness) ? step.rung.hardness : null,
      deviation: null,
      weekTargetHardness: null,
      step: null,
      advancedHardness: null,
      usedTopRung: false,
      measuredRungs,
      rationale,
    };
  };

  if (measuredRungs < d.minMeasuredRungs) {
    return byIndex(
      "sin-dureza",
      `celda con ${measuredRungs} peldaño(s) de dureza medida (mínimo ${d.minMeasuredRungs}): se avanza por índice, como antes`,
    );
  }

  // Peldaños ordenados POR DUREZA (desempate por peldaño: el más fácil primero).
  const byHardness = [...measured].sort(
    (a, b) => a.hardness! - b.hardness! || a.variationIndex! - b.variationIndex!,
  );
  const cellSpan = byHardness[byHardness.length - 1]!.hardness! - byHardness[0]!.hardness!;
  if (cellSpan < d.flatSpanThreshold) {
    return byIndex(
      "celda-plana",
      `celda PLANA: sus ${measuredRungs} peldaños medidos recorren ${fmt(cellSpan)} de dureza (umbral ${fmt(d.flatSpanThreshold)}); la dureza no puede distinguirlos, se avanza por índice`,
    );
  }

  // ── 1. VENTANA DE LA FASE ────────────────────────────────────────────────
  const ceilFrac = d.ceilingByPhase[input.phase] ?? 1;
  const topRung = byHardness[byHardness.length - 1]!;
  const topAllowed =
    d.topRungPhases.includes(input.phase) && (input.topRungUses ?? 0) < d.maxTopRungUses;
  const afterReserve = topAllowed ? byHardness : byHardness.slice(0, -1);
  const ceilCount = Math.max(1, Math.ceil(afterReserve.length * Math.min(1, Math.max(0, ceilFrac))));
  let window = afterReserve.slice(0, ceilCount);
  if (window.length < d.minWindowRungs) {
    window = afterReserve.slice(0, Math.min(afterReserve.length, d.minWindowRungs));
  }
  if (window.length === 0) window = [byHardness[0]!]; // jamás vacía

  const windowFloor = window[0]!.hardness!;
  const windowCeil = window[window.length - 1]!.hardness!;
  const windowSpan = windowCeil - windowFloor;

  // ── 2. PASO SEMANAL ──────────────────────────────────────────────────────
  // El recorrido que esta fase puede recorrer, repartido entre las semanas de
  // CARGA del bloque. `cellHardnessSpan` (el persistido) solo manda cuando la
  // ventana ES la celda entera — es la misma cifra, y así el número que ve el
  // coach en el catálogo y el que usa el motor son el mismo.
  const loadWeeks = Math.max(
    d.minLoadWeeks,
    Number.isFinite(input.loadWeeksInBlock) ? Math.floor(input.loadWeeksInBlock) : d.minLoadWeeks,
  );
  const persisted = input.cellHardnessSpan;
  const spanForStep =
    window.length === byHardness.length &&
    typeof persisted === "number" &&
    Number.isFinite(persisted) &&
    persisted > d.flatSpanThreshold
      ? persisted
      : windowSpan;
  const step = spanForStep / loadWeeks;

  // ── 3. OBJETIVO ACUMULATIVO ──────────────────────────────────────────────
  const prevRung =
    input.previousVariationIndex == null
      ? undefined
      : sorted.find((r) => r.variationIndex === input.previousVariationIndex);
  const prevHardness = usableHardness(prevRung?.hardness) ? prevRung!.hardness! : null;
  const anchor =
    typeof input.previousTargetHardness === "number" && Number.isFinite(input.previousTargetHardness)
      ? input.previousTargetHardness
      : prevHardness;

  // CUÁNTOS pasos hay del ancla a esta semana. 1 = el motor de siempre (el
  // cursor ya acumula). Se acota a las semanas de CARGA del bloque para que un
  // mesociclo más largo de la cuenta no se salga de la ventana — mismo criterio
  // que `strengthDoseForStep`, que acota en vez de ciclar.
  const steps = Math.max(
    0,
    Math.min(
      loadWeeks - 1 > 0 ? loadWeeks - 1 : 1,
      Number.isFinite(input.stepsFromAnchor) ? Math.floor(input.stepsFromAnchor!) : 1,
    ),
  );

  let reason: RungSelectionReason;
  let rawTarget: number;
  if (anchor == null) {
    rawTarget = windowFloor;
    reason = "estreno";
  } else if (input.deload) {
    rawTarget = anchor - step * d.deloadDropSteps;
    reason = "descarga";
  } else {
    rawTarget = anchor + step * steps;
    reason = "progresa";
  }
  const target = Math.min(windowCeil, Math.max(windowFloor, rawTarget));
  if (target !== rawTarget && reason !== "estreno") {
    reason = rawTarget > windowCeil ? "techo-fase" : "suelo";
  }

  // ── 4/5. ELECCIÓN: el más cercano al objetivo, con la dirección de la semana
  //        como criterio de desempate.
  const pick = (pool: readonly T[]): T => {
    let best = Infinity;
    for (const r of pool) best = Math.min(best, Math.abs(r.hardness! - target));
    const tied = pool.filter((r) => Math.abs(r.hardness! - target) <= best + d.tieEpsilon);
    const prevVi = input.previousVariationIndex;
    if (prevVi != null && !input.deload) {
      const up = tied.filter((r) => r.variationIndex! > prevVi);
      if (up.length > 0) return up.reduce((a, b) => (a.variationIndex! <= b.variationIndex! ? a : b));
      return tied.reduce((a, b) => (a.variationIndex! >= b.variationIndex! ? a : b));
    }
    if (prevVi != null && input.deload) {
      const down = tied.filter((r) => r.variationIndex! < prevVi);
      if (down.length > 0) return down.reduce((a, b) => (a.variationIndex! >= b.variationIndex! ? a : b));
    }
    return tied.reduce((a, b) => (a.variationIndex! <= b.variationIndex! ? a : b));
  };

  let base = pick(window);

  // PASO CERO = SU PELDAÑO, LITERAL. Cuando el caller declara que esta semana
  // está a cero pasos del ancla (semana 1 de "duplicar y progresar"), lo
  // prometido es "su peldaño exacto", no "uno que mida lo mismo": si el peldaño
  // anclado cabe en la ventana se entrega ESE, sin que el desempate "hacia
  // arriba" de `pick` lo cambie por un hermano de dureza idéntica. Si la fase no
  // lo admite manda el techo, que es lo que ya dice `reason`.
  if (steps === 0 && !input.deload && prevRung && window.includes(prevRung)) {
    base = prevRung;
  }

  // GARANTÍA DE DESCARGA (§2.6, R5): en semana de descarga la dureza BAJA de
  // verdad. Si hay algún peldaño permitido estrictamente por debajo del de la
  // semana pasada, se entrega ese aunque el "más cercano al objetivo" no lo sea.
  if (input.deload && prevHardness != null && base.hardness! >= prevHardness - d.tieEpsilon) {
    const below = window.filter((r) => r.hardness! < prevHardness - d.tieEpsilon);
    if (below.length > 0) {
      // El MÁS DURO de los que sí bajan (frenar, no desplomarse); en empate de
      // dureza, el peldaño más cercano al de la semana pasada.
      base = below.reduce((a, b) =>
        b.hardness! > a.hardness! ||
        (b.hardness! === a.hardness! && b.variationIndex! > a.variationIndex!)
          ? b
          : a,
      );
      reason = "descarga";
    } else {
      base = window[0]!;
      reason = "suelo";
    }
  }
  // Semana de carga con la ventana AGOTADA (no queda nada por encima): se
  // declara techo, aunque el objetivo no se hubiera salido por redondeo.
  if (
    !input.deload &&
    prevHardness != null &&
    base.hardness! <= prevHardness + d.tieEpsilon &&
    window.every((r) => r.hardness! <= prevHardness + d.tieEpsilon)
  ) {
    reason = "techo-fase";
  }

  // ── Desplazamiento por REPETICIÓN dentro de la semana (variedad, no escalón).
  //
  // EN DESCARGA LA REPETICIÓN AFLOJA, NO APRIETA. El desplazamiento siempre iba
  // HACIA ARRIBA, y eso deshacía la garantía de descarga justo encima: dos
  // sesiones idénticas en la misma semana de descarga daban una que bajaba y
  // otra que se quedaba donde estaba, bajo una cabecera que prometía que bajan
  // las dos. La garantía se aplicaba al peldaño BASE y la entrega la desandaba.
  // En una semana de descarga la variedad va hacia abajo, que es la única
  // dirección que la respeta por construcción: todo peldaño ≤ base es ≤ base,
  // y base ya es estrictamente menos duro que el de la semana pasada.
  const baseIdx = window.indexOf(base);
  const delivered = input.deload
    ? window[Math.max(baseIdx - occurrence, 0)]!
    : window[Math.min(baseIdx + occurrence, window.length - 1)]!;

  const usedTopRung = base.workoutId === topRung.workoutId;
  const deviation = delivered.hardness! - target;
  const advancedHardness =
    prevHardness == null
      ? null
      : input.deload
        ? base.hardness! < prevHardness - d.tieEpsilon
        : base.hardness! > prevHardness + d.tieEpsilon;

  const phaseNote =
    window.length < byHardness.length
      ? ` · ventana de ${input.phase}: ${window.length}/${byHardness.length} peldaños (hasta dureza ${fmt(windowCeil)}${topAllowed ? "" : ", tope reservado a pico"})`
      : ` · ventana completa (${byHardness.length} peldaños)`;
  const devNote =
    Math.abs(deviation) <= d.tieEpsilon
      ? "clavado"
      : `desvío ${deviation > 0 ? "+" : "−"}${fmt(Math.abs(deviation))}`;

  return {
    rung: delivered,
    weekVariationIndex: base.variationIndex!,
    mode: "hardness",
    reason,
    targetHardness: target,
    deliveredHardness: delivered.hardness!,
    deviation,
    weekTargetHardness: target,
    step,
    advancedHardness,
    usedTopRung,
    measuredRungs,
    rationale:
      `${reason}: objetivo de dureza ${fmt(target)} (paso ${fmt(step)} = recorrido ${fmt(spanForStep)} / ${loadWeeks} semana(s) de carga` +
      (input.deload || steps === 1 ? "" : ` × ${steps} paso(s) desde el ancla`) +
      `)${phaseNote} → peldaño ${delivered.variationIndex} con dureza ${fmt(delivered.hardness!)} (${devNote})`,
  };
}
