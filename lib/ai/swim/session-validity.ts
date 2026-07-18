/**
 * Módulo COMPARTIDO de constantes de VALIDEZ ESTRUCTURAL de una sesión de
 * natación (arco "entrenos complejos", `docs/specs/entrenos-complejos/
 * plan.md` — preparación para F1b, el juez, que aún no está cableado a este
 * módulo). PURO: sin LLM, sin I/O, solo datos + funciones deterministas —
 * fuente de verdad para dos consumidores que NO deben divergir:
 * - GENERACIÓN: `main-patterns.ts` (builders del MAIN) y `swim-generator.ts`
 *   (prompt del LLM, calentamiento/vuelta a la calma).
 * - VERIFICACIÓN: el juez de calidad (`expert-checks.ts` /
 *   `expert-review-rubric.ts`, aún por cablear a este módulo — NO se toca
 *   aquí, es trabajo de otro agente).
 *
 * Ancla en evidencia de `docs/metodologias/estructura-sesion-validez.md`
 * (brief de validez estructural, investigador-cientifico, 2026-07-17) +
 * `docs/metodologias/umbral-natacion-z4.md` (doctrina Z4 ya vigente).
 * Convención de etiquetado `[evidencia]` (fuente real medida) /
 * `[heuristica]` (juicio de entrenador o ingeniería) igual que
 * `expert-review-rubric.ts` — se documenta en cada bloque, no se repite en
 * cada línea.
 *
 * Qué expone:
 * 1. Descansos por zona/sistema energético — `ZONE_REST_MULTIPLIER`,
 *    `REST_ANCHOR_POINTS_S`, `restAnchorSecondsForDistance`,
 *    `restSecondsForRep`. Generaliza Z5-Z8 (antes solo Z4 estaba
 *    evidence-anchored; F1a dejó Z5-Z8 como heurística plana).
 * 2. Techo (y piso) de calentamiento — `WARMUP_VOLUME_FLOOR_M`,
 *    `WARMUP_VOLUME_SHARE_CEILING`, `isWarmupVolumeInsufficient`,
 *    `isWarmupShareExcessive`. Antes solo había piso.
 * 3. Honestidad de la vuelta a la calma — `COOLDOWN_RATIONALE_HONEST`,
 *    `COOLDOWN_OVERSELL_PHRASES`.
 * 4. Foco técnico del triatleta — `TRIATHLETE_TECHNICAL_EMPHASIS`.
 * 5. Volumen de sesión por nivel — `defaultVolumeForLevel`,
 *    `sessionVolumeRangeForLevel` (rango ±20%). Movidas aquí desde
 *    `swim-generator.ts`/`expert-checks.ts` (que las re-exportan bajo sus
 *    nombres históricos): eran DOS copias de la misma fórmula porque
 *    `expert-checks.ts` ya importa de `swim-generator.ts` y este no podía
 *    importar de vuelta sin crear un ciclo. Al vivir en este módulo hoja
 *    (sin dependencias), ambos lados importan de aquí y no pueden divergir.
 */

/* ========================================================================== */
/* 1. Descansos por zona / sistema energético                                  */
/* ========================================================================== */

/**
 * Puntos de anclaje del descanso (s) por distancia de repe en Z4 (umbral) —
 * ANCLADOS en `docs/metodologias/umbral-natacion-z4.md` §4 y §5:
 * 100→10-20"(15) · 200→15-25"(20) · 400→25-35"(30) · 600→40-45"(42). El resto
 * de puntos (25/50/150/300/800) son interpolación/extrapolación de
 * ingeniería `[heuristica]`. Esta curva es la "unidad" de referencia: las
 * demás zonas se derivan multiplicándola por `ZONE_REST_MULTIPLIER`.
 */
