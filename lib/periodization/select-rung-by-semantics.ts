/**
 * select-rung-by-semantics.ts — QUÉ PELDAÑO toca, según LO QUE ES esa celda.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EL FALLO QUE ESTO CIERRA
 * ─────────────────────────────────────────────────────────────────────────────
 * `selectRungByHardness` (D4.3) arregló un fallo real —el índice mentía, porque
 * no todos los peldaños cuestan igual— y lo arregló bien: RAMPA DE DUREZA con
 * techo por fase, cupo del peldaño top y descarga que baja de verdad. Pero lo
 * aplicaba a las 322 celdas del catálogo POR IGUAL, y 57 de ellas no son rampas:
 * son ROTACIONES. En una rotación el coach no progresa dureza — **rota formas al
 * mismo volumen**, y la dureza sube y baja ADREDE ("la celda de 16′ en Z6 de
 * natación sube y baja de dureza porque rota formas a volumen constante. No es
 * un dato roto", contrato §intro).
 *
 * Qué le pasaba a una rotación real bajo la rampa. Block 114 (nado Z6 ·
 * desarrollo_activar · N10), sus 10 peldaños MEDIDOS en BD:
 *
 *   v1 0,033 · v2..v10 0,067  ← nueve formas distintas que miden LO MISMO
 *
 * La rampa hace con eso lo único que puede hacer: como todo empata a 0,067, el
 * desempate "el contiguo hacia arriba" la convierte en un paseo por índice
 * 1→2→3→4→5… y en la semana de descarga la GARANTÍA DURA (§2.6/R5: "si existe
 * algún peldaño permitido estrictamente MENOS duro, se entrega ese") solo
 * encuentra uno —el v1, el único bajo la meseta— y la **desploma al v1**. Ciclo
 * tras ciclo el atleta recibe v1,v2,v3,v4,v5 → v1 → v1,v2,v3,v4,v5 → v1: cinco
 * de las diez formas, y siempre las mismas cinco. El repertorio existe y el
 * motor no lo usa.
 *
 * Y hay un segundo desajuste, transversal a los dos ejes: las 73 celdas
 * `volumen_zona: 'creciente'`. La medida de dureza está NORMALIZADA a
 * volumen-en-zona constante (`lib/workouts/hardness.ts` mide "lo que cuesta este
 * peldaño A VOLUMEN CONSTANTE"), así que en una celda cuyo eje real ES el
 * volumen la dureza es CIEGA por construcción — medido en el catálogo: nado Z6 ·
 * progresión da corr(vi, dureza) 0,11 con corr(vi, volumen) 0,97, y las columnas
 * de carrera Z6/Z7 dan −0,37…0,43 con 0,95–0,99. Elegir ahí por dureza es
 * elegir al azar respecto del eje que de verdad progresa, y puede RETROCEDER en
 * volumen (coger el peldaño 3 después del 7 porque mide más duro).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA BIFURCACIÓN, Y SU ORDEN DE PRECEDENCIA
 * ─────────────────────────────────────────────────────────────────────────────
 * Cuatro políticas. El orden importa y es este:
 *
 *  0. SIN SEMÁNTICA, o `confianza: 'baja'` → **fallback**: `selectRungByHardness`
 *     tal cual, sin tocar nada. 140 bloques no tienen el campo y 2 lo tienen con
 *     confianza baja (los 10 y 20, la columna que el coach declaró sin cerrar).
 *     Un dato ausente NUNCA puede cambiar el entreno que recibe el atleta.
 *
 *  1. `volumen_zona: 'creciente'` → **paso por ÍNDICE dentro de la ventana de
 *     fase**, mande lo que mande `direccion`. Porque en esas celdas el índice ES
 *     el eje: la correlación volumen↔índice es 0,89–0,99 (o sea, el peldaño n+1
 *     tiene más volumen en zona que el n, por construcción del material), y la
 *     dureza es ciega. El índice es la única elección MONÓTONA EN VOLUMEN que se
 *     puede hacer sin leer el `structure` de cada peldaño en runtime.
 *     Se aplica también a las 10 celdas `rotacion · creciente` (bici Z7 ·
 *     Mantenimiento, 225–234): ahí el índice lleva las dos cosas a la vez — cicla
 *     la mini-rampa 40″→45″→50″ tres veces Y suma repeticiones en la tercera
 *     vuelta. Rotar por variedad rompería el crecimiento; el índice lo respeta.
 *     La descarga baja un índice = baja volumen = baja carga. Correcto por
 *     construcción.
 *
 *  2. `direccion: 'rotacion'` (con volumen constante) → **política de VARIEDAD**,
 *     abajo. Ni rampa ni índice: el menos usado recientemente.
 *
 *  3. `direccion: 'hacia_continuo'` (con volumen constante) → **la rampa de
 *     siempre**, byte a byte. 249 celdas. Cero regresiones: este módulo no toca
 *     `selectRungByHardness` ni sus 31 tests.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA POLÍTICA DE ROTACIÓN, PIEZA A PIEZA
 * ─────────────────────────────────────────────────────────────────────────────
 *  R-1. NO SE ESCALA DUREZA. No hay objetivo, ni paso, ni acumulación. El
 *       resultado sale con `targetHardness: null` y `step: null` — no es que no
 *       se sepa: es que en esta celda esa pregunta no tiene respuesta.
 *
 *  R-2. SE ELIGE POR MENOS-USADO-RECIENTEMENTE (LRU) sobre el LEDGER de lo que
 *       esta familia ya entregó en este plan (`recentVariationIndexes`, en orden
 *       cronológico). Primero las formas nunca usadas; luego las de uso más
 *       antiguo. Es la traducción directa de "rota el repertorio sin repetir".
 *
 *  R-3. VENTANA DE ANTI-REPETICIÓN = el repertorio menos uno. No hay número
 *       mágico: una forma no vuelve hasta que han salido TODAS las demás. Con 10
 *       peldaños y ~1 sesión semanal eso es un ciclo de 10 semanas ≈ 2-3
 *       mesociclos. Configurable (`rotationWindowRungs`) por si el coach quiere
 *       ciclos más cortos. Es la misma idea que el anti-duplicado semanal de
 *       `assign-catalog-workouts.ts`, subida a escala de plan.
 *
 *  R-4. DESEMPATE DETERMINISTA POR SEMILLA. Entre formas empatadas en LRU
 *       (típicamente: todas las que aún no han salido) se entra por
 *       `seed % n` y se recorre la lista cíclicamente. La semilla es la MISMA
 *       que ya usa el resolutor por ordinal de sesión (`weekIndex + sessionIdx*37`),
 *       así que dos celdas distintas de la misma semana arrancan en formas
 *       distintas y regenerar el plan da exactamente lo mismo. Determinismo sin
 *       monotonía.
 *
 *  R-5. LA DESCARGA SIGUE BAJANDO. Rotar no exime de descargar. Dos mecanismos,
 *       y el segundo es el que de verdad muerde:
 *
 *       (a) PUERTA BLANDA: el pool se recorta a la mitad más suave por RANGO de
 *           dureza medida (`deloadSoftFraction`, 0,5), **empates incluidos**. Los
 *           empates se incluyen a propósito: en una meseta (block 114: nueve
 *           formas a 0,067) recortar por rango partiría el empate por número de
 *           peldaño, que es exactamente el criterio arbitrario que este módulo
 *           existe para no usar. Si el recorte no quita nada, no quita nada — y
 *           se DICE en el `rationale` en vez de fingir que se descargó.
 *
 *       (b) GARANTÍA ESTRICTA (el análogo directo de §2.6/R5 de la rampa): si el
 *           peldaño anterior está medido y en el pool hay alguno ESTRICTAMENTE
 *           más blando, la elección se restringe a esos. Aquí sí baja la carga de
 *           verdad, y la rotación sigue actuando DENTRO de ese subconjunto: en el
 *           block 144, con v6 (0,111) detrás, la descarga elige entre
 *           {v1 0,083 · v2 0,056 · v3 0,056} por LRU — baja Y varía. En el 114,
 *           con la meseta, el único estrictamente más blando es el v1 y sale el
 *           v1: correcto, ES la forma fácil de esa celda.
 *
 *       Si no hay nada más blando (ya se está en el suelo), se rota dentro del
 *       pool suave y se declara `rotacion-suelo`. Nunca se falla en silencio.
 *
 *  R-6. NO SE APLICA EL TECHO DE FASE DE LA RAMPA, y esto es una decisión, no un
 *       olvido. En una rampa "los últimos peldaños" son los duros y en base no se
 *       tocan. En una rotación el peldaño más duro no es un arma de pico: es UNA
 *       FORMA MÁS entre iguales, y su dureza medida es en buena parte artefacto
 *       (el catálogo tiene esas celdas marcadas `za_falsos_parser` /
 *       `h_falsos_parser` precisamente por eso). Amputar el 40% del repertorio en
 *       base destruiría la variedad, que es lo ÚNICO que aporta una rotación, y
 *       forzaría repeticiones. La disciplina de carga de la fase, en estas
 *       celdas, la lleva el volumen aguas arriba (`target_tss` del microciclo y
 *       nº de sesiones de la rejilla), no la forma. Configurable
 *       (`rotationPhaseCeiling`) por si el coach discrepa: con `true` se aplica
 *       el mismo `ceilingByPhase` de la rampa antes de rotar.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * PURO: sin Supabase, sin LLM, sin fechas. Genérico sobre `RungLike`.
 *
 * Doctrina: `docs/specs/autoria-directa-entrenador/doctrina-escalera.md`
 * (§5.4: los parámetros van en config — de ahí `ROTATION_DOCTRINE`).
 * Contrato del jsonb: `semantica-progresiones-piloto.md` §1.
 * Decisiones y evidencia en vivo: `motor-lee-semantica.md`.
 */

