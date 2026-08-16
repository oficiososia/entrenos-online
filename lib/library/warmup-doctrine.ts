/**
 * DOCTRINA DE CALENTAMIENTOS — fuente ÚNICA de verdad de los parámetros.
 *
 * Antes de este fichero, los números de doctrina del calentamiento vivían
 * repartidos en tres sitios que no se hablaban entre sí (ratio de escalado en
 * `warmup-cooldown-resolver.ts`, piso y techo de volumen en
 * `lib/ai/swim-generator.ts`, umbral de activación implícito en el texto de
 * `activationForMainZone`). Dos versiones de la misma regla con números
 * distintos divergen en silencio: ese es el fallo que este módulo cierra.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * TODO LO DE AQUÍ ES CALIBRABLE POR EL ENTRENADOR, NO POR EL AGENTE.
 * (CLAUDE.md, "parámetros de doctrina configurables"). Cada constante lleva su
 * PROCEDENCIA: de dónde sale el número y sobre qué datos se midió. Si la
 * procedencia dice "sintético" o "pendiente", el número es provisional.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Los DOS EJES y la ETIQUETA, medidos el 2026-08-12 sobre 82 calentamientos
 * reales de natación suyos (PCA sobre 7 candidatos, n=77):
 *
 *   EJE 1 · TAMAÑO      170–3.950 m, mediana 1.600 m
 *   EJE 2 · ACTIVACIÓN  0, 1 o 2 series. NUNCA 3
 *   ETIQUETA · foco técnico — libre, cae en cualquier casilla (NO ordena)
 *
 * Y la regla que da forma a todo lo demás, literal suya:
 *   *"un calentamiento grande se hace añadiendo series"*
 * El nº de series NO es un tercer eje: es el MECANISMO del tamaño (r=0,532 con
 * el tamaño, misma carga en PC1). Por eso el escalado por nivel de
 * `warmup-cooldown-resolver.ts` AÑADE Y QUITA SERIES ENTERAS en vez de encoger
 * la notación de cada una: encogerla sería inventarse una prescripción que él
 * no ha escrito.
 */

import { zoneNumber } from "@/lib/workouts/warmup-ramp";

/* ========================================================================== */
/* Eje ACTIVACIÓN — la manda la ZONA del principal                            */
/* ========================================================================== */

/**
 * Zona MÍNIMA del principal que pide activación.
 *
 * PROCEDENCIA: doctrina dictada por él el 2026-08-10, literal: **"Z1 no lleva
 * calentamiento — no hay salto que preparar; de Z2 en adelante sí"**. La
 * ausencia de activación en Z1 es doctrina, no hueco de datos.
 *
 * Se compara contra el número de zona del principal (`Z3` → 3). Un principal
 * sin zona declarada NO se trata como Z1: se deja la pieza tal y como el
 * entrenador la escribió (no se puede razonar sin saber qué viene detrás).
 */
export const ZONA_MINIMA_CON_ACTIVACION = 2;

/**
 * Techo de series de ACTIVACIÓN por pieza.
 *
 * PROCEDENCIA: medido sobre sus 82 calentamientos reales — el eje de activación
 * toma los valores 0, 1 y 2, y **nunca 3**. No es una preferencia estética: es
 * el rango observado en dos temporadas.
 */
export const MAX_SERIES_ACTIVACION = 2;

/**
 * Con qué frecuencia sus calentamientos llevan activación, según la zona del
 * principal (medido sobre su histórico real, 2026-08-12).
 *
 * INFORMATIVO, no un umbral ejecutable: quien decide es
 * `ZONA_MINIMA_CON_ACTIVACION`. Se conserva aquí porque documenta la tensión
 * abierta de Z3 (13% — se parece más a las zonas SIN activación que a Z4, que
 * la lleva en el 75%). Si él quiere que Z3 deje de llevar activación, el cambio
 * es subir `ZONA_MINIMA_CON_ACTIVACION` a 4: es SU decisión, no una corrección
 * automática.
 */
export const FRECUENCIA_ACTIVACION_POR_ZONA: Readonly<Record<number, number>> = {
  3: 0.13,
  4: 0.75,
  5: 0.55,
  6: 0.6,
  8: 0.67,
};

/* ========================================================================== */
/* Eje TAMAÑO — ratio calentamiento : principal                               */
/* ========================================================================== */

/**
 * PISO absoluto de calentamiento de natación (m).
 *
 * PROCEDENCIA: `docs/metodologias/umbral-natacion-z4.md` §5, *"≥400-700 m
 * progresivos (Z1→Z2)"*. Es doctrina suya escrita, no una interpolación.
 *
 * Vivía en `lib/ai/swim/session-validity.ts` y CONTRADECÍA al escalado servido,
 * que usaba 300: el resolutor podía servir 300 m que el juez del generador
 * marcaba acto seguido como `calentamiento_insuficiente`. Dos versiones de la
 * misma regla con números distintos. Se unifica en 400 —el valor que está en
 * SU documento de metodología— y `session-validity.ts` lo reexporta desde aquí.
 */
