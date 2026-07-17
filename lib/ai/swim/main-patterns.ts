/**
 * Capa DETERMINISTA que CONSTRUYE la notación del MAIN de natación (F1 del arco
 * "entrenos complejos", `docs/specs/entrenos-complejos/plan.md`). PURA: sin LLM,
 * sin I/O, testeada — mismo patrón ya probado por `capContinuousUmbral`/
 * `fractionContinuousDistance` en `lib/ai/swim-generator.ts`.
 *
 * Por qué existe (hallazgo del brief `docs/specs/entrenos-complejos/
 * openswim-inspiracion.md`): el parser (`lib/workouts/parser.ts`) YA soporta
 * anidamiento arbitrario — el hueco es que nada GUÍA la forma del MAIN y el LLM
 * converge al patrón más probable estadísticamente (`Nx100` recto), aunque el
 * nivel/objetivo pidan más riqueza. En vez de pedirle al LLM que escriba a mano
 * `Nx(A+B)` bien formado (frágil: ver `normalizeNotation`/`repairNotation` en
 * swim-generator.ts, cuánto cuesta esa fragilidad), estas funciones CONSTRUYEN
 * la notación desde números — ya parseable y ya conforme a las guardas duras.
 *
 * Formas (doctrina `docs/metodologias/umbral-natacion-z4.md` §3, generalizada a
 * cualquier zona — no solo Z4):
 * - RECTO       — `Nx D Zn r=R`                  (buildStraightSet)
 * - ROTO/broken — `Nx(A+B)Zn`                     (buildBrokenSet)
 * - COMPUESTO   — `Nx(Mx D)Zn`                    (buildCompoundSet)
 * - PIRÁMIDE    — `D1+D2+...+Dn Zn` asc/desc/diamante (buildPyramid)
 * - PROGRESIVO  — igual forma que recto + nota de ritmo ascendente (buildProgressiveSet)
 *
 * Selección por nivel+objetivo: `mainPatternForLevel`.
 *
 * GOTCHA verificado empíricamente contra el parser real (no asumido de la
 * prosa de la doctrina): el propio ejemplo canónico de la doctrina para "roto"
 * — `"4x(200+100)Z4 r=10\""` — con la zona y el `r=` AMBOS en la cola tras el
 * paréntesis, **no parsea limpio** (cae a `status:"partial"` y pierde la zona:
 * `bareZoneM` en `parser.ts::parseSegment` solo aplica la zona del grupo cuando
 * la cola es EXCLUSIVAMENTE la zona, y `extractSendOff` solo desnuda `c/…`, no
 * `r=…`). La notación segura y ya probada aquí adjunta la zona a CADA término
 * numérico directamente y deja la cola solo para `r=`/`R=`/`c/` — nunca mezcla
 * zona + recuperación en la misma cola. Ver `main-patterns.test.ts` para la
 * prueba de este comportamiento y `docs/workouts/` (parser) para el porqué.
 *
 * Guardas (nunca se duplican, se REUSAN de swim-generator.ts):
 * - `roundSwimDistancesToPool` — toda distancia queda nadable.
 * - `capContinuousUmbral` — defensa en profundidad tras parsear (§5 del
 *   encargo); en la práctica siempre un no-op porque cada builder ya limita
 *   internamente cualquier tramo CONTINUO a ≤800 m en zonas Z4+ (`isHighIntensityZone`),
 *   igual que exige la doctrina — una pirámide en Z4 nunca genera un escalón
 *   como 1000 m (`PYRAMID_LADDER` ni siquiera lo contiene).
 * - `defaultVolumeForLevel` — cota de sanidad: el MAIN nunca supera el 70% del
 *   volumen TOTAL de sesión de ese nivel (evita que, en zonas suaves con
 *   multiplicador alto, el main se coma toda la sesión).
 */

import {
  normalizeNotation,
  roundSwimDistancesToPool,
  capContinuousUmbral,
  isHighIntensityZone,
  defaultVolumeForLevel,
} from "@/lib/ai/swim-generator";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

/* ========================================================================== */
/* Tipos                                                                      */
/* ========================================================================== */