import { formatNumber } from "@/lib/format";
import type { PlanPhase } from "./discipline-volume";
import type { ProgressionSemantics } from "./progression-semantics";
import {
  HARDNESS_LADDER_DOCTRINE,
  selectRungByHardness,
  stepLadderByIndex,
  type HardnessLadderDoctrine,
  type RungLike,
  type RungSelection,
  type RungSelectionInput,
  type RungSelectionReason,
} from "./select-rung-by-hardness";

/* -------------------------------------------------------------------------- */
/* Salida                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * QUÉ POLÍTICA decidió el peldaño. Es lo que se cuenta en la telemetría del plan
 * (`AssignResult.hardnessLadder.byPolicy`) para que en los logs se vea qué hizo
 * el motor en cada celda, no solo qué entregó.
 */
export type RungPolicy =
  /** `hacia_continuo` + volumen constante → rampa por dureza (la de siempre). */
  | "rampa"
  /** `rotacion` + volumen constante → variedad (LRU + ventana + semilla). */
  | "rotacion"
  /** `volumen_zona: 'creciente'` → índice dentro de la ventana de fase. */
  | "creciente"
  /** Sin semántica utilizable (ausente, ilegible o confianza baja) → rampa. */
  | "fallback";

/** Razones propias de las políticas nuevas, sumadas a las de la rampa. */
export type SemanticRungReason =
  | RungSelectionReason
  /** Rotación normal: salió la forma menos usada del repertorio. */
  | "rotacion-variedad"
  /** Rotación en descarga: se entregó una forma estrictamente más blanda. */
  | "rotacion-descarga"
  /** Rotación en descarga sin nada más blando disponible: se está en el suelo. */
  | "rotacion-suelo"
  /** La ventana se agotó (el repertorio es más corto que el ciclo) y se repite. */
  | "rotacion-agotada"
  /** Creciente: se subió un peldaño = más volumen en zona. */
  | "creciente-progresa"
  /** Creciente en descarga: se bajó un peldaño = menos volumen en zona. */
  | "creciente-descarga"
  /** Creciente contra el techo de la fase (o el tope del repertorio). */
  | "creciente-techo";

