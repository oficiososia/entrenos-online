/**
 * EL ESQUELETO DE LA MATRIZ DE UNA CELDA. Puro, determinista, sin LLM.
 *
 * ── Qué es una celda (doctrina suya, 2026-08-14) ────────────────────────────
 * Una celda del catálogo NO es una lista de peldaños: es una MATRIZ.
 *
 *              vol×1      vol×1,1     vol×1,2    →  EJE VOLUMEN (la dosis)
 *   fila 1     .......    .......     .......       progresión semanal
 *   fila 2     .......    .......     .......
 *   fila N     .......    .......     .......
 *      ↓
 *   EJE CONTINUIDAD — "los peldaños van hacia hacer el esfuerzo más continuo".
 *   Mismo volumen en toda la fila; lo que cambia es la FORMA.
 *
 * ── Por qué esto es CÓDIGO y no un prompt ───────────────────────────────────
 * La primera tirada del motor (Terra, 2026-08-14, scripts/eval/_rejilla-celda-z3.md)
 * pedía la matriz entera al LLM y salieron cuatro fallos, TODOS aritméticos:
 *   · `28x50Z3` — 28 repeticiones de 50 m en una zona de tempo.
 *   · Dos peldaños IDÉNTICOS (`1x1000Z3 continuo` y `1000Z3 continuo`) para
 *     rellenar hasta el número de filas que se le pidió.
 *   · Un peldaño plano: `14x100 r=25"` y `14x100 r=15"` como dos filas
 *     distintas (misma continuidad; movió el descanso, que es el otro eje).
 *   · Filas incoherentes entre columnas: la fila 3 era `4x250` a 1000 m,
 *     `4x300` a 1200 y `7x200` a 1400 — tres cosas distintas en la misma fila.
 * En cambio, el volumen total —lo ÚNICO que el prompt le obligaba a verificar
 * multiplicando— cuadró exacto en los 30 peldaños. La conclusión es directa:
 * **la forma es aritmética y no se le pide a un modelo; el descanso es doctrina
 * y ahí sí hace falta.** Este módulo hace la aritmética.
 *
 * ── La fila es una CONTINUIDAD, no una distancia ────────────────────────────
 * Medido al construir esto: los volúmenes no se llevan bien entre sí. Con
 * 1000/1200/1400 m y piezas múltiplo de 25:
 *   · repeticiones válidas comunes a los tres volúmenes: {1, 2, 4} — 3 filas.
 *   · distancias de pieza comunes a los tres: {100, 200} — 2 filas.
 * Si la fila se identifica por el número de repeticiones o por los metros de
 * la pieza, la matriz se queda en dos o tres filas. Por eso la fila se
 * identifica por CONTINUIDAD: qué fracción del volumen va de una tirada. La
 * fila «continuidad ≈ 0,25» existe en los tres volúmenes y se realiza como
 * 4x250, 4x300 y 4x350: la MISMA forma a tres dosis. Eso es una matriz; tres
 * escaleras sueltas no lo son.
 *
 * QUÉ MIDE EXACTAMENTE (cambiado el 2026-08-15). La coordenada es
 * `shapeContinuity` = 1 / piezas efectivas, y vive en `lib/workouts/hardness.ts`
 * junto a la lista de trozos que mide. Este módulo solo construye casillas de
 * N PIEZAS IGUALES, donde esa coordenada vale 1/N —el mismo número de siempre,
 * ni un valor cambia aquí—, pero se llama a la función compartida en vez de
 * escribir `1/reps` a mano: la medida vieja («pieza más larga / volumen»)
 * estaba copiada en cuatro ficheros y no separaba las composiciones, que son el
 * 38,6% de su catálogo. Una fórmula, un sitio.
 *
 * ── El número de filas SALE de la geometría ─────────────────────────────────
 * "Estamos estableciendo que sean 10 filas pero pueden ser menos, habitualmente
 * lo serán — esto es por convención que lo hizo el entrenador" (él). Aquí no se
 * pide un número: se enumeran las formas que de verdad caben y salen las que
 * salgan. Pedir un número fijo es lo que hizo al modelo duplicar un peldaño.
 */

import { shapeContinuity } from "@/lib/workouts/hardness";
import { LADDER_DOCTRINE } from "@/lib/workouts/ladder-grammar";

/**
 * UNA DOSIS EN LA NOTACIÓN DEL ENTRENADOR. Metros tal cual; segundos en minutos.
 *
 * ── Por qué en minutos y NUNCA en horas (medido, 2026-08-17) ────────────────
 * `lib/format.ts::formatDuration` —el formateador general de la casa— pasa a
 * horas al llegar a 3.600 s: `1h`, `1h 6'`. Su catálogo dice que él no escribe
 * así. Barrido sobre las descripciones de `workouts`:
 *
 *   notación con horas (`1h`, `1h30`)          0 entrenos
 *   minutos de 60 para arriba                  7 entrenos: `60'`, `68'`, `76'`,
 *                                              `80'`, `84'`, `85'`, `135'`
 *
 * El peldaño 10 del bloque 21 se llama literalmente `60' PZ4, subiendo puerto`.
 * Enseñarle `1h` sería enseñarle su propio catálogo en un idioma que no usa, así
 * que la rejilla se queda en minutos aunque pase de la hora.
 *
 * Vive AQUÍ y no en el panel porque los avisos que se pintan en pantalla se
 * escriben en `matriz-celda.ts` (que no puede importar un componente cliente) y
 * la rejilla los pinta al lado de las casillas: dos formateadores para la misma
 * unidad en la misma tabla es la divergencia silenciosa que este módulo ya pagó
 * con las dos tolerancias de volumen.
 */
export function notacionDeDosis(valor: number, unidad: "m" | "s"): string {
  if (unidad === "m") return String(valor);
  const v = Math.round(valor);
  const min = Math.floor(v / 60);
  const seg = v % 60;
  if (min === 0) return `${seg}"`;
  return seg === 0 ? `${min}'` : `${min}'${String(seg).padStart(2, "0")}"`;
}

/**
 * UN VOLUMEN (el total de una columna o de una casilla), no una repetición.
 *
 * La única diferencia con `notacionDeDosis` es la unidad escrita. Dentro de una
 * casilla la repetición va pegada a la zona y sin unidad —`8x200Z4`, `16x1'Z4`,
 * como lo escribe él—, pero un total suelto («son 600 y la más próxima trae
 * 750») necesita decir de qué habla. En tiempo no hace falta: su propia notación
 * ya la lleva dentro y `48'` no se confunde con metros.
 */
export function notacionDeVolumen(valor: number, unidad: "m" | "s"): string {
  return unidad === "m" ? `${valor} m` : notacionDeDosis(valor, "s");
}

/** Una casilla del esqueleto: la FORMA, sin el descanso (que es doctrina). */
export interface MatrixCell {
  /** Nº de repeticiones. */
  reps: number;
  /** Metros (o segundos) por repetición. */
  piece: number;
  /** Volumen REAL de la casilla = reps × piece. */
  volume: number;
  /**
   * La coordenada de la FILA: `shapeContinuity` de sus trozos. Como aquí los
   * trozos son N piezas iguales, vale exactamente 1/N.
   */
  continuity: number;
  /**
   * Desviación relativa respecto al volumen que pedía la columna. 0 = exacto.
   * Se expone porque con la banda de tolerancia el volumen de una casilla ya no
   * es necesariamente el nominal de su columna, y ocultarlo sería mentir sobre
   * la invariante.
   */
  volumeDeviation: number;
}

/** Una fila de la matriz: la misma forma a distintas dosis. */
export interface MatrixRow {
  /** Continuidad nominal de la fila (la que se pidió). */
  targetContinuity: number;
  /** Una casilla por escalón de volumen. `null` = esa forma no cabe ahí. */
  cells: Array<MatrixCell | null>;
}

export interface CellMatrixSkeleton {
  volumes: number[];
  rows: MatrixRow[];
  /** Avisos honestos: huecos, filas descartadas, topes alcanzados. */
  avisos: string[];
}