export type MainPatternKind = "recto" | "roto" | "compuesto" | "piramide" | "progresivo";

export type PyramidShape = "asc" | "desc" | "diamante";

export interface MainPattern {
  /** Notación YA parseable (status "parsed"), redondeada a piscina y dentro
   *  de las guardas duras (continuo ≤800 m en Z4+). Lista para ser el `text`
   *  de un segmento "main" (`SwimSegmentMeta`/`SwimAssembleInput`). */
  text: string;
  pattern: MainPatternKind;
  zone: string;
  /** Volumen total (m) VERIFICADO reparseando `text` — fuente de verdad, no
   *  el volumen pedido (puede diferir ligeramente por redondeo a piscina). */
  totalVolumeM: number;
  /** Nota de coaching para el segmento (p.ej. "progresivo: aprieta el ritmo").
   *  El cableado la fusiona con el `note` que ponga el LLM (stroke/mode/equipment). */
  note?: string;
  /** Avisos del capado de continuo tras reparsear (defensa en profundidad, ver
   *  cabecera del fichero). Vacío en la práctica: si algún test lo encuentra
   *  no vacío, es que un builder dejó de respetar el tope de 800 m por tramo. */
  guardWarnings: string[];
}

/* ========================================================================== */
/* Finalización común: reparsea, aplica guardas, calcula volumen verificado    */
/* ========================================================================== */

function finalizePattern(
  rawText: string,
  pattern: MainPatternKind,
  zone: string,
  poolLenM: number,
  note?: string,
): MainPattern {
  // normalizeNotation es un no-op esperado aquí (la notación ya sale canónica
  // de los templates de abajo); se aplica igualmente para no depender de esa
  // invariante y por coherencia con el resto del pipeline (assembleSwimStructure
  // también normaliza antes de parsear).
  const text = roundSwimDistancesToPool(normalizeNotation(rawText), poolLenM);
  const parsed = parseWorkoutDescription(text, "natacion");
  if (parsed.status !== "parsed" || !parsed.structure) {
    // No debería ocurrir NUNCA: los builders de abajo solo emiten notación ya
    // verificada contra el parser real (ver cabecera del fichero). Si esto
    // salta, es un bug de construcción, no una entrada de usuario.
    throw new Error(
      `main-patterns: notación construida no parseable ("${pattern}"): "${text}" — ${parsed.warnings.join(" | ")}`,
    );
  }
  // Defensa en profundidad (§5 del encargo): mismo tope de continuo que el
  // resto del pipeline. Debería ser SIEMPRE un no-op (cada builder ya limita
  // cualquier tramo a ≤800 m en Z4+ antes de llegar aquí); se deja como red de
  // seguridad y para que los tests lo verifiquen explícitamente.
  const capped = capContinuousUmbral(parsed.structure, poolLenM);
  const totalVolumeM = summarizeWorkload(capped.structure).total_distance_m;
  return { text, pattern, zone, totalVolumeM, note, guardWarnings: capped.warnings };
}

/** Tope DURO de cualquier tramo continuo en zona Z4+ (doctrina §4: "un tramo
 *  continuo de Z4 en un main repetible ≤ ~800 m"). En Z1-Z3 no hay tope. */
function clampLegDistance(distanceM: number, zone: string): number {
  return isHighIntensityZone(zone) ? Math.min(distanceM, 800) : distanceM;
}

/* ========================================================================== */
/* Elección de distancia "de coach" por zona (recto / roto / compuesto)        */
/* ========================================================================== */

/**
 * Candidatos de distancia por repetición por zona — CONVENCIÓN `[heuristica]`
 * salvo Z4 (anclada en `docs/metodologias/umbral-natacion-z4.md` §3/§4: formas
 * típicas 100/200/400). Zonas suaves (Z1-Z3) favorecen repes más largas; zonas
 * muy intensas (Z6-Z8) repes cortas. Orden = prioridad en empate de "nº de
 * repes razonable" (ver `pickRepDistance`). Fácil de recalibrar cuando llegue
 * `docs/metodologias/estructura-sesion-validez.md`.
 */