/** Como `RungSelection`, más de quién fue la decisión. */
export interface SemanticRungSelection<T> extends Omit<RungSelection<T>, "mode" | "reason"> {
  /** `"rotacion"` es nuevo; `"hardness"`/`"index"` son los de la rampa. */
  mode: RungSelection<T>["mode"] | "rotacion";
  reason: SemanticRungReason;
  policy: RungPolicy;
  /**
   * Solo en política `rotacion`: true si la elección tuvo que REPETIR una forma
   * todavía dentro de la ventana de anti-repetición (repertorio más corto que el
   * ciclo, o pool de descarga muy estrecho). Es el `repeatedCount` de la
   * rotación: señal de que esta celda no tiene formas suficientes.
   */
  rotationRepeat: boolean;
}

/* -------------------------------------------------------------------------- */
/* Doctrina configurable de la rotación                                        */
/* -------------------------------------------------------------------------- */

/**
 * Los VALORES de la política de rotación. Doctrina §5.4: los parámetros de
 * doctrina son variables, no constantes escritas en el código. Todo esto se
 * sobreescribe por llamada y, el día que exista la tabla de doctrina, se carga
 * de BD sin tocar el algoritmo.
 */
export interface RotationDoctrine {
  /**
   * Peldaños que deben pasar sin repetirse antes de que una forma pueda volver.
   * `null` = el repertorio ENTERO menos uno (no repites hasta agotar el ciclo),
   * que es la lectura literal de "rota sin repetir" y no inventa ningún número.
   */
  rotationWindowRungs: number | null;
  /**
   * Fracción del repertorio (ordenado por dureza medida, empates INCLUIDOS) que
   * queda disponible en semana de descarga. 0,5 = la mitad más blanda.
   */
  deloadSoftFraction: number;
  /**
   * Formas mínimas que la puerta de descarga debe dejar. Si recortar dejara
   * menos, la puerta se levanta entera (y se declara): una rotación con una sola
   * opción deja de ser una rotación.
   */
  minRotationPool: number;
  /**
   * ¿Se aplica el techo por fase de la rampa (`ceilingByPhase`) también al
   * rotar? Por defecto NO — ver R-6 en la cabecera. `true` lo activa sin tocar
   * el algoritmo.
   */
  rotationPhaseCeiling: boolean;
  /** Tolerancia al comparar durezas (empate práctico). */
  tieEpsilon: number;
}

