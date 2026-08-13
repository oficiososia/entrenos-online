/**
 * GRAMÁTICA DE ESCALERAS — leer un entreno, situarlo en su escalera y
 * construir los peldaños que faltan.
 *
 * Es el razonamiento que pidió el entrenador, en sus tres pasos:
 *
 *   1. ENTENDER el entreno  → `readShape()`   (de qué está hecho)
 *   2. SITUARLO             → `locateRung()`  (su dureza y en qué escalón cae)
 *   3. CONSTRUIR los que faltan → `buildLadder()` (hacia arriba y hacia abajo)
 *
 * ## Qué NO hace este módulo
 *
 * - No toca `lib/workouts/hardness.ts` (ni lo modifica ni copia su fórmula: lo
 *   IMPORTA). Tampoco `lib/workouts/level-volume.ts`.
 * - No escribe en base de datos. Devuelve PROPUESTAS de texto; guardarlas es
 *   decisión de quien llame.
 * - No fija doctrina. Todos los valores del entrenador (cuánto sube cada
 *   palanca, en qué orden, cuántos peldaños se repiten) están en
 *   `LADDER_DOCTRINE`, en un solo sitio, marcados como PROPUESTA con el dato
 *   medido que los respalda. Se pasan por `opts.doctrine` para experimentar.
 *
 * ## Por qué "slots" y no el árbol `structure`
 *
 * La escalera del entrenador es TEXTO con andamio fijo: medido sobre su
 * catálogo (2.974 entrenos de los 2 lotes con origen documentado, 304
 * escaleras), el 71% de las transiciones que cambian algo MANTIENEN el
 * esqueleto exacto y solo mueven números — y de ésas, el 81% mueve UN SOLO
 * número. Es la misma firma que su histórico de calendario (R4: "andamio fijo
 * + una casilla editable", 66%). Trabajar sobre el texto enmascarado conserva
 * su notación tal cual la escribe; reconstruir desde el árbol la perdería.
 *
 * El árbol `structure` sigue siendo la vía para MEDIR (dureza, volumen): los
 * dos representaciones conviven, cada una para lo suyo.
 */

