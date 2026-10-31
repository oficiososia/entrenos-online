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
 * - (18-oct-2026) DESCENDENTE, MIXTO ritmo+suave, ESCALERA repetida, con
 *   PALAS, mixto de ESTILOS y recto con otra distancia; (30-oct, vuelta 2 del
 *   bucle de swim-pro) QUITAR MATERIAL, el descendente que baja la distancia y
 *   los estilos a uno de cada cuatro — ver «Formas NUEVAS» y `MAIN_FORMS`.
 *
 * Selección por nivel+objetivo+zona, con VARIEDAD determinista (evitar lo ya
 * propuesto + semilla): `mainPatternForLevel`. Para una TANDA de sesiones que
 * se generan a la vez, `formasDeUnaTanda` dice qué evitar en cada una para no
 * repetir forma (la llama `scripts/eval/swim-pro-bucle.ts`).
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
import {
  condicionesDeLaSerie,
  metrosEnZonaDeLosPasos,
  motivoDelMinimo,
  motivoDeLaProgresion,
  numeroDeZona,
  DOSIS_TOPE_FACTOR,
  OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO,
  proporcionDeOtrosEstilos,
  ZONA_DEL_PESO_REDUCIDO,
  PESO_MINIMO_DE_LA_PRINCIPAL,
  type CondicionEstructural,
} from "@/lib/ai/swim/main-quality";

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
  /** Las condiciones estructurales que cumple la notación (`main-quality.ts`),
   *  medidas al reparsear: el mínimo es 2 de 4 (vuelta 1 del bucle de swim-pro). */
  condiciones: CondicionEstructural[];
  /** Metros EN la zona del main (sin los suaves de recuperación de un mixto). */
  zoneVolumeM: number;
  /** Parte (0-1) de la serie en un estilo que no es crol (`proporcionDeOtrosEstilos`, vuelta 2 del bucle). */
  otrosEstilos: number;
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
  const condiciones = condicionesDeLaSerie(capped.structure.steps, zone);
  const zoneVolumeM = metrosEnZonaDeLosPasos(capped.structure.steps, zone);
  const otrosEstilos = proporcionDeOtrosEstilos(capped.structure.steps);
  return { text, pattern, formId: pattern, zone, totalVolumeM, zoneVolumeM, otrosEstilos, note, guardWarnings: capped.warnings, condiciones };
}

/**
 * La forma DECLARA una progresión que la notación no puede escribir («cada
 * serie más rápida», «aprieta al acortar», «las pares en negativo»): la zona
 * del main es fija por regla del sistema, así que el progreso es nota de
 * coaching y cuenta como la condición «progresión» del mínimo estructural.
 */