export const ROTATION_DOCTRINE: RotationDoctrine = {
  rotationWindowRungs: null,
  deloadSoftFraction: 0.5,
  minRotationPool: 2,
  rotationPhaseCeiling: false,
  tieEpsilon: 1e-6,
};

/* -------------------------------------------------------------------------- */
/* Entrada                                                                     */
/* -------------------------------------------------------------------------- */

/** Entrada de `selectRungBySemantics`: la de la rampa + lo que las nuevas piden. */
export interface SemanticRungInput<T extends RungLike> extends RungSelectionInput<T> {
  /**
   * `workout_blocks.progression_semantics` ya parseada
   * (`parseProgressionSemantics`). `null`/ausente ⇒ política `fallback`.
   */
  semantics?: ProgressionSemantics | null;
  /**
   * EL LEDGER DE LA ROTACIÓN: los `variation_index` que esta familia ya entregó
   * en este plan, en orden CRONOLÓGICO (el más reciente al final). Solo lo lee la
   * política de rotación.
   *
   * Ojo a la diferencia con `previousVariationIndex` (que es lo que la rampa
   * necesita: solo el último): aquí hacen falta TODOS, porque la pregunta no es
   * "¿dónde me quedé?" sino "¿qué llevo sin usar más tiempo?". Incluye las
   * repeticiones DENTRO de la misma semana — el caller añade cada entrega al
   * ledger según la hace, así que la segunda sesión de la familia esa semana ya
   * ve la primera y no la repite. Por eso la rotación no usa `occurrence`.
   */
  recentVariationIndexes?: readonly number[];
  /**
   * Semilla determinista por ORDINAL DE SESIÓN (la misma que ya usa
   * `resolveOrGenerate`: `weekIndex + sessionIdx*37`). Desempata la rotación sin
   * romper el determinismo. Ausente = 0.
   */
  seed?: number;
  /** Sobreescritura puntual de la doctrina de rotación (tests, A/B, config). */
  rotationDoctrine?: Partial<RotationDoctrine>;
}