export interface BuildMatrixParams {
  /** Escalones del eje de volumen, de menor a mayor. */
  volumes: number[];
  /**
   * Cuantización de la pieza. En natación es la longitud de piscina: no se
   * puede nadar 187 m. En disciplinas de tiempo, el redondeo de segundos que
   * se quiera (p.ej. 30 para medias piezas de minuto).
   */
  quantum: number;
  /**
   * Pieza MÍNIMA aceptable. No es cosmético: en una zona de tempo/umbral una
   * pieza demasiado corta no llega a estar EN la zona (el `28x50Z3` que soltó
   * el modelo). Depende de la zona y la disciplina, así que lo decide quien
   * llama — no hay un default universal defendible.
   */
  minPiece: number;
  /**
   * Pieza MÁXIMA: el tope de tramo continuo de la zona. Sin esto la fila más
   * continua sale siempre como `1x{volumen}`, y en Z4 de natación eso produjo
   * `1x1700Z4` — un tramo continuo de 1.700 m en umbral, cuando su propio
   * documento (docs/metodologias/umbral-natacion-z4.md, «Máximo CONTINUO en
   * umbral») pone el techo en ~800 m y manda fraccionar por encima de 600.
   * La tabla `CONTINUOUS_CAP` de rung-generator.ts NO tiene entrada para Z4 de
   * natación, así que nada lo cazaba: la regla estaba escrita en la doctrina y
   * no la aplicaba nadie.
   */
  maxPiece?: number;
  /** Doctrina §2.2: "<30 repeticiones SIEMPRE". */
  maxReps?: number;
  /**
   * Banda de tolerancia del volumen (ver `VOLUME_TOLERANCE`). Por defecto 0 —
   * divisibilidad exacta— para no cambiar en silencio lo que ya existía; quien
   * quiera la rejilla rectangular pasa `VOLUME_TOLERANCE` explícitamente.
   */
  volumeTolerance?: number;
  /**
   * Continuidades objetivo, de más fraccionado a más continuo. El default
   * dobla aproximadamente en cada paso (1/12 → 1/8 → 1/5 → 1/4 → 1/3 → 1/2 → 1)
   * para que dos filas contiguas se distingan de verdad. SUPUESTO DE
   * INGENIERÍA: el entrenador no ha dictado esta rejilla de continuidades.
   *
   * Quien construye la matriz de una celda REAL no debería pasar el default a
   * secas: sus propios peldaños son las filas que la matriz tiene que contener,
   * y el default solo sirve de RELLENO. Ver `continuityTargetsFromAnchors`.
   */
  continuityTargets?: number[];
}

export const DEFAULT_MAX_REPS = 29;

/**
 * La rejilla de RELLENO. **No es el eje**: es lo que se pone donde sus peldaños
 * no dicen nada.
 *
 * Fue el amo hasta el 2026-08-16, y por eso el eje de filas estaba truncado por
 * abajo. Medido sobre su celda de carrera·Z3·desarrollo_activar·N5 (block 5),
 * donde sus diez peldaños son diez formas de 13.000 m en zona:
 *
 *   peldaño            continuidad   ¿tenía fila con esta rejilla?
 *   26x500 r=15"          0,038      NO — por debajo de 1/12
 *   18x700 +400           0,053      NO
 *   13x1000               0,077      sí (1/12, a un 8% relativo)
 *   10x1300               0,100      NO — ni 1/12 ni 1/8 la aceptan a ±15%
 *   8x1500 +1000          0,112      sí (1/8)
 *   6x2000 +1000          0,148      NO
 *   4x3000 +1000          0,219      sí (1/5)
 *   7000+6000             0,503      sí (1/2)
 *   8000+5000             0,527      sí (1/2)
 *   13000                 1,000      sí (1)
 *
 * Seis de diez. Y el que faltaba incluía **la semilla**: `semillaEnLaMatriz`
 * salía `null` en la celda que se había construido PARA ese entreno. Una matriz
 * que no contiene el entreno del que nació no es el mapa de esa celda, y como
 * el propósito de la matriz es ADAPTAR —moverse desde donde él está— sin
 * casilla de partida no hay desde dónde moverse.
 *
 * Lo que NO significa esto: que las formas del relleno (`12x1100`, `5x2600`…)
 * sean un defecto. Son formas nuevas, que es el objetivo declarado del catálogo
 * («puede diferir de lo que él prescribe siempre que sea de la familia»). El
 * defecto era la ausencia de sus filas, no la presencia de las otras.
 */
export const DEFAULT_CONTINUITY_TARGETS = [1 / 12, 1 / 8, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1];

/** Qué es cada fila del eje: una continuidad suya, o relleno de la rejilla. */
export interface ContinuityTarget {
  continuity: number;
  /** `ancla` = sale de un peldaño suyo. `relleno` = de `DEFAULT_CONTINUITY_TARGETS`. */
  origen: "ancla" | "relleno";
}

/**
 * EL EJE DE FILAS DE UNA CELDA REAL: sus peldaños son las ANCLAS y la rejilla
 * por defecto solo rellena los huecos que dejan.
 *
 * Las dos reglas, y ninguna más:
 *
 *   1. **Toda continuidad suya es una fila.** Se recorren de más fraccionada a
 *      más continua y se descarta la que ya sea «la misma fila» que una
 *      aceptada (`sameContinuity`, ±15% relativo — la MISMA vara con la que
 *      `ubicarSemilla`, `buildComposition` y `verifyCell` deciden si dos formas
 *      comparten fila; usar aquí otra tolerancia fabricaría filas que el
 *      verificador de aguas abajo no reconocería).
 *   2. **El relleno entra donde no molesta.** Cada valor de `relleno` se acepta
 *      solo si no cae en la banda de una fila ya aceptada. Si colisiona, gana
 *      el ancla: la fila la pone él, no la convención.
 *
 * Lo que esto NO hace, a propósito: **no sesga la matriz hacia sus formas.** El
 * relleno sigue produciendo casillas que él no ha escrito nunca —que es la
 * variedad que el catálogo busca— y esas casillas no se penalizan, ni se filtran,
 * ni se ordenan detrás. Anclar solo GARANTIZA que sus peldaños tienen dónde
 * caer; lo demás del eje sigue siendo libre.
 *
 * El número de filas lo sigue dictando la geometría: esto propone objetivos, y
 * `buildCellMatrixSkeleton` deja fuera los que no llegan a tener ni una casilla.
 */
export function continuityTargetsFromAnchors(
  anclas: readonly number[],
  relleno: readonly number[] = DEFAULT_CONTINUITY_TARGETS,
  ratio = CONTINUITY_MATCH_RATIO,
): ContinuityTarget[] {
  const out: ContinuityTarget[] = [];
  const cabe = (c: number) => !out.some((t) => sameContinuity(t.continuity, c, ratio));

  for (const c of [...anclas].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(c)) out.push({ continuity: c, origen: "ancla" });
  }
  for (const c of [...relleno].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(c)) out.push({ continuity: c, origen: "relleno" });
  }
  return out.sort((a, b) => a.continuity - b.continuity);
}

/**
 * EL EJE DE VOLUMEN, ANCLADO EN SUS DOSIS REALES.
 *
 * Espejo de `continuityTargetsFromAnchors` para el otro eje, y por el mismo
 * motivo: hasta el 2026-08-16 las FILAS se anclaban en sus entrenos y las
 * COLUMNAS se generaban solas a golpe de `+10%`, así que la rejilla podía no
 * tener columna para dosis que él escribe de verdad. Medido en su bloque 21:
 * el eje daba 48'/53'/59' y tres entrenos suyos —`3x17'` (51'), `2x25'` (50') y
 * `50'`— caían en los HUECOS entre columnas, a un 3,8-4,0% de la más próxima
 * cuando la rejilla admite un 3,0%. No cabían por construcción.
 *
 * Su queja fue exactamente ésa: *«me tienes que explicar por qué no caben y
 * HACER QUE QUEPAN»*. Explicarlo mejor no era la respuesta.
 *
 * ── Dos anclas que caen dentro de la misma tolerancia son UNA columna ────────
 * Sus 50' y 51' distan un 2,0%, por debajo del ±3% con el que se pinta una
 * casilla: dos columnas ahí serían la misma columna dos veces. Se quedan
 * fundidas en la primera, y por eso esto NO multiplica el ancho de la rejilla.
 *
 * ── Lo que este anclaje NO hace ─────────────────────────────────────────────
 * No sustituye al escalón: el relleno por `+10%` sigue existiendo para las
 * dosis que él no ha escrito, que es de donde sale la variedad. Y no reordena
 * nada: el eje sale ordenado de menos a más, como se recorre.
 */