import { normalizeNotation, parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { measureHardness } from "@/lib/workouts/hardness";
import { measureLevelVolume, rankLevelVolume } from "@/lib/workouts/level-volume";

/* ========================================================================== */
/* Doctrina — TODO lo que es del entrenador vive aquí                         */
/* ========================================================================== */

/**
 * Las palancas que el entrenador mueve, con el vocabulario de sus propias
 * descripciones. Frecuencia medida sobre 1.088 transiciones de esqueleto
 * estable en los 2 lotes de origen documentado:
 *
 *   nReps 700 · repSize 303 · continuo 153 · series 86 · descanso 36 · salida 31
 */
export type Lever =
  /** nº de series del bloque externo — el `3` de `3x(…)` */
  | "series"
  /** nº de repeticiones dentro de la serie — el `6` de `6x25` */
  | "nReps"
  /** tamaño de la repetición corta — el `25` de `6x25` */
  | "repSize"
  /** el tramo largo en zona — el `100` de `100Z6` */
  | "continuo"
  /** recuperación explícita — `r=100Z1`, `R=200Z1`, `r'=2'30` */
  | "descanso"
  /** salida / send-off — `C/45"`, `c/1'30` */
  | "salida"
  /** número que la gramática no sabe nombrar (no se mueve nunca por sí solo) */
  | "otro";

export interface LadderDoctrine {
  /**
   * Cuánto sube el volumen en zona por peldaño que SE MUEVE.
   *
   * PROPUESTA: 1,20. No es un número inventado — es la R3 de su histórico de
   * calendario (mediana ×1,20 de 230 escalones reales, engram
   * `importacion-historico/progresiones-coach`). El catálogo, medido aparte,
   * da ×1,167 de mediana en las transiciones que suben (1.453 de ellas). Se
   * usa para DECIDIR CUÁNTOS peldaños se mueven entre dos anclas, no para
   * forzar el valor exacto de ninguno.
   */
  volumeStepRatio: number;

  /**
   * En qué orden mueve las palancas dentro de una escalera.
   *
   * PROPUESTA, medida por precedencia entre pares dentro de la misma escalera
   * (qué palanca se mueve antes por primera vez):
   *   · continuo antes que salida    3/4  (muestra corta)
   *   · salida antes que repSize   100% (5/5)
   *   · salida antes que nReps      89% (8/9)
   *   · continuo antes que descanso 80% (4/5)
   *   · continuo antes que repSize  71% (5/7)
   *   · descanso DESPUÉS de repSize 92% (12/13) y de nReps 80% (12/15)
   *   · nReps vs repSize            sin orden claro (26/22) → decide el volumen
   * Muestras cortas en varios pares: es una tendencia medida, no una ley.
   */
  leverOrder: readonly Lever[];

  /**
   * El "salto natural" de cada palanca: la rejilla en la que él escribe los
   * números. De aquí sale CUÁNTOS peldaños hace falta mover para ir de un
   * ancla a la otra — no de una fórmula de volumen.
   *
   * PROPUESTA leída de su notación: nado en múltiplos de 25 m (25/50/75/100)
   * con el tramo continuo saltando de 50 en 50 (100→150→200); tiempo en
   * múltiplos de 30" para las repeticiones y de 1' para el continuo.
   * `salida` y `descanso` valen 1 salto sea cual sea la diferencia: no se
   * incrementan, se REDEFINEN de golpe (45"→30", 30"→1').
   */
  notchByLever: Readonly<Record<Lever, { meters: number; seconds: number } | "single">>;

  /**
   * Palancas que NO mueven el volumen en zona (mueven la densidad). Cada una
   * consume UN peldaño aunque el volumen no cambie — por eso el nº de peldaños
   * que se mueven no se puede deducir solo del volumen.
   */
  volumeNeutralLevers: readonly Lever[];

  /**
   * Probabilidad medida de que el peldaño N sea IDÉNTICO al anterior, en
   * escaleras de 10 peldaños del corpus de confianza (269 escaleras).
   * Índice = nº de peldaño (0 y 1 no aplican).
   *
   * El dato duro: N2 repite en el 87% de las escaleras. La mediana de FORMAS
   * distintas en 10 casillas es 7 — exactamente lo que el entrenador describió
   * de su familia de referencia sin haberlo contado.
   */
  plateauProbability: readonly number[];

  /**
   * Rejilla de redondeo por unidad, para que los números propuestos se puedan
   * escribir y nadar/correr. PROPUESTA a partir de su notación real.
   */
  grid: { meters: number; seconds: number };
}

export const LADDER_DOCTRINE: LadderDoctrine = {
  volumeStepRatio: 1.2,
  leverOrder: ["continuo", "salida", "repSize", "nReps", "series", "descanso", "otro"],
  volumeNeutralLevers: ["salida", "descanso"],
  notchByLever: {
    series: { meters: 1, seconds: 1 },
    nReps: { meters: 1, seconds: 1 },
    repSize: { meters: 25, seconds: 30 },
    continuo: { meters: 50, seconds: 60 },
    salida: "single",
    descanso: "single",
    otro: "single",
  },
  // idx:      0     1     2     3     4     5     6     7     8     9    10
  plateauProbability: [0, 0, 0.87, 0.42, 0.54, 0.22, 0.37, 0.27, 0.38, 0.18, 0.36],
  grid: { meters: 25, seconds: 5 },
};

/* ========================================================================== */
/* PASO 1 — ENTENDER: leer el entreno y saber de qué está hecho               */
/* ========================================================================== */

/** Cómo estaba escrito el número, para poder volver a escribirlo igual. */
export type SlotMask = "int" | "min" | "sec" | "minsec";

export interface Slot {
  lever: Lever;
  /** Valor canónico: metros o repeticiones tal cual; tiempos SIEMPRE en segundos. */
  value: number;
  mask: SlotMask;
  /** `true` si el valor es un tiempo (mask distinto de `int`). */
  isTime: boolean;
}

export interface WorkoutShape {
  /** Texto normalizado tal como se leyó. */
  text: string;
  /** Texto con cada número sustituido por su máscara — el "andamio". */
  skeleton: string;
  /**
   * Esqueleto con las tres máscaras de tiempo unificadas. Dos entrenos que
   * solo difieren en si el descanso está escrito `60"` o `1'` comparten
   * `shapeKey` — son la misma forma.
   */
  shapeKey: string;
  slots: readonly Slot[];
}

const TIME_MASK: Record<SlotMask, string> = {
  int: "«#»",
  min: "«#'»",
  sec: '«#"»',
  minsec: "«#'#»",
};

const NUM_RE = /(\d+)\s*['’]\s*(\d+)|(\d+)\s*['’]|(\d+)\s*["”]|(\d+(?:[.,]\d+)?)/g;

/**
 * PASO 1. Lee la descripción del entrenador y devuelve su forma: el andamio
 * (esqueleto) y las palancas con su valor. No interpreta fisiología; solo
 * nombra qué es cada número según dónde está escrito.
 */
export function readShape(description: string): WorkoutShape {
  const t = normalizeNotation(description).replace(/\s+/g, " ").trim();
  const slots: Slot[] = [];
  let skeleton = "";
  let last = 0;
  NUM_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM_RE.exec(t)) !== null) {
    const before = t.slice(last, m.index);
    const end = m.index + m[0].length;
    const pre = t.slice(Math.max(0, m.index - 10), m.index);
    const post = t.slice(end, end + 8);

    let value: number;
    let mask: SlotMask;
    if (m[1] !== undefined) {
      value = Number(m[1]) * 60 + Number(m[2]);
      mask = "minsec";
    } else if (m[3] !== undefined) {
      value = Number(m[3]) * 60;
      mask = "min";
    } else if (m[4] !== undefined) {
      value = Number(m[4]);
      mask = "sec";
    } else {
      value = Number(m[5].replace(",", "."));
      mask = "int";
    }

    // "Z6" no es una palanca: es la zona, parte del andamio.
    if (mask === "int" && /[Zz]$/.test(pre)) {
      skeleton += before + m[0];
      last = end;
      continue;
    }

    slots.push({ lever: classify(pre, post, mask), value, mask, isTime: mask !== "int" });
    skeleton += before + TIME_MASK[mask];
    last = end;
  }
  skeleton += t.slice(last);
  return {
    text: t,
    skeleton,
    shapeKey: skeleton.replace(/«#'#»|«#'»|«#"»/g, "«T»"),
    slots,
  };
}

function classify(pre: string, post: string, mask: SlotMask): Lever {
  if (/^\s*[xX]\s*\(/.test(post)) return "series";
  if (/^\s*[xX]/.test(post)) return "nReps";
  if (/[xX]\s*$/.test(pre)) return "repSize";
  if (/[rR]\s*['’]?\s*=\s*$/.test(pre)) return "descanso";
  if (/[cC]\s*\/\s*$/.test(pre)) return "salida";
  if (/^\s*[Zz]\d/.test(post)) return "continuo";
  // Un tiempo suelto que cierra un tramo ("10'", "3x8'") es trabajo continuo.
  if (mask !== "int" && /^\s*(?:$|[+),])/.test(post)) return "continuo";
  return "otro";
}

/** Vuelve a escribir una forma con otros valores, respetando cómo los escribe él. */
export function renderShape(shape: WorkoutShape, values: readonly number[]): string {
  let out = "";
  let i = 0;
  let vi = 0;
  const sk = shape.skeleton;
  while (i < sk.length) {
    const rest = sk.slice(i);
    const hit = (["minsec", "min", "sec", "int"] as SlotMask[]).find((k) => rest.startsWith(TIME_MASK[k]));
    if (hit) {
      out += formatValue(values[vi] ?? shape.slots[vi]?.value ?? 0, hit);
      i += TIME_MASK[hit].length;
      vi++;
      continue;
    }
    out += sk[i];
    i++;
  }
  return out;
}

/**
 * Escribe el número como lo escribiría él: un tiempo pasa de `"` a `'` en
 * cuanto llega al minuto redondo (él escribe `C/1'`, no `C/60"`), y de `'` a
 * `'` + segundos cuando deja de ser redondo (`1'15`, no `1.25'`).
 */
function formatValue(v: number, mask: SlotMask): string {
  const n = Math.round(v);
  if (mask === "int") return String(n);
  if (n < 60) return `${n}"`;
  const min = Math.floor(n / 60);
  const sec = n % 60;
  return sec === 0 ? `${min}'` : `${min}'${String(sec).padStart(2, "0")}`;
}

/* ========================================================================== */
/* PASO 2 — SITUARLO: su dureza y en qué escalón cae                          */
/* ========================================================================== */

export interface KnownRung {
  level: number;
  description: string;
}

export interface RungPlacement {
  /** Nivel exacto si el entreno coincide literalmente con un peldaño conocido. */
  exactLevel: number | null;
  /**
   * Si no coincide con ninguno: entre qué dos peldaños conocidos cae, según su
   * volumen en zona. `null` en cualquiera de los dos extremos si queda fuera.
   */
  between: { below: number | null; above: number | null };
  /** Nivel estimado (interpolación por volumen en la escala de los conocidos). */
  estimatedLevel: number | null;
  /** `measureHardness` — el eje INTRA-nivel. NO se toca ese fichero, se usa. */
  hardness: number | null;
  /** `measureLevelVolume/rankLevelVolume` — el eje ENTRE niveles. */
  levelVolume: number | null;
  workAmount: number | null;
  /** `true` si su forma (shapeKey) coincide con la de los peldaños conocidos. */
  sameShapeAsLadder: boolean;
  notes: string[];
}

/**
 * PASO 2. Sitúa un entreno en su escalera: mide su dureza y su volumen entre
 * niveles con los ejes que ya existen, y dice en qué escalón cae.
 *
 * `discipline` y `cellZone` se pasan tal cual a los medidores existentes.
 */
export function locateRung(
  description: string,
  ladder: readonly KnownRung[],
  opts: { discipline: DisciplineCode; cellZone?: string },
): RungPlacement {
  const notes: string[] = [];
  const shape = readShape(description);
  const parsed = parseWorkoutDescription(description, opts.discipline);
  const h = measureHardness(parsed.structure, { cellZone: opts.cellZone });
  const meAll = [
    { key: -1, metrics: measureLevelVolume(parsed.structure, { cellZone: opts.cellZone }) },
    ...ladder.map((r) => ({
      key: r.level,
      metrics: measureLevelVolume(parseWorkoutDescription(r.description, opts.discipline).structure, {
        cellZone: opts.cellZone,
      }),
    })),
  ];
  const ranked = rankLevelVolume(meAll);
  const mine = ranked.find((r) => r.key === -1)!;
  const myWork = meAll[0].metrics.measurable ? meAll[0].metrics.workAmount : null;

  const exact = ladder.find((r) => readShape(r.description).text === shape.text)?.level ?? null;
  if (exact !== null) notes.push(`coincide literalmente con N${exact}`);

  const sameShape =
    ladder.length > 0 && ladder.every((r) => readShape(r.description).shapeKey === shape.shapeKey);

  // Situar por volumen de trabajo entre los peldaños conocidos.
  let below: number | null = null;
  let above: number | null = null;
  let estimated: number | null = exact;
  if (myWork !== null) {
    const pts = ladder
      .map((r) => ({
        level: r.level,
        work: meAll.find((x) => x.key === r.level)!.metrics.workAmount,
        measurable: meAll.find((x) => x.key === r.level)!.metrics.measurable,
      }))
      .filter((p) => p.measurable)
      .sort((a, b) => a.work - b.work);
    for (const p of pts) {
      if (p.work <= myWork) below = below === null ? p.level : Math.max(below, p.level);
      if (p.work >= myWork && above === null) above = p.level;
    }
    if (estimated === null && pts.length >= 2) {
      const lo = pts.filter((p) => p.work <= myWork).at(-1);
      const hi = pts.find((p) => p.work >= myWork);
      if (lo && hi && hi.work > lo.work) {
        estimated = lo.level + ((myWork - lo.work) / (hi.work - lo.work)) * (hi.level - lo.level);
      } else if (!lo && hi) {
        estimated = hi.level;
        notes.push("por debajo del peldaño más bajo conocido");
      } else if (lo && !hi) {
        estimated = lo.level;
        notes.push("por encima del peldaño más alto conocido");
      }
    }
  } else {
    notes.push("volumen no medible: la estructura no permite situarlo");
  }
  if (!sameShape) notes.push("forma distinta a la de los peldaños conocidos");

  return {
    exactLevel: exact,
    between: { below, above },
    estimatedLevel: estimated === null ? null : Math.round(estimated * 100) / 100,
    hardness: h.measurable ? h.hardness : null,
    levelVolume: mine.levelVolume,
    workAmount: myWork,
    sameShapeAsLadder: sameShape,
    notes,
  };
}

/* ========================================================================== */
/* PASO 3 — CONSTRUIR los peldaños que faltan                                 */
/* ========================================================================== */

export interface ProposedRung {
  level: number;
  /** `null` si la gramática no puede proponer nada (ver `reason`). */
  description: string | null;
  /** Peldaño dado como ancla (no propuesto). */
  isAnchor: boolean;
  /** Repite el peldaño anterior a propósito (casilla de consolidación). */
  isPlateau: boolean;
  /** Palancas que se mueven respecto al peldaño anterior. */
  moved: Lever[];
  reason?: string;
}

export interface BuildOptions {
  doctrine?: Partial<LadderDoctrine>;
  /** Rango a construir. Por defecto 1..10. */
  levels?: { from: number; to: number };
  /** Volumen en zona de cada ancla, si el caller ya lo midió (evita reparsear). */
  workByLevel?: Readonly<Record<number, number>>;
  discipline?: DisciplineCode;
  cellZone?: string;
}

/**
 * PASO 3. Dadas las anclas conocidas de una escalera, construye los peldaños
 * que faltan — entre ellas y por encima/por debajo.
 *
 * Requiere ≥2 anclas con formas comparables. Con 1 ancla no hay pendiente que
 * seguir y se devuelve `null` en todo lo demás (declarado, no inventado).
 */
export function buildLadder(
  anchors: readonly KnownRung[],
  opts: BuildOptions = {},
): ProposedRung[] {
  const doc: LadderDoctrine = { ...LADDER_DOCTRINE, ...opts.doctrine };
  const from = opts.levels?.from ?? 1;
  const to = opts.levels?.to ?? 10;
  const sorted = [...anchors].sort((a, b) => a.level - b.level);
  const out: ProposedRung[] = [];

  const shapeOf = new Map<number, WorkoutShape>();
  for (const a of sorted) shapeOf.set(a.level, readShape(a.description));

  const workOf = (level: number): number | null => {
    if (opts.workByLevel && opts.workByLevel[level] !== undefined) return opts.workByLevel[level];
    const a = sorted.find((x) => x.level === level);
    if (!a || !opts.discipline) return null;
    const m = measureLevelVolume(parseWorkoutDescription(a.description, opts.discipline).structure, {
      cellZone: opts.cellZone,
    });
    return m.measurable ? m.workAmount : null;
  };

  if (sorted.length === 0) return out;

  const filled = new Map<number, { text: string; moved: Lever[]; plateau: boolean }>();

  /* --- Entre anclas consecutivas --------------------------------------- */
  for (let i = 0; i + 1 < sorted.length; i++) {
    const lo = sorted[i];
    const hi = sorted[i + 1];
    const gap = hi.level - lo.level;
    if (gap <= 1) continue;
    const sLo = shapeOf.get(lo.level)!;
    const sHi = shapeOf.get(hi.level)!;
    if (sLo.shapeKey !== sHi.shapeKey || sLo.slots.length !== sHi.slots.length) {
      for (let l = lo.level + 1; l < hi.level; l++)
        filled.set(l, { text: "", moved: [], plateau: false });
      continue;
    }
    const plan = planMoves(sLo, sHi, gap, doc);
    let cur = sLo.slots.map((s) => s.value);
    for (let k = 1; k < gap; k++) {
      const step = plan[k - 1];
      if (step && step.length > 0) {
        for (const mv of step) cur = cur.map((v, j) => (j === mv.slot ? mv.to : v));
      }
      filled.set(lo.level + k, {
        text: renderShape(sLo, cur),
        moved: (step ?? []).map((mv) => sLo.slots[mv.slot].lever),
        plateau: !step || step.length === 0,
      });
    }
  }

  /* --- Por encima del ancla más alta y por debajo de la más baja -------- */
  if (sorted.length >= 2) {
    const top = sorted.at(-1)!;
    const prev = sorted.at(-2)!;
    extend(top, prev, +1, to);
    const bot = sorted[0];
    const next = sorted[1];
    extend(bot, next, -1, from);
  }

  function extend(edge: KnownRung, inner: KnownRung, dir: 1 | -1, limit: number) {
    const sEdge = shapeOf.get(edge.level)!;
    const sInner = shapeOf.get(inner.level)!;
    if (sEdge.shapeKey !== sInner.shapeKey || sEdge.slots.length !== sInner.slots.length) {
      for (let l = edge.level + dir; dir > 0 ? l <= limit : l >= limit; l += dir)
        filled.set(l, { text: "", moved: [], plateau: false });
      return;
    }
    const span = Math.abs(edge.level - inner.level);
    if (span === 0) return;

    /*
     * Fuera del tramo conocido no hay interpolación posible: hay que SEGUIR
     * el ritmo observado. Ese ritmo se mide en SALTOS NATURALES por peldaño
     * (no en unidades brutas), para que el continuo siga saltando de 50 en 50
     * y las repeticiones de 1 en 1, como él las escribe.
     */
    const rate = sEdge.slots.map((s, j) => {
      const q = notch(s, doc);
      const delta = (s.value - sInner.slots[j].value) * dir;
      if (delta === 0) return 0;
      // `salida`/`descanso` no se incrementan: no se extrapolan, se congelan.
      if (q === null) return 0;
      return delta / q / span; // saltos por peldaño
    });
    if (rate.every((r) => r === 0)) {
      // Nada que continuar: el tramo conocido solo movió palancas de las que
      // se redefinen de golpe. Se declara, no se inventa.
      for (let l = edge.level + dir; dir > 0 ? l <= limit : l >= limit; l += dir)
        filled.set(l, { text: "", moved: [], plateau: false });
      return;
    }

    const order = [...sEdge.slots.keys()].sort(
      (a, b) =>
        doc.leverOrder.indexOf(sEdge.slots[a].lever) - doc.leverOrder.indexOf(sEdge.slots[b].lever),
    );
    let cur = sEdge.slots.map((s) => s.value);
    const carry = sEdge.slots.map(() => 0);
    for (let l = edge.level + dir; dir > 0 ? l <= limit : l >= limit; l += dir) {
      const moves: Lever[] = [];
      for (const j of order) {
        if (rate[j] === 0) continue;
        carry[j] += rate[j];
        const n = Math.trunc(carry[j] + 1e-9);
        if (n === 0) continue;
        const q = notch(sEdge.slots[j], doc)!;
        cur = cur.map((v, k) => (k === j ? Math.max(q, v + n * q * dir) : v));
        carry[j] -= n;
        moves.push(sEdge.slots[j].lever);
      }
      filled.set(l, { text: renderShape(sEdge, cur), moved: moves, plateau: moves.length === 0 });
    }
  }

  for (let l = from; l <= to; l++) {
    const anchor = sorted.find((a) => a.level === l);
    if (anchor) {
      out.push({
        level: l,
        description: readShape(anchor.description).text,
        isAnchor: true,
        isPlateau: false,
        moved: [],
      });
      continue;
    }
    const f = filled.get(l);
    if (!f || f.text === "") {
      out.push({
        level: l,
        description: null,
        isAnchor: false,
        isPlateau: false,
        moved: [],
        reason:
          sorted.length < 2
            ? "una sola ancla: no hay pendiente que seguir"
            : "las anclas no comparten forma: cambio de esqueleto, fuera del alcance de la gramática de números",
      });
      continue;
    }
    out.push({
      level: l,
      description: f.text,
      isAnchor: false,
      isPlateau: f.plateau,
      moved: f.moved,
    });
  }
  return out;
}

/**
 * El "salto natural" de una palanca: cuánto vale UN movimiento suyo. `null`
 * significa que la palanca no se incrementa, se redefine de golpe (1 solo
 * movimiento sea cual sea la diferencia) — el caso de `salida` y `descanso`.
 *
 * Exportada porque es doctrina compartida: `lib/workouts/grid-autofill.ts` la
 * necesita para medir una rampa en saltos naturales (y no en unidades brutas)
 * antes de transferirla a otra columna. Duplicarla allí las haría divergir.
 */
export function leverNotch(slot: Slot, doc: LadderDoctrine = LADDER_DOCTRINE): number | null {
  const n = doc.notchByLever[slot.lever];
  if (n === "single") return null;
  return slot.isTime ? n.seconds : n.meters;
}

function notch(slot: Slot, doc: LadderDoctrine): number | null {
  return leverNotch(slot, doc);
}

/** Cuántos movimientos hacen falta para ir de `from` a `to` en esta palanca. */
function notchCount(slot: Slot, from: number, to: number, doc: LadderDoctrine): number {
  const q = notch(slot, doc);
  if (q === null || q <= 0) return 1;
  return Math.max(1, Math.round(Math.abs(to - from) / q));
}

interface Move {
  slot: number;
  to: number;
}

/**
 * Decide QUÉ peldaños del hueco se mueven y QUÉ palanca mueve cada uno.
 *
 * Dos reglas, las dos leídas de sus datos:
 *
 * 1. **Cuántos movimientos**: la suma de los SALTOS NATURALES de cada palanca
 *    que cambia (`notchByLever`). Ir de `6x` a `10x` son 4 movimientos; de
 *    `150Z6` a `200Z6` uno; cambiar la salida, uno. Es lo que hace que el
 *    número de peldaños que se mueven salga solo, sin fijarlo a mano.
 * 2. **Dónde caen**: LO MÁS TARDE POSIBLE dentro del hueco, y el último
 *    movimiento aterriza EN el ancla alta. De ahí sale automáticamente que el
 *    peldaño 2 sea una repetición del 1 — que es lo que él hace en el 87% de
 *    sus escaleras.
 *
 * `volumeStepRatio` NO se usa para decidir esto: se usa como contraste
 * (`expectedMoves`) para avisar cuando la escalera se sale de su ×1,20.
 *
 * Devuelve un array de longitud `gap-1`: qué movimientos caen en cada peldaño
 * intermedio (array vacío = casilla repetida a propósito).
 */
function planMoves(
  sLo: WorkoutShape,
  sHi: WorkoutShape,
  gap: number,
  doc: LadderDoctrine,
): Move[][] {
  const plan: Move[][] = Array.from({ length: gap - 1 }, () => []);
  const changed = sLo.slots
    .map((s, j) => ({ j, slot: s, from: s.value, to: sHi.slots[j].value }))
    .filter((c) => c.from !== c.to);
  if (changed.length === 0) return plan;

  // 1. Cola de movimientos elementales, en el orden de palancas del entrenador.
  const ordered = [...changed].sort(
    (a, b) => doc.leverOrder.indexOf(a.slot.lever) - doc.leverOrder.indexOf(b.slot.lever),
  );
  const queue: Move[] = [];
  for (const c of ordered) {
    const k = notchCount(c.slot, c.from, c.to, doc);
    for (let s = 1; s <= k; s++) {
      const raw = c.from + ((c.to - c.from) * s) / k;
      const q = notch(c.slot, doc) ?? 1;
      queue.push({ slot: c.j, to: s === k ? c.to : Math.round(raw / q) * q });
    }
  }

  // 2. Peldaños que se mueven: los ÚLTIMOS del hueco (el ancla alta incluida).
  const R = Math.min(gap, queue.length);
  const first = gap - R + 1; // posición relativa a `lo`; `gap` es el ancla alta
  for (let i = 0; i < R; i++) {
    const pos = first + i;
    const a = Math.floor((i * queue.length) / R);
    const b = Math.floor(((i + 1) * queue.length) / R);
    if (pos >= gap) break; // lo que caiga en el ancla alta no se propone
    for (let k = a; k < b; k++) plan[pos - 1].push(queue[k]);
  }
  return plan;
}