function conProgresion(p: MainPattern): MainPattern {
  return p.condiciones.includes("progresion") ? p : { ...p, condiciones: ["progresion", ...p.condiciones] };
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
  const straight = conProgresion(buildStraightSet(targetVolumeM, zone, poolLenM, repDistanceM));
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
  const built = finalizePattern(text, "piramide", zone, poolLenM, PYRAMID_NOTE[shape]);
  // La que baja «aprieta el ritmo a medida que acorta» (su nota): es progresión.
  return shape === "desc" ? conProgresion(built) : built;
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
 * ⚠️ PARÁMETRO — los escalones del DESCENDENTE por grupo de zonas (de más
 * largo a más corto). Procedencia: plantilla del juez de la vuelta 2 del bucle
 * (30-oct-2026, «Z3 → descendente 3x(200+150+100)») y la regla de intensidad
 * de la rúbrica (cuanto más intensa, más corto el trozo); en Z6, bajo su tope
 * de 100 m (`topeContinuoDeNado`).
 */
export const ESCALONES_DEL_DESCENDENTE: Readonly<Record<"suave" | "umbral" | "dura", readonly (readonly number[])[]>> = {
  suave: [[400, 300, 200], [300, 200, 100], [200, 150, 100], [200, 100, 50]],
  umbral: [[300, 200, 100], [200, 150, 100], [200, 100, 50], [100, 75, 50]],
  dura: [[100, 75, 50], [100, 50, 25]],
};

/** ⚠️ PARÁMETRO — rondas del descendente: 3 por defecto (la rúbrica: «descendente, 3-5 repeticiones»), de 2 a 5 para cuadrar el volumen. */
export const RONDAS_DEL_DESCENDENTE = { preferidas: 3, min: 2, max: 5 } as const;

/**
 * DESCENDENTE — `k x (L1 Zn r=a + L2 Zn r=b + L3 Zn) R=c` con L1 > L2 > L3:
 * cada ronda baja la distancia y aprieta al acortar, y la ronda acaba con su
 * descanso escrito.
 *
 * 30-oct-2026, vuelta 2 del bucle: antes era `3x(Mx D)` — rondas de trozos
 * IGUALES («3x 3x200 Z3», S04: «9x200 iguales en 3 rondas, sin progresión,
 * alternancia ni cambio de distancia»): el descenso de ritmo solo lo decía la
 * nota y la pausa entre rondas no se veía en su notación. Ahora lo que baja se
 * VE (la distancia), es un anidado de verdad y la pausa de la ronda va detrás
 * de su último trozo.
 */
export function buildDescendingSeries(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const unit = poolLenM === 50 ? 50 : 25;
  const n = numeroDeZona(zone);
  const grupo = n >= 6 ? "dura" : n >= 4 ? "umbral" : "suave";
  const juegos = ESCALONES_DEL_DESCENDENTE[grupo]
    .map((j) => [...new Set(j.filter((d) => d % unit === 0 && clampLegDistance(d, zone) === d))])
    .filter((j) => j.length >= 2);
  const { preferidas, min, max } = RONDAS_DEL_DESCENDENTE;
  let best: { legs: number[]; k: number; score: number } | null = null;
  for (const legs of juegos.length > 0 ? juegos : [[unit * 2, unit]]) {
    const suma = legs.reduce((a, b) => a + b, 0);
    for (let k = min; k <= max; k++) {
      const total = k * suma;
      if (total > targetVolumeM * 1.1) continue;
      // Lo que manda es acercarse al volumen; a igualdad, las 3 rondas.
      const score = Math.abs(total - targetVolumeM) + Math.abs(k - preferidas) * unit;
      if (!best || score < best.score) best = { legs, k, score };
    }
  }
  const { legs, k } = best ?? { legs: juegos[juegos.length - 1] ?? [unit * 2, unit], k: min };
  const inner = legs
    .map((d, i) => (i < legs.length - 1 ? `${d}${zone} r=${restSecondsForRep(d, zone)}"` : `${d}${zone}`))
    .join("+");
  const ronda = restSecondsForRep(legs.reduce((a, b) => a + b, 0), zone);
  return {
    ...conProgresion(
      finalizePattern(
        `${k}x(${inner})R=${ronda}"`,
        "descendente",
        zone,
        poolLenM,
        `Descendente ${legs.join("-")}: cada ronda baja la distancia y aprieta al acortar; el ${legs[legs.length - 1]} final, el más rápido.`,
      ),
    ),
    formId: "descendente",
  };
}

/**
 * MIXTO RITMO / RECUPERACIÓN ACTIVA (su LOCOMOTOR corto) —
 * `Nx(A Zn+A Z1+B Zn+B Z1)R=…`. Cada repetición son dos escalones a ritmo, cada
 * uno seguido de los MISMOS metros suaves en Z1. Es SUYA: «2x 800 LOCOMOTOR
 * Z4-Z1» (25-50-75-100… a ritmo, cada uno con su suave), «8x50/10" 25 Z8 -
 * 25Z1», «4x100/15" 25prog Z6 - 75Z1» (`lib/ai/pedido-de-entreno.ts`).
 *
 * 30-oct-2026 (vuelta 1 del bucle de swim-pro): antes era `Nx(A Zn+A Z1)` con
 * mitades iguales en Z6+: un bloque anidado PLANO (una sola de las cuatro
 * condiciones del mínimo). Con dos escalones distintos cambia la distancia en
 * la zona, que es la segunda.
 *
 * `targetVolumeM` es el volumen del BLOQUE (como en las demás formas): la
 * mitad va a ritmo y la otra mitad es el suave de recuperación activa, así que
 * la dosis en la zona es la mitad. El descanso de serie es el de la tabla para
 * el escalón mayor en esa zona.
 */
export function buildMixedPaceSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const unit = poolLenM === 50 ? 50 : 25;
  const tope = topeContinuoDeNado(zone) ?? Infinity;
  // Z6+ escalones cortos (su «25 Z8», «25prog Z6»); Z4-Z5 el doble.
  const base = numeroDeZona(zone) >= 6 ? [unit, unit * 2] : [unit * 2, unit * 4];
  const legs = [...new Set(base.map((d) => Math.max(unit, Math.floor(Math.min(d, tope) / unit) * unit)))];
  const sumA = legs.reduce((a, b) => a + b, 0);
  const reps = Math.max(2, Math.round(targetVolumeM / (2 * sumA)));
  const restS = restSecondsForRep(Math.max(...legs), zone);
  const text = `${reps}x(${legs.map((d) => `${d}${zone}+${d}Z1`).join("+")})R=${restS}"`;
  return {
    ...finalizePattern(
      text,
      "mixto",
      zone,
      poolLenM,
      `Mixto ritmo + suave (locomotor): ${legs.join(" y ")} m a ritmo de ${zone}, cada uno seguido de los mismos metros suaves en Z1 (recuperación activa).`,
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
  // Vuelta 4 (30-oct-2026, S06: «3x(100-200-300) toda en Z2 plano, sin build»):
  // el escalón largo sube una zona (la plantilla del juez, «3x(100Z2-200Z2-300Z3)»)
  // si cabe en el tope de esa zona (`zonaDelPico`); si no, la escalera queda
  // plana y en Z3-Z5 no se ofrece (`motivoDeLaProgresion`).
  const ultimo = legs[legs.length - 1]!;
  const pico = zonaDelPico(zone, ultimo);
  const inner = legs
    .map((d, i) => (i < legs.length - 1 ? `${d}${zone} r=${restSecondsForRep(d, zone)}"` : `${d}${pico ?? zone}`))
    .join("+");
  const outerRest = restSecondsForRep(Math.max(...legs), pico ?? zone);
  return {
    ...finalizePattern(
      `${reps}x(${inner})R=${outerRest}"`,
      "escalera",
      zone,
      poolLenM,
      pico
        ? `Escalera ${legs.join("-")} repetida: el ${ultimo} de cada ronda sube a ${pico}, el pico; el ${legs[0]} y el ${legs[1]}, controlados en ${zone}.`
        : `Escalera ${legs.join("-")} repetida: mismo ritmo en los tres escalones; el largo es el que manda.`,
    ),
    formId: "escalera",
  };
}

/**
 * ⚠️ PARÁMETRO — metros con palas como mucho en una principal: las palas
 * cargan hombro y dorsal (`technique-drills.ts`, ejercicio `palas_longitud`,
 * doctrina del RAG «Palas y Paletas de Natación»). Ya era el tope de la forma
 * de palas antes de alternarla.
 */
export const PALAS_EN_LA_PRINCIPAL_MAXIMO_M = 1000;

/**
 * CON PALAS — `Nx(L Zn r=… + C Zn BR PA)R=…`: un trozo largo a nado y uno
 * corto de brazos con pull y palas. SUYA: «4x400/40" Z2 1y2 BR PA 3 pa 4 N»,
 * «2x200/20" Z4 BR PA», «7x200/20" BR PA Z2».
 *
 * 30-oct-2026, vuelta 1: antes era un recto entero con palas; se alternó
 * 200 BR PA + 200 a nado. Vuelta 2: esa misma forma salió en tres sesiones de
 * zonas distintas (Z1, Z2 y Z4; S02, S03, S09: «la misma forma, 200 BR PA +
 * 200») y con la mitad de la principal con palas. Ahora es la plantilla del
 * juez para Z2, «4x(300 N + 100 BR PA)» (con poco volumen, 200 + 100):
 * alternancia, anidado y cambio de distancia, y las palas en la cuarta parte.
 * El material va EN la notación de cada trozo, así que la forma no impone
 * material al segmento.
 */
export function buildPaddlesSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const [largo, corto] = targetVolumeM >= 1200 ? [300, 100] : [200, 100];
  const reps = Math.min(
    Math.max(2, Math.round(targetVolumeM / (largo + corto))),
    Math.max(2, Math.floor(PALAS_EN_LA_PRINCIPAL_MAXIMO_M / corto)),
  );
  return {
    ...finalizePattern(
      `${reps}x(${largo}${zone} r=${restSecondsForRep(largo, zone)}"+${corto}${zone} BR PA)R=${restSecondsForRep(largo + corto, zone)}"`,
      "material",
      zone,
      poolLenM,
      `Con palas: ${largo} a nado y ${corto} de brazos con pull y palas (BR PA), llevando ese agarre al nado del siguiente.`,
    ),
    formId: "palas",
    equipment: [],
    mode: "nado",
  };
}

/**
 * ⚠️ PARÁMETRO — repeticiones de la forma de QUITAR MATERIAL: 1 y 2 con pull y
 * palas, 3 con palas, 4 a nado. Procedencia: SU «4x400/40" Z2 1y2 BR PA 3 pa 4
 * N» (S11 de la vuelta 2, la que el juez puso de plantilla a copiar).
 */
export const QUITAR_MATERIAL_REPETICIONES = 4;

/**
 * QUITAR MATERIAL — `L Zn BR PA r + L Zn BR PA r + L Zn PA r + L Zn`: el mismo
 * ritmo con cada vez menos ayuda (su S11). La distancia, la de su 400 si caben
 * las palas (`PALAS_EN_LA_PRINCIPAL_MAXIMO_M` en las tres primeras) y, si no,
 * 300 o 200. Alternancia de material y modo + progresión (quitar la ayuda).
 */
export function buildQuitarMaterialSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const unit = poolLenM === 50 ? 50 : 25;
  const n = QUITAR_MATERIAL_REPETICIONES;
  const conPalas = n - 1;
  const cands = [400, 300, 200].filter((d) => d % unit === 0 && d * conPalas <= PALAS_EN_LA_PRINCIPAL_MAXIMO_M);
  const d = cands.reduce((best, x) => (Math.abs(n * x - targetVolumeM) < Math.abs(n * best - targetVolumeM) ? x : best), cands[cands.length - 1] ?? 200);
  const r = restSecondsForRep(d, zone);
  const text = [`${d}${zone} BR PA r=${r}"`, `${d}${zone} BR PA r=${r}"`, `${d}${zone} PA r=${r}"`, `${d}${zone}`].join("+");
  return {
    ...conProgresion(
      finalizePattern(
        text,
        "material",
        zone,
        poolLenM,
        `Quitar material: 1 y 2 con pull y palas, 3 solo palas, 4 a nado — el mismo ritmo con cada vez menos ayuda.`,
      ),
    ),
    formId: "quitar_material",
    equipment: [],
    mode: "nado",
  };
}