export function volumeTargetsFromAnchors(
  anclas: readonly number[],
  relleno: readonly number[] = [],
  tolerancia: number = VOLUME_TOLERANCE,
): Array<{ volume: number; origen: "ancla" | "relleno" }> {
  const out: Array<{ volume: number; origen: "ancla" | "relleno" }> = [];
  // «Cabe» = no hay ya una columna a menos de la tolerancia con la que se
  // pinta la casilla. Misma vara que el resto de la tubería, no una propia.
  const cabe = (v: number) => !out.some((t) => Math.abs(t.volume - v) / t.volume <= tolerancia);

  for (const v of [...anclas].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(v)) out.push({ volume: v, origen: "ancla" });
  }
  for (const v of [...relleno].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(v)) out.push({ volume: v, origen: "relleno" });
  }
  return out.sort((a, b) => a.volume - b.volume);
}

/**
 * Formas válidas para un volumen: toda partición en repeticiones iguales cuya
 * pieza sea múltiplo de `quantum`, llegue a `minPiece` y no pase de `maxReps`.
 * Devuelta de más fraccionada a más continua.
 */
/**
 * BANDA DE TOLERANCIA del volumen. Una casilla vale si su volumen cae a menos
 * de esto del que pide su columna.
 *
 * Exigir divisibilidad EXACTA parecía lo riguroso y era lo que rompía la
 * rejilla: convierte las filas disponibles en la lista de divisores del número
 * de metros, que es aritmética y no fisiología. Medido el 2026-08-14: entre
 * 1500 y 1600 m no cambia nada del entrenamiento y las formas pasan de 9 a 4;
 * a 1700 y 1900 se quedan en DOS. El efecto sobre lo único que importa —poder
 * recorrer una fila de punta a punta, que es el propósito entero del eje de
 * volumen— era demoledor:
 *
 *   volúmenes        exacto        con ±3%
 *   1000/1100/1200   2 de 6 filas  5 de 6
 *   1400/1600/1800   2 de 5        5 de 6
 *   1800/2000/2250   1 de 5        5 de 5
 *
 * El ±3% no es una invención: ya estaba en este fichero como `STEP_TOLERANCE`
 * (la evidencia no distingue una progresión del ≤1% de una del 1-10%), y sobre
 * todo está en la columna que ÉL aprobó — `docs/specs/autoria-directa-entrenador/
 * cierre-columna-z3-activar.md` la cierra con "volumen dentro de ±3%".
 *
 * Su otra mecánica para la indivisibilidad, del mismo documento, es la **pieza
 * suelta de cierre** (`+1000Z3` para cuadrar la cuenta). Esa mantiene el volumen
 * EXACTO y es mejor donde aplica, pero produce una composición de dos partes:
 * vive en `lib/workouts/composition.ts`, no aquí.
 */
export const VOLUME_TOLERANCE = 0.03;

export function validShapes(
  volume: number,
  quantum: number,
  minPiece: number,
  maxReps: number = DEFAULT_MAX_REPS,
  maxPiece?: number,
  tolerance = 0,
): MatrixCell[] {
  const out: MatrixCell[] = [];
  if (volume <= 0 || quantum <= 0) return out;

  // Se recorre por PIEZA (múltiplos del quantum), no por repeticiones: la pieza
  // SIEMPRE cae en la cuadrícula (no existe un `4x180`), y lo que se relaja es
  // cuántas caben. Redondear la pieza a posteriori es lo que rompe el volumen.
  const firstPiece = Math.max(quantum, Math.ceil(minPiece / quantum) * quantum);
  const lastPiece = Math.min(volume, maxPiece ?? volume);
  const vistas = new Set<number>();

  for (let piece = firstPiece; piece <= lastPiece; piece += quantum) {
    // Con tolerancia 0 esto es exactamente la divisibilidad de antes.
    const reps = tolerance > 0 ? Math.round(volume / piece) : volume / piece;
    if (!Number.isInteger(reps) || reps < 1 || reps > maxReps) continue;

    const real = reps * piece;
    const desviacion = Math.abs(real - volume) / volume;
    if (desviacion > tolerance + 1e-9) continue;

    // Dos piezas distintas pueden dar la misma continuidad real (`1/reps`);
    // quedarse con la de menos desviación evita filas gemelas.
    if (vistas.has(reps)) {
      const previa = out.find((c) => c.reps === reps)!;
      if (desviacion < previa.volumeDeviation) {
        previa.piece = piece;
        previa.volume = real;
        previa.volumeDeviation = desviacion;
      }
      continue;
    }
    vistas.add(reps);
    out.push({
      reps,
      piece,
      volume: real,
      continuity: shapeContinuity(new Array<number>(reps).fill(piece)),
      volumeDeviation: desviacion,
    });
  }
  return out.sort((a, b) => a.continuity - b.continuity);
}

/**
 * Reparte las formas de UNA columna entre las filas: cada forma va a la fila
 * cuya continuidad objetivo tiene más cerca — no a la primera que la reclame.
 *
 * Repartir de forma glotona (recorrer filas y darle a cada una su forma más
 * cercana) rompe la matriz: con los objetivos 0,20 y 0,25 y un volumen de
 * 1400 m, la fila de 0,20 se llevaba el `4x350` (continuidad 0,25) porque era
 * lo más cercano que le quedaba, y la fila de 0,25 —a la que ESA forma
 * pertenece— acababa con un `2x700`. La columna dejaba de estar alineada con
 * sus vecinas, que es justo el fallo que esta clase entera existe para evitar.
 *
 * Mirándolo desde la forma en vez de desde la fila, cada `4x350` acaba en la
 * fila 0,25 de todas las columnas y la matriz se alinea sola. Si dos formas
 * reclaman la misma fila gana la más cercana y la otra se DESCARTA (se
 * devuelve para poder decirlo), porque meterla en una fila que no es la suya
 * es lo que desalinea.
 *
 * ── «Más cercana» es RELATIVO, no absoluto (2026-08-16) ─────────────────────
 * El eje es multiplicativo (1/n) y su tolerancia también lo es desde el
 * principio (`CONTINUITY_MATCH_RATIO`), pero esta función medía la distancia en
 * ABSOLUTO — dos varas para el mismo eje dentro del mismo fichero. Deja de ser
 * inofensivo en cuanto las filas dejan de estar espaciadas de forma regular,
 * que es justo lo que pasa al anclarlas en sus peldaños:
 *
 *   filas 0,042 (ancla) y 0,083 (relleno), forma `16x100` = 0,0625.
 *   absoluto → empate exacto (0,0208 a cada lado) y gana la primera del array,
 *              o sea 0,042: un `16x100` en la fila de las 24 piezas.
 *   relativo → 0,0208/0,0625 = 33% contra 0,0208/0,0833 = 25% → gana 0,083,
 *              que es la fila a la que de verdad se parece (1/16 frente a 1/12).
 *
 * Con la medida absoluta, anclar filas podía meter una forma en una fila que no
 * es la suya y romper la alineación entre columnas — el fallo exacto que esta
 * función existe para evitar.
 */
function assignShapesToTargets(
  shapes: MatrixCell[],
  targets: number[],
): { byTarget: Map<number, MatrixCell>; descartadas: MatrixCell[] } {
  const byTarget = new Map<number, MatrixCell>();
  const descartadas: MatrixCell[] = [];
  /** Distancia en la escala del eje: relativa, como `sameContinuity`. */
  const distancia = (a: number, b: number) => {
    const escala = Math.max(Math.abs(a), Math.abs(b));
    return escala === 0 ? 0 : Math.abs(a - b) / escala;
  };

  for (const shape of shapes) {
    let mejor = 0;
    let mejorGap = Infinity;
    targets.forEach((t, i) => {
      const gap = distancia(shape.continuity, t);
      if (gap < mejorGap) {
        mejorGap = gap;
        mejor = i;
      }
    });

    const actual = byTarget.get(mejor);
    if (!actual) {
      byTarget.set(mejor, shape);
      continue;
    }
    // Dos formas para la misma fila: se queda la que de verdad es de ahí.
    if (mejorGap < distancia(actual.continuity, targets[mejor]!)) {
      byTarget.set(mejor, shape);
      descartadas.push(actual);
    } else {
      descartadas.push(shape);
    }
  }

  return { byTarget, descartadas };
}

