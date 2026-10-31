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
 * 1b. Piso duro de descanso por zona — `ZONE_REST_FLOOR_S`,
 *    `zoneRestFloorSeconds`, `isRestBelowZoneFloor`. Guardarraíl: un
 *    descanso por debajo del piso de su zona hace la fila INEJECUTABLE (no
 *    se puede nadar EN esa zona) y no debe escribirse. Nace del caso real
 *    natación·Z3·desarrollo_activar (2026-08, ver
 *    `scripts/fix-swim-z3-rest-based-send-offs.ts` (archivo 2026-10-11-scripts-versionados)): un backfill ancló la
 *    salida al ritmo de umbral Z4 y dejó descanso 0 o negativo en los 10
 *    niveles de la familia.
 * 1c. El mismo piso, pero partiendo de una SALIDA — `zonePaceSecondsPer100`,
 *    `checkSendOffRestFloor`. Una salida (`c/2'30"`) es tiempo de CICLO, no
 *    descanso: hay que restarle el tiempo de nado ANTES de compararla con el
 *    piso. Sin esa conversión, `isRestBelowZoneFloor` recibía la salida
 *    entera (150 s contra un piso de 10 s) y aprobaba SIEMPRE — el
 *    guardarraíl de 1b no veía el fallo para el que se construyó. Y cuando no
 *    hay ritmo con el que estimar, el veredicto es `"unknown"`, nunca `"ok"`:
 *    un guardarraíl que aprueba por defecto es peor que ninguno.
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
 * 6. Alternativas apiladas — `ALTERNATIVE_VARIANT_PATTERNS`,
 *    `mentionsAlternativeVariant`, `stripAlternativeVariantMentions`.
 *    Detección del texto con el que el LLM ofrece DOS variantes de la misma
 *    serie ("elige UNA de las dos") dentro de UNA sola pieza.
 *
 * Dependencias: `computePaceZone` de `lib/zones.ts` (§1c). Es la ÚNICA, y no
 * crea ciclo — `lib/zones.ts` solo depende de `lib/format.ts`, que no importa
 * nada. El módulo sigue sin conocer ni el LLM ni la BD.
 */

import { computePaceZone } from "@/lib/zones";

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
 * TECHO absoluto del descanso entre repes de natación (s).
 *
 * `[evidencia, certeza ALTA — medido]` Calibrado sobre el histórico real del
 * entrenador (2 temporadas de TrainingPeaks, **370 pares
 * repetición→descanso** extraídos de las descripciones de nado). Reparto
 * medido de esos 370 descansos:
 *
 *     p50 = 10 s · p90 = 30 s · p95 = 45 s · **p99 = 60 s** · máx = 120 s
 *
 * Es decir: en dos años el entrenador escribe un descanso mayor de 60 s en
 * **1 de cada 100** repeticiones de piscina (el único caso por encima es un
 * `3x200/120"` en Z6). El descanso de natación vive pegado al reloj de pared
 * — la pared misma ES la recuperación — y no se comporta como el de bici o
 * carrera, donde el mismo entrenador sí llega a `R'=3'` y `R'=5'`.
 *
 * Sin este techo, `restSecondsForRep` es un PRODUCTO sin acotar
 * (ancla × multiplicador) y puede emitir descansos que el entrenador no
 * escribe jamás: 325 s para un `800 Z8`, 275 s para un `600 Z8`, 225 s para
 * un `800 Z7`. Ese régimen no aparece ni una vez en el corpus.
 *
 * Ver `docs/specs/importacion-historico-coach/metodologia-destilada.md` §P6.
 */
export const REST_CEILING_S = 60;

