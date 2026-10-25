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
 * - (18-oct-2026) DESCENDENTE por series, MIXTO ritmo+suave, ESCALERA repetida,
 *   con PALAS / con ALETAS, mixto de ESTILOS y recto con otra distancia — ver
 *   «Formas NUEVAS» y el catálogo `MAIN_FORMS`.
 *
 * Selección por nivel+objetivo+zona, con VARIEDAD determinista (evitar lo ya
 * propuesto + semilla): `mainPatternForLevel`.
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
 * prueba de este comportamiento y `lib/workouts/parser.ts` para el porqué.
 *
 * Guardas (nunca se duplican, se REUSAN de swim-generator.ts):
 * - `roundSwimDistancesToPool` — toda distancia queda nadable.
 * - `capContinuousUmbral` — defensa en profundidad tras parsear (§5 del
 *   encargo); en la práctica siempre un no-op porque cada builder ya limita
 *   internamente cualquier tramo CONTINUO al tope de su zona en Z4+ (`topeContinuoDeNado`),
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
  topeContinuoDeNado,
} from "@/lib/ai/swim-generator";
import { restSecondsForRep } from "@/lib/ai/swim/session-validity";
import { seedHash } from "@/lib/ai/swim/technique-drills";
import type { SwimEquipment, SwimMode, SwimStroke } from "@/lib/workouts/structure";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

// Re-exportado para compatibilidad: `restSecondsForRep` vive ahora en
// `session-validity.ts` (fuente de verdad compartida con el futuro juez
// F1b), pero los builders de este fichero y los tests existentes lo siguen
// consumiendo desde aquí.
export { restSecondsForRep } from "@/lib/ai/swim/session-validity";

/* ========================================================================== */
/* Tipos                                                                      */
/* ========================================================================== */

export type MainPatternKind =
  | "recto"
  | "roto"
  | "compuesto"
  | "piramide"
  | "progresivo"
  | "descendente"
  | "mixto"
  | "escalera"
  | "material"
  | "estilos";

export type PyramidShape = "asc" | "desc" | "diamante";

export interface MainPattern {
  /** Notación YA parseable (status "parsed"), redondeada a piscina y dentro
   *  de las guardas duras (continuo ≤800 m en Z4+). Lista para ser el `text`
   *  de un segmento "main" (`SwimSegmentMeta`/`SwimAssembleInput`). */
  text: string;
  pattern: MainPatternKind;
  /** Id ESTABLE de la forma en el catálogo `MAIN_FORMS` ("piramide_asc",
   *  "mixto", …). Viaja en la firma del main (`mainSignature`) para que la
   *  siguiente petición pueda EVITAR la misma forma aunque cambien los metros.
   *  Los builders sueltos lo rellenan con el tipo (`pattern`). */
  formId: string;
  zone: string;
  /** Material que la forma PIDE (solo las formas "con material": palas, aletas). */
  equipment?: SwimEquipment[];
  /** Modo que la forma impone (p.ej. "brazada" en la de palas). */
  mode?: SwimMode;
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
  return { text, pattern, formId: pattern, zone, totalVolumeM, note, guardWarnings: capped.warnings };
}

/** Tope DURO de cualquier tramo continuo en zona Z4+: el de la ley dura
 *  (`topeContinuoDeNado`: Z4 800, Z5 400, Z6 100…). En Z1-Z3 no hay tope. */