const ZONE_REP_CANDIDATES_M: Record<string, number[]> = {
  Z1: [300, 400, 200],
  Z2: [300, 400, 200],
  Z3: [200, 100, 300],
  Z4: [100, 200, 400],
  Z5: [100, 50, 200],
  Z6: [50, 100, 25],
  Z7: [50, 25],
  Z8: [25, 50],
};

/**
 * Elige una distancia "de coach" (25/50/75/100/150/.../400) para reps de la
 * `zone` dada, buscando dejar un nº de repeticiones razonable (3-16) para el
 * `targetVolumeM`. Filtra candidatos que no sean múltiplo de la piscina.
 */
export function pickRepDistance(zone: string, targetVolumeM: number, poolLenM = 25): number {
  const unit = poolLenM === 50 ? 50 : 25;
  const raw = ZONE_REP_CANDIDATES_M[zone] ?? ZONE_REP_CANDIDATES_M.Z4;
  const candidates = raw.filter((d) => d % unit === 0);
  const pool = candidates.length > 0 ? candidates : [unit];

  let best = pool[0];
  let bestScore = Infinity;
  for (const d of pool) {
    const reps = Math.max(1, Math.round(targetVolumeM / d));
    const score = reps < 3 ? 3 - reps + 10 : reps > 16 ? reps - 16 + 10 : 0;
    if (score < bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

/* ========================================================================== */
/* Descanso "de coach" por distancia + zona                                    */
/* ========================================================================== */

/**
 * Puntos de anclaje del descanso (s) por distancia de repe — ANCLADOS en la
 * tabla de Z4/umbral (`docs/metodologias/umbral-natacion-z4.md` §4 y §5):
 * 100→10-20"(15) · 200→15-25"(20) · 400→25-35"(30) · 600→40-45"(42). El resto de
 * puntos (25/50/150/300/800) son interpolación/extrapolación de ingeniería.
 * Interpolación lineal entre puntos para distancias intermedias.
 */
const REST_ANCHOR_POINTS_S: ReadonlyArray<readonly [number, number]> = [
  [25, 8],
  [50, 10],
  [100, 15],
  [150, 18],
  [200, 20],
  [300, 25],
  [400, 30],
  [600, 42],
  [800, 50],
];

function interpolateAnchorRest(distanceM: number): number {
  const pts = REST_ANCHOR_POINTS_S;
  if (distanceM <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [d0, r0] = pts[i];
    const [d1, r1] = pts[i + 1];
    if (distanceM >= d0 && distanceM <= d1) {
      const t = (distanceM - d0) / (d1 - d0);
      return r0 + t * (r1 - r0);
    }
  }
  return pts[pts.length - 1][1];
}

/**
 * Multiplicador de descanso por BANDA de zona relativo al ancla Z4 (doctrina
 * §2: Z3 "corto-medio", Z4 "corto 10-25\"", Z5 "medio-largo 20-45\"" — Z4 es la
 * banda MÁS densa). Z1/Z2 (aeróbico, sin doctrina de densidad estricta) y
 * Z6-Z8 (VO2/velocidad, más recuperación relativa) son CONVENCIÓN DE INGENIERÍA
 * `[heuristica]` — ajustar cuando llegue `estructura-sesion-validez.md`.
 */
const ZONE_REST_MULTIPLIER: Record<string, number> = {
  Z1: 1.3,
  Z2: 1.2,
  Z3: 1.1,
  Z4: 1.0,
  Z5: 1.35,
  Z6: 1.7,
  Z7: 2.1,
  Z8: 2.5,
};

/** Descanso (s) "de coach" para una repe de `distanceM` en `zone`, redondeado
 *  a múltiplos de 5 s (reloj de piscina, mismo criterio que `normalizeNotation`). */
export function restSecondsForRep(distanceM: number, zone: string): number {
  const mult = ZONE_REST_MULTIPLIER[zone] ?? 1.0;
  const raw = interpolateAnchorRest(distanceM) * mult;
  return Math.max(5, Math.round(raw / 5) * 5);
}

/* ========================================================================== */
/* Volumen del MAIN por nivel + zona                                           */
/* ========================================================================== */

/**
 * Volumen EN ZONA (m) del MAIN por nivel — ancla EXACTA para Z4 en el punto
 * medio de cada rango de `docs/metodologias/umbral-natacion-z4.md` §4 (perfil
 * TRIATLETA): N1≈475 … N10≈1900. Índice 0 = N1.
 */
const Z4_MAIN_VOLUME_MID_BY_LEVEL: readonly number[] = [
  475, 600, 800, 975, 1150, 1350, 1550, 1650, 1750, 1900,
];

/**
 * Multiplicador de volumen por zona relativo al ancla Z4 — CONVENCIÓN
 * `[heuristica]`: zonas suaves toleran más volumen, zonas muy intensas mucho
 * menos (principio general de distribución de intensidad; sin tabla numérica
 * citada para natación por zona más allá de Z4 — ajustar con
 * `estructura-sesion-validez.md`).
 */
const ZONE_VOLUME_MULTIPLIER: Record<string, number> = {
  Z1: 1.8,
  Z2: 1.5,
  Z3: 1.2,
  Z4: 1.0,
  Z5: 0.7,
  Z6: 0.5,
  Z7: 0.35,
  Z8: 0.3,
};

/**
 * Volumen objetivo (m) del MAIN para `levelN` en `zone`. Tope DURO de 2000 m en
 * Z4+ (doctrina: "TOPE ~2000 m en Z4, nunca lo superes") — el resto de zonas no
 * tiene tope propio (se acotan indirectamente en `mainPatternForLevel` contra
 * el volumen total de sesión vía `defaultVolumeForLevel`).
 */
export function mainVolumeForLevel(levelN: number, zone: string): number {
  const n = Math.max(1, Math.min(10, Math.round(levelN)));
  const z4Vol = Z4_MAIN_VOLUME_MID_BY_LEVEL[n - 1];
  const mult = ZONE_VOLUME_MULTIPLIER[zone] ?? 1.0;
  const raw = Math.round(z4Vol * mult);
  return isHighIntensityZone(zone) ? Math.min(raw, 2000) : raw;
}

/* ========================================================================== */
/* RECTO — "Nx D Zn r=R"                                                       */
/* ========================================================================== */

export function buildStraightSet(
  targetVolumeM: number,
  zone: string,
  poolLenM = 25,
  repDistanceM?: number,
): MainPattern {
  const dist = clampLegDistance(repDistanceM ?? pickRepDistance(zone, targetVolumeM, poolLenM), zone);
  const reps = Math.max(2, Math.round(targetVolumeM / dist));
  const restS = restSecondsForRep(dist, zone);
  return finalizePattern(`${reps}x${dist}${zone} r=${restS}"`, "recto", zone, poolLenM);
}

/* ========================================================================== */
/* PROGRESIVO — misma forma que recto + nota de ritmo ascendente               */
/* ========================================================================== */

/**
 * El parser no tiene forma de codificar "el ritmo aprieta repe a repe" dentro
 * de una única zona fija (la zona del main es fija por regla del sistema): la
 * progresión es una nota de coaching sobre la MISMA notación recta, no un
 * cambio de forma (igual que hace la doctrina §3: "6x200 Z4 progresivo (las 2
 * últimas al CSS estricto)" — "progresivo" es metadato, no notación distinta).
 */
export function buildProgressiveSet(
  targetVolumeM: number,
  zone: string,
  poolLenM = 25,
  repDistanceM?: number,
): MainPattern {
  const straight = buildStraightSet(targetVolumeM, zone, poolLenM, repDistanceM);
  return {
    ...straight,
    pattern: "progresivo",
    note: "Progresivo: aprieta el ritmo repe a repe — las últimas 1-2 al CSS/ritmo objetivo estricto (negative split).",
  };
}

/* ========================================================================== */
/* ROTO (broken) — "Nx(A+B)Zn"                                                 */
/* ========================================================================== */

export interface BrokenSetOptions {
  poolLenM?: number;
  /** Distancia del tramo MAYOR de cada bloque roto (p.ej. 200 en "200+100"). */
  repDistanceM?: number;
  /** Distancia del tramo de "rotura" (menor). Por defecto ~mitad de `repDistanceM`. */
  breakM?: number;
}

export function buildBrokenSet(
  targetVolumeM: number,
  zone: string,
  poolLenM = 25,
  opts: BrokenSetOptions = {},
): MainPattern {
  const unit = poolLenM === 50 ? 50 : 25;
  const legA = clampLegDistance(opts.repDistanceM ?? pickRepDistance(zone, targetVolumeM, poolLenM), zone);
  const legB = clampLegDistance(
    opts.breakM ?? Math.max(unit, Math.round(legA / 2 / unit) * unit),
    zone,
  );
  const blockDist = legA + legB;
  const reps = Math.max(2, Math.round(targetVolumeM / blockDist));
  // Micro-pausa DENTRO de cada bloque (la "rotura") — más corta que la
  // recuperación de serie. Recuperación de serie (R=) tras terminar TODAS las
  // repeticiones, escalada a la distancia del bloque completo.
  const innerRest = restSecondsForRep(legA, zone);
  const outerRest = restSecondsForRep(blockDist, zone);
  const text = `${reps}x(${legA}${zone} r=${innerRest}"+${legB}${zone})R=${outerRest}"`;
  return finalizePattern(
    text,
    "roto",
    zone,
    poolLenM,
    "Roto (broken): micro-pausa dentro de cada bloque para sostener el ritmo con más calidad.",
  );
}

/* ========================================================================== */
/* COMPUESTO (anidado) — "Nx(Mx D)Zn"                                          */
/* ========================================================================== */

export interface CompoundSetOptions {
  poolLenM?: number;
  outerReps?: number;
  innerReps?: number;
  innerDistanceM?: number;
}

export function buildCompoundSet(
  targetVolumeM: number,
  zone: string,
  poolLenM = 25,
  opts: CompoundSetOptions = {},
): MainPattern {
  const innerDist = clampLegDistance(
    opts.innerDistanceM ?? pickRepDistance(zone, targetVolumeM, poolLenM),
    zone,
  );
  // innerReps: parte de un ancla de 3 "series exteriores" (forma clásica
  // "3x(Mx D)") y lo deriva del volumen objetivo, en vez de fijar 4 siempre —
  // un innerReps fijo sobre-dispara el total cuando el volumen objetivo es
  // pequeño frente al bloque (outerReps tiene un suelo de 2: 2×4×D puede
  // doblar el objetivo). outerReps se recalcula después con el innerReps ya
  // resuelto para ajustar el total lo mejor posible.
  const anchorOuterReps = 3;
  const innerReps = Math.max(2, opts.innerReps ?? (Math.round(targetVolumeM / (anchorOuterReps * innerDist)) || 2));
  const blockDist = innerDist * innerReps;
  const outerReps = Math.max(2, opts.outerReps ?? Math.round(targetVolumeM / blockDist));
  const innerRest = restSecondsForRep(innerDist, zone);
  const outerRest = restSecondsForRep(blockDist, zone);
  const text = `${outerReps}x(${innerReps}x${innerDist}${zone} r=${innerRest}")R=${outerRest}"`;
  return finalizePattern(
    text,
    "compuesto",
    zone,
    poolLenM,
    "Compuesto (anidado): series dentro de series — forma de nivel avanzado.",
  );
}

/* ========================================================================== */
/* PIRÁMIDE — "D1+D2+...+Dn Zn R=r" asc/desc/diamante                          */
/* ========================================================================== */

export interface PyramidOptions {
  poolLenM?: number;
  /** Nº de escalones (asc/desc). El diamante usa `steps` como la MITAD que
   *  sube al pico (nº total de tramos = 2*steps-1). Default: 4 (asc/desc), 3 (diamante). */
  steps?: number;
}

// 1200/1000 solo entran en juego en zonas SUAVES (maxLeg=1200 más abajo): en
// Z4+ el filtro `d <= maxLeg` (800) los excluye siempre, así que el tope duro
// de continuo no se ve afectado por tenerlos en la escalera.
const PYRAMID_LADDER: readonly number[] = [1200, 1000, 800, 600, 400, 300, 200, 150, 100, 75, 50, 25];

/**
 * Elige una ventana contigua de `steps` valores de `PYRAMID_LADDER` (ya
 * ordenada descendente) cuya suma se acerque a `targetVolumeM`, respetando el
 * tope de tramo continuo en Z4+ (`isHighIntensityZone`: la escalera ni
 * siquiera contiene valores >800, así que un escalón de 1000 m es IMPOSIBLE
 * por construcción — ver doctrina: "una pirámide en Z4 no puede ser
 * 1000/800/600/400").
 */
function pickPyramidLadder(targetVolumeM: number, zone: string, steps: number, poolLenM: number): number[] {
  const unit = poolLenM === 50 ? 50 : 25;
  const maxLeg = isHighIntensityZone(zone) ? 800 : 1200;
  const ladder = PYRAMID_LADDER.filter((d) => d <= maxLeg && d % unit === 0);
  const pool = ladder.length >= steps ? ladder : [unit * 4, unit * 3, unit * 2, unit];

  let best = pool.slice(0, steps);
  let bestDiff = Infinity;
  for (let start = 0; start + steps <= pool.length; start++) {
    const window = pool.slice(start, start + steps);
    const sum = window.reduce((a, b) => a + b, 0);
    const diff = Math.abs(sum - targetVolumeM);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = window;
    }
  }
  return best; // orden DESCENDENTE (PYRAMID_LADDER ya lo está; toda ventana contigua conserva el orden)
}

/** Da forma asc/desc/diamante a una escalera DESCENDENTE base (el pico primero). */
function shapePyramidLegs(descLegs: number[], shape: PyramidShape): number[] {
  if (shape === "asc") return [...descLegs].reverse();
  if (shape === "diamante") {
    const ascHalf = descLegs.slice(1).reverse(); // sube hasta el pico, sin repetirlo
    return [...ascHalf, ...descLegs]; // sube → pico → baja
  }
  return descLegs;
}

const PYRAMID_NOTE: Record<PyramidShape, string> = {
  asc: "Pirámide ascendente: sube la distancia manteniendo el ritmo — construye hacia el tramo más largo.",
  desc: "Pirámide descendente: baja la distancia; aprieta el ritmo a medida que acorta.",
  diamante: "Pirámide diamante: sube hasta el pico y baja — el tramo del pico es el más exigente.",
};

export function buildPyramid(
  targetVolumeM: number,
  zone: string,
  poolLenM = 25,
  shape: PyramidShape = "desc",
  opts: PyramidOptions = {},
): MainPattern {
  const steps = Math.max(2, opts.steps ?? (shape === "diamante" ? 3 : 4));
  // El diamante tiene ~2x tramos que una escalera simple (sube+pico+baja):
  // busca una ventana que sume ~la mitad del volumen objetivo.
  const windowTarget = shape === "diamante" ? targetVolumeM / 2 : targetVolumeM;
  const descLegs = pickPyramidLadder(windowTarget, zone, steps, poolLenM);
  const legs = shapePyramidLegs(descLegs, shape);
  const peak = Math.max(...legs);
  const restS = restSecondsForRep(peak, zone);
  const text =
    legs.map((d, i) => (i === legs.length - 1 ? `${d}${zone}` : `${d}`)).join("+") + ` R=${restS}"`;
  return finalizePattern(text, "piramide", zone, poolLenM, PYRAMID_NOTE[shape]);
}

/* ========================================================================== */
/* Selección de patrón por NIVEL + OBJETIVO                                    */
/* ========================================================================== */

/**
 * Familia de formas por nivel (techo de complejidad estructural — brief
 * `openswim-inspiracion.md` §4.2): N1-N3 solo recto; N4-N6 roto/progresivo;
 * N7-N10 compuesto/pirámide. El objetivo (abajo) elige DENTRO de esta familia
 * (o, para `desarrollo_progresion`, añade "progresivo" como opción siempre
 * disponible — no aumenta la complejidad de la notación, solo el matiz de ritmo).
 */
export function familyForLevel(levelN: number): MainPatternKind[] {
  const n = Math.max(1, Math.min(10, Math.round(levelN)));
  if (n <= 3) return ["recto"];
  if (n <= 6) return ["roto", "progresivo"];
  return ["compuesto", "piramide"];
}

export interface MainPatternForLevelParams {
  levelN: number;
  /** Código de objetivo del catálogo (desarrollo_progresion | desarrollo_habilidad
   *  | desarrollo_activar | mantenimiento). Códigos desconocidos caen al primer
   *  patrón de la familia del nivel (comportamiento por defecto). */
  objective: string;
  zone: string;
  poolLenM?: number;
  /** Volumen objetivo del MAIN (m). Si se omite, se deriva de `mainVolumeForLevel`. */
  targetVolumeM?: number;
  /** Patrones recientes a evitar (variedad). El cableado actual (F1) no
   *  deriva esto automáticamente de `avoid_signatures` (serían firmas de
   *  TEXTO, no de tipo de patrón) — queda listo/testeado para cuando se
   *  extienda `mainSignature`/`blockSignature` a capturar el tipo de patrón
   *  (ver `openswim-inspiracion.md` §4.2, marcado ahí como refinamiento futuro). */
  avoidPatterns?: MainPatternKind[];
}

/**
 * Elige la forma del MAIN por nivel+objetivo y la CONSTRUYE dentro del volumen
 * objetivo y las guardas. Es el punto de entrada que cablea `swim-generator.ts`.
 */
export function mainPatternForLevel(params: MainPatternForLevelParams): MainPattern {
  const { levelN, objective, zone } = params;
  const poolLenM = params.poolLenM ?? 25;
  const family = familyForLevel(levelN);
  const avoid = new Set(params.avoidPatterns ?? []);

  let chosen: MainPatternKind;
  if (objective === "desarrollo_progresion") {
    // La serie DEBE construir (doctrina §6): pirámide ascendente si el nivel
    // ya la tiene en su familia (N7-N10); si no, progresivo (disponible en
    // cualquier nivel sin subir la complejidad de la notación).
    chosen = family.includes("piramide") ? "piramide" : "progresivo";
  } else if (objective === "desarrollo_habilidad") {
    // Sostener el ritmo con calidad favorece el roto (doctrina §3, "broken
    // threshold"); si el nivel no lo tiene en su familia, cae al default.
    chosen = family.includes("roto") ? "roto" : family[0];
  } else if (objective === "mantenimiento") {
    // Variedad: prefiere el primer patrón de la familia que NO esté en la
    // lista a evitar.
    chosen = family.find((p) => !avoid.has(p)) ?? family[0];
  } else {
    // desarrollo_activar u otros códigos: el default de la familia del nivel.
    chosen = family[0];
  }

  // Esquiva la lista a evitar si hay alternativa real en la familia del nivel.
  if (avoid.has(chosen) && family.length > 1) {
    chosen = family.find((p) => p !== chosen) ?? chosen;
  }

  // Volumen: ancla Z4-doctrina (mainVolumeForLevel) acotada a lo sumo al 70%
  // del volumen TOTAL de sesión de ese nivel (defaultVolumeForLevel) — evita
  // que en zonas suaves con multiplicador alto el main se coma la sesión
  // entera (no deja hueco a calentamiento/vuelta a la calma).
  const targetVolumeM = Math.min(
    params.targetVolumeM ?? mainVolumeForLevel(levelN, zone),
    Math.round(defaultVolumeForLevel(levelN) * 0.7),
  );

  switch (chosen) {
    case "recto":
      return buildStraightSet(targetVolumeM, zone, poolLenM);
    case "progresivo":
      return buildProgressiveSet(targetVolumeM, zone, poolLenM);
    case "roto":
      return buildBrokenSet(targetVolumeM, zone, poolLenM);
    case "compuesto":
      return buildCompoundSet(targetVolumeM, zone, poolLenM);
    case "piramide":
      return buildPyramid(
        targetVolumeM,
        zone,
        poolLenM,
        objective === "desarrollo_progresion" ? "asc" : "desc",
      );
    default: {
      const _exhaustive: never = chosen;
      return buildStraightSet(targetVolumeM, zone, poolLenM);
    }
  }
}