/* -------------------------------------------------------------------------- */
/* Utilidades comunes                                                          */
/* -------------------------------------------------------------------------- */

/** Peldaños utilizables, ordenados por `variation_index` (desempate por id). */
function sortedRungs<T extends RungLike>(rungs: readonly T[]): T[] {
  return rungs
    .filter((r) => r.variationIndex != null)
    .sort((a, b) => a.variationIndex! - b.variationIndex! || a.workoutId - b.workoutId);
}

/** ¿Es una dureza utilizable? (numérica, finita y dentro de [0,1]). */
function usableHardness(h: number | null | undefined): h is number {
  return typeof h === "number" && Number.isFinite(h) && h >= 0 && h <= 1;
}

/** Redondeo a 3 decimales SOLO para el texto del `rationale` (nunca para decidir). */
function fmt(n: number): string {
  return formatNumber(n, 3);
}

/**
 * Cuántos peldaños de la lista (ya ordenada por índice) deja pasar el techo de
 * la fase. Mismo criterio que la rampa —fracción del RANGO, no umbral absoluto—
 * pero aplicado al eje ÍNDICE, que en una celda `creciente` es el eje VOLUMEN.
 * Nunca devuelve menos de `minWindowRungs` ni más de los que hay.
 */
function phaseWindowSize(total: number, phase: PlanPhase, d: HardnessLadderDoctrine): number {
  const frac = Math.min(1, Math.max(0, d.ceilingByPhase[phase] ?? 1));
  return Math.min(total, Math.max(Math.min(total, d.minWindowRungs), Math.ceil(total * frac)));
}

/* -------------------------------------------------------------------------- */
/* Política CRECIENTE: el índice manda, porque el índice ES el volumen          */
/* -------------------------------------------------------------------------- */

/**
 * Paso por ÍNDICE dentro de la ventana de la fase. El `stepLadderByIndex` de
 * siempre (R1/R3/R5: +1 en carga, −1 en descarga, `occurrence` para la variedad
 * dentro de la semana), pero sobre un pool RECORTADO por la fase en vez de sobre
 * el repertorio entero.
 *
 * El recorte es la única aportación de esta política sobre el `mode:"index"` que
 * ya existía como red de seguridad, y no es cosmético: en una celda creciente el
 * último peldaño es el de MÁS VOLUMEN EN ZONA, así que dejarlo entrar en base es
 * exactamente el mismo error que la rampa evita con su techo. El tope del
 * repertorio, además, se reserva a pico con el mismo cupo que la rampa
 * (`topRungPhases` / `maxTopRungUses`).
 */