export const REST_ANCHOR_POINTS_S: ReadonlyArray<readonly [number, number]> = [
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

/** Interpola linealmente `REST_ANCHOR_POINTS_S` para una distancia arbitraria. */
export function restAnchorSecondsForDistance(distanceM: number): number {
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
 * Multiplicador de descanso por BANDA de zona relativo al ancla Z4.
 *
 * Z1-Z4: sin cambios respecto a F1a (fuera del alcance de este brief — Z3
 * "sin literatura dedicada", Z4 es el ancla evidence-based ya vigente, ver
 * `estructura-sesion-validez.md` §3.1). Z1/Z2 siguen `[heuristica]`.
 *
 * Z5-Z8: RECALIBRADOS con `estructura-sesion-validez.md` §3.1-§3.3
 * `[evidencia, certeza MODERADA — dirección alta, magnitud exacta moderada]`.
 * F1a los dejaba como heurística plana anclada solo en Z4 (1.35/1.7/2.1/2.5):
 * su propio resultado para un `4x100 Z5` (20") era DEMASIADO CORTO para la
 * banda VO2max/anaeróbica. Ahora:
 *
 * - **Z5-Z6 (VO2max/sobre-umbral)**: Buchheit & Laursen (2013, *Sports Med*,
 *   Parte I 43(5):313-338): el descanso debe ser PROPORCIONAL al tiempo de
 *   esfuerzo, no arbitrariamente corto — los intervalos largos (≥1-2 min)
 *   alcanzan VO2max con formato cercano a 1:1 (2min/2min sí, 1min/1min no).
 *   Densidad aproximada resultante ~1:1 a 1:2 (trabajo:descanso) — mucho más
 *   descanso relativo que la heurística previa. Z6 > Z5 (más cerca del tope
 *   de la banda VO2max, Parte II: mayor ratio trabajo:descanso → menor
 *   resíntesis de PCr y más lactato acumulado).
 * - **Z7-Z8 (velocidad/anaeróbico-aláctico)**: Bogdanis et al. (1995, *J
 *   Physiol* 482:467-480; 1996, *J Appl Physiol* 80:876-884) — la resíntesis
 *   de fosfocreatina sigue INCOMPLETA incluso a 6 min (~85.5%, no 100%). Para
 *   calidad máxima por repetición la ratio bien fundamentada es 1:4 a 1:10
 *   (Buchheit & Laursen Parte II, 43(10):927-954). Aquí se usa la banda
 *   BAJA-MEDIA de ese rango (no el extremo 1:10, reservado a trabajo de
 *   máxima calidad/testing especializado, no a una sesión de entreno
 *   típica) — Z8 > Z7 (más puro/corto, exige más recuperación relativa).
 *
 * Los valores siguen siendo `[heuristica]` en el sentido de que son una
 * TRADUCCIÓN de ingeniería de una ratio/dirección evidence-based a un
 * multiplicador aplicado sobre la curva Z4 (este builder puro no tiene el
 * ritmo real del atleta para calcular el tiempo de trabajo exacto). Lo que
 * cambia respecto a F1a es que la DIRECCIÓN y el ORDEN RELATIVO
 * (Z5<Z6≪Z7<Z8, con salto grande Z6→Z7 que refleja aeróbico-VO2 vs
 * anaeróbico-aláctico) están ahora anclados en las fuentes de arriba, no
 * inventados.
 */
export const ZONE_REST_MULTIPLIER: Record<string, number> = {
  Z1: 1.3,
  Z2: 1.2,
  Z3: 1.1,
  Z4: 1.0,
  Z5: 2.2,
  Z6: 2.8,
  Z7: 4.5,
  Z8: 6.5,
};

/**
 * Descanso (s) "de coach" para una repe de `distanceM` en `zone`, redondeado
 * a múltiplos de 5 s (reloj de piscina, mismo criterio que `normalizeNotation`
 * de `swim-generator.ts`). Fuente de verdad ÚNICA para generación
 * (`main-patterns.ts`) y verificación (juez F1b, futuro).
 */
export function restSecondsForRep(distanceM: number, zone: string): number {
  const mult = ZONE_REST_MULTIPLIER[zone] ?? 1.0;
  const raw = restAnchorSecondsForDistance(distanceM) * mult;
  return Math.max(5, Math.round(raw / 5) * 5);
}

/* ========================================================================== */
/* 2. Techo (y piso) de calentamiento                                          */
/* ========================================================================== */

/**
 * PISO absoluto de calentamiento (m) — YA vigente en
 * `docs/metodologias/umbral-natacion-z4.md` §5: "≥400-700 m progresivos
 * (Z1→Z2)". Formalizado aquí como constante numérica para que el juez F1b lo
 * compare sin re-parsear prosa. Sin cambios (no es objeto de este brief).
 */
export const WARMUP_VOLUME_FLOOR_M = 400;

/**
 * TECHO de calentamiento — proporción MÁXIMA del volumen TOTAL de sesión que
 * debe ocupar el calentamiento (mismo denominador que usa
 * `warmupGuidanceForLevel`: ~15% N1-3, ~15-20% N4-6, ~20-25% N7-10). NUEVO
 * respecto a F1a: la doctrina previa solo fijaba un piso, nunca un techo.
 *
 * `[evidencia, certeza baja-moderada, n pequeño]` Neiva et al. (2015, *J
 * Strength Cond Res*, n=11, crossover, nadadores nacionales): comparando
 * calentamientos de 600/1200/1800 m antes de un 100 libre, los DOS más
 * CORTOS rindieron mejor (~59.3 s) que el de 1800 m (60.18 s) — calentar de
 * MÁS también perjudica, no solo de menos.
 *
 * `estructura-sesion-validez.md` §1.1/§7.2 (criterio A1) traduce esto a un
 * techo operativo: "no debería superponerse al rango ya codificado de
 * 15-25% del volumen — si un calentamiento se va muy por encima de ese
 * rango, es señal de mala proporción, no de 'más seguridad'". 25% es el TOP
 * de ese rango (el límite que `warmupGuidanceForLevel` ya usaba como
 * orientación para N7-N10) — aquí se generaliza como techo DURO para TODOS
 * los niveles, no solo una redacción aproximada.
 */
export const WARMUP_VOLUME_SHARE_CEILING = 0.25;

/** ¿El calentamiento generado incumple el piso absoluto ya vigente (§5 doctrina Z4)? */
export function isWarmupVolumeInsufficient(warmupVolumeM: number): boolean {
  return warmupVolumeM < WARMUP_VOLUME_FLOOR_M;
}

/**
 * ¿El calentamiento generado supera el techo evidence-based (Neiva 2015)?
 * `totalVolumeM` es el volumen TOTAL de la sesión (calentamiento incluido).
 */
export function isWarmupShareExcessive(warmupVolumeM: number, totalVolumeM: number): boolean {
  if (totalVolumeM <= 0) return false;
  return warmupVolumeM / totalVolumeM > WARMUP_VOLUME_SHARE_CEILING;
}

/* ========================================================================== */
/* 3. Vuelta a la calma honesta                                                */
/* ========================================================================== */

/**
 * Framing HONESTO de la vuelta a la calma. Van Hooren & Peake (2018, *Sports
 * Med* 48(7):1575-1595, revisión narrativa — verificada a TEXTO COMPLETO, la
 * referencia de mayor calidad del brief sobre cool-down): el ÚNICO beneficio
 * con soporte CONSISTENTE es el aclarado de lactato `[evidencia, certeza
 * moderada]`; rendimiento del día siguiente y DOMS tienen evidencia BAJA, y
 * lesión evidencia MUY BAJA (cero ensayos aleatorizados, solo cohortes).
 * Usar SIEMPRE esta frase (o una equivalente) como rationale de la vuelta a
 * la calma — NUNCA venderla como si "previniera lesiones" o "evitara
 * agujetas"/DOMS ni como "recuperación" general.
 */
export const COOLDOWN_RATIONALE_HONEST =
  "para acelerar el aclarado de lactato (higiene post-esfuerzo estándar)";

/**
 * Frases de SOBREVENTA a evitar en el rationale/note de la vuelta a la
 * calma — cualquiera de estas afirma más de lo que la evidencia respalda
 * (Van Hooren & Peake 2018: DOMS evidencia baja; lesión evidencia MUY baja,
 * cero ECA; rendimiento al día siguiente "probablemente sin efectos
 * sustanciales"). Lista de detección para el juez F1b (no exhaustiva; ambas
 * conjugaciones -indicativo/infinitivo- de los verbos más comunes, porque es
 * un matching de SUBCADENA literal, no NLP — no distingue negación: un
 * rationale que diga "esto NO previene lesiones" también haría match. Es un
 * filtro grueso de primera pasada para el juez, no un veredicto).
 */
export const COOLDOWN_OVERSELL_PHRASES: readonly string[] = [
  "previene lesiones",
  "previene la lesión",
  "prevenir lesiones",
  "evita lesiones",
  "evitar lesiones",
  "evita agujetas",
  "evitar agujetas",
  "previene agujetas",
  "prevenir agujetas",
  "previene el doms",
  "evita el doms",
  "evitar el doms",
  "mejora la recuperación",
  "recuperación milagrosa",
  "mejora el rendimiento del día siguiente",
];

/** ¿El texto usa alguna frase de sobreventa de la vuelta a la calma? (case-insensitive). */
export function containsCooldownOversell(text: string): boolean {
  const lower = text.toLowerCase();
  return COOLDOWN_OVERSELL_PHRASES.some((phrase) => lower.includes(phrase));
}

/* ========================================================================== */
/* 4. Foco técnico del triatleta                                               */
/* ========================================================================== */

/**
 * Assíria-Costa et al. (2025, *J Funct Morphol Kinesiol* 11(1):10, n=18: 10
 * nadadores + 8 triatletas, transversal) `[evidencia, certeza moderada, n
 * pequeño]`: los triatletas nadan más lento (1.38 vs 1.75 m/s), con menor
 * fuerza/potencia propulsiva y más arrastre pasivo que nadadores
 * especializados — perfil técnico PEOR, no solo menos volumen. Los propios
 * autores concluyen que necesitan intervención técnica centrada en reducir
 * el arrastre y ganar potencia propulsiva.
 *
 * Implicación (`estructura-sesion-validez.md` §4.2): el triatleta necesita
 * MÁS trabajo técnico dedicado, NO sesiones "más simples" por decreto.
 * Simplificar por NIVEL de nado bajo sigue siendo razonable
 * (`warmupGuidanceForLevel` N1-N3 = corto y simple), pero simplificar u
 * omitir la técnica "porque es triatleta" no tiene respaldo — un triatleta
 * N9 de nado fuerte no necesita menos técnica que un nadador de club N9.
 */
export const TRIATHLETE_TECHNICAL_EMPHASIS =
  "El atleta de esta app es TRIATLETA, no nadador de club: tiene peor perfil técnico y menos transferencia entre estilos que un nadador especializado (Assíria-Costa et al. 2025) — el bloque de técnica/drill NUNCA se omite, en ningún nivel; ante la duda, sube énfasis técnico en vez de simplificar la sesión.";

/* ========================================================================== */
/* 5. Volumen total de sesión por nivel + rango esperado (±20%)                */
/* ========================================================================== */

/**
 * Volumen total típico de sesión de natación por nivel (m). Perfil TRIATLETA
 * (`docs/metodologias/umbral-natacion-z4.md` §4: capacidad de nado limitada,
 * 2-4 sesiones/sem — NO nadador de club/élite): N1≈1400 → N10≈3700.
 *
 * Vive aquí (no en `swim-generator.ts`, donde nació) para que
 * `sessionVolumeRangeForLevel` (justo abajo) pueda calcularse en el MISMO
 * módulo hoja sin crear un ciclo de imports: `expert-checks.ts` (el juez) ya
 * importaba este valor desde `swim-generator.ts`, así que `swim-generator.ts`
 * no puede importar de vuelta de `expert-checks.ts`. Este módulo no importa
 * de ninguno de los dos, así que ambos pueden importar de aquí sin problema.
 * `swim-generator.ts` re-exporta esta función bajo el mismo nombre para no
 * romper a sus importadores/tests existentes.
 */
export function defaultVolumeForLevel(levelN: number): number {
  const n = Math.max(1, Math.min(10, Math.round(levelN)));
  return 1400 + (n - 1) * 256; // N1 1400 … N10 3704
}

/**
 * Rango de volumen ESPERADO (m) para `levelN`: ±20% sobre
 * `defaultVolumeForLevel`, redondeado. FUENTE ÚNICA para GENERACIÓN
 * (`swim-generator.ts`: `enforceVolumeRange`, guarda determinista
 * post-ensamblado) y VERIFICACIÓN (`expert-checks.ts`: check
 * `volumen_fuera_de_rango` del juez).
 *
 * Antes vivía DUPLICADA bajo dos nombres distintos —
 * `sessionVolumeRangeForLevel` en el generador y `volumeRangeForLevel` en el
 * juez — porque `expert-checks.ts` ya importaba de `swim-generator.ts` y este
 * no podía importar de vuelta (ciclo). Ese mismo patrón ya mordió una vez con
 * `defaultVolumeForLevel` duplicado con números distintos en cada copia
 * (falsos positivos del juez en N8-N10). Moverla a este módulo hoja (sin
 * dependencias de ningún lado) elimina la razón de ser de la segunda copia:
 * ambos lados importan de aquí y NUNCA pueden divergir en los números
 * (0.8/1.2). `swim-generator.ts` y `expert-checks.ts` re-exportan esta
 * función bajo su nombre histórico (`sessionVolumeRangeForLevel` /
 * `volumeRangeForLevel` respectivamente) para no romper tests/importadores.
 */
export function sessionVolumeRangeForLevel(levelN: number): { min: number; max: number } {
  const typical = defaultVolumeForLevel(levelN);
  return { min: Math.round(typical * 0.8), max: Math.round(typical * 1.2) };
}