/**
 * Multiplicador de descanso por BANDA de zona relativo al ancla Z4.
 *
 * ORIGEN DE CADA NÚMERO — dos fuentes que se contrastan entre sí:
 *
 * (a) `[evidencia, certeza MODERADA]` literatura de intervalos: Buchheit &
 *     Laursen (2013, *Sports Med* I 43(5):313-338 y II 43(10):927-954) para
 *     la banda VO2max (densidad ~1:1 a 1:2), Bogdanis et al. (1995, *J
 *     Physiol* 482:467-480; 1996, *J Appl Physiol* 80:876-884) para la banda
 *     de velocidad (resíntesis de PCr incompleta incluso a 6 min).
 *
 *     **Esa banda NO es «aláctica».** La etiqueta se retiró de la casa el
 *     2026-08-29 y no por matiz: está medida como falsa a cualquier duración.
 *     Tras UN solo sprint de 6 s la PCr ha caído un 57 % y el lactato muscular
 *     ya está en 28,6 mmol/kg de peso seco — el reparto es mitad y mitad
 *     (Gaitanos et al. 1993, *J Appl Physiol* 75(2):712-719, n=8, biopsia); la
 *     glucólisis arranca «within 5 s» (Hultman & Sjöholm 1983, *J Physiol*
 *     345:525-532). Chamari & Padulo (2015), *Sports Med Open* 1:9, piden decir
 *     «phosphagens pathway». Lo que Bogdanis mide es la CINÉTICA DE LA PCr, que
 *     sigue valiendo entera: es el argumento del descanso largo por calidad de
 *     repetición, no una categoría energética. Ver
 *     `docs/metodologias/estructura-sesion-validez.md` §3.3.
 * (b) `[evidencia, certeza ALTA — medido]` la práctica REAL del entrenador:
 *     multiplicador implícito = descanso escrito ÷ ancla Z4 de esa distancia,
 *     medido sobre los 370 pares de natación del histórico.
 *
 *     | zona | (b) coach medido | n   | (a) valor previo | valor actual |
 *     |------|------------------|-----|------------------|--------------|
 *     | Z1   | 1.00             | 173 | 1.3              | **1.0**      |
 *     | Z2   | 0.80             |  19 | 1.2              | **1.0**      |
 *     | Z3   | 0.67             |  14 | 1.1              | **1.0**      |
 *     | Z4   | 1.00             |  24 | 1.0 (ancla)      | 1.0          |
 *     | Z5   | 1.70             |   8 | 2.2              | 2.2          |
 *     | Z6   | 2.00             |  12 | 2.8              | 2.8          |
 *     | Z7   | —                |   0 | 4.5              | **3.0**      |
 *     | Z8   | 1.25             |   7 | 6.5              | **3.5**      |
 *
 * QUÉ SE MUEVE Y POR QUÉ (el criterio es el tamaño del desacuerdo, no el
 * gusto):
 *
 * - **Z1-Z3 → 1.0**: la tabla anterior estaba INVERTIDA respecto al
 *   entrenador. Decía que nadar suave necesita MÁS descanso que nadar a
 *   umbral (1.3 / 1.2 / 1.1 > 1.0); el entrenador da igual o menos
 *   (1.00 / 0.80 / 0.67) sobre n=206 repeticiones. Un set aeróbico de
 *   técnica busca continuidad, no recuperación. Se iguala a 1.0 y no por
 *   debajo: el orden Z3<Z2<Z1 que sugiere (b) descansa sobre n=14/19 y no
 *   da para tanto.
 * - **Z7 4.5→3.0 y Z8 6.5→3.5**: aquí el desacuerdo es de ORDEN DE MAGNITUD
 *   (5.2× en Z8), no de ruido. El motivo es identificable: 4.5/6.5 son la
 *   traducción de una ratio de sprint de CICLISMO/CARRERA a un multiplicador
 *   de piscina. Y el propio entrenador confirma esa ratio... en bici: sus
 *   sesiones `5N.x-Z8` prescriben `20" al 100% R'=3'` (1:9) y `30" al 100%
 *   R'=3'` (1:6), y sus `20"Z7 r=1'40` son 1:5 clavado (9 de 9). Pero en la
 *   PISCINA el mismo entrenador escribe `4x25/10" Z8`, `8x50/10" Z8`,
 *   `6x25/30"` y salidas `4x25 TOPE c/40"` — entre 10 y 30 s. El número era
 *   correcto para la bici e importado a un módulo que solo se usa en nado.
 *   3.0/3.5 recogen el EXTREMO ALTO de lo que el entrenador sí escribe en
 *   piscina (25 m Z8 → 30 s) manteniendo el orden Z6<Z7<Z8.
 * - **Z5 2.2 y Z6 2.8 se quedan**: el entrenador mide 1.70 y 2.00, o sea que
 *   somos 1.3-1.4× más generosos. Eso ES ruido para n=8 y n=12, y la
 *   dirección la respalda (a). Los datos NO dan para moverlos.
 *
 * Ver `docs/specs/importacion-historico-coach/metodologia-destilada.md` §P6.
 */
export const ZONE_REST_MULTIPLIER: Record<string, number> = {
  Z1: 1.0,
  Z2: 1.0,
  Z3: 1.0,
  Z4: 1.0,
  Z5: 2.2,
  Z6: 2.8,
  Z7: 3.0,
  Z8: 3.5,
};