function selectByGrowingVolume<T extends RungLike>(
  input: SemanticRungInput<T>,
  d: HardnessLadderDoctrine,
): SemanticRungSelection<T> | null {
  const sorted = sortedRungs(input.rungs);
  if (sorted.length === 0) return null;
  const occurrence = Math.max(0, input.occurrence ?? 0);

  const topAllowed =
    d.topRungPhases.includes(input.phase) && (input.topRungUses ?? 0) < d.maxTopRungUses;
  const afterReserve = topAllowed || sorted.length <= d.minWindowRungs ? sorted : sorted.slice(0, -1);
  const window = afterReserve.slice(0, phaseWindowSize(afterReserve.length, input.phase, d));

  const step = stepLadderByIndex(
    window,
    input.previousVariationIndex,
    input.deload,
    occurrence,
    // Una celda de volumen creciente también tiene que RAMPAR cuando quien la
    // proyecta no lleva cursor: sin esto, las semanas 2 y 3 del bloque
    // aterrizaban las dos en `prev + 1`. Ver `stepsFromAnchor`.
    input.stepsFromAnchor,
  );
  if (!step) return null;

  const prev = input.previousVariationIndex;
  const top = window[window.length - 1]!;
  let reason: SemanticRungReason;
  if (prev == null) reason = "estreno";
  else if (input.deload) reason = "creciente-descarga";
  else if (step.weekVariationIndex <= prev) reason = "creciente-techo";
  else reason = "creciente-progresa";

  const capped = window.length < sorted.length;
  return {
    rung: step.rung,
    weekVariationIndex: step.weekVariationIndex,
    mode: "index",
    reason,
    policy: "creciente",
    // No hay objetivo de dureza: en esta celda el eje es el VOLUMEN y la medida
    // de dureza está normalizada a volumen constante, o sea ciega aquí. Decirlo
    // con null es más honesto que inventar un número que nadie usó.
    targetHardness: null,
    deliveredHardness: usableHardness(step.rung.hardness) ? step.rung.hardness! : null,
    deviation: null,
    weekTargetHardness: null,
    step: null,
    advancedHardness: null,
    usedTopRung: step.weekVariationIndex === top.variationIndex && !capped,
    measuredRungs: sorted.filter((r) => usableHardness(r.hardness)).length,
    rotationRepeat: false,
    rationale:
      `${reason}: celda de VOLUMEN CRECIENTE (la dureza está normalizada a volumen constante y aquí es ciega), ` +
      `así que manda el índice — peldaño ${step.rung.variationIndex} de ${sorted.length}` +
      (capped
        ? ` · ventana de ${input.phase}: ${window.length}/${sorted.length} peldaños${topAllowed ? "" : " (tope reservado a pico)"}`
        : ` · ventana completa`),
  };
}

/* -------------------------------------------------------------------------- */
/* Política ROTACIÓN: variedad, no escalada                                     */
/* -------------------------------------------------------------------------- */

/**
 * Elige por VARIEDAD. Ver R-1..R-6 en la cabecera del módulo para la regla
 * completa y de dónde sale cada pieza.
 *
 * Devuelve `null` solo si no hay ningún peldaño utilizable (el caller conserva
 * entonces lo que eligió la rotación de coordenada, igual que con la rampa).
 * Nunca lanza.
 */