export const WARMUP_VOLUME_FLOOR_M = 400;

/**
 * TECHO de calentamiento como fracción del volumen TOTAL de la sesión.
 *
 * PROCEDENCIA: Neiva et al. 2015 (de tres calentamientos de 600/1200/1800 m
 * antes de un 100 libre, los dos más cortos rindieron mejor), traducido a
 * criterio operativo en `docs/metodologias/estructura-sesion-validez.md` §1.1.
 *
 * ⚠️ TENSIÓN ABIERTA, NO RESUELTA AQUÍ: este techo se mide sobre el TOTAL de la
 * sesión, mientras `SWIM_WARMUP_SCALING.targetRatio` se mide sobre el
 * PRINCIPAL. Normalizando, 40% del principal ≈ 28,6% del total: el escalado
 * servido apunta POR ENCIMA de este techo. Los dos números no pueden ser
 * ambos correctos. Cuál cede es decisión del entrenador: bajar el ratio, subir
 * el techo, o declarar que el techo solo aplica a lo que genera la IA y no a lo
 * que él escribe a mano (que es lo que hoy ocurre de facto, porque el techo
 * solo lo comprueba el juez del generador).
 */
export const WARMUP_VOLUME_SHARE_CEILING = 0.25;

/**
 * Qué mecánica de escalado de nivel intentar primero EN LOS CALENTAMIENTOS.
 *
 * ⚠️ PARÁMETRO DE DOCTRINA — suyo, no del agente.
 *
 * Las dos mecánicas y la evidencia que hay detrás están en
 * `lib/workouts/escalado-nivel.ts` (son las mismas para un bloque fuerte, por
 * eso viven allí). Aquí solo se fija cuál se prefiere para el calentamiento:
 *
 *   `"auto"`          intenta bajar la dosis y, si no puede, quita series
 *   `"bajar_dosis"`   fuerza la (b) — su ejemplo aprobado: 8x100 → 8x75
 *   `"quitar_series"` fuerza la (a) — lo que más se ve en sus bloques fuertes
 *
 * `"auto"` porque en CALENTAMIENTOS no hay escalera que medir (sus piezas se
 * sembraron con `level_id` NULL) y lo único que hay es su palabra sobre este
 * caso, que bendice la (b). Cambiar esta línea cambia el comportamiento entero.
 */
export const PREFERENCIA_MECANICA_CALENTAMIENTO = "auto" as const;

/** Unidad de medida del calentamiento: metros (natación) o segundos (bici/carrera). */
export type WarmupMeasureUnit = "meters" | "seconds";

/** Config de escalado por tamaño: ratio objetivo, banda de proporción y suelo/techo absolutos. */
export interface WarmupScalingConfig {
  /** Ratio calentamiento:principal objetivo (0..1). */
  targetRatio: number;
  /** Proporción mínima aceptada (red de seguridad si `targetRatio` se recalibra fuera de rango). */
  minRatio: number;
  /** Proporción máxima aceptada. */
  maxRatio: number;
  /** Suelo absoluto (metros o segundos) — el calentamiento nunca desaparece. */
  minAbsolute: number;
  /** Techo absoluto — el calentamiento nunca se dispara. */
  maxAbsolute: number;
}

/**
 * ⚠️ DECISIÓN PENDIENTE DEL ENTRENADOR — el número de abajo está EN DISPUTA.
 *
 * `targetRatio: 0.4` se calibró contra los DOS únicos pares (pieza, familia)
 * que existían en BD en agosto de 2026, y **esas piezas eran sintéticas y ya se
 * han borrado**. El número sobrevivió a los datos que lo justificaban.
 *
 * Lo que dicen sus datos REALES (82 calentamientos de natación medidos el
 * 2026-08-12): su calentamiento mediano son **1.600 m**, y el ratio
 * calentamiento:principal que se desprende de su histórico ronda el **86%** —
 * más del doble de lo que hay puesto aquí. Y hay un dato que empuja en la misma
 * dirección: la correlación tamaño↔zona es **NEGATIVA** (r=−0,314, p=0,008):
 * cuanto MÁS grande es el calentamiento, MÁS suave es lo que viene detrás.
 *
 * NO se ha cambiado a 0,86 en este arreglo, y es deliberado: recalibrar
 * doctrina no es trabajo del agente. Lo que sí se ha hecho es (a) dejarlo en un
 * solo sitio, (b) documentar la disputa, y (c) hacer que el motor degrade con
 * dignidad — el ratio ya solo decide CUÁNTAS de SUS series se sirven, nunca
 * reescribe lo que él escribió, así que un ratio mal calibrado produce una
 * pieza más corta o más larga, jamás una prescripción inventada.
 *
 * Para recalibrar: cambiar `targetRatio` aquí. Nada más. Es el único sitio.
 */