/**
 * Descanso (s) "de coach" para una repe de `distanceM` en `zone`.
 *
 * El descanso se DERIVA del intervalo (la distancia de la repe, vía
 * `restAnchorSecondsForDistance`) y de la zona (`ZONE_REST_MULTIPLIER`), y se
 * acota entre el piso del reloj de piscina (5 s) y `REST_CEILING_S` — el
 * techo medido en el histórico del entrenador. Nunca es un valor libre.
 *
 * Redondeado a múltiplos de 5 s (reloj de piscina, mismo criterio que
 * `normalizeNotation` de `swim-generator.ts`). Fuente de verdad ÚNICA para
 * generación (`main-patterns.ts`) y verificación (`expert-checks.ts`).
 */
export function restSecondsForRep(distanceM: number, zone: string): number {
  const mult = ZONE_REST_MULTIPLIER[zone] ?? 1.0;
  const raw = restAnchorSecondsForDistance(distanceM) * mult;
  const capped = Math.min(raw, REST_CEILING_S);
  return Math.max(5, Math.round(capped / 5) * 5);
}

/* ========================================================================== */
/* 1b. Piso duro de descanso por zona — guardarraíl "no escribas lo           */
/* inejecutable"                                                              */
/* ========================================================================== */

/**
 * Piso duro de descanso (s) por zona: por debajo de este valor el nadador no
 * puede nadar la repe EN esa zona (Maglischo, zona En-2: "nunca tan corto que
 * impida nadar en la zona" — `docs` no lo cita literal todavía, ver memoria
 * del proyecto `research/descanso-por-zonas-y-salida-en-nado`, principio §3).
 * Distinto de `REST_CEILING_S` (techo GLOBAL, una sola cifra para las 8
 * zonas): esto es un PISO, y solo está poblado para las zonas con piso
 * REALMENTE investigado.
 *
 * `[evidencia, certeza baja-moderada]` Z3 = 10 s — Maglischo En-1 (equivale a
 * Z3 de este motor): rango citado 10-30 s, rango operativo recomendado en el
 * brief 10-20 s, PISO 10 s (memoria `research/descanso-por-zonas-y-salida-en-
 * nado`, tabla "APLICABLE AL MODELO"). Caso real que motivó esto: la familia
 * natación·Z3·desarrollo_activar (bloques 512/524-532) tenía descanso 0 o
 * NEGATIVO en los 10 niveles porque la salida se ancló al ritmo de umbral Z4
 * en vez de al de Z3 — ver `scripts/fix-swim-z3-rest-based-send-offs.ts` (archivo 2026-10-11-scripts-versionados).
 *
 * El resto de zonas NO tiene piso investigado todavía: caen al piso genérico
 * del reloj de piscina vía `zoneRestFloorSeconds` (5 s — el mismo mínimo que
 * ya impone `restSecondsForRep`). AMPLIAR esta tabla con literatura real
 * cuando exista, nunca con un número inventado (mismo criterio que el resto
 * del módulo: no recalibrar sin evidencia).
 */
export const ZONE_REST_FLOOR_S: Partial<Record<string, number>> = {
  Z3: 10,
};

/** Piso de descanso (s) para `zone`: el investigado en `ZONE_REST_FLOOR_S`, o si no el piso genérico del reloj de piscina (5 s). */
export function zoneRestFloorSeconds(zone: string): number {
  return ZONE_REST_FLOOR_S[zone] ?? 5;
}

/**
 * GUARDARRAÍL DURO: ¿`restS` — un DESCANSO, en segundos — cae por debajo del
 * piso de `zone`? `true` ⇒ la fila es INVÁLIDA: abortar y avisar, NUNCA
 * escribir un entreno inejecutable (ni "arreglarlo" en silencio subiendo el
 * descanso por debajo cuerda).
 *
 * ⚠️ `restS` TIENE QUE SER UN DESCANSO. Una **salida** (`c/2'30"`, send-off)
 * NO lo es: es el tiempo de CICLO — nadar + descansar. Pasarle una salida a
 * esta función la hace decir "ok" SIEMPRE (150 s contra un piso de 10 s), y
 * eso es exactamente lo que pasó: la familia natación·Z3·desarrollo_activar
 * se escribía con salidas y este guardarraíl, mirándolas, aprobaba las diez.
 * Para una SALIDA hay que usar `checkSendOffRestFloor` (justo debajo), que
 * primero la convierte en descanso con el ritmo de la zona.
 *
 * Un valor válido aquí es una recuperación EXPLÍCITA: el `10` de `6x100Z3
 * r=10"`, o el descanso objetivo que un script deriva antes de componer la
 * salida (`fix-swim-z3-rest-based-send-offs.ts` (archivo 2026-10-11-scripts-versionados)).
 */