function selectByRotation<T extends RungLike>(
  input: SemanticRungInput<T>,
  d: HardnessLadderDoctrine,
  rd: RotationDoctrine,
): SemanticRungSelection<T> | null {
  const sorted = sortedRungs(input.rungs);
  if (sorted.length === 0) return null;

  const measured = sorted.filter((r) => usableHardness(r.hardness));
  const ledger = input.recentVariationIndexes ?? [];
  const seed = Number.isFinite(input.seed) ? Math.abs(Math.trunc(input.seed!)) : 0;

  // ── Pool de partida: el repertorio ENTERO (R-6), salvo que la doctrina pida
  //    aplicar el techo de fase de la rampa.
  let pool = sorted;
  let poolNote = `repertorio completo (${sorted.length} formas)`;
  if (rd.rotationPhaseCeiling && measured.length >= d.minMeasuredRungs) {
    const byHardness = [...measured].sort(
      (a, b) => a.hardness! - b.hardness! || a.variationIndex! - b.variationIndex!,
    );
    const capped = byHardness.slice(0, phaseWindowSize(byHardness.length, input.phase, d));
    if (capped.length >= rd.minRotationPool) {
      pool = capped;
      poolNote = `techo de ${input.phase}: ${capped.length}/${sorted.length} formas`;
    }
  }

  // ── R-5(a): PUERTA BLANDA DE DESCARGA. Mitad más blanda por RANGO, empates
  //    INCLUIDOS (una meseta no se parte por número de peldaño).
  let reason: SemanticRungReason = input.deload ? "rotacion-descarga" : "rotacion-variedad";
  let deloadNote = "";
  const prevRung =
    input.previousVariationIndex == null
      ? undefined
      : sorted.find((r) => r.variationIndex === input.previousVariationIndex);
  const prevHardness = usableHardness(prevRung?.hardness) ? prevRung!.hardness! : null;

  if (input.deload) {
    const poolMeasured = pool.filter((r) => usableHardness(r.hardness));
    if (poolMeasured.length >= d.minMeasuredRungs) {
      const asc = [...poolMeasured].sort((a, b) => a.hardness! - b.hardness!);
      const rank = Math.max(1, Math.ceil(asc.length * Math.min(1, Math.max(0, rd.deloadSoftFraction))));
      const cut = asc[rank - 1]!.hardness!;
      const soft = pool.filter((r) => usableHardness(r.hardness) && r.hardness! <= cut + rd.tieEpsilon);
      if (soft.length >= rd.minRotationPool) {
        deloadNote =
          soft.length === pool.length
            ? ` · descarga: la celda es una MESETA (${soft.length}/${pool.length} formas miden ≤ ${fmt(cut)}), no hay mitad blanda que recortar — la descarga la lleva el volumen de la semana`
            : ` · descarga: pool recortado a la mitad blanda (${soft.length}/${pool.length} formas, dureza ≤ ${fmt(cut)})`;
        pool = soft;
      } else {
        deloadNote = ` · descarga: recortar a la mitad blanda dejaría ${soft.length} forma(s) (mínimo ${rd.minRotationPool}): puerta levantada`;
      }
    } else {
      deloadNote = ` · descarga: ${poolMeasured.length} forma(s) con dureza medida (mínimo ${d.minMeasuredRungs}): sin puerta blanda`;
    }

    // ── R-5(b): GARANTÍA ESTRICTA. Es la que de verdad baja la carga.
    if (prevHardness != null) {
      const below = pool.filter(
        (r) => usableHardness(r.hardness) && r.hardness! < prevHardness - rd.tieEpsilon,
      );
      if (below.length > 0) {
        pool = below;
        deloadNote += ` · garantía: ${below.length} forma(s) estrictamente más blandas que el ${fmt(prevHardness)} de la semana pasada`;
      } else {
        reason = "rotacion-suelo";
        deloadNote += ` · garantía: NINGUNA forma del pool baja de ${fmt(prevHardness)} — ya se está en el suelo de la celda`;
      }
    }
  }

  // ── R-2/R-3: LRU + VENTANA. `lastUsedAt` = posición en el ledger (mayor = más
  //    reciente); ausente = nunca usada, que es lo más antiguo que hay.
  const lastUsedAt = new Map<number, number>();
  ledger.forEach((vi, i) => lastUsedAt.set(vi, i));
  const windowSize = Math.max(
    0,
    Math.min(
      rd.rotationWindowRungs ?? pool.length - 1,
      pool.length - 1, // jamás se bloquea el pool entero
      ledger.length,
    ),
  );
  const blocked = new Set(ledger.slice(ledger.length - windowSize));

  let candidates = pool.filter((r) => !blocked.has(r.variationIndex!));
  let exhausted = false;
  if (candidates.length === 0) {
    // El repertorio (o el pool de descarga) es más corto que el ciclo: se repite
    // la MENOS reciente y se declara. Mejor una repetición visible que un hueco.
    candidates = pool;
    exhausted = true;
  }

  // ── R-4: orden final = LRU asc, y entre empatadas una entrada cíclica por
  //    semilla. `seed % n` fija por dónde se entra; el resto sale en orden de
  //    peldaño a partir de ahí. Determinista y sin monotonía.
  const ranked = [...candidates].sort((a, b) => {
    const la = lastUsedAt.get(a.variationIndex!) ?? -1;
    const lb = lastUsedAt.get(b.variationIndex!) ?? -1;
    if (la !== lb) return la - lb;
    return a.variationIndex! - b.variationIndex!;
  });
  const oldest = lastUsedAt.get(ranked[0]!.variationIndex!) ?? -1;
  const tied = ranked.filter((r) => (lastUsedAt.get(r.variationIndex!) ?? -1) === oldest);
  const picked = tied.length > 1 ? tied[seed % tied.length]! : ranked[0]!;

  // ¿ESTO ES UNA REPETICIÓN? Dos formas de serlo, y las dos cuentan:
  //  · la ventana se agotó (el pool es más corto que el ciclo), o
  //  · sale LA MISMA forma que la entrega anterior — que es lo que un coach
  //    llamaría repetir, y que la ventana por sí sola no puede impedir cuando el
  //    pool tiene una única forma (`pool.length - 1` la deja en cero).
  // Una celda de rotación con repertorio de uno no es una rotación, y el motor
  // tiene que decirlo en vez de fingir variedad.
  const rotationRepeat = exhausted || ledger[ledger.length - 1] === picked.variationIndex;
  if (rotationRepeat && reason === "rotacion-variedad") reason = "rotacion-agotada";

  const nuncaUsada = !lastUsedAt.has(picked.variationIndex!);
  return {
    rung: picked,
    weekVariationIndex: picked.variationIndex!,
    mode: "rotacion",
    reason,
    policy: "rotacion",
    // R-1: en una rotación no hay objetivo de dureza. `null` no es "no lo sé":
    // es "esa pregunta no aplica a esta celda".
    targetHardness: null,
    deliveredHardness: usableHardness(picked.hardness) ? picked.hardness! : null,
    deviation: null,
    weekTargetHardness: null,
    step: null,
    advancedHardness:
      prevHardness == null || !usableHardness(picked.hardness)
        ? null
        : input.deload
          ? picked.hardness! < prevHardness - rd.tieEpsilon
          : null, // en carga la rotación NO pretende avanzar dureza: no es un fallo
    usedTopRung: false,
    measuredRungs: measured.length,
    rotationRepeat,
    rationale:
      `${reason}: celda de ROTACIÓN — se rota la forma a volumen constante, no se escala dureza · ` +
      `${poolNote}${deloadNote} · ventana de anti-repetición ${windowSize} · ` +
      `sale el peldaño ${picked.variationIndex}` +
      (nuncaUsada ? " (nunca usado en este plan)" : ` (sin salir desde hace ${ledger.length - oldest} entrega(s))`) +
      (rotationRepeat ? " ⚠ REPITE: el repertorio no da para un ciclo completo" : "") +
      (usableHardness(picked.hardness) ? ` · dureza ${fmt(picked.hardness!)}` : " · sin dureza medida"),
  };
}