function clampLegDistance(distanceM: number, zone: string): number {
  const tope = topeContinuoDeNado(zone);
  return tope == null ? distanceM : Math.min(distanceM, tope);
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

// `restSecondsForRep` (y su tabla `ZONE_REST_MULTIPLIER`/`REST_ANCHOR_POINTS_S`)
// vive en `session-validity.ts` — fuente de verdad compartida con el juez F1b.
// Re-exportado arriba para que este módulo siga siendo el punto de entrada de
// los builders (`buildStraightSet`, `buildBrokenSet`, `buildCompoundSet`,
// `buildPyramid` lo usan todos, ver abajo).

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
// Z4+ el filtro `d <= maxLeg` (el tope de la zona, ≤800) los excluye siempre,
// así que el tope duro de continuo no se ve afectado por tenerlos en la escalera.
const PYRAMID_LADDER: readonly number[] = [1200, 1000, 800, 600, 400, 300, 200, 150, 100, 75, 50, 25];

/**
 * ¿Caben los cuatro escalones de una pirámide BAJO el tope de la zona
 * (`topeContinuoDeNado`)? En Z8 (75 m) o en Z6-Z7 con piscina de 50 no caben,
 * y lo que salía era «50Z8» a secas: entonces la forma no se ofrece.
 */
function piramideCabe(zone: string, poolLenM: number): boolean {
  const unit = poolLenM === 50 ? 50 : 25;
  const maxLeg = topeContinuoDeNado(zone) ?? Infinity;
  return PYRAMID_LADDER.filter((d) => d <= maxLeg && d % unit === 0).length >= 4;
}

/**
 * Elige una ventana contigua de `steps` valores de `PYRAMID_LADDER` (ya
 * ordenada descendente) cuya suma se acerque a `targetVolumeM`, respetando el
 * tope de tramo continuo en Z4+ (`isHighIntensityZone`: la escalera ni
 * siquiera contiene valores >800, así que un escalón de 1000 m es IMPOSIBLE
 * por construcción — ver doctrina: "una pirámide en Z4 no puede ser
 * 1000/800/600/400").
 */
function pickPyramidLadder(
  targetVolumeM: number,
  zone: string,
  steps: number,
  poolLenM: number,
  totalOf: (window: number[]) => number = (w) => w.reduce((a, b) => a + b, 0),
): number[] {
  const unit = poolLenM === 50 ? 50 : 25;
  const maxLeg = topeContinuoDeNado(zone) ?? 1200;
  const ladder = PYRAMID_LADDER.filter((d) => d <= maxLeg && d % unit === 0);
  // Sin escalones bastantes bajo el tope (Z6 en piscina de 50: solo 50 y 100),
  // la pirámide se queda con los que caben: el relleno no puede pasar del tope.
  const relleno = [unit * 4, unit * 3, unit * 2, unit].filter((d) => d <= maxLeg);
  const pool = ladder.length >= steps ? ladder : ladder.length >= relleno.length ? ladder : relleno;

  let best = pool.slice(0, steps);
  let bestDiff = Infinity;
  for (let start = 0; start + steps <= pool.length; start++) {
    const window = pool.slice(start, start + steps);
    const sum = window.reduce((a, b) => a + b, 0);
    // Tope de doctrina en Z4+: nunca más de 2000 m en zona (antes una N10 en
    // Z4 podía salir 800+600+400+300 = 2100 m).
    if (isHighIntensityZone(zone) && totalOf(window) > 2000) continue;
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
  const descLegs = pickPyramidLadder(windowTarget, zone, steps, poolLenM, (w) =>
    shapePyramidLegs(w, shape).reduce((a, b) => a + b, 0),
  );
  const legs = shapePyramidLegs(descLegs, shape);
  const peak = Math.max(...legs);
  const restS = restSecondsForRep(peak, zone);
  const text =
    legs.map((d, i) => (i === legs.length - 1 ? `${d}${zone}` : `${d}`)).join("+") + ` R=${restS}"`;
  return finalizePattern(text, "piramide", zone, poolLenM, PYRAMID_NOTE[shape]);
}


/* ========================================================================== */
/* Formas NUEVAS (18-oct-2026): más repertorio de calidad, mismas guardas       */
/* ========================================================================== */

/*
 * Por qué hay más formas: el entrenador pidió entrenos de calidad VARIADOS y
 * el main salía siempre igual — `mainPatternForLevel` era determinista por
 * (nivel, objetivo, zona) y elegía UNA forma. Cada forma de abajo se construye
 * con los MISMOS ladrillos que las de arriba (`restSecondsForRep`,
 * `clampLegDistance`, `finalizePattern`), así que hereda sus garantías: parsea
 * limpio, distancias de piscina, ningún tramo continuo >800 m en Z4+ y
 * descansos de la tabla de `session-validity.ts` (entre el piso de la zona y
 * el techo de 60 s). Las que vienen de su histórico lo dicen con el ejemplo.
 */

/**
 * DESCENDENTE POR SERIES — `3x(Mx D Zn r=…)R=…`. Misma notación que el
 * compuesto (la zona es fija por regla del sistema: el descenso de ritmo es
 * nota de coaching, como en el progresivo) pero con 3 series fijas, que es lo
 * que da sentido a «cada serie más rápida que la anterior».
 */
export function buildDescendingSeries(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  // 3 series fijas: se busca la (distancia, repes por serie ≥2) que más se
  // acerque al objetivo SIN pasarse más de un 10% (con 3 series fijas, el
  // redondeo del compuesto genérico podía irse un 20% por encima).
  const unit = poolLenM === 50 ? 50 : 25;
  const cands = (ZONE_REP_CANDIDATES_M[zone] ?? ZONE_REP_CANDIDATES_M.Z4).filter(
    (d) => d % unit === 0 && clampLegDistance(d, zone) === d,
  );
  let best = { d: cands[0] ?? unit * 4, k: 2, diff: Infinity };
  for (const d of cands.length > 0 ? cands : [unit * 4]) {
    for (let k = 2; k <= 8; k++) {
      const total = 3 * k * d;
      if (total > targetVolumeM * 1.1) break;
      const diff = Math.abs(total - targetVolumeM);
      if (diff < best.diff) best = { d, k, diff };
    }
  }
  const built = buildCompoundSet(targetVolumeM, zone, poolLenM, {
    outerReps: 3,
    innerReps: best.k,
    innerDistanceM: best.d,
  });
  return {
    ...built,
    pattern: "descendente",
    formId: "descendente",
    note: "Descendente por series: la 1ª serie controlada y cada serie un poco más rápida que la anterior; la última, al ritmo objetivo de la zona.",
  };
}

/**
 * MIXTO RITMO / RECUPERACIÓN ACTIVA — `Nx(A Zn+B Z1)R=…`. Cada repetición es
 * un tramo a ritmo y un tramo suave. Es SUYA: «8x50/10" 25 Z8 - 25Z1»,
 * «4x100/15" 25prog Z6 - 75Z1», «8x25/10" 1Z4-1Z1» (ejemplos de su histórico
 * en `lib/ai/pedido-de-entreno.ts`). El tramo en Z1 es recuperación activa: el
 * volumen EN la zona del main es solo el de los tramos A (la serie sigue
 * atacando la zona pedida), y el descanso entre repes es el de la tabla para
 * el tramo A en esa zona (no se recorta por llevar recuperación nadada).
 */
export function buildMixedPaceSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const unit = poolLenM === 50 ? 50 : 25;
  const legA = clampLegDistance(pickRepDistance(zone, targetVolumeM, poolLenM), zone);
  // Z6+ a mitades iguales (su «25 Z8 - 25Z1»); Z4-Z5, el suave la mitad del rápido.
  const zn = Number(zone.replace(/\D/g, "")) || 4;
  const legB = zn >= 6 ? legA : Math.max(unit, Math.round(legA / 2 / unit) * unit);
  const reps = Math.max(3, Math.round(targetVolumeM / (legA + legB)));
  const restS = restSecondsForRep(legA, zone);
  const text = `${reps}x(${legA}${zone}+${legB}Z1)R=${restS}"`;
  return {
    ...finalizePattern(
      text,
      "mixto",
      zone,
      poolLenM,
      `Mixto ritmo + suave: cada repe, ${legA} m a ritmo de ${zone} y ${legB} m suaves en Z1 (recuperación activa, no cuenta como serie).`,
    ),
    formId: "mixto",
  };
}

/**
 * ESCALERA REPETIDA — `Nx(L1 Zn r=a+L2 Zn r=b+L3 Zn)R=c`. Una mini-pirámide
 * ascendente que se repite: más corta y más «de serie» que la pirámide
 * entera, por eso entra antes (N5+). El descanso tras cada escalón es el de su
 * distancia en la tabla; el de serie, el del escalón mayor.
 */
export function buildLadderRepeat(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const zn = Number(zone.replace(/\D/g, "")) || 4;
  const long = zn <= 4 && targetVolumeM >= 1000;
  const legs = (long ? [100, 200, 300] : [50, 100, 150]).map((d) => clampLegDistance(d, zone));
  const sum = legs.reduce((a, b) => a + b, 0);
  const reps = Math.max(2, Math.round(targetVolumeM / sum));
  const inner = legs
    .map((d, i) => (i < legs.length - 1 ? `${d}${zone} r=${restSecondsForRep(d, zone)}"` : `${d}${zone}`))
    .join("+");
  const outerRest = restSecondsForRep(Math.max(...legs), zone);
  return {
    ...finalizePattern(
      `${reps}x(${inner})R=${outerRest}"`,
      "escalera",
      zone,
      poolLenM,
      `Escalera ${legs.join("-")} repetida: mismo ritmo en los tres escalones; el largo es el que manda.`,
    ),
    formId: "escalera",
  };
}

/**
 * CON PALAS (brazos) — `Nx D Zn` con `mode:"brazada"` y palas. SUYA: «2x200/20"
 * Z4 BR PA», «7x200/20" BR PA Z2». Volumen acotado a 1000 m: las palas cargan
 * hombro y dorsal (`technique-drills.ts`, ejercicio `palas_longitud`, doctrina
 * del RAG «Palas y Paletas de Natación»).
 */
export function buildPaddlesSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const vol = Math.min(targetVolumeM, 1000);
  const dist = vol / 200 >= 3 ? 200 : 100;
  return {
    ...buildStraightSet(vol, zone, poolLenM, dist),
    pattern: "material",
    formId: "palas",
    equipment: ["palas"],
    mode: "brazada",
    note: "Brazos con palas (BR PA): brazada larga y frecuencia controlada; si la pala patina, el codo se ha caído.",
  };
}