export function isRestBelowZoneFloor(restS: number, zone: string): boolean {
  return restS < zoneRestFloorSeconds(zone);
}

/**
 * Ritmo (s/100 m) de una zona para un nivel, derivado del umbral y de la banda
 * de la zona. Envoltorio FINO de `computePaceZone` (`lib/zones.ts`) — la misma
 * función que usa `getAthleteZones` para las 8 zonas de un atleta real y la
 * que ya usó `scripts/fix-swim-z3-rest-based-send-offs.ts` (archivo 2026-10-11-scripts-versionados) para reconstruir
 * esta misma familia: no se reimplementa el cálculo en ningún sitio.
 *
 * `thresholdPaceSeconds` es el umbral de nado en s/100 m
 * (`level_thresholds.z4_pace_seconds` para un nivel del catálogo, o el umbral
 * propio del atleta). `pctLow`/`pctHigh` son la banda de la zona en
 * `zone_definitions` (fracción de VELOCIDAD, no de tiempo).
 *
 * Una zona es una BANDA, no un punto. `bandPoint` elige qué punto de la banda
 * representa "el" ritmo de la zona: `"mid"` (por defecto, el punto medio —
 * misma decisión que tomó el arreglo de la familia Z3), `"fast"` (pct_high, el
 * borde exigente: el descanso sale MAYOR, guardarraíl más permisivo) o
 * `"slow"` (pct_low, el borde suave: descanso MENOR, guardarraíl más estricto).
 *
 * Devuelve `null` si falta cualquiera de las tres entradas o no son
 * utilizables — y quien lo llama debe tratar ese `null` como "no lo sé", nunca
 * como "está bien".
 */
export function zonePaceSecondsPer100(input: {
  thresholdPaceSeconds: number | null | undefined;
  pctLow: number | null | undefined;
  pctHigh: number | null | undefined;
  bandPoint?: "mid" | "fast" | "slow";
}): number | null {
  const { thresholdPaceSeconds: th, pctLow, pctHigh } = input;
  if (typeof th !== "number" || !Number.isFinite(th) || th <= 0) return null;
  if (typeof pctLow !== "number" || !Number.isFinite(pctLow) || pctLow <= 0) return null;
  if (typeof pctHigh !== "number" || !Number.isFinite(pctHigh) || pctHigh <= 0) return null;
  const { slowest, fastest } = computePaceZone(th, pctLow, pctHigh);
  const point = input.bandPoint ?? "mid";
  const pace = point === "fast" ? fastest : point === "slow" ? slowest : (slowest + fastest) / 2;
  return Number.isFinite(pace) && pace > 0 ? pace : null;
}

/**
 * Veredicto del guardarraíl de la salida. TRES estados a propósito: un
 * guardarraíl que no puede saberlo tiene que DECIRLO, no aprobar. "Aprueba por
 * defecto" es peor que no tener guardarraíl — parece que alguien mira.
 */
export type SendOffRestVerdict = "ok" | "below_floor" | "unknown";

export interface SendOffRestCheck {
  verdict: SendOffRestVerdict;
  /** Descanso REAL estimado (s) = salida − tiempo de nado. `null` si `unknown`. */
  restS: number | null;
  /** Tiempo estimado de la repetición (s) al ritmo de la zona. `null` si `unknown`. */
  repSecondsEstimate: number | null;
  /** El piso de la zona contra el que se comparó. */
  floorS: number;
  /** Por qué este veredicto, en una frase, para poder enseñárselo al coach. */
  reason: string;
}

/**
 * GUARDARRAÍL DE LA SALIDA — el que faltaba.
 *
 * Una **salida** (send-off, `c/2'30"`) es el tiempo de CICLO: el nadador sale
 * cada 2'30" tanto si la repe le cuesta 2'00" como 2'28". El descanso REAL es
 * lo que sobra:
 *
 *     descanso = salida − tiempo_estimado_de_la_repe
 *     tiempo_estimado_de_la_repe = (distancia / 100) × ritmo_de_la_zona
 *
 * y ESO es lo que se compara contra `zoneRestFloorSeconds`. Sin la conversión,
 * comparar la salida entera contra el piso da "ok" siempre (150 s > 10 s) y el
 * guardarraíl no ve el fallo para el que se construyó: la familia
 * natación·Z3·desarrollo_activar, cuyas salidas VIEJAS eran exactamente el
 * ritmo de UMBRAL (Z4) del nivel y dejaban descanso 0 a Z4 y NEGATIVO a Z3.
 *
 * `zonePaceSecondsPer100` sale de `zonePaceSecondsPer100(...)` (o del ritmo
 * real del atleta si se tiene). Si NO se tiene, el veredicto es `"unknown"`:
 * no hay con qué estimar el tiempo de la repe, así que no se puede afirmar ni
 * que está bien ni que está mal. Igual con una salida o una distancia que no
 * vienen: `"unknown"`, nunca `"ok"`.
 */