/**
 * Construye el esqueleto. Cada fila es una continuidad objetivo; cada columna,
 * un escalón de volumen. Una fila SOLO entra si aporta una forma nueva en algún
 * volumen: así el número de filas lo dicta la geometría y nunca aparecen dos
 * filas idénticas para llegar a un número.
 */
export function buildCellMatrixSkeleton(params: BuildMatrixParams): CellMatrixSkeleton {
  const maxReps = params.maxReps ?? DEFAULT_MAX_REPS;
  const targets = params.continuityTargets ?? DEFAULT_CONTINUITY_TARGETS;
  const avisos: string[] = [];

  const shapesPerVolume = params.volumes.map((v) =>
    validShapes(v, params.quantum, params.minPiece, maxReps, params.maxPiece, params.volumeTolerance ?? 0),
  );

  params.volumes.forEach((v, i) => {
    const n = shapesPerVolume[i]!.length;
    if (n === 0) {
      avisos.push(
        `volumen ${v}: ninguna forma válida (pieza entre ${params.minPiece} y ${params.maxPiece ?? v}, múltiplo de ${params.quantum}, ≤${maxReps} repeticiones).`,
      );
    } else if (n < 3) {
      // Un volumen que apenas se deja trocear no sirve como escalón: es lo que
      // pasó con 1550 m (solo `2x775` y `1x1550`), y la columna acabó
      // repitiendo `2x775` en cuatro filas. Ver `pickStepVolume`.
      avisos.push(
        `volumen ${v}: solo ${n} forma(s) válida(s) — se deja trocear mal y su columna saldrá casi vacía.`,
      );
    }
  });

  const ordenados = [...targets].sort((a, b) => a - b);
  const asignaciones = shapesPerVolume.map((shapes) => assignShapesToTargets(shapes, ordenados));

  asignaciones.forEach((a, col) => {
    for (const d of a.descartadas) {
      avisos.push(
        `volumen ${params.volumes[col]}: forma ${d.reps}x${d.piece} (continuidad ${d.continuity.toFixed(3)}) ` +
          `descartada — otra forma le disputa la misma fila y está más cerca.`,
      );
    }
  });

  const rows: MatrixRow[] = [];
  ordenados.forEach((target, i) => {
    const cells = asignaciones.map((a) => a.byTarget.get(i) ?? null);
    // Fila vacía: ninguna columna tiene una forma que pertenezca a esta
    // continuidad. Se omite en vez de rellenarla con la de al lado — rellenar
    // es lo que producía `2x775` cuatro veces seguidas.
    if (cells.every((c) => c === null)) return;
    rows.push({ targetContinuity: target, cells });
  });

  for (const row of rows) {
    row.cells.forEach((c, i) => {
      if (c === null) {
        avisos.push(
          `hueco: continuidad ≈${row.targetContinuity.toFixed(2)} no cabe en el volumen ${params.volumes[i]}.`,
        );
      }
    });
  }

  if (rows.length < targets.length) {
    avisos.push(
      `${rows.length} filas de ${targets.length} continuidades pedidas: el resto no aporta una forma distinta. ` +
        `El número de filas lo dicta la geometría, no la convención de 10.`,
    );
  }
  if (rows.length > NIVELES) {
    // Su convención son 10 («pueden ser menos, habitualmente lo serán»). Anclar
    // el eje en sus peldaños puede pasarse por arriba cuando su escalera trae
    // muchas formas distintas: no se recorta —recortar significaría borrar una
    // fila suya— pero se dice.
    avisos.push(
      `${rows.length} filas, más que las ${NIVELES} de tu convención: el eje va anclado en las continuidades de ` +
        `tus propios peldaños y esta celda trae muchas formas distintas. No se recorta (recortar sería borrar una ` +
        `fila tuya), se declara.`,
    );
  }

  return { volumes: params.volumes, rows, avisos };
}

/* ========================================================================== */
/* EL ESCALÓN DEL EJE DE VOLUMEN — UN PARÁMETRO, POR NIVEL, EN ESTE SITIO     */
/* ========================================================================== */

/**
 * Cuánto sube el volumen de una columna a la siguiente, **por nivel**: diez
 * valores en tanto por uno, índice 0 = N1 … índice 9 = N10.
 *
 * Son exactamente diez porque en la base hay exactamente diez: `athlete_levels`
 * tiene 10 filas (n = 1..10) y los 502 `workout_blocks` del catálogo usan los
 * diez, ninguno fuera de rango (medido 2026-08-15). La tupla de 10 no es
 * cosmética: hace que una tabla incompleta no compile.
 */
export type StepRatioByLevel = readonly [
  number, number, number, number, number, number, number, number, number, number,
];

/** Niveles de la escalera. Convención suya, y lo que hay en la base. */
export const NIVELES = 10;

/** Una misma tasa para los diez niveles. */
export function uniformStepRatios(ratio: number): StepRatioByLevel {
  return [ratio, ratio, ratio, ratio, ratio, ratio, ratio, ratio, ratio, ratio];
}

/**
 * Incremento por defecto del eje de volumen. **+10% sobre el escalón anterior.**
 *
 * No es la "regla del 10%" de la cultura del running, que está REFUTADA: el
 * único ECA que la puso a prueba (Buist et al. 2008, Am J Sports Med 36(1):33-39,
 * n=532 corredores noveles) dio 20,8% de lesionados con el programa graduado al
 * 10%/semana frente a 20,3% con el estándar al doble de ritmo — p=0,90.
 *
 * El respaldo es OTRO y la unidad es otra: **por sesión, no por semana.**
 * Frandsen et al. 2025 (Br J Sports Med 59(17):1203-1210), 5.205 corredores y
 * 588.071 sesiones con GPS, comparó las tres definiciones en la MISMA cohorte:
 * el pico de UNA sesión frente a la más larga de los 30 días previos sí separa
 * riesgo (>10-30%: HRR 1,64 [1,31-2,05]; >30-100%: 1,52; >100%: 2,28), mientras
 * que el ACWR semanal salió PROTECTOR y el ratio semana-a-semana, nulo. La
 * categoría de referencia —la de menor tasa— es «regresión o hasta +10%», y los
 * autores recomiendan explícitamente un corte por sesión por debajo del 10%.
 *
 * El eje de volumen de una celda ES un escalón por sesión, que resulta ser la
 * única unidad donde hay señal.
 */
export const DEFAULT_STEP_RATIO = 0.1;

/**
 * Horquilla que la literatura sostiene: **5-15%**. Por debajo del 5% el escalón
 * se hunde en el ruido de medida; por encima del 15% se entra en las bandas de
 * riesgo elevado de Frandsen. Fuera de aquí el escalón no se rechaza —lo calibra
 * él— pero `volumeSteps` lo DICE en cada columna (`StepVolume.aviso`).
 */
export const STEP_RATIO_EVIDENCE_RANGE: readonly [number, number] = [0.05, 0.15];