/**
 * MIXTO DE ESTILOS — `Nx100 Zn` con impares a crol y pares a X (estilos, 25 de
 * cada). Solo en zonas donde los estilos no rompen el sentido de la serie
 * (Z2, Z3) y repe de 100 (la unidad natural del X).
 */
export function buildStrokesMixSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  return {
    ...buildStraightSet(targetVolumeM, zone, poolLenM, 100),
    pattern: "estilos",
    formId: "estilos",
    note: "Impares a crol, pares a X (estilos: 25 de cada) — mismo esfuerzo de zona en las dos.",
  };
}

/**
 * RECTO CON OTRA DISTANCIA — misma forma recta pero con la otra distancia «de
 * coach» de la zona (p.ej. en Z4, 4x200 en vez de 8x100). `null` si la zona no
 * tiene alternativa que deje un nº de repeticiones razonable (3-20).
 */
export function buildAltDistanceStraightSet(
  targetVolumeM: number,
  zone: string,
  poolLenM = 25,
): MainPattern | null {
  const unit = poolLenM === 50 ? 50 : 25;
  const base = pickRepDistance(zone, targetVolumeM, poolLenM);
  const alt = (ZONE_REP_CANDIDATES_M[zone] ?? ZONE_REP_CANDIDATES_M.Z4).find((d) => {
    if (d === base || d % unit !== 0 || clampLegDistance(d, zone) !== d) return false;
    const reps = Math.round(targetVolumeM / d);
    return reps >= 3 && reps <= 20;
  });
  if (alt === undefined) return null;
  return { ...buildStraightSet(targetVolumeM, zone, poolLenM, alt), formId: "recto_distancia" };
}