/* -------------------------------------------------------------------------- */
/* El dispatcher                                                               */
/* -------------------------------------------------------------------------- */

/** ¿La semántica de esta celda es utilizable para apartarse del comportamiento base? */
export function isUsableSemantics(s: ProgressionSemantics | null | undefined): s is ProgressionSemantics {
  // `baja` = el coach declaró la celda sin cerrar (blocks 10 y 20). Un dato que
  // ni su autor sostiene no puede cambiar el entreno del atleta.
  return s != null && s.confianza !== "baja";
}

/**
 * QUÉ PELDAÑO TOCA, según lo que ES esa celda. Ver la cabecera del módulo para
 * la bifurcación completa y su orden de precedencia.
 *
 * Devuelve `null` solo si no hay ningún peldaño utilizable — el caller conserva
 * entonces lo que eligió la rotación de coordenada, exactamente igual que antes.
 * Nunca lanza: cualquier dato raro degrada a un comportamiento definido y lo
 * declara en `policy`/`reason`/`rationale`.
 */
export function selectRungBySemantics<T extends RungLike>(
  input: SemanticRungInput<T>,
): SemanticRungSelection<T> | null {
  const d: HardnessLadderDoctrine = { ...HARDNESS_LADDER_DOCTRINE, ...input.doctrine };
  const rd: RotationDoctrine = { ...ROTATION_DOCTRINE, ...input.rotationDoctrine };
  const s = input.semantics;

  /** La rampa de siempre, sin tocar un byte. Es el suelo de todo este módulo. */
  const asRamp = (policy: "rampa" | "fallback"): SemanticRungSelection<T> | null => {
    const sel = selectRungByHardness(input);
    if (!sel) return null;
    return { ...sel, policy, rotationRepeat: false };
  };

  if (!isUsableSemantics(s)) return asRamp("fallback");
  // Precedencia 1: el volumen manda sobre la dirección (ver la cabecera).
  if (s.volumenZona === "creciente") return selectByGrowingVolume(input, d) ?? asRamp("fallback");
  if (s.direccion === "rotacion") return selectByRotation(input, d, rd) ?? asRamp("fallback");
  return asRamp("rampa");
}