/**
 * LA TABLA EN USO. Diez niveles, todos al escalón de la literatura.
 *
 * ── Está uniforme A PROPÓSITO, y esto es lo que hay que decidir ─────────────
 * Que el parámetro sea por nivel no significa que deba VARIAR por nivel: son
 * dos cosas distintas y solo la primera es de ingeniería. Hoy no hay ni un
 * estudio que compare tasas de progresión entre niveles, y el único ensayo que
 * frenó a propósito a los novatos no redujo sus lesiones. Y su propio catálogo,
 * medido abajo, tampoco separa a los niveles gran cosa (de +12,3% a +16,7%, sin
 * tendencia monótona). Así que el default no inventa una curva: repite el mismo
 * número diez veces, y deja el hueco para que él escriba la suya si la tiene.
 *
 * ── LAS TRES FUENTES, QUE NO DICEN LO MISMO ────────────────────────────────
 * Ninguna se elige aquí. Las tres están medidas, las tres son citables, y la
 * decisión de cuál manda es del entrenador:
 *
 *   1. **Literatura, por sesión** → +10%  (`DEFAULT_STEP_RATIO`, arriba).
 *      Frandsen 2025. Es lo que hay en uso hoy.
 *
 *   2. **Su práctica de CALENDARIO** → +20%
 *      (`STEP_RATIO_BY_LEVEL_CALENDARIO_COACH`). Mediana ×1,20 de 230 escalones
 *      reales suyos. **Casi el doble de lo que le impone el código.** OJO A LA
 *      UNIDAD: eso es semana a semana en su histórico de planificación, no
 *      columna a columna dentro de una celda. Comparar los dos números
 *      directamente supone que los dos ejes son el mismo eje, y eso está sin
 *      demostrar (ver `docs/specs/autoria-directa-entrenador/doctrina-escalera.md`
 *      §1, que avisa justo de esto).
 *
 *   3. **Su catálogo, en ESTE eje exacto** → +14,3% de mediana
 *      (`STEP_RATIO_BY_LEVEL_CATALOGO_COACH`). Es la única de las tres medida
 *      sobre lo que aquí se calcula: peldaño → peldaño DENTRO del mismo bloque,
 *      que es la misma celda al mismo nivel con más dosis.
 *
 * Si la 2 y la 3 fueran el mismo eje darían el mismo número, y dan ×1,20 frente
 * a ×1,14. Esa distancia es la que hay que resolver antes de mover el default.
 *
 * ── CUÁNTO CAMBIA DE VERDAD MOVER ESTE NÚMERO (medido, 2026-08-15) ─────────
 * Conviene saberlo antes de calibrar: el eje NO tiene resolución continua. El
 * volumen de cada columna no es «el pedido redondeado», es el que **más filas
 * conserva** de la columna anterior (ver `volumeSteps`), y eso agrupa ratios
 * distintos en la misma respuesta. Barriendo 51 ratios entre +5% y +30% sobre
 * siete bases reales (1000-2400 m, piscina de 25, piezas de 50-800):
 *
 *   base    resultados distintos     +12,3% / +14,3% / +16,7% dan…
 *   1400    6 de 51                  [1600, 1800] las tres
 *   1800    5 de 51                  [2100, 2400] las tres
 *   2000    8 de 51                  [2250, 2400] / [2250, 2625] / igual
 *
 * Es decir: **toda su curva medida por nivel (de +12,3% a +16,7%) cae dentro de
 * un mismo escalón en 5 de las 7 bases.** Poner un valor distinto por nivel
 * dentro de esa horquilla no cambiaría ni una columna. Lo que sí separa es la
 * distancia entre +10% y +20% (a 1400 m: [1600, 1800] frente a [1600, 2000]).
 *
 * La consecuencia para la decisión es concreta: **la pregunta útil no es qué
 * decimal poner en cada nivel, sino si el escalón es el de la literatura (+10%)
 * o el suyo (+14% / +20%)** — y si el nivel debe cambiarlo, con qué salto.
 * La maquinaria por nivel está y funciona; lo que hace falta es que los valores
 * se separen lo bastante como para que se note.
 */
export const STEP_RATIO_BY_LEVEL: StepRatioByLevel = uniformStepRatios(DEFAULT_STEP_RATIO);

/**
 * SU PRÁCTICA, eje de CALENDARIO: +20% por escalón.
 *
 * No se re-teclea el 1,20: se deriva de `LADDER_DOCTRINE.volumeStepRatio`, que
 * es donde vive. Este repositorio ya tiene el tope de repeticiones en cinco
 * sitios que hoy coinciden y mañana no; una copia más del ×1,20 sería la sexta.
 * Si él recalibra la doctrina de escaleras, esta tabla se mueve sola.
 */
export const COACH_CALENDAR_STEP_RATIO = LADDER_DOCTRINE.volumeStepRatio - 1;

export const STEP_RATIO_BY_LEVEL_CALENDARIO_COACH: StepRatioByLevel =
  uniformStepRatios(COACH_CALENDAR_STEP_RATIO);

/**
 * SU CATÁLOGO, medido en ESTE eje y POR NIVEL — la única tabla de las tres que
 * de verdad tiene un valor distinto por nivel.
 *
 * Medición del 2026-08-15, reejecutable con
 * `scripts/tmp-medir-escalon-volumen-por-nivel.ts`: dentro de cada
 * `workout_blocks` (= una celda a UN nivel) se ordenan sus peldaños por
 * `variation_index` y se compara el volumen en zona de cada uno con el
 * siguiente. Se excluyen los peldaños `source='llm_variation'` (315 de 3.419:
 * son del generador, no suyos) y las transiciones que cambian de unidad.
 *
 *   nivel  transiciones  suben  mediana ↑   planas
 *   N1        240          97    ×1,143      39,2%
 *   N2        240         101    ×1,143      35,8%
 *   N3        249          94    ×1,125      42,2%
 *   N4        249          84    ×1,143      46,6%
 *   N5        260          97    ×1,167      41,5%
 *   N6        260          97    ×1,143      43,5%
 *   N7        267          98    ×1,140      41,6%
 *   N8        278         108    ×1,125      41,4%
 *   N9        278         104    ×1,123      43,5%
 *   N10       314         107    ×1,125      52,2%
 *   TOTAL   2.635         987    ×1,143      43,0%
 *
 * Tres lecturas que conviene no perder:
 *   · **El nivel casi no mueve la tasa.** De N9 (+12,3%) a N5 (+16,7%), sin
 *     tendencia. Si él quiere que el nivel importe, la variación tendrá que
 *     venir de su criterio: sus datos no la contienen.
 *   · **Nueve de sus diez niveles caben en la horquilla de la literatura; N5 no.**
 *     Su +16,7% pasa del techo del 15% y dispara `avisoDeEscalon`. Es el único.
 *     Está fijado en el test para que una medición futura tenga que declararlo
 *     si cambia.
 *   · **El 43% de las transiciones NO mueve el volumen.** Su escalera avanza
 *     casi la mitad de las veces por otra palanca (es la meseta que
 *     `LADDER_DOCTRINE.plateauProbability` ya mide). Una columna de volumen que
 *     sube SIEMPRE no reproduce su escalera aunque acierte la tasa — eso es una
 *     decisión aparte de este parámetro, y sigue abierta.
 */
export const STEP_RATIO_BY_LEVEL_CATALOGO_COACH: StepRatioByLevel = [
  0.143, 0.143, 0.125, 0.143, 0.167, 0.143, 0.14, 0.125, 0.123, 0.125,
];

/**
 * El escalón de un nivel. **Único camino** para llegar al número: no hay
 * ninguna otra forma de construir el eje de volumen (`volumeSteps` lo llama y
 * no acepta una lista de pasos suelta), así que la tabla no puede quedarse
 * calculada y sin aplicar.
 *
 * Lanza fuera de N1..N10 en vez de recortar: un nivel 0 u 11 no existe en la
 * base, y devolver calladamente el escalón de N10 para un nivel que nadie tiene
 * es cómo se fabrica un parámetro que parece configurado y no lo está.
 */
export function stepRatioForLevel(
  levelN: number,
  table: StepRatioByLevel = STEP_RATIO_BY_LEVEL,
): number {
  if (!Number.isInteger(levelN) || levelN < 1 || levelN > NIVELES) {
    throw new RangeError(
      `nivel ${levelN} fuera de N1..N${NIVELES}: el escalón del eje de volumen se fija por nivel y no hay fila para ése.`,
    );
  }
  return table[levelN - 1]!;
}

/**
 * ¿El escalón configurado para este nivel sale de lo que la evidencia sostiene?
 *
 * Devuelve el aviso o `null`. Se EJECUTA en `volumeSteps` y viaja en cada
 * columna; con la tabla por defecto (+10%) no salta nunca, y con la suya de
 * calendario (+20%) salta siempre. Las dos ramas están en el test: una
 * condición que no puede ser falsa no es un guardarraíl.
 *
 * No rechaza nada. El parámetro es suyo; lo que no puede pasar es que se salga
 * de la horquilla en silencio.
 */
export function avisoDeEscalon(
  levelN: number,
  table: StepRatioByLevel = STEP_RATIO_BY_LEVEL,
): string | null {
  const ratio = stepRatioForLevel(levelN, table);
  const [lo, hi] = STEP_RATIO_EVIDENCE_RANGE;
  if (ratio >= lo - 1e-9 && ratio <= hi + 1e-9) return null;
  // SEGUNDA PERSONA: este texto se pinta en la rejilla y quien la mira es el
  // entrenador. Los comentarios siguen en tercera («su catálogo») porque los lee
  // quien programa; lo que sale por pantalla le habla a él.
  return (
    `escalón de N${levelN} = +${(ratio * 100).toFixed(1)}%, fuera de la horquilla con evidencia ` +
    `(+${lo * 100}% a +${hi * 100}%, Frandsen 2025 por SESIÓN). Tu catálogo da +14,3% de mediana en este eje ` +
    `y tu calendario +20% en otro. Es tu decisión: aquí solo se dice.`
  );
}