/* ========================================================================== */
/* Catálogo de FORMAS + selección por NIVEL + OBJETIVO + ZONA (con variedad)    */
/* ========================================================================== */

/**
 * Familia de formas por nivel (techo de complejidad estructural — brief
 * `openswim-inspiracion.md` §4.2): N1-N3 solo recto; N4-N6 roto/progresivo;
 * N7-N10 compuesto/pirámide. Es la elección POR DEFECTO (la primera forma
 * candidata, ver `mainPatternForLevel`); el catálogo `MAIN_FORMS` añade, por
 * nivel mínimo, las demás formas entre las que se rota cuando hay que variar.
 */
export function familyForLevel(levelN: number): MainPatternKind[] {
  const n = Math.max(1, Math.min(10, Math.round(levelN)));
  if (n <= 3) return ["recto"];
  if (n <= 6) return ["roto", "progresivo"];
  return ["compuesto", "piramide"];
}

const ALL_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;

export interface MainForm {
  /** Id estable (va en la firma del main). */
  id: string;
  kind: MainPatternKind;
  /** Nivel mínimo (techo de complejidad: un N2 no recibe un compuesto). */
  minLevel: number;
  zones: readonly string[];
  /** Material OBLIGATORIO de la forma (se descarta si el coach no lo tiene). */
  equipment?: SwimEquipment;
  /** Objetivos del catálogo a los que la forma sirve mejor (orden de preferencia). */
  affinity: readonly string[];
  build: (targetVolumeM: number, zone: string, poolLenM: number) => MainPattern | null;
}