/**
 * MIXTO DE ESTILOS — `Nx(3x100Zn r=… + 100Zn EST)R=…`: tres a crol y uno a
 * estilos (25 de cada). Solo en zonas donde los estilos no rompen el sentido
 * de la serie (Z2, Z3: decisión del 19-oct) y repe de 100 (la unidad natural
 * del X). Con `otro: "ESP"`, el cuarto a espalda (forma `espalda`).
 *
 * 30-oct-2026, vuelta 2 del bucle: antes era impares crol / pares otro estilo,
 * la MITAD de la principal fuera del crol (S10: «900 m de espalda en Z2 sin
 * ninguna función para un triatleta»). Ahora el otro estilo es la cuarta parte
 * (`OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO`, `main-quality.ts`): descarga de
 * hombro y técnica, no la mitad del trabajo.
 */
export function buildStrokesMixSet(
  targetVolumeM: number,
  zone: string,
  poolLenM = 25,
  otro: "EST" | "ESP" = "EST",
): MainPattern {
  const crol = 3;
  const reps = Math.max(2, Math.round(targetVolumeM / ((crol + 1) * 100)));
  const text = `${reps}x(${crol}x100${zone} r=${restSecondsForRep(100, zone)}"+100${zone} ${otro})R=${restSecondsForRep(100 * (crol + 1), zone)}"`;
  // Vuelta 3 (30-oct-2026, S05 y S02: «la misma plantilla repetida, sin
  // progresión»): desde Z2, cada ronda un poco más rápida dentro de la zona.
  // En Z1 no: en suave, Z1 es la sesión (su doctrina) y no se aprieta.
  const desciende = numeroDeZona(zone) >= 2;
  const nota =
    (otro === "EST"
      ? "Tres a crol y uno a estilos (25 de cada) — mismo esfuerzo de zona."
      : "Tres a crol y uno a espalda — la espalda suelta el hombro y alarga la brazada.") +
    (desciende ? ` Descendente por ronda: cada ronda algo más rápida, sin salir de ${zone}.` : "");
  const p = finalizePattern(text, "estilos", zone, poolLenM, nota);
  return { ...(desciende ? conProgresion(p) : p), formId: otro === "EST" ? "estilos" : "espalda" };
}