export const SWIM_WARMUP_SCALING: WarmupScalingConfig = {
  targetRatio: 0.4,
  minRatio: 0.25,
  maxRatio: 0.65,
  /** El piso de SU metodología (`umbral-natacion-z4.md` §5). Un solo número, un solo sitio. */
  minAbsolute: WARMUP_VOLUME_FLOOR_M,
  /** Su calentamiento más grande medido son 3.950 m; el mayor del catálogo, 3.900. */
  maxAbsolute: 4000,
};

/**
 * Bici/carrera — 20% de la duración del principal.
 *
 * PROCEDENCIA: la ÚNICA pieza cableada hoy (rampa 15' = 900 s) cubre los 340
 * bloques de ambas disciplinas, con principales de 43 a 194 minutos: su ratio
 * implícito va del 34,9% (el más corto) al 7,7% (la tirada larga). 20% cae
 * entre ambos extremos.
 *
 * ⚠️ MISMO AVISO: esto NO es una medición de su histórico de bici/carrera —
 * es una interpolación sobre una sola pieza compartida. Cuando haya
 * calentamientos reales suyos de bici/carrera en BD, hay que volver a medirlo.
 * Suyo de calibrar.
 */
export const BIKE_RUN_WARMUP_SCALING: WarmupScalingConfig = {
  targetRatio: 0.2,
  minRatio: 0.1,
  maxRatio: 0.4,
  /** 8' — mínimo funcional (la sola activación ya ronda varios minutos). */
  minAbsolute: 480,
  /** 25' — generoso sin comerse un tercio de una tirada corta. */
  maxAbsolute: 1500,
};

/**
 * La salvedad que hay que decir SIEMPRE que se avise por tamaño, con los
 * números de ESA disciplina.
 *
 * Vive aquí, pegada a las constantes que describe, porque el texto contiene los
 * mismos números que ellas: escrito en otro módulo, se queda desfasado en
 * cuanto él recalibre el ratio y el aviso pasa a mentir. Cazado en la primera
 * tanda en vivo (2026-08-16): el aviso de bici y carrera salía diciendo «0,40
 * frente al ~0,86 de sus datos», que son los números de NATACIÓN — en
 * bici/carrera el ratio es 0,20 y el 0,86 no se ha medido jamás.
 */
export function notaDeRatioEnDisputa(
  disciplineCode: "natacion" | "ciclismo" | "carrera",
): string {
  if (disciplineCode === "natacion") {
    return `Ojo: el ratio que define esta banda está EN DISPUTA — hay puesto ${SWIM_WARMUP_SCALING.targetRatio} y de sus 82 calentamientos reales se desprende ~0,86. El aviso puede ser del ratio y no de la pieza.`;
  }
  return `Ojo: el ratio que define esta banda (${BIKE_RUN_WARMUP_SCALING.targetRatio}) NO está medido sobre su histórico de bici/carrera — se interpoló sobre la ÚNICA pieza que comparten los 340 bloques. Además el tope absoluto son ${BIKE_RUN_WARMUP_SCALING.maxAbsolute} s (${Math.round(BIKE_RUN_WARMUP_SCALING.maxAbsolute / 60)}'), y su secuencia dominante medida (\`50' Z1 + 4x1' Z5\`) son ~58'. El aviso puede ser del ratio y no de la pieza.`;
}

/** Config de escalado + unidad de medida para una disciplina. */
export function scalingConfigForDiscipline(
  disciplineCode: "natacion" | "ciclismo" | "carrera",
): { config: WarmupScalingConfig; measure: WarmupMeasureUnit } {
  if (disciplineCode === "natacion") {
    return { config: SWIM_WARMUP_SCALING, measure: "meters" };
  }
  return { config: BIKE_RUN_WARMUP_SCALING, measure: "seconds" };
}

/* ========================================================================== */
/* Zona: lectura y comparación                                                */
/* ========================================================================== */

/**
 * Número de zona de un código `"Z4"` / `"z4"` / `"Z4-Z5"` (toma el MAYOR de un
 * rango). `null` si no parsea.
 *
 * REEXPORTADO, no reimplementado: la implementación vive en
 * `lib/workouts/warmup-ramp.ts`, que es el módulo compartido del modelo de
 * entreno. Había ya DOS copias de la lectura de zona en el repo (allí y en
 * `isHighIntensityZone` de `lib/ai/swim-generator.ts`); esta iba a ser la
 * tercera. Se importa.
 */
export { zoneNumber as numeroDeZona } from "@/lib/workouts/warmup-ramp";

/**
 * ¿Un principal en esta zona pide activación?
 *
 * `null`/zona ilegible ⇒ `null` ("no se sabe"), NO `false`: la diferencia
 * importa. Con `false` se le quitaría la activación a una pieza solo porque no
 * consta la zona del principal; con `null` el llamante deja la pieza intacta.
 */
export function pideActivacion(mainZone: string | null | undefined): boolean | null {
  const n = zoneNumber(mainZone);
  if (n === null) return null;
  return n >= ZONA_MINIMA_CON_ACTIVACION;
}