const withForm = (p: MainPattern, formId: string): MainPattern => ({ ...p, formId });

/**
 * EL REPERTORIO DE FORMAS DEL MAIN. Legible y editable por el entrenador: si
 * una forma no le convence se quita de aquí y deja de salir; si falta una
 * suya, se añade con un builder de este fichero.
 */
export const MAIN_FORMS: readonly MainForm[] = [
  // 19-oct-2026 (entrenador): FUERA la forma `aletas` (Z6-Z7, sin ejemplo suyo en
  // su histórico) y FUERA Z5 de `estilos` (sin respaldo): quedan Z2 y Z3.
  { id: "recto", kind: "recto", minLevel: 1, zones: ALL_ZONES, affinity: ["desarrollo_activar", "mantenimiento"], build: (v, z, p) => buildStraightSet(v, z, p) },
  { id: "recto_distancia", kind: "recto", minLevel: 1, zones: ALL_ZONES, affinity: ["mantenimiento", "desarrollo_activar"], build: buildAltDistanceStraightSet },
  { id: "progresivo", kind: "progresivo", minLevel: 1, zones: ALL_ZONES, affinity: ["desarrollo_progresion"], build: (v, z, p) => buildProgressiveSet(v, z, p) },
  { id: "roto", kind: "roto", minLevel: 4, zones: ALL_ZONES, affinity: ["desarrollo_habilidad"], build: (v, z, p) => buildBrokenSet(v, z, p) },
  { id: "descendente", kind: "descendente", minLevel: 4, zones: ["Z2", "Z3", "Z4", "Z5", "Z6"], affinity: ["desarrollo_progresion", "desarrollo_habilidad"], build: buildDescendingSeries },
  { id: "mixto", kind: "mixto", minLevel: 4, zones: ["Z4", "Z5", "Z6", "Z7", "Z8"], affinity: ["desarrollo_activar", "desarrollo_habilidad"], build: buildMixedPaceSet },
  { id: "palas", kind: "material", minLevel: 4, zones: ["Z2", "Z3", "Z4"], equipment: "palas", affinity: ["desarrollo_habilidad", "mantenimiento"], build: buildPaddlesSet },
  { id: "estilos", kind: "estilos", minLevel: 4, zones: ["Z2", "Z3"], affinity: ["mantenimiento", "desarrollo_habilidad"], build: buildStrokesMixSet },
  { id: "escalera", kind: "escalera", minLevel: 5, zones: ["Z2", "Z3", "Z4", "Z5"], affinity: ["desarrollo_progresion", "mantenimiento"], build: buildLadderRepeat },
  { id: "compuesto", kind: "compuesto", minLevel: 7, zones: ALL_ZONES, affinity: ["mantenimiento", "desarrollo_activar"], build: (v, z, p) => buildCompoundSet(v, z, p) },
  { id: "piramide_desc", kind: "piramide", minLevel: 7, zones: ALL_ZONES, affinity: ["mantenimiento", "desarrollo_habilidad"], build: (v, z, p) => (piramideCabe(z, p) ? withForm(buildPyramid(v, z, p, "desc"), "piramide_desc") : null) },
  { id: "piramide_asc", kind: "piramide", minLevel: 7, zones: ALL_ZONES, affinity: ["desarrollo_progresion"], build: (v, z, p) => (piramideCabe(z, p) ? withForm(buildPyramid(v, z, p, "asc"), "piramide_asc") : null) },
  { id: "piramide_diamante", kind: "piramide", minLevel: 7, zones: ALL_ZONES, affinity: ["mantenimiento"], build: (v, z, p) => (piramideCabe(z, p) ? withForm(buildPyramid(v, z, p, "diamante"), "piramide_diamante") : null) },
];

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
  /** TIPOS de forma a evitar (p.ej. "roto": evita también sus variantes). */
  avoidPatterns?: MainPatternKind[];
  /** Ids de forma a evitar (`MainPattern.formId`, los que viajan en la firma). */
  avoidForms?: string[];
  /** Notaciones de main ya propuestas (se comparan sin espacios ni mayúsculas). */
  avoidTexts?: string[];
  /**
   * Semilla de la rotación entre las formas válidas que quedan tras evitar.
   * Sin semilla se toma la PRIMERA (la elección histórica por nivel+objetivo
   * si no se evita): mismo resultado que antes de existir la variedad.
   */
  seed?: number | string;
  /** Material disponible: una forma con material que no está se descarta.
   *  Sin lista, se asume piscina equipada (mismo criterio que `drillIsAvailable`). */
  equipmentAvailable?: readonly SwimEquipment[];
  /** Énfasis de estilo del coach: con uno que no sea "estilos", fuera el mixto de estilos. */
  strokeFocus?: SwimStroke;
}