export function checkSendOffRestFloor(input: {
  sendOffS: number | null | undefined;
  repDistanceM: number | null | undefined;
  zone: string;
  zonePaceSecondsPer100: number | null | undefined;
}): SendOffRestCheck {
  const floorS = zoneRestFloorSeconds(input.zone);
  const base = { restS: null, repSecondsEstimate: null, floorS } as const;

  const { sendOffS, repDistanceM, zonePaceSecondsPer100: pace } = input;
  if (typeof sendOffS !== "number" || !Number.isFinite(sendOffS) || sendOffS <= 0) {
    return { ...base, verdict: "unknown", reason: "sin salida: no hay tiempo de ciclo que repartir" };
  }
  if (typeof repDistanceM !== "number" || !Number.isFinite(repDistanceM) || repDistanceM <= 0) {
    return {
      ...base,
      verdict: "unknown",
      reason: "sin distancia de repetición: no se puede estimar cuánto se tarda en nadarla",
    };
  }
  if (typeof pace !== "number" || !Number.isFinite(pace) || pace <= 0) {
    return {
      ...base,
      verdict: "unknown",
      reason: `sin ritmo de ${input.zone} para este nivel: no se puede saber qué descanso deja la salida`,
    };
  }

  const repSecondsEstimate = (repDistanceM / 100) * pace;
  const restS = sendOffS - repSecondsEstimate;
  const below = isRestBelowZoneFloor(restS, input.zone);
  return {
    verdict: below ? "below_floor" : "ok",
    restS,
    repSecondsEstimate,
    floorS,
    reason: below
      ? `la salida de ${Math.round(sendOffS)}s deja ${Math.round(restS)}s de descanso real sobre ${Math.round(repSecondsEstimate)}s de nado: por debajo del piso de ${input.zone} (${floorS}s), no se puede nadar en esa zona`
      : `la salida de ${Math.round(sendOffS)}s deja ${Math.round(restS)}s de descanso real sobre ${Math.round(repSecondsEstimate)}s de nado (piso de ${input.zone}: ${floorS}s)`,
  };
}

/* ========================================================================== */
/* 2. Techo (y piso) de calentamiento                                          */
/* ========================================================================== */

/**
 * PISO y TECHO de calentamiento.
 *
 * REEXPORTADOS desde `lib/library/warmup-doctrine.ts`, que es desde 2026-08-14
 * la fuente ÚNICA de los parámetros de doctrina del calentamiento. Vivían aquí
 * como constantes propias y contradecían al escalado servido
 * (`minAbsolute: 300` en el resolutor frente a este piso de 400): el resolutor
 * servía calentamientos que este mismo módulo marcaba como insuficientes.
 * Ahora hay un solo número por regla, y el entrenador lo calibra en un sitio.
 *
 * La evidencia detrás de cada uno (doctrina Z4 §5 para el piso; Neiva et al.
 * 2015 para el techo) está documentada en el módulo de doctrina.
 */
export {
  WARMUP_VOLUME_FLOOR_M,
  WARMUP_VOLUME_SHARE_CEILING,
} from "@/lib/library/warmup-doctrine";

// Importados además de reexportados: los dos predicados de abajo los usan, y
// un `export … from` no trae los símbolos al ámbito de este módulo.
import {
  WARMUP_VOLUME_FLOOR_M as PISO_M,
  WARMUP_VOLUME_SHARE_CEILING as TECHO_FRACCION,
} from "@/lib/library/warmup-doctrine";

/** ¿El calentamiento generado incumple el piso absoluto ya vigente (§5 doctrina Z4)? */
export function isWarmupVolumeInsufficient(warmupVolumeM: number): boolean {
  return warmupVolumeM < PISO_M;
}