/**
 * Margen de redondeo tolerable, en puntos porcentuales sobre el incremento
 * pedido. No hay literatura sobre esto; el anclaje es que la mejor evidencia
 * disponible NO distingue una progresión del 1-10% de una del ≤1% (HRR 1,19;
 * IC 0,90-1,57; p=0,22), así que un desvío de unos pocos puntos está por debajo
 * de lo que la ciencia resuelve.
 *
 * ── Ahora se APLICA, que hasta hoy no ─────────────────────────────────────
 * Era una constante exportada, con su cita, su test de valor… y cero llamantes:
 * el docblock de `volumeSteps` llegaba a decir que la banda de búsqueda iba «a
 * lo pedido más `STEP_TOLERANCE`» y el código usa `STEP_BAND[1]` (×1,5), que es
 * otra cosa. Otro parámetro documentado que no ejecutaba nadie.
 *
 * Su trabajo, desde ahora: cuando el volumen que MEJOR alinea las filas deja el
 * incremento real a más de esto de lo pedido, la columna lo dice
 * (`StepVolume.avisos`). No se rechaza —el criterio de alineación manda a
 * propósito, ver `volumeSteps`— pero deja de pasar en silencio. Medido sobre
 * bases reales de 1000 a 2400 m con la tabla por defecto: salta en 2 de 14
 * columnas (a 1400 m se pide +10% y el eje da +14,3%).
 */
export const STEP_TOLERANCE = 0.03;

/**
 * Banda de búsqueda alrededor del incremento pedido, en múltiplos de éste. El
 * suelo (la mitad) es donde el escalón deja de distinguirse del anterior; el
 * techo (×1,5) es el 15% de la horquilla defendible cuando se pide el 10%.
 * Fuera de esta banda no se elige un volumen: se avisa.
 *
 * OJO AL ACOPLAR ESTO CON EL ESCALÓN POR NIVEL: la banda es RELATIVA al ratio
 * pedido, así que se estira con él. Con +10% busca entre +5% y +15% —que es
 * exactamente la horquilla con evidencia— pero con su +20% de calendario
 * buscaría entre +10% y +30%, y ese techo es la banda de riesgo elevado de
 * Frandsen (>10-30%: HRR 1,64). La coincidencia «banda de búsqueda = horquilla
 * defendible» solo se da al 10%; a cualquier otro ratio hay que decidir si el
 * techo sigue siendo ×1,5 o pasa a ser el 15% absoluto. Sin decidir.
 */
export const STEP_BAND: readonly [number, number] = [0.5, 1.5];

/**
 * Cuándo dos continuidades cuentan como "la misma fila". Es RELATIVA a propósito.
 *
 * Con una tolerancia ABSOLUTA de 0,02 el algoritmo daba por alineados un
 * `20x75` (continuidad 0,050) y un `28x50` (0,036): difieren en 0,014, pero eso
 * es un 28% del valor — no son la misma fila ni de lejos. En el otro extremo,
 * 0,02 sobre una continuidad de 0,5 es un 4%: demasiado estricto. La escala de
 * este eje es multiplicativa (1/n), así que la tolerancia también.
 *
 * Efecto medido: con la absoluta se elegía 1500 m como escalón desde 1400
 * (3 filas rotas); con la relativa gana 1600, donde caben 16x100, 8x200, 4x400
 * y 2x800 — la matriz sale entera y `7x200 → 8x200` es su mecánica literal.
 */
export const CONTINUITY_MATCH_RATIO = 0.15;

/** ¿Son la misma fila? Comparación relativa (ver CONTINUITY_MATCH_RATIO). */
export function sameContinuity(a: number, b: number, ratio = CONTINUITY_MATCH_RATIO): boolean {
  const escala = Math.max(Math.abs(a), Math.abs(b));
  if (escala === 0) return true;
  return Math.abs(a - b) / escala <= ratio;
}

export interface StepVolume {
  volume: number;
  /** Incremento pedido (0 en la base). */
  nominal: number;
  /** Incremento REALMENTE conseguido tras elegir un volumen que se deje trocear. */
  real: number;
  /** Cuántas formas admite este volumen. Menos de 3 y la columna sale coja. */
  shapes: number;
  /**
   * Cuántas de esas formas COINCIDEN en continuidad con la columna anterior.
   * Es la cifra que de verdad importa: son las filas que se van a poder
   * recorrer de un escalón de volumen al siguiente. 0 en la base.
   */
  aligned?: number;
  /** Nivel cuyo escalón ha construido esta columna. */
  levelN: number;
  /**
   * El escalón que se ha usado, en tanto por uno. Va en CADA columna a
   * propósito: es lo que permite comprobar desde fuera —en el informe, en un
   * test, en la pantalla— que el parámetro por nivel de verdad ha llegado
   * hasta aquí y no se ha quedado en una constante por el camino.
   */
  ratio: number;
  /**
   * `true` si esta columna existe porque él escribe esa dosis, no porque la
   * propusiera el escalón. Distinguirlo importa: una columna anclada en un
   * entreno suyo no se puede mover para cuadrar la aritmética.
   */
  esAncla?: boolean;
  /**
   * Lo que hay que decir de esta columna. Tres cosas distintas caben aquí: que
   * el escalón configurado se sale de la horquilla con evidencia
   * (`avisoDeEscalon`), que el volumen elegido no ha podido dar lo que se pedía
   * (`STEP_TOLERANCE`), y que el eje se ha parado en el techo del nivel
   * (`AVISO_TECHO_NIVEL`). Vacío = nada que declarar.
   */
  avisos: string[];
  /**
   * true en la ÚLTIMA columna cuando el eje se ha detenido por el techo del
   * nivel. Es un booleano y no solo un texto a propósito: una pantalla o un
   * test que quiera saber si la columna se paró no debería tener que buscar una
   * subcadena en castellano.
   */
  topeDeNivel?: boolean;
}

/**
 * Prefijo del aviso de techo. Tiene código propio porque no es la misma clase
 * de cosa que los otros dos: los otros hablan del PARÁMETRO, éste dice que la
 * celda se ha quedado sin recorrido y que el paso siguiente es cambiar de
 * nivel.
 */
export const AVISO_TECHO_NIVEL = "techo de nivel:";

/**
 * EL TECHO DEL EJE DE VOLUMEN, con de dónde sale — o con por qué no lo hay.
 *
 * Tres estados y ninguno ambiguo, que es lo que este repositorio paga caro
 * cuando se confunden: `undefined` (nadie ha mirado) ≠ `{valor:null}` (se ha
 * mirado y no hay, con el motivo) ≠ `{valor:N}` (hay techo). «Sin comprobar»
 * no es «sin techo», igual que sin comprobar no es «bien».
 */
export interface VolumeCeiling {
  /** El techo en la unidad de la celda, o `null` si se buscó y no hay. */
  valor: number | null;
  /** De dónde sale el número — o por qué falta. Nunca vacío. */
  procedencia: string;
}

/**
 * De dónde sale el eje de volumen: del NIVEL. Es un objeto y no dos argumentos
 * sueltos para que el nivel sea obligatorio y visible en la llamada.
 */
export interface VolumeAxisSpec {
  /** Nivel de la celda, N1..N10. Es quien elige el escalón. */
  levelN: number;
  /** Cuántas columnas ADEMÁS de la base. */
  columns: number;
  /**
   * Calibración alternativa. Sirve para probar la suya
   * (`STEP_RATIO_BY_LEVEL_CATALOGO_COACH`, `…_CALENDARIO_COACH`) o una tabla
   * a mano, sin tocar el código ni duplicar el número: siga el camino que siga,
   * el ratio sale de `stepRatioForLevel`.
   */
  table?: StepRatioByLevel;
  /**
   * TECHO del eje: hasta dónde puede subir la dosis DENTRO de este nivel.
   *
   * Doctrina suya, dicha dos veces: «genera una rejilla sabiendo volúmenes
   * máximos y tiempos máximos que puede estar cada nivel» y «el nivel fija el
   * volumen absoluto y el techo, no la tasa». Encaja con lo que la literatura
   * sostiene: el PORCENTAJE de subida no se separa por nivel (ver
   * `STEP_RATIO_BY_LEVEL`), pero el volumen absoluto sí — y sin techo la
   * columna de un N5 trepa indefinidamente hasta cruzarse con la de N7 sin que
   * nadie lo diga.
   *
   * El número NO se inventa aquí ni se calcula: se MIDE en el catálogo (la
   * misma celda en el nivel siguiente) y lo pasa quien tiene base de datos —
   * `app/(app)/library/cell-matrix-actions.ts`. Este módulo es puro.
   *
   * Cuando el siguiente escalón cruzaría el techo, la columna **no se genera**
   * (o se recorta al techo si éste cae dentro de la banda de búsqueda) y se
   * dice, porque lo que toca ahí no es estirar la columna: es SUBIR DE NIVEL.
   */
  ceiling?: VolumeCeiling | null;
}