/** Notación normalizada para comparar mains (mismo criterio que `mainSignature`). */
export function normalizeMainText(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

/**
 * Lo que hay que EVITAR, leído de las firmas que devuelven las tools
 * (`main_signature` / `signature`): el id de forma (`forma=…`) y la notación
 * (primer campo de cada firma). Así el agente solo tiene que pasar las firmas
 * de lo que ya propuso, sin saber nada de formas.
 */
export function avoidFromSignatures(signatures: readonly string[] | null | undefined): {
  forms: string[];
  texts: string[];
} {
  const forms = new Set<string>();
  const texts = new Set<string>();
  for (const sig of signatures ?? []) {
    if (!sig) continue;
    for (const m of sig.matchAll(/forma=([a-z_]+)/g)) forms.add(m[1]);
    const first = sig.split("|")[0]?.trim();
    if (first && !first.startsWith("forma=")) texts.add(normalizeMainText(first));
  }
  return { forms: [...forms], texts: [...texts] };
}

/** Forma POR DEFECTO de nivel+objetivo (la lógica histórica, intacta). */
function legacyFormId(levelN: number, objective: string, avoidKinds: ReadonlySet<string>): string {
  const family = familyForLevel(levelN);
  let chosen: MainPatternKind;
  if (objective === "desarrollo_progresion") {
    // La serie DEBE construir (doctrina §6): pirámide ascendente si el nivel
    // ya la tiene en su familia (N7-N10); si no, progresivo.
    chosen = family.includes("piramide") ? "piramide" : "progresivo";
  } else if (objective === "desarrollo_habilidad") {
    // Sostener el ritmo con calidad favorece el roto (doctrina §3).
    chosen = family.includes("roto") ? "roto" : family[0];
  } else if (objective === "mantenimiento") {
    chosen = family.find((p) => !avoidKinds.has(p)) ?? family[0];
  } else {
    chosen = family[0];
  }
  if (avoidKinds.has(chosen) && family.length > 1) {
    chosen = family.find((p) => p !== chosen) ?? chosen;
  }
  if (chosen === "piramide") return objective === "desarrollo_progresion" ? "piramide_asc" : "piramide_desc";
  return chosen;
}

/**
 * Formas VÁLIDAS para (nivel, zona, material, estilo), en orden de
 * preferencia: primero la forma por defecto de nivel+objetivo, luego las
 * afines al objetivo y después el resto, en el orden del catálogo.
 */
export function mainFormsFor(params: MainPatternForLevelParams): MainForm[] {
  const n = Math.max(1, Math.min(10, Math.round(params.levelN)));
  const eq = params.equipmentAvailable;
  const eligible = MAIN_FORMS.filter(
    (f) =>
      f.minLevel <= n &&
      f.zones.includes(params.zone) &&
      (!f.equipment || !eq || eq.length === 0 || eq.includes(f.equipment)) &&
      !(f.kind === "estilos" && params.strokeFocus && params.strokeFocus !== "estilos"),
  );
  const legacy = legacyFormId(n, params.objective, new Set(params.avoidPatterns ?? []));
  const rank = (f: MainForm) => {
    if (f.id === legacy) return 0;
    const i = f.affinity.indexOf(params.objective);
    return i === -1 ? 10 : 1 + i;
  };
  return eligible
    .map((f, i) => ({ f, i }))
    .sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i)
    .map(({ f }) => f);
}