/**
 * ⚠️ PARÁMETRO — trozos a CSS por bloque antes del 100 suave. Procedencia:
 * Swim Smooth (el CSS en series de 100 con descanso corto) y el ejemplo del
 * juez de la vuelta 1, «3x(4x100 c/CSS+5" + 100 suave)».
 */
export const CSS_TRAMOS_POR_BLOQUE = 4;

/**
 * ⚠️ PARÁMETRO — trozos a CSS por bloque como MÍNIMO: con 2, el 100 de
 * espalda era un tercio de la serie y pasaba del tope de otros estilos en la
 * principal (`OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO`, 25 %; vuelta 2 del bucle).
 */
export const CSS_TRAMOS_MINIMOS = 3;

/**
 * UMBRAL (CSS) — `kx(4x100 Z4 r=15"+100Z1 ESP)R=…`. Swim Smooth: el CSS es el
 * ritmo sostenible justo por debajo del umbral, «10x100 a CSS r=10-15″»
 * (`docs/specs/swim-pro/referencias-y-rubrica.md`). Cada cuatro, 100 de
 * espalda suave: bloque anidado + alternancia de estilo (el mínimo), con la
 * densidad de umbral de la tabla (`restSecondsForRep`).
 */
export function buildCssSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const d = 100;
  // `targetVolumeM` es el del BLOQUE (con el 100 suave), como en las demás
  // formas: se elige el número de trozos por bloque (CSS_TRAMOS_MINIMOS a
  // CSS_TRAMOS_POR_BLOQUE) y de bloques (≥2) que más se acerque; en empate,
  // más trozos. Con poca dosis (N1-N3) sale 2x(3x100+100) = 800.
  let tramos = CSS_TRAMOS_POR_BLOQUE;
  let k = 2;
  let mejor = Infinity;
  for (let t = CSS_TRAMOS_POR_BLOQUE; t >= CSS_TRAMOS_MINIMOS; t--) {
    const kt = Math.max(2, Math.round(targetVolumeM / ((t + 1) * d)));
    const diff = Math.abs(kt * (t + 1) * d - targetVolumeM);
    if (diff < mejor) [tramos, k, mejor] = [t, kt, diff];
  }
  // Vuelta 4 (30-oct-2026, S07: «los 100 Z4 son idénticos, sin descendente ni
  // broken que lleve a un pico»): el último trozo de cada bloque, una zona más
  // (`zonaDelPico`) y con el descanso de esa zona: el CSS lleva a un pico que
  // se VE en la notación.
  const pico = zonaDelPico(zone, d);
  const enCss = pico ? tramos - 1 : tramos;
  const cuerpo = `${enCss}x${d}${zone} r=${restSecondsForRep(d, zone)}"${pico ? `+${d}${pico} r=${restSecondsForRep(d, pico)}"` : ""}`;
  const text = `${k}x(${cuerpo}+100Z1 ESP)R=${restSecondsForRep(tramos * d, zone)}"`;
  return {
    ...finalizePattern(
      text,
      "compuesto",
      zone,
      poolLenM,
      pico
        ? `Umbral (CSS): ${enCss} al ritmo CSS con el descanso corto y el ${d} de cada bloque en ${pico}, el pico; después, 100 de espalda suave para soltar.`
        : `Umbral (CSS): cada 100 al ritmo CSS con el descanso corto; cada ${tramos}, 100 de espalda suave para soltar.`,
    ),
    formId: "css",
  };
}