/**
 * ¿El calentamiento generado supera el techo evidence-based (Neiva 2015)?
 * `totalVolumeM` es el volumen TOTAL de la sesión (calentamiento incluido).
 */
export function isWarmupShareExcessive(warmupVolumeM: number, totalVolumeM: number): boolean {
  if (totalVolumeM <= 0) return false;
  return warmupVolumeM / totalVolumeM > TECHO_FRACCION;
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
 * `defaultVolumeForLevel`, redondeado. FUENTE ÚNICA para la VERIFICACIÓN
 * (`expert-checks.ts`: check `volumen_fuera_de_rango` del juez). La
 * generación ya no reescala al rango (30-oct-2026): ajusta el marco a los
 * metros pedidos con `ajustarAlObjetivo` (`swim-generator.ts`).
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

/* ========================================================================== */
/* 6. Alternativas apiladas ("elige UNA de las dos") — detección de texto      */
/* ========================================================================== */

/**
 * Marcadores de que un segmento NO es trabajo a ejecutar sino UNA DE VARIAS
 * OPCIONES entre las que el atleta debe elegir. Nacen de un bug REAL en
 * producción (bloque `workout_blocks` #514, natación Z4 · desarrollo_progresion
 * · N5): el LLM emitió DOS series principales apiladas como pasos
 * SECUENCIALES — `12x100Z4` con snorkel y `16x50Z4` sin material — y dejó la
 * disyuntiva SOLO en las notas ("elige UNA de las dos variantes"). Para el
 * motor (`summarizeWorkload`, ECO/TSS, asignación al atleta) la nota es
 * invisible: la pieza valía 2000 m de Z4, DOSIS DOBLE silenciosa.
 *
 * Igual que `COOLDOWN_OVERSELL_PHRASES` (§3), esto es un filtro GRUESO de
 * primera pasada sobre el texto, no NLP: solo dispara sobre fórmulas de
 * ELECCIÓN ("elige una", "una de las dos", "en su lugar", "si no tienes") o
 * sobre "variante/alternativa" cualificada POR MATERIAL ("variante con
 * snorkel", "alternativa sin material") — nunca sobre el uso legítimo y
 * frecuentísimo de "variante" para nombrar un drill ("variante de puntos
 * muertos", "variante del catch-up"), que se queda fuera a propósito.
 *
 * Además, quien lo consume (`enforceSingleSeriesPerBlock` en
 * `swim-generator.ts`) solo actúa cuando hay DOS O MÁS segmentos marcados: un
 * único "Variante con aletas" en una pieza de un solo segmento describe ESA
 * pieza y no se toca.
 */
export const ALTERNATIVE_VARIANT_PATTERNS: readonly RegExp[] = [
  /\belige\s+(una|uno|entre|solo|s[oó]lo)\b/i,
  /\belegir\s+(una|uno|entre)\b/i,
  /\bescoge[rs]?\s+(una|uno|entre)\b/i,
  /\bhaz\s+(solo|s[oó]lo)\s+(una|uno)\b/i,
  /\bno\s+(las|los)\s+hagas\s+(seguidas|seguidos|ambas|ambos|las\s+dos)\b/i,
  /\buna\s+de\s+(las\s+dos|estas\s+dos|las\s+variantes|estas\s+variantes|las\s+opciones)\b/i,
  /\b(variante|alternativa)\s+(con|sin)\b/i,
  /\b(variante|alternativa|opci[oó]n)\s+[12ab]\b/i,
  /\bopci[oó]n\s+(a|b|1|2)\b/i,
  /\ben\s+su\s+lugar\b/i,
  /\bsi\s+no\s+(tienes|dispones|hay)\b/i,
];

/** ¿El texto ofrece este trabajo como UNA OPCIÓN entre varias? (case-insensitive). */
export function mentionsAlternativeVariant(text: string | null | undefined): boolean {
  if (!text) return false;
  return ALTERNATIVE_VARIANT_PATTERNS.some((re) => re.test(text));
}

/**
 * Quita del texto las FRASES que ofrecen alternativas, dejando el resto
 * intacto. Se usa sobre la nota del segmento SUPERVIVIENTE tras descartar las
 * alternativas apiladas: si no se limpiara, la pieza guardada seguiría
 * diciéndole al coach "elige UNA de las dos variantes" cuando ya solo queda
 * una. Devuelve "" si toda la nota era la disyuntiva.
 */
export function stripAlternativeVariantMentions(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .split(/(?<=[.;:!?·])\s+/)
    .filter((sentence) => !mentionsAlternativeVariant(sentence))
    .join(" ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