/**
 * Escalones del eje de volumen. El incremento es un PORCENTAJE, nunca una
 * repetición: "quien hace 10x100 sube uno, quien hace 20 tiene que subir 2"
 * (él, 2026-08-14). Sumar una pieza fija da +10% a uno y +5% al otro.
 *
 * Y el volumen elegido no puede ser cualquiera que caiga en el `quantum`: tiene
 * que DEJARSE TROCEAR. La primera versión cogía el múltiplo de 25 más cercano y
 * produjo 1550 m, que solo admite `2x775` y `1x1550` — la columna entera salió
 * repitiendo `2x775`. El grano efectivo no son los 25 m de la piscina sino la
 * longitud de la repetición, así que aquí se busca dentro de la banda tolerable
 * el volumen que MÁS formas admita, y solo se desempata por cercanía al ideal.
 *
 * La banda va de la mitad del incremento pedido (por debajo, el escalón deja de
 * distinguirse del anterior) a vez y media (`STEP_BAND`). Aquí ponía «a lo
 * pedido más `STEP_TOLERANCE`», que describía un comportamiento que este código
 * no tiene: son ×1,5, no +3 puntos. Corregido, y `STEP_TOLERANCE` pasa a hacer
 * el trabajo que su nombre promete — avisar cuando lo conseguido se aleja de lo
 * pedido.
 *
 * EL ESCALÓN LO PONE EL NIVEL, y no hay otra puerta: la firma pide un
 * `VolumeAxisSpec`, no una lista de pasos. Antes recibía `number[]` y los dos
 * scripts que la llaman escribían `[0.1, 0.1]` a mano, con lo que
 * `DEFAULT_STEP_RATIO` —30 líneas de docblock con su ECA— no tenía ni un
 * llamante: era el parámetro documentado que nadie aplicaba. Ahora el nivel es
 * obligatorio, el ratio sale de `stepRatioForLevel` y viaja en cada columna
 * (`StepVolume.ratio`) para que se pueda comprobar desde fuera.
 */