/**
 * Elige la FORMA del MAIN y la CONSTRUYE dentro del volumen objetivo y las
 * guardas. Es el punto de entrada que cablean `swim-generator.ts` y
 * `edit-part.ts`.
 *
 * VARIEDAD (18-oct-2026): ya no hay una sola forma por (nivel, objetivo,
 * zona). Entre las formas válidas (`mainFormsFor`) se descartan las que hay
 * que evitar — por tipo (`avoidPatterns`), por id (`avoidForms`) o porque su
 * notación ya se propuso (`avoidTexts`) — y de las que quedan se toma la
 * primera, o la que diga la semilla. Orden de preferencia: forma y notación
 * nuevas → forma nueva aunque la notación coincida con una ya salida (p.ej.
 * progresivo tras recto: misma notación, otra nota) → todas (repetir es mejor
 * que no devolver nada). Determinista: misma entrada, mismo main.
 */
export function mainPatternForLevel(params: MainPatternForLevelParams): MainPattern {
  const { levelN, zone } = params;
  const poolLenM = params.poolLenM ?? 25;

  // Volumen: ancla Z4-doctrina (mainVolumeForLevel) acotada a lo sumo al 70%
  // del volumen TOTAL de sesión de ese nivel (defaultVolumeForLevel) — evita
  // que en zonas suaves con multiplicador alto el main se coma la sesión
  // entera (no deja hueco a calentamiento/vuelta a la calma).
  const targetVolumeM = Math.min(
    params.targetVolumeM ?? mainVolumeForLevel(levelN, zone),
    Math.round(defaultVolumeForLevel(levelN) * 0.7),
  );

  const avoidKinds = new Set<string>(params.avoidPatterns ?? []);
  const avoidForms = new Set(params.avoidForms ?? []);
  const avoidTexts = new Set((params.avoidTexts ?? []).map(normalizeMainText));

  const built: MainPattern[] = [];
  for (const form of mainFormsFor(params)) {
    const p = form.build(targetVolumeM, zone, poolLenM);
    if (p) built.push(p.formId === form.id ? p : { ...p, formId: form.id });
  }
  if (built.length === 0) return buildStraightSet(targetVolumeM, zone, poolLenM); // no debería pasar: "recto" vale siempre

  const avoidedByForm = (p: MainPattern) => avoidKinds.has(p.pattern) || avoidForms.has(p.formId);
  // Una forma evitada «arrastra» su notación: recto y progresivo (o recto con
  // otra distancia y aletas) pueden escribirse IGUAL y diferir solo en la nota;
  // si ya salió una, la otra no cuenta como variedad mientras quede otra cosa.
  for (const p of built) if (avoidedByForm(p)) avoidTexts.add(normalizeMainText(p.text));
  const notAvoided = built.filter((p) => !avoidedByForm(p));
  const free = notAvoided.filter((p) => !avoidTexts.has(normalizeMainText(p.text)));
  const pool = free.length > 0 ? free : notAvoided.length > 0 ? notAvoided : built;
  const idx = params.seed === undefined ? 0 : seedHash(params.seed) % pool.length;
  return pool[idx];
}
