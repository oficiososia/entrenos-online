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
 * identifica por CONTINUIDAD (qué fracción del volumen va de una tirada), que
 * es además exactamente lo que mide `measureHardness`: continuidad = pieza /
 * volumen = 1/repeticiones. La fila «continuidad ≈ 0,25» existe en los tres
 * volúmenes y se realiza como 4x250, 4x300 y 4x350: la MISMA forma a tres
 * dosis. Eso es una matriz; tres escaleras sueltas no lo son.
 *
 * ── El número de filas SALE de la geometría ─────────────────────────────────
 * "Estamos estableciendo que sean 10 filas pero pueden ser menos, habitualmente
 * lo serán — esto es por convención que lo hizo el entrenador" (él). Aquí no se
 * pide un número: se enumeran las formas que de verdad caben y salen las que
 * salgan. Pedir un número fijo es lo que hizo al modelo duplicar un peldaño.
 */

/** Una casilla del esqueleto: la FORMA, sin el descanso (que es doctrina). */
export interface MatrixCell {
  /** Nº de repeticiones. */
  reps: number;
  /** Metros (o segundos) por repetición. */
  piece: number;
  /** Volumen REAL de la casilla = reps × piece. */
  volume: number;
  /** pieza / volumen = 1/reps. La coordenada de la FILA. */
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
   */
  continuityTargets?: number[];
}

export const DEFAULT_MAX_REPS = 29;

export const DEFAULT_CONTINUITY_TARGETS = [1 / 12, 1 / 8, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1];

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
    out.push({ reps, piece, volume: real, continuity: 1 / reps, volumeDeviation: desviacion });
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
 */
function assignShapesToTargets(
  shapes: MatrixCell[],
  targets: number[],
): { byTarget: Map<number, MatrixCell>; descartadas: MatrixCell[] } {
  const byTarget = new Map<number, MatrixCell>();
  const descartadas: MatrixCell[] = [];

  for (const shape of shapes) {
    let mejor = 0;
    let mejorGap = Infinity;
    targets.forEach((t, i) => {
      const gap = Math.abs(shape.continuity - t);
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
    if (mejorGap < Math.abs(actual.continuity - targets[mejor]!)) {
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

  return { volumes: params.volumes, rows, avisos };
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
 * única unidad donde hay señal. Rango defendible: **5-15%**. Por debajo del 5%
 * el escalón se hunde en el ruido; por encima del 15% se entra en las bandas
 * de riesgo elevado.
 *
 * NO varía por nivel: no hay ni un estudio que haya comparado tasas de
 * progresión entre niveles, y el único ensayo que frenó a propósito a los
 * novatos no redujo sus lesiones. Lo que el nivel fija es el VOLUMEN ABSOLUTO
 * y su techo, no la tasa.
 */
export const DEFAULT_STEP_RATIO = 0.1;

/**
 * Margen de redondeo tolerable, en tanto por uno sobre el incremento pedido.
 * No hay literatura sobre esto; el anclaje es que la mejor evidencia disponible
 * NO distingue una progresión del 1-10% de una del ≤1% (HRR 1,19; IC 0,90-1,57;
 * p=0,22), así que un desvío de unos pocos puntos está por debajo de lo que la
 * ciencia resuelve.
 */
export const STEP_TOLERANCE = 0.03;

/**
 * Banda de búsqueda alrededor del incremento pedido, en múltiplos de éste. El
 * suelo (la mitad) es donde el escalón deja de distinguirse del anterior; el
 * techo (×1,5) es el 15% de la horquilla defendible cuando se pide el 10%.
 * Fuera de esta banda no se elige un volumen: se avisa.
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
 * distinguirse del anterior) a lo pedido más `STEP_TOLERANCE`.
 */
export function volumeSteps(
  base: number,
  steps: number[],
  quantum: number,
  opts: { minPiece?: number; maxPiece?: number; maxReps?: number } = {},
): StepVolume[] {
  const minPiece = opts.minPiece ?? quantum;
  const maxReps = opts.maxReps ?? DEFAULT_MAX_REPS;
  const shapeCount = (v: number) => validShapes(v, quantum, minPiece, maxReps, opts.maxPiece).length;

  const out: StepVolume[] = [{ volume: base, nominal: 0, real: 0, shapes: shapeCount(base) }];
  let acumulado = base;

  for (const step of steps) {
    const ideal = acumulado * (1 + step);
    const lo = Math.ceil((acumulado * (1 + step * STEP_BAND[0])) / quantum) * quantum;
    const hi = Math.floor((acumulado * (1 + step * STEP_BAND[1])) / quantum) * quantum;

    // Continuidades de la columna ANTERIOR: es contra ellas contra las que hay
    // que alinearse.
    const previas = validShapes(acumulado, quantum, minPiece, maxReps, opts.maxPiece).map(
      (s) => s.continuity,
    );

    let mejor = Math.round(ideal / quantum) * quantum;
    let mejorAlineadas = -1;
    let mejorFormas = 0;
    for (let v = lo; v <= hi; v += quantum) {
      const formas = validShapes(v, quantum, minPiece, maxReps, opts.maxPiece);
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

    out.push({
      volume: mejor,
      nominal: step,
      real: mejor / acumulado - 1,
      shapes: mejorFormas || shapeCount(mejor),
      aligned: Math.max(0, mejorAlineadas),
    });
    acumulado = mejor;
  }
  return out;
}