export function volumeSteps(
  base: number,
  eje: VolumeAxisSpec,
  quantum: number,
  opts: {
    minPiece?: number;
    maxPiece?: number;
    maxReps?: number;
    /**
     * LA MISMA banda que usará quien pinte la rejilla. Sin este parámetro,
     * volumeSteps elegía las columnas con divisibilidad exacta (tolerancia 0)
     * mientras `buildCellMatrixSkeleton` pintaba con ±3%: el eje de volumen se
     * optimizaba contra una rejilla QUE NO ES LA QUE SE VE. Cazado por el
     * escéptico del flujo del 2026-08-15 — dos tolerancias para la misma regla
     * dentro de la misma tubería es la clase de divergencia silenciosa que este
     * repo ya ha pagado con el piso de descanso (300/400) y la lectura de zona.
     */
    volumeTolerance?: number;
    /**
     * SUS DOSIS REALES en esta celda. Cuando una cae dentro de la banda del
     * escalón, GANA como volumen de esa columna aunque otro alinee alguna fila
     * más: una columna que contiene un entreno suyo vale más que una columna
     * teóricamente mejor donde él no tiene nada. Es el mismo criterio que ya
     * rige las filas (`continuityTargetsFromAnchors`), aplicado al otro eje.
     */
    anclas?: readonly number[];
  } = {},
): StepVolume[] {
  const minPiece = opts.minPiece ?? quantum;
  const maxReps = opts.maxReps ?? DEFAULT_MAX_REPS;
  const tolerance = opts.volumeTolerance ?? 0;
  const shapeCount = (v: number) =>
    validShapes(v, quantum, minPiece, maxReps, opts.maxPiece, tolerance).length;

  const ratio = stepRatioForLevel(eje.levelN, eje.table);
  const deHorquilla = avisoDeEscalon(eje.levelN, eje.table);
  const columnas = Math.max(0, Math.trunc(eje.columns));
  const steps = new Array<number>(columnas).fill(ratio);

  // EL TECHO, ya cuantizado. `undefined` = nadie ha mirado; `{valor:null}` = se
  // miró y no hay. Los dos casos dejan el eje sin tope, pero el motivo se dice
  // aguas arriba (`construirMatrizCelda`) y no se confunden.
  const techo =
    eje.ceiling && typeof eje.ceiling.valor === "number" && eje.ceiling.valor > 0
      ? { q: Math.floor(eje.ceiling.valor / quantum) * quantum, ...eje.ceiling }
      : null;

  const out: StepVolume[] = [
    {
      volume: base,
      nominal: 0,
      real: 0,
      shapes: shapeCount(base),
      levelN: eje.levelN,
      ratio,
      avisos: deHorquilla ? [deHorquilla] : [],
    },
  ];
  let acumulado = base;

  /** Para el eje aquí y dilo en la última columna que sí existe. */
  const pararEnElTecho = (motivo: string) => {
    const ultima = out[out.length - 1]!;
    ultima.topeDeNivel = true;
    ultima.avisos = [
      ...ultima.avisos,
      `${AVISO_TECHO_NIVEL} el eje de volumen se detiene en ${ultima.volume} porque el techo de N${eje.levelN} es ` +
        `${techo!.valor} (${techo!.procedencia}). ${motivo} Lo que toca a partir de aquí no es estirar la columna: ` +
        `es SUBIR DE NIVEL — más dosis con la misma celda ya es la celda del nivel siguiente.`,
    ];
  };

  for (const step of steps) {
    const ideal = acumulado * (1 + step);
    const lo = Math.ceil((acumulado * (1 + step * STEP_BAND[0])) / quantum) * quantum;
    let hi = Math.floor((acumulado * (1 + step * STEP_BAND[1])) / quantum) * quantum;

    if (techo !== null) {
      if (acumulado >= techo.q) {
        pararEnElTecho(`La columna base ya está en el techo o por encima.`);
        break;
      }
      if (lo > techo.q) {
        // Ni el escalón MÁS PEQUEÑO de la banda cabe por debajo del techo: la
        // columna no se genera. Recortarla al techo daría un escalón por debajo
        // de la mitad del pedido, que es donde el propio `STEP_BAND` dice que
        // deja de distinguirse del anterior.
        pararEnElTecho(
          `El escalón más corto de la banda (${lo}) ya lo cruzaría, así que esa columna no se genera.`,
        );
        break;
      }
      // El techo cae DENTRO de la banda: se recorta la búsqueda, no se salta la
      // columna. Ese último escalón es más pequeño de lo pedido y `STEP_TOLERANCE`
      // ya lo dirá por su cuenta.
      hi = Math.min(hi, techo.q);
    }

    // Continuidades de la columna ANTERIOR: es contra ellas contra las que hay
    // que alinearse.
    const previas = validShapes(acumulado, quantum, minPiece, maxReps, opts.maxPiece, tolerance).map(
      (s) => s.continuity,
    );

    let mejor = Math.round(ideal / quantum) * quantum;
    let mejorAlineadas = -1;
    let mejorFormas = 0;
    for (let v = lo; v <= hi; v += quantum) {
      const formas = validShapes(v, quantum, minPiece, maxReps, opts.maxPiece, tolerance);
      // ALINEACIÓN, no cantidad. El eje de volumen sirve para recorrer una
      // FILA: si la columna nueva no comparte continuidades con la anterior,
      // las filas se parten y el eje deja de poder recorrerse. Puntuar por
      // "cuántas formas admite" produjo 1050 m —5 formas, pero casi ninguna
      // compartida con 1000— y la matriz salió agujereada.
      // CUÁNTAS FILAS DE LA COLUMNA ANTERIOR SOBREVIVEN. Contar al revés
      // —formas nuevas que casan— premia a los volúmenes con muchas formas
      // aunque pierdan filas por el camino, y lo que se recorre en el eje de
      // volumen es una FILA: la que no sobrevive es un camino cortado.
      const alineadas = previas.filter((p) => formas.some((f) => sameContinuity(f.continuity, p))).length;
      if (
        alineadas > mejorAlineadas ||
        (alineadas === mejorAlineadas && Math.abs(v - ideal) < Math.abs(mejor - ideal))
      ) {
        mejor = v;
        mejorAlineadas = alineadas;
        mejorFormas = formas.length;
      }
    }

    const real = mejor / acumulado - 1;
    const avisos = deHorquilla ? [deHorquilla] : [];
    // EJECUTA `STEP_TOLERANCE`: el volumen que mejor alinea las filas puede no
    // ser el que pedía el escalón, y eso hay que decirlo. Es lo que separa
    // «el parámetro se aplicó» de «el parámetro se cumplió».
    if (Math.abs(real - step) > STEP_TOLERANCE) {
      avisos.push(
        `columna ${mejor}: se pidió +${(step * 100).toFixed(1)}% y el eje da +${(real * 100).toFixed(1)}% ` +
          `(${((real - step) * 100).toFixed(1)} pp, más de los ${STEP_TOLERANCE * 100} de margen). ` +
          `Manda la alineación de filas: el volumen que conserva más filas de la columna anterior no es el que pedía el escalón.`,
      );
    }
    out.push({
      volume: mejor,
      nominal: step,
      real,
      shapes: mejorFormas || shapeCount(mejor),
      aligned: Math.max(0, mejorAlineadas),
      levelN: eje.levelN,
      ratio,
      avisos,
    });
    acumulado = mejor;
  }

  // ── SUS DOSIS MANDAN SOBRE EL EJE GENERADO ────────────────────────────────
  //
  // Hasta aquí el eje es el del escalón, sin mirar lo que él escribe. Anclarlo
  // COLUMNA A COLUMNA (el primer intento, 2026-08-16) sale mal y está medido:
  // al fijar su 51' en la segunda columna, la tercera arrancaba desde ahí y se
  // quedaba en 56', de modo que sus cinco entrenos de 60' dejaban de caber.
  // Se ganaban tres y se perdían cinco. El anclaje tiene que decidirse sobre el
  // EJE ENTERO, no paso a paso.
  //
  // Así que las columnas se recomponen: primero SUS dosis (fundidas entre sí
  // por la misma tolerancia con la que se pinta una casilla, porque dos dosis
  // que distan menos que eso serían la misma columna dos veces), y después las
  // generadas por el escalón rellenan lo que quede libre. Si sobran, se van
  // primero las generadas: una columna donde él tiene un entreno vale más que
  // una que solo propone el escalón.
  const anclas = (opts.anclas ?? []).filter((v) => v > base + base * tolerance);
  if (anclas.length === 0) return out;

  const cuantizar = (v: number) => Math.round(v / quantum) * quantum;
  const generadas = out.slice(1).map((c) => c.volume);
  // EL TECHO NO PUEDE ECHAR A SUS PROPIOS ENTRENOS.
  //
  // Cazado en vivo el 2026-08-17 en su celda de natación·Z7·desarrollo·N1: el
  // techo del nivel la paraba en 300 m —una sola columna, «de 300 m a 300 m»—
  // mientras sus diez peldaños de esa celda miden 350, 375, 400 y 450 m. Al
  // filtrar las anclas por el techo, SIETE DE SUS DIEZ ENTRENOS quedaban fuera
  // de su propia rejilla, con siete párrafos explicando por qué. Su reacción
  // fue exacta: «muchos avisos de que no caben y no sé por qué no caben».
  //
  // El techo acota lo que se GENERA —cuánto puede crecer la dosis dentro del
  // nivel antes de que eso sea el nivel siguiente—, no lo que él ya escribió.
  // Si su entreno lo cruza, el dato raro es el techo, no el entreno: es el
  // mismo criterio que este fichero ya aplica al tope de pieza («si él escribe
  // algo más largo, gana lo suyo CON aviso»). Así que sus dosis entran siempre
  // y las generadas siguen respetando el techo.
  const cabenTodas = volumeTargetsFromAnchors(
    anclas.map(cuantizar),
    generadas.filter((v) => (techo === null ? true : v <= techo.q)),
    tolerance,
  );
  const anclasSobreElTecho =
    techo === null ? [] : cabenTodas.filter((t) => t.origen === "ancla" && t.volume > techo.q);

  // EL ANCHO LO DICTAN SUS DOSIS, NO LA CONVENCIÓN.
  //
  // El primer intento recortaba a `columnas` (2 por defecto) y con eso volvían
  // a quedarse fuera entrenos suyos: en su celda de Z7·N1 tiene CUATRO dosis
  // distintas (350, 375, 400 y 450) y sólo cabían dos. Es exactamente el mismo
  // razonamiento que este fichero ya aplica al eje de filas —«el número de
  // filas lo dicta la geometría, no la convención de 10»—: una rejilla que no
  // contiene sus entrenos no es la rejilla de su celda.
  //
  // Así que TODAS sus dosis entran, y las generadas rellenan hasta el ancho
  // pedido si aún queda sitio. Si él tiene cuatro dosis, la rejilla tiene cinco
  // columnas y no hay nada que explicar.
  const anclasElegidas = cabenTodas.filter((t) => t.origen === "ancla");
  const huecosLibres = Math.max(0, columnas - anclasElegidas.length);
  const elegidas = [
    ...anclasElegidas,
    ...cabenTodas.filter((t) => t.origen !== "ancla").slice(0, huecosLibres),
  ].sort((a, b) => a.volume - b.volume);

  const recompuesto: StepVolume[] = [out[0]!];
  let anterior = base;
  for (const t of elegidas) {
    const formas = validShapes(t.volume, quantum, minPiece, maxReps, opts.maxPiece, tolerance);
    const previas = validShapes(anterior, quantum, minPiece, maxReps, opts.maxPiece, tolerance).map(
      (f) => f.continuity,
    );
    const real = t.volume / anterior - 1;
    const avisos = deHorquilla ? [deHorquilla] : [];
    if (t.origen !== "ancla" && Math.abs(real - ratio) > STEP_TOLERANCE) {
      avisos.push(
        `columna ${t.volume}: se pidió +${(ratio * 100).toFixed(1)}% y el eje da +${(real * 100).toFixed(1)}%. ` +
          `Manda que el eje contenga tus dosis reales: las columnas se colocan donde tú entrenas.`,
      );
    }
    recompuesto.push({
      volume: t.volume,
      nominal: ratio,
      real,
      shapes: formas.length,
      aligned: previas.filter((p) => formas.some((f) => sameContinuity(f.continuity, p))).length,
      levelN: eje.levelN,
      ratio,
      esAncla: t.origen === "ancla",
      avisos,
    });
    anterior = t.volume;
  }

  // Si alguna dosis suya cruza el techo, se DICE en su columna: ni se esconde
  // el entreno ni se calla que el techo del nivel se ha quedado corto.
  if (anclasSobreElTecho.length > 0 && techo !== null) {
    for (const col of recompuesto) {
      if (!col.esAncla || col.volume <= techo.q) continue;
      col.avisos = [
        ...col.avisos,
        `Esta columna es una dosis TUYA (${col.volume}) y pasa del techo de N${eje.levelN}, que está en ` +
          `${techo.valor} (${techo.procedencia}). Entra igual —la rejilla no puede dejar fuera un entreno que ` +
          `ya escribiste—, pero el techo de este nivel se te ha quedado corto: o es el techo el que hay que ` +
          `revisar, o este entreno pertenece al nivel de arriba.`,
      ];
    }
  }

  // El tope de nivel se conserva si el eje recompuesto llega hasta él.
  const ultimaVieja = out[out.length - 1]!;
  const ultimaNueva = recompuesto[recompuesto.length - 1]!;
  if (ultimaVieja.topeDeNivel && ultimaNueva.volume >= ultimaVieja.volume) {
    ultimaNueva.topeDeNivel = true;
    ultimaNueva.avisos = [...ultimaNueva.avisos, ...ultimaVieja.avisos.filter((a) => a.includes(AVISO_TECHO_NIVEL))];
  }

  return recompuesto;
}