/**
 * La zona del PICO de una ronda que sube (vuelta 4 del bucle): una más que
 * `zone`, si existe y el trozo de `distanciaM` cabe en su tope de continuo
 * (`topeContinuoDeNado`: un 150 no sube a Z6, que acaba en 100). null = la
 * ronda no puede subir. PURA.
 */
export function zonaDelPico(zone: string, distanciaM: number): string | null {
  const n = numeroDeZona(zone);
  if (n <= 0 || n + 1 > ZONA_MAXIMA_DEL_PICO) return null;
  const pico = `Z${n + 1}`;
  const tope = topeContinuoDeNado(pico);
  return tope != null && distanciaM > tope ? null : pico;
}

/**
 * ⚠️ PARÁMETRO — la zona más alta a la que sube el pico de una ronda (vuelta
 * 4): Z5, la última de ritmo sostenido. Más arriba (Z6-Z8) es velocidad, que
 * va en su propia serie con su descanso largo, no colgada al final de una de
 * umbral (la regla de Maglischo de la rúbrica).
 */
export const ZONA_MAXIMA_DEL_PICO = 5;

/**
 * RESISTENCIA (Red Mist) — `kx(D Zn BR PA r=…+D Zn)R=…` con D = 400 (200 si no
 * da para dos rondas). Swim Smooth: el Red Mist es la serie larga de
 * resistencia (6x400 r=30″, unos segundos/100 más lenta que el CSS); aquí las
 * impares con pull y palas y las pares a nado EN NEGATIVO (la segunda mitad
 * más rápida): alternancia + anidado + progresión. Palas acotadas a
 * `PALAS_EN_LA_PRINCIPAL_MAXIMO_M`.
 */
export function buildRedMistSet(targetVolumeM: number, zone: string, poolLenM = 25): MainPattern {
  const d = targetVolumeM >= 1200 ? 400 : 200;
  const k = Math.min(
    Math.max(2, Math.round(targetVolumeM / (2 * d))),
    Math.max(2, Math.floor(PALAS_EN_LA_PRINCIPAL_MAXIMO_M / d)),
  );
  const restS = restSecondsForRep(d, zone);
  return {
    ...conProgresion(
      finalizePattern(
        `${k}x(${d}${zone} BR PA r=${restS}"+${d}${zone})R=${restS}"`,
        "material",
        zone,
        poolLenM,
        `Resistencia (Red Mist): impares de ${d} con pull y palas (BR PA); pares de ${d} a nado y en negativo (la segunda mitad más rápida).`,
      ),
    ),
    formId: "red_mist",
    equipment: [],
    mode: "nado",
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
  /** El estilo que la forma mete (las de estilos): con otro énfasis de estilo del coach, fuera. */
  stroke?: SwimStroke;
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
  // 30-oct-2026 (vuelta 1 del bucle de swim-pro): el broken es a ritmo de carrera
  // («trozos por encima del ritmo de carrera con unos 10″», rúbrica; backlog del
  // juez: «broken en Z2» era una etiqueta mal usada) → solo Z4-Z5.
  { id: "roto", kind: "roto", minLevel: 4, zones: ["Z4", "Z5"], affinity: ["desarrollo_habilidad"], build: (v, z, p) => buildBrokenSet(v, z, p) },
  // 30-oct: desde N1 — tres series, cada una un poco más rápida, es simple y cumple el mínimo.
  { id: "descendente", kind: "descendente", minLevel: 1, zones: ["Z2", "Z3", "Z4", "Z5", "Z6"], affinity: ["desarrollo_progresion", "desarrollo_habilidad"], build: buildDescendingSeries },
  { id: "css", kind: "compuesto", minLevel: 1, zones: ["Z4"], affinity: ["desarrollo_activar", "mantenimiento", "desarrollo_progresion"], build: buildCssSet },
  // 30-oct: desde N1 — su «8x25/10" 1Z4-1Z1» es de cualquier nivel; en Z7-Z8 es la única forma que cumple el mínimo.
  { id: "mixto", kind: "mixto", minLevel: 1, zones: ["Z4", "Z5", "Z6", "Z7", "Z8"], affinity: ["desarrollo_activar", "desarrollo_habilidad"], build: buildMixedPaceSet },
  // 30-oct: también Z1 — su «800/20" AL PA Z1», «500/40" AL PA» en días suaves.
  { id: "palas", kind: "material", minLevel: 4, zones: ["Z1", "Z2", "Z3", "Z4"], equipment: "palas", affinity: ["desarrollo_habilidad", "mantenimiento"], build: buildPaddlesSet },
  // 30-oct (vuelta 2): su S11, la plantilla que el juez dijo de copiar.
  { id: "quitar_material", kind: "material", minLevel: 4, zones: ["Z2", "Z3"], equipment: "palas", affinity: ["desarrollo_habilidad", "mantenimiento"], build: buildQuitarMaterialSet },
  { id: "red_mist", kind: "material", minLevel: 5, zones: ["Z2", "Z3"], equipment: "palas", affinity: ["mantenimiento", "desarrollo_progresion"], build: buildRedMistSet },
  { id: "estilos", kind: "estilos", minLevel: 4, zones: ["Z2", "Z3"], stroke: "estilos", affinity: ["mantenimiento", "desarrollo_habilidad"], build: (v, z, p) => buildStrokesMixSet(v, z, p, "EST") },
  // 30-oct: la espalda alterna sin la dificultad del X (su «150Z1-50ESP»); en suave, desde N1.
  { id: "espalda", kind: "estilos", minLevel: 1, zones: ["Z1", "Z2", "Z3"], stroke: "espalda", affinity: ["mantenimiento", "desarrollo_activar"], build: (v, z, p) => buildStrokesMixSet(v, z, p, "ESP") },
  { id: "escalera", kind: "escalera", minLevel: 5, zones: ["Z2", "Z3", "Z4", "Z5"], affinity: ["desarrollo_progresion", "mantenimiento"], build: buildLadderRepeat },
  { id: "compuesto", kind: "compuesto", minLevel: 7, zones: ALL_ZONES, affinity: ["mantenimiento", "desarrollo_activar"], build: (v, z, p) => buildCompoundSet(v, z, p) },
  // 30-oct (vuelta 2): desde N4 — la escalera que baja (400-300-200-100) es una forma básica de la rúbrica, no de nivel avanzado.
  { id: "piramide_desc", kind: "piramide", minLevel: 4, zones: ALL_ZONES, affinity: ["mantenimiento", "desarrollo_habilidad"], build: (v, z, p) => (piramideCabe(z, p) ? withForm(buildPyramid(v, z, p, "desc"), "piramide_desc") : null) },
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
  /**
   * `false` = no se exige el mínimo estructural (2 de 4). SOLO para quien
   * reescribe el main en la notación del entrenador y hoy solo sabe escribir
   * el recto (`formasParaElHueco` con SU descanso o SU material, plan del
   * grupo): sin esto se quedaba sin ninguna forma. Deuda: escribir en su
   * notación las formas anidadas. Por defecto, `true`.
   */
  exigirMinimo?: boolean;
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
 * Formas del CATÁLOGO elegibles para (nivel, zona, material, estilo), en orden
 * de preferencia: primero la forma por defecto de nivel+objetivo, luego las
 * afines al objetivo y después el resto, en el orden del catálogo. Todavía
 * sin construir: las que de verdad se ofrecen son las que además pasan el
 * control de la principal (`mainFormsFor`).
 */
export function formasDelCatalogo(params: MainPatternForLevelParams): MainForm[] {
  const n = Math.max(1, Math.min(10, Math.round(params.levelN)));
  const eq = params.equipmentAvailable;
  const eligible = MAIN_FORMS.filter(
    (f) =>
      f.minLevel <= n &&
      f.zones.includes(params.zone) &&
      (!f.equipment || !eq || eq.length === 0 || eq.includes(f.equipment)) &&
      !(f.stroke && params.strokeFocus && params.strokeFocus !== f.stroke),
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
 * Volumen del MAIN que se construye: ancla Z4-doctrina (`mainVolumeForLevel`)
 * acotada a lo sumo al 70% del volumen TOTAL de sesión de ese nivel
 * (`defaultVolumeForLevel`) — evita que en zonas suaves con multiplicador alto
 * el main se coma la sesión entera (no deja hueco a calentamiento/vuelta a la calma).
 */
function volumenObjetivo(params: MainPatternForLevelParams): number {
  return Math.min(
    params.targetVolumeM ?? mainVolumeForLevel(params.levelN, params.zone),
    Math.round(defaultVolumeForLevel(params.levelN) * 0.7),
  );
}

/**
 * ⚠️ PARÁMETRO — techo del peso de la principal AL DIMENSIONARLA, por debajo
 * del 2/3 que se comprueba (`PESO_MAXIMO_DE_LA_PRINCIPAL`): las formas
 * redondean a repeticiones enteras (hasta media ronda de más: 200-250 m en
 * las de 400-500) y el marco se ajusta a ±3 %, así que dimensionar al 2/3
 * justo daba principales del 68 % (vuelta 3 del bucle, 30-oct-2026, S05:
 * «5x(3x100 Z2 + 100 EST)» = 2000 m en 2950). Con 0,55, en 3000 m se pide
 * 1650 y la forma sale de 1600 (53 %); en 2000, 1100 → 1200 (60 %).
 */
export const PESO_MAXIMO_AL_DIMENSIONAR = 0.55;

/**
 * Volumen del main para una SESIÓN de `totalM` metros (lo que pasa
 * `generateSwimSession`): de 1/3 a 2/3 de la sesión
 * (`PESO_MINIMO/MAXIMO_DE_LA_PRINCIPAL`, `main-quality.ts`) alrededor de la
 * dosis del nivel en la zona; en Z4 o más la DOSIS manda (nunca por encima):
 * el peso lo completan los suaves de dentro del bloque y la sesión.
 */
export function volumenDeLaPrincipalParaLaSesion(totalM: number, levelN: number, zone: string): number {
  const dosis = mainVolumeForLevel(levelN, zone);
  const conPeso = Math.min(Math.max(dosis, totalM * PESO_MINIMO_DE_LA_PRINCIPAL), totalM * PESO_MAXIMO_AL_DIMENSIONAR);
  const n = numeroDeZona(zone);
  // Vuelta 2 (30-oct-2026): en Z4-Z5 la principal llega al 1/3 de la sesión
  // aunque pase de la dosis, hasta su techo medido (`DOSIS_TOPE_FACTOR`); en
  // Z6 o más manda la dosis (el peso lo dan sus recuperaciones de dentro).
  if (n >= ZONA_DEL_PESO_REDUCIDO) return Math.round(Math.min(conPeso, dosis));
  if (n >= 4) return Math.round(Math.min(conPeso, dosis * DOSIS_TOPE_FACTOR));
  return Math.round(conPeso);
}

/**
 * ⚠️ PARÁMETRO — cuánto puede pasarse el volumen EN ZONA de una forma (Z4+)
 * sobre su dosis antes de no ofrecerla: el mismo margen por redondeo a piscina
 * y a repeticiones que ya admitía el tope del 70 % de la sesión.
 */
export const MARGEN_SOBRE_LA_DOSIS = 1.15;

/**
 * ⚠️ PARÁMETRO — por debajo de esta parte del volumen pedido, la forma se
 * queda corta y no se ofrece (la pirámide de Z6, que no pasa de 100 m por
 * escalón, sumaba 250 m para una dosis de 575: una principal que no pesa).
 */
export const PROPORCION_MINIMA_DEL_OBJETIVO = 0.6;

/**
 * El control de la principal sobre una forma YA construida (null = vale):
 * el mínimo estructural (2 de 4, `main-quality.ts`) y, en Z4 o más, que los
 * metros en la zona no pasen de la dosis del nivel (1300 m de Z6 en un N5,
 * juicio S08 de la vuelta 1).
 */
export function motivoDeLaForma(
  p: MainPattern,
  levelN: number,
  targetVolumeM: number,
  exigirMinimo = true,
  estiloPedido?: SwimStroke | null,
): string | null {
  const plano = exigirMinimo ? (motivoDelMinimo(p.condiciones, p.zone) ?? motivoDeLaProgresion(p.condiciones, p.zone)) : null;
  if (plano) return plano;
  if ((!estiloPedido || estiloPedido === "crol") && p.otrosEstilos > OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO + 1e-9) {
    return `el ${Math.round(p.otrosEstilos * 100)} % de la principal no es crol`;
  }
  if (p.totalVolumeM < targetVolumeM * PROPORCION_MINIMA_DEL_OBJETIVO) {
    return `la principal se queda en ${p.totalVolumeM} m de los ${Math.round(targetVolumeM)} pedidos`;
  }
  if (isHighIntensityZone(p.zone)) {
    const dosis = mainVolumeForLevel(levelN, p.zone);
    const tope = Math.max(targetVolumeM, dosis) * MARGEN_SOBRE_LA_DOSIS;
    if (p.zoneVolumeM > tope) return `${p.zoneVolumeM} m en ${p.zone}, por encima de la dosis de N${levelN} (${dosis} m)`;
  }
  return null;
}

interface FormaConstruida {
  form: MainForm;
  pattern: MainPattern;
}

function construirFormas(params: MainPatternForLevelParams): { todas: FormaConstruida[]; validas: FormaConstruida[] } {
  const target = volumenObjetivo(params);
  const poolLenM = params.poolLenM ?? 25;
  const todas: FormaConstruida[] = [];
  for (const form of formasDelCatalogo(params)) {
    const p = form.build(target, params.zone, poolLenM);
    if (p) todas.push({ form, pattern: p.formId === form.id ? p : { ...p, formId: form.id } });
  }
  const validas = todas.filter((x) => motivoDeLaForma(x.pattern, params.levelN, target, params.exigirMinimo ?? true, params.strokeFocus) === null);
  return { todas, validas };
}

/**
 * Formas que de verdad se OFRECEN para (nivel, zona, material, estilo): las
 * del catálogo que, construidas, pasan el control de la principal
 * (`motivoDeLaForma`). Si ninguna lo pasa (no debería: el descendente, el CSS,
 * la espalda o el mixto cubren todas las zonas), las del catálogo tal cual,
 * para no quedarse sin principal.
 */
export function mainFormsFor(params: MainPatternForLevelParams): MainForm[] {
  const { todas, validas } = construirFormas(params);
  return (validas.length > 0 ? validas : todas).map((x) => x.form);
}

/**
 * Elige la FORMA del MAIN y la CONSTRUYE dentro del volumen objetivo y las
 * guardas. Es el punto de entrada que cablean `swim-generator.ts`,
 * `edit-part.ts` y las formas del hueco del plan del grupo.
 *
 * VARIEDAD (18-oct-2026): entre las formas que se ofrecen (`mainFormsFor`) se
 * descartan las que hay que evitar — por tipo (`avoidPatterns`), por id
 * (`avoidForms`) o porque su notación ya se propuso (`avoidTexts`) — y de las
 * que quedan se toma la primera, o la que diga la semilla. Orden de
 * preferencia: forma y notación nuevas → forma nueva aunque la notación
 * coincida → todas (repetir una que cumple es mejor que dar una plana).
 * Determinista: misma entrada, mismo main.
 *
 * MÍNIMO (30-oct-2026, vuelta 1 del bucle): solo se construyen formas que
 * cumplen 2 de las 4 condiciones estructurales; el recto, el progresivo
 * suelto, el compuesto plano y la pirámide que sube siguen en el catálogo
 * pero no se ofrecen mientras haya otra.
 */
export function mainPatternForLevel(params: MainPatternForLevelParams): MainPattern {
  const poolLenM = params.poolLenM ?? 25;
  const { todas, validas } = construirFormas(params);
  const built = (validas.length > 0 ? validas : todas).map((x) => x.pattern);
  if (built.length === 0) return buildStraightSet(volumenObjetivo(params), params.zone, poolLenM); // no debería pasar: el catálogo cubre todas las zonas

  const avoidKinds = new Set<string>(params.avoidPatterns ?? []);
  const avoidForms = new Set(params.avoidForms ?? []);
  const avoidTexts = new Set((params.avoidTexts ?? []).map(normalizeMainText));

  const avoidedByForm = (p: MainPattern) => avoidKinds.has(p.pattern) || avoidForms.has(p.formId);
  // Una forma evitada «arrastra» su notación: dos formas pueden escribirse IGUAL
  // y diferir solo en la nota; si ya salió una, la otra no cuenta como variedad
  // mientras quede otra cosa.
  for (const p of built) if (avoidedByForm(p)) avoidTexts.add(normalizeMainText(p.text));
  const notAvoided = built.filter((p) => !avoidedByForm(p));
  const free = notAvoided.filter((p) => !avoidTexts.has(normalizeMainText(p.text)));
  const pool = free.length > 0 ? free : notAvoided.length > 0 ? notAvoided : built;
  const idx = params.seed === undefined ? 0 : seedHash(params.seed) % pool.length;
  return pool[idx];
}

/* ========================================================================== */
/* Rotación entre sesiones seguidas (vuelta 2 del bucle de swim-pro)           */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETRO — cuántas sesiones anteriores de la MISMA tanda no pueden
 * repetir forma de principal. Procedencia: backlog P2 del juez de la vuelta 2
 * del bucle (30-oct-2026): la forma de palas «200 BR PA + 200» salió en tres
 * de cuatro sesiones de zonas distintas (S02, S03, S09) con semillas
 * distintas, porque cada sesión elige sin saber de las otras. Con 3, ninguna
 * forma se repite en cuatro sesiones seguidas mientras la zona tenga otra que
 * cumpla (si no, `mainPatternForLevel` repite antes que dar una plana).
 */
export const SESIONES_SIN_REPETIR_FORMA = 3;

/**
 * Para una TANDA de sesiones que se generan a la vez (una semana, el bucle de
 * evaluación), la forma de principal que va a salir en cada una y las que
 * cada una debe evitar: las de las `SESIONES_SIN_REPETIR_FORMA` anteriores.
 * Lo que devuelve `evitar` va como `avoid_signatures` (`forma=…`, lo que lee
 * `avoidFromSignatures`), así que la sesión real elige con la MISMA función y
 * los mismos parámetros: sale `forma`. Determinista. PURA.
 */
export function formasDeUnaTanda(
  pedidos: readonly MainPatternForLevelParams[],
): Array<{ forma: string; evitar: string[] }> {
  const salidas: string[] = [];
  return pedidos.map((p) => {
    const evitar = [...new Set(salidas.slice(-SESIONES_SIN_REPETIR_FORMA))];
    const forma = mainPatternForLevel({ ...p, avoidForms: [...(p.avoidForms ?? []), ...evitar] }).formId;
    salidas.push(forma);
    return { forma, evitar: evitar.map((f) => `forma=${f}`) };
  });
}
