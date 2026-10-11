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
 *
 * ── OJO: SU FRASE DECÍA «CALENTAMIENTO» Y ESTA CONSTANTE DICE «ACTIVACIÓN» ──
 * La cita de arriba es literal y habla de la pieza ENTERA; esta constante solo
 * gobierna las series marcadas de activación (`swim_role='preset'`). La palabra
 * se estrechó al bajar la doctrina a código, y en bici y carrera eso la deja sin
 * efecto: su pieza compartida («10' Z1 · 3' Z2 · 2' Z3») no tiene ninguna serie
 * con ese papel, así que ante un principal de Z1 no se descarta nada — medido
 * en `scripts/eval/_completo-probe-zona.ts`: se sirve «5' Z1 · 1' Z2 · 1' Z3».
 *
 * La mitad que faltaba —que un bloque pueda NO llevar pieza, y que eso sea una
 * afirmación y no un hueco— vive ahora en `workout_blocks.is_whole_workout` y
 * en `lib/library/entreno-completo.ts`. Esta constante se queda como está: es
 * una regla sobre la FORMA de la pieza que se sirve, no sobre si se sirve.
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

/**
 * Las tres disciplinas con doctrina de calentamiento medida.
 *
 * Vive AQUÍ y no en cada módulo porque la unión se había escrito ya cuatro veces
 * (`DisciplinaCalentamiento` en `warmup-checks`, `DisciplinaReparto` en
 * `reparto-calentamientos`, el literal suelto de `scalingConfigForDiscipline`, y
 * el de `BloqueDestino`). Cuatro nombres para el mismo conjunto es el mismo
 * defecto que este fichero cierra, en pequeño.
 */
export type DisciplinaConDoctrina = "natacion" | "ciclismo" | "carrera";

/** Qué pieza cuelga del bloque. La vuelta a la calma NO tiene tamaño calibrado. */
export type TipoDePiezaDelBloque = "warmup" | "cooldown";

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
  /**
   * Banda ABSOLUTA que, cuando existe, MANDA sobre el ratio.
   *
   * Existe porque la literatura desmontó el planteamiento del ratio: nadie ha
   * estudiado jamás el calentamiento como proporción del principal (verificado:
   * esa pregunta tiene 3 registros en todo PubMed y ninguno la contesta). Lo
   * medido es un óptimo ABSOLUTO con meseta ancha y techo dañino — una forma
   * funcional distinta de una recta proporcional. El ratio se conserva como
   * respaldo para cuando no hay banda.
   */
  bandaAbsoluta?: { min: number; objetivo: number; max: number };
}

/**
 * ✅ DISPUTA RESUELTA POR ÉL — 2026-08-16, con la literatura delante.
 *
 * La disputa era «ratio 0,40 (calibrado sobre piezas sintéticas ya borradas)
 * contra ~0,86 de sus datos». La investigación verificada (48 refs) la desmontó:
 * **nadie ha estudiado el calentamiento como proporción del principal** — lo
 * medido es un óptimo ABSOLUTO: meseta 600-1.200 m indistinguibles (Neiva 2015
 * n=11; Saini 2026 n=40), techo dañino replicado en 1.800 m, y práctica de
 * élite 1.300-2.100 m (McGowan 2016, 46 entrenadores).
 *
 * Se le presentaron las tres bandas (óptimo experimental 600-1.500 · su
 * práctica 1.300-2.100 · híbrido) y ELIGIÓ LA SUYA: banda 1.300-2.100 con
 * objetivo ~1.600 — su mediana real sobre 82 calentamientos, dentro de la
 * práctica de élite y por encima del óptimo experimental, con un argumento que
 * la literatura no refuta (no lo ha estudiado): **al entrenar, el calentamiento
 * ES volumen de entrenamiento útil** — el exceso no se desperdicia como antes
 * de una carrera, que es lo único que los estudios miden.
 *
 * El ratio 0,40 queda como RESPALDO para llamantes sin banda; la banda manda.
 */
export const SWIM_WARMUP_SCALING: WarmupScalingConfig = {
  targetRatio: 0.4,
  minRatio: 0.25,
  maxRatio: 0.65,
  /** El piso de SU metodología (`umbral-natacion-z4.md` §5). Un solo número, un solo sitio. */
  minAbsolute: WARMUP_VOLUME_FLOOR_M,
  /** Su calentamiento más grande medido son 3.950 m; el mayor del catálogo, 3.900. */
  maxAbsolute: 4000,
  /** SU decisión (2026-08-16): su práctica medida, elegida sobre el óptimo experimental. */
  bandaAbsoluta: { min: 1300, objetivo: 1600, max: 2100 },
};

/**
 * Bici/carrera — RESPALDO por ratio, para llamantes que no saben la zona.
 *
 * ⚠️ SUPERADO POR `bandaPorZonaBiciCarrera` (decisión suya, 2026-08-16): el
 * tamaño del principal es MAL predictor del calentamiento que hace falta — el
 * bueno es la INTENSIDAD. Este config solo sirve de red cuando la zona del
 * principal no consta. La interpolación original (20% sobre la única pieza
 * compartida por los 340 bloques) queda documentada en el historial de git.
 */
export const BIKE_RUN_WARMUP_SCALING: WarmupScalingConfig = {
  targetRatio: 0.2,
  minRatio: 0.1,
  maxRatio: 0.4,
  /**
   * 10' — SUELO DURO de bici y carrera. **Recalibrado por él el 2026-08-20**
   * (antes 8' = 480 s, «mínimo funcional: la sola activación ya ronda varios
   * minutos» — razonamiento que se conserva y que la medida desmintió).
   *
   * Su calibración, literal: *"si te fijas va a calentar solo ocho minutos para
   * un entreno de 10 de dos minutos. Me parece poco calentamiento. Creo que **no
   * debería bajar de los 10**, hasta los 20 por ejemplo de un N10."*
   *
   * ⚠️ ESTE número es el suelo de la banda DE RESPALDO (por ratio), la que solo
   * se usa cuando NO consta la zona del principal. El suelo que manda cuando sí
   * consta vive en `BandaPorZona.suelo`, porque tiene que poder valer 0 en Z1-Z2
   * —donde el mínimo 0 es decisión suya— y este número, al ser uno solo para las
   * tres zonas, no podía. Ver `configDelPeldano`.
   */
  minAbsolute: 600,
  /**
   * 25' — tope absoluto: pasarse penaliza (Tramontin 2022: −5% con 45').
   *
   * NO se toca el 2026-08-20 y conviene saber que su práctica lo cruza: su
   * calentamiento de carrera más largo medido son 2.040 s (34'). Es UNO de 54.
   */
  maxAbsolute: 1500,
};

/** Una banda de calentamiento de bici/carrera según la ZONA del principal. */
export interface BandaPorZona {
  /** Segundos. `min` 0 = puede no haber pieza. */
  min: number;
  objetivo: number;
  max: number;
  /**
   * SUELO DURO de esta zona (s). Distinto de `min`: `min` es el borde de la
   * banda —valor por defecto, se puede cruzar a propósito (`DeclaracionDeBanda`,
   * y es lo que hace la variante CORTA)— y `suelo` es el tope duro que NINGUNA
   * variante puede bajar.
   *
   * ── POR QUÉ ES POR ZONA Y NO UNO SOLO ───────────────────────────────────
   * Hasta el 2026-08-20 el suelo era uno solo para las tres zonas
   * (`BIKE_RUN_WARMUP_SCALING.minAbsolute` = 480 s) y eso rompía las dos puntas
   * a la vez, medido:
   *   · En Z4 y N1, la variante CORTA salía 600 × 0,75 = 450 s y el suelo la
   *     subía a 480 s = **los 8 minutos de los que él se quejó**.
   *   · En Z1-Z2, donde su banda es `[0, 450, 600]` y el mínimo 0 es DECISIÓN
   *     SUYA («el inicio progresivo ES el calentamiento»), ese mismo suelo
   *     aplastaba las TRES variantes a 480 s. O sea: un mínimo de 0 que en la
   *     práctica valía 8 minutos.
   * Un solo número no puede ser 10' en Z3+ y 0 en Z1-Z2. Por eso es por zona.
   */
  suelo: number;
  /**
   * true = la pieza es OPCIONAL: el inicio progresivo de la propia sesión ya
   * hace de calentamiento y la pieza existe solo para quien prefiere el ritual.
   */
  opcional: boolean;
  /** Qué lleva al final, si lleva. `null` = solo rodaje progresivo. */
  priming: string | null;
  procedencia: string;
}

/**
 * EL EJE CORRECTO en bici y carrera es la ZONA del principal, no su tamaño.
 * Decisión suya (2026-08-16, opción «banda por zona, pero Z1-Z2 con pieza corta
 * opcional»), sobre la evidencia verificada:
 *
 *   · Para principales SUAVES de ≥20', calentar NO cambia el rendimiento
 *     (Barranco-Gil 2020 n=15; Zourdos 2017; Binnie 2012 en triatlón sprint) —
 *     el inicio progresivo ES el calentamiento. Por eso Z1-Z2 es OPCIONAL.
 *   · Para esfuerzos duros, 10-15' progresivos + toques al ritmo objetivo
 *     añaden un 1-3% real (Burnley 2005, Ingham 2013, Alves 2023; Bishop 2003).
 *   · Pasarse penaliza: −5% con 45' de calentamiento (Tramontin 2022), y el
 *     calentamiento «tradicional» largo redujo la potencia pico (Tomaras 2011).
 *
 * Coincide con su propia doctrina («la zona del principal manda») y explica su
 * catálogo: una sola pieza de calentamiento para 340 bloques no era un hueco —
 * sus rodajes suaves empiezan progresivos, sin pieza aparte.
 *
 * ════════════════════════════════════════════════════════════════════════════
 * ✅ RECALIBRACIÓN SUYA — 2026-08-20. Z3+ pasa de 10-15' a **10-20'**.
 * ════════════════════════════════════════════════════════════════════════════
 * Su calibración, literal:
 *
 *   *"Esa carrera para un N1 no sé si está muy bien: si te fijas va a calentar
 *   solo ocho minutos para un entreno de 10 de dos minutos. Me parece poco
 *   calentamiento. ¿No lo ves poco el calentamiento en estos entrenos de Z4 en
 *   carrera? Creo que **no debería bajar de los 10, hasta los 20 por ejemplo de
 *   un N10**. O revisar la literatura o los calentamientos, pero calentar tan
 *   poco no es bueno."*
 *
 * ── QUÉ VALÍA ANTES Y QUÉ VALE AHORA ────────────────────────────────────────
 *   Z3 y Z4+  [600, **750**, **900**]  →  [600, **1100**, **1200**]
 *   suelo duro  480 s (uno para las tres zonas)  →  **por zona**: 600 en Z3+,
 *               480 heredado en Z1-Z2 (ver `BandaPorZona.suelo`)
 * El razonamiento viejo NO se borra: sigue arriba, y las citas de 10-15' siguen
 * en la `procedencia` de cada zona. Lo que cambia es el techo, no la base.
 *
 * ── DE DÓNDE SALEN LOS OCHO MINUTOS (trazado, no supuesto) ──────────────────
 * `scripts/eval/_suelo-aritmetica.ts` (archivo 2026-10-11-scripts-versionados). La hipótesis que circulaba era «600 × 0,80
 * = 480», o sea que el factor de nivel arrastraba la banda por debajo de su
 * propio suelo. **NO es eso**: `objetivoConNivel` YA acota a `[min, max]` y en N1
 * devuelve 600 s = 10'. La cadena real es:
 *
 *     objetivo 750 → ×0,80 (N1) = 600 → acotado a la banda = 600 (10')
 *                  → ×0,75 (variante CORTA) = 450 (7,5')
 *                  → subido al suelo duro de 480 = **8'**
 *
 * O sea: quien cruzaba el suelo era el factor de VARIANTE, y el suelo que lo
 * paraba estaba puesto en 8'. Los dos números que él nombró —10 y 20— entran
 * como el suelo por zona y como el `max` de la banda.
 *
 * ── LAS TRES FUENTES, VERIFICADAS UNA A UNA ─────────────────────────────────
 *  1. **SU PRÁCTICA MEDIDA** (`scripts/eval/_variantes-tamanos-historico.mjs` (archivo 2026-10-11-scripts-versionados),
 *     recorrido entero el 2026-08-20 sobre sus dos temporadas). Carrera n=54:
 *     mediana **1.200 s (20')**; **el más corto de dos temporadas son 600 s
 *     (10') exactos** —ni uno por debajo—; y contra la banda vieja [600, 900]
 *     el reparto era **0% por debajo · 24,1% dentro · 75,9% por encima**. La
 *     banda vieja no describía su práctica: la dejaba fuera en tres de cada
 *     cuatro casos. Con [600, 1.200] pasa a **0% por debajo · 79,6% dentro ·
 *     20,4% por encima**.
 *  2. **LA LITERATURA — y aquí hay que ser exacto sobre qué sostiene y qué no.**
 *     Lo que hay verificado en el repo (`docs/diseno/literatura-calentamiento-variantes.md`,
 *     48 refs con PMID) NO contiene ninguna frase de «10-20' en bici y carrera»:
 *     ese informe es de natación, fase, fatiga, nivel y techo. Las citas de
 *     bici/carrera de este fichero (Burnley 2005, Ingham 2013, Alves 2023,
 *     Hajoglou 2005, Silva 2018, Tramontin 2022) **no tienen ficha verificada en
 *     ningún documento del repo**: viven solo aquí. Lo que sí está verificado y
 *     toca a esta decisión son dos cosas, y las dos son cautelas, no apoyos:
 *       · Barranco-Gil 2020 (n=15, doi:10.1123/ijspp.2019-0554): antes de un
 *         esfuerzo de 20', calentar o no calentar **no cambió el rendimiento**.
 *       · Tomaras & MacIntosh 2011 (doi:10.1152/japplphysiol.00253.2011):
 *         «less is more» — el calentamiento largo fatigó, **por los 4 sprints
 *         máximos, no por los minutos suaves**.
 *     Traducido: la evidencia verificada **no pide** subir a 20', y **tampoco lo
 *     desaconseja** mientras los minutos de más sean SUAVES y la activación no
 *     crezca con ellos (que es justo lo que garantiza `topeDeActivacion`, medido
 *     sobre el objetivo por defecto y no sobre la variante). Este cambio se
 *     sostiene en (1) y (3), no en (2).
 *  3. **SU INSTINTO DE HOY**: suelo 10', hasta 20' en N10 — que es exactamente
 *     el rango que su propia práctica ya escribía.
 *
 * ── POR QUÉ EL OBJETIVO ES 1.100 Y NO OTRO ──────────────────────────────────
 * Los bordes son SUS dos números (600 = 10', 1.200 = 20'). El objetivo es el
 * único grado de libertad, y se fija para que **el eje de nivel aterrice en su
 * 20' en N10**: `objetivo × factorNivelCalentamiento(10)` = objetivo × 1,10, y
 * 1.200 / 1,10 = 1.090,9 → **1.100**. No se puede hacer con el factor multiplicando
 * un objetivo más bajo: para que N1 diera 600 el objetivo tendría que valer ≤750,
 * y para que N10 diera 1.200 tendría que valer ≥1.091. Son incompatibles, así que
 * manda el extremo que él nombró con un nivel al lado (N10 = 20').
 *
 * Consecuencia COMPROBABLE, que no se buscó y sale sola: con este objetivo, las
 * tres variantes de carrera en **N10 salen 900 / 1.200 / 1.380 s**, que son
 * EXACTAMENTE sus tres tamaños medidos (`TAMANOS_MEDIDOS_DEL_HISTORICO.carrera`).
 * No es magia: los factores 0,75 / 1 / 1,15 se midieron contra una mediana de
 * 1.200 s. Pero sí es una comprobación cruzada que la banda vieja no pasaba.
 *
 * ── LO QUE QUEDA COMO DECISIÓN SUYA ─────────────────────────────────────────
 *   · Si prefiere que el objetivo SIN nivel valga su mediana medida (1.200 en vez
 *     de 1.100), el precio es que N7..N10 se aplastan todos contra el techo.
 *   · Z1-Z2 conserva su suelo heredado de 480 s, que contradice su propio
 *     `min: 0`. Ver `BandaPorZona.suelo`.
 *   · El techo absoluto sigue en 25' y su práctica lo cruza una vez (2.040 s).
 */
export function bandaPorZonaBiciCarrera(mainZone: string | null | undefined): BandaPorZona | null {
  const n = zoneNumber(mainZone);
  if (n === null) return null;
  if (n <= 2) {
    return {
      min: 0,
      objetivo: 450,
      max: 600,
      // ⚠️ NO ES SUYO — es lo que queda del suelo global de 8' que había antes
      // del 2026-08-20, conservado TAL CUAL para no cambiar Z1-Z2 en un encargo
      // que era de Z3+. Contradice su propio `min: 0` («el inicio progresivo ES
      // el calentamiento»): con este 480, las tres variantes de Z1-Z2 salen
      // aplastadas a 8' en vez de a los 4,5'-9,5' que dan sus factores.
      // Ponerlo a 0 —que es lo que dice su decisión del 2026-08-16— es UN
      // NÚMERO, aquí, y es SU decisión, no una corrección automática.
      suelo: 480,
      opcional: true,
      priming: null,
      procedencia:
        "Z1-Z2: el inicio progresivo ES el calentamiento (dos estudios nulos a 20-30' + triatlón sprint nulo); " +
        "pieza corta de 5-10' OPCIONAL — su decisión 2026-08-16, para quien prefiere el ritual. " +
        "Suelo duro 480 s HEREDADO (no suyo): pendiente de que decida si baja a 0, como dice su min",
    };
  }
  if (n === 3) {
    return {
      min: 600,
      objetivo: 1100,
      max: 1200,
      suelo: 600,
      opcional: false,
      priming: "2-3 aceleraciones cortas al final",
      procedencia:
        "Z3: 10-20' progresivos + aceleraciones. La banda 10-15' (Hajoglou 2005; Silva 2018) se sube a 10-20' " +
        "con SU recalibración del 2026-08-20 y con su propia práctica de Z3 en carrera detrás " +
        "(n=11, mediana 1.200 s = 20', rango 600-1.200 s: su Z3 mide lo mismo que su Z4)",
    };
  }
  return {
    min: 600,
    objetivo: 1100,
    max: 1200,
    suelo: 600,
    opcional: false,
    priming: `3-5×30-60" a ritmo objetivo o superior, terminando 5-10' antes del principal`,
    procedencia:
      "Z4+: 10-20' progresivos + priming al ritmo (Burnley 2005, Ingham 2013, Alves 2023; efecto real 1-3%). " +
      `Tope absoluto ${BIKE_RUN_WARMUP_SCALING.maxAbsolute} s: pasarse penaliza (Tramontin 2022)`,
  };
}

/* ========================================================================== */
/* Eje NIVEL — el calentamiento crece con el nivel, TODO su volumen           */
/* ========================================================================== */

/**
 * Factor del volumen TOTAL del calentamiento según el nivel N1..N10.
 *
 * DECISIÓN SUYA (2026-08-16): le gustó el crecimiento modesto concentrado en la
 * activación, PERO con una corrección — *"hay que adaptar TODO el volumen del
 * calentamiento"*, no solo la activación con el rodaje constante. Así que el
 * factor multiplica el objetivo ENTERO de la banda.
 *
 * La literatura está MUDA en este eje (cero estudios de calentamiento por nivel
 * en resistencia): el rango +20-40% de N1 a N10 es consenso de expertos, con un
 * anclaje indirecto (Seitz & Haff 2016: los más entrenados potencian más; los
 * menos entrenados necesitan más recuperación tras el estímulo intenso) y una
 * contraintuición que empuja al «modesto»: un calentamiento fijo es MAYOR
 * fracción de la capacidad de un N1 — el coste de fatiga es más alto para el
 * principiante, no menor. Lineal 0,80 (N1) → 1,10 (N10) = +37,5%, dentro del
 * rango. SUYO de recalibrar con sus datos.
 *
 * ── ⚠️ REVISIÓN DE LA LITERATURA (2026-08-19): LA MAGNITUD NO TIENE RESPALDO ─
 * `docs/diseno/literatura-calentamiento-variantes.md` §3. **El número NO se
 * toca aquí** —es doctrina suya y la calibra él—, pero su procedencia cambia y
 * hay que decirlo:
 *
 *   · La ÚNICA meta-regresión que buscó este moderador a propósito **no
 *     encontró efecto del estado de entrenamiento** (Wilson, Nunes & Blazevich
 *     2025; 33 estudios, n=921; p>0,05 — doi:10.1016/j.jshs.2025.101024).
 *     Certeza baja (mide fuerza, no volumen de calentamiento de natación), pero
 *     es lo único que hay y salió negativo. El «consenso de expertos +20-40%»
 *     que decía la nota de arriba **no está medido en ningún sitio**.
 *   · Seitz & Haff 2016 empuja en la otra dirección solo para la ACTIVACIÓN, no
 *     para el volumen aeróbico — y con un detalle contraintuitivo: los fuertes
 *     responden mejor a series ÚNICAS y los débiles a series MÚLTIPLES. Aplicado
 *     literal, el principiante llevaría MÁS series de activación, no menos —
 *     al revés de lo que dice `ACTIVACION_REPS_POR_NIVEL`, aquí abajo.
 *
 * ── ⚠️ Y EL EJE PUEDE SER EL EQUIVOCADO: MINUTOS, NO METROS ─────────────────
 * Toda la literatura dosifica en TIEMPO (8-20' de recuperación, 10' de
 * calentamiento, 20-30' antes de la salida); las bandas en METROS salen de
 * nadadores rápidos. Con este factor, un N1 a 2:20/100 nadando 1.280 m tarda
 * ~30', y un N10 a 1:15/100 nadando 1.760 m tarda ~22': el principiante calienta
 * un **36% MÁS de tiempo** que el avanzado. O sea que el factor va en la
 * dirección correcta y **se queda corto** — para igualar los minutos, N1 tendría
 * que ir a ≈0,55. (Los ritmos son ilustrativos del informe, no datos suyos.)
 *
 * Por eso `minutosDeCalentamiento` existe: para poder ENSEÑARLE los minutos al
 * lado de los metros y que decida con el dato delante. Convertir la banda a
 * tiempo sería un cambio de doctrina, y no se hace desde aquí.
 */
export function factorNivelCalentamiento(nivel: number | null | undefined): number {
  if (nivel == null || !Number.isFinite(nivel)) return 1;
  const n = Math.min(10, Math.max(1, Math.round(nivel)));
  return 0.8 + ((n - 1) / 9) * 0.3;
}

/**
 * MINUTOS que dura un calentamiento — el eje en el que razona la literatura.
 *
 * Fuera del agua es exacto (la pieza YA se mide en segundos). Dentro del agua
 * hace falta el ritmo, y sin él devuelve `null`: **no se estima**. Los ritmos
 * del informe (1:15/100 para un N10, 2:20/100 para un N1) son ilustrativos y su
 * propio autor lo dice — meterlos aquí como si fueran datos suyos convertiría
 * una ilustración en una medida, que es el defecto más caro de este repo.
 *
 * El ritmo bueno para esto NO es el de umbral: un calentamiento va en Z1-Z2. La
 * fuente que existe es `zonePaceSecondsPer100` (`lib/ai/swim/session-validity.ts`,
 * de `level_thresholds.z4_pace_seconds` + la banda de `zone_definitions`), y hay
 * que pedírsela para la zona del calentamiento, no para la del principal.
 */
export function minutosDeCalentamiento(
  cantidad: number,
  measure: WarmupMeasureUnit,
  /** Ritmo del calentamiento en s/100 m. Solo natación; `null` = no consta. */
  ritmoPor100S?: number | null,
): number | null {
  if (measure === "seconds") return Math.round(cantidad / 60);
  if (ritmoPor100S == null || !(ritmoPor100S > 0)) return null;
  return Math.round((cantidad / 100) * ritmoPor100S / 60);
}

/**
 * Fracción MÁXIMA del calentamiento que puede ser activación.
 *
 * PROCEDENCIA: el 15% ya estaba —cableado en el texto de `warmupCoherenceBrief`
 * (`lib/ai/swim/warmup-proposals.ts`), que decía *«como mucho un 15% del metraje
 * del calentamiento»*—. Se saca aquí sin cambiar el número, y con una corrección
 * en el DENOMINADOR que sí pide la literatura.
 *
 * ── ⚠️ EL DENOMINADOR ES LA VARIANTE **MEDIA**, NO LA PIEZA QUE SE ESCRIBE ───
 * `docs/diseno/literatura-calentamiento-variantes.md` §4. Lo que fatiga NO es el volumen
 * aeróbico: es la INTENSIDAD. El estudio limpio del campo (Tomaras & MacIntosh
 * 2011, ciclistas de pista, fatiga contráctil medida por estimulación eléctrica:
 * par evocado 86,5% frente a 94,6%, −6,7% de potencia pico —
 * doi:10.1152/japplphysiol.00253.2011) comparaba dos protocolos que se
 * diferenciaban sobre todo en **4 sprints máximos contra 1**, no en los minutos
 * de rodar suave. Y el supuesto techo de 1.800 m en natación NO se replica en
 * CROL —el estilo de sus triatletas—: lo encuentra Neiva 2015 (n=11) y NO lo
 * encuentra Saini 2026 (n=40, doi:10.1519/JSC.0000000000005299).
 *
 * Traducido a esta app: **la variante LARGA puede pasar de 2.100 m siempre que
 * los metros de más sean SUAVES y la activación no crezca con ellos.** Con el
 * 15% medido contra la propia pieza, un calentamiento de 2.400 m se llevaba
 * hasta 360 m de activación frente a los 240 m de uno de 1.600 — exactamente lo
 * que la evidencia desaconseja. Medido contra el objetivo por defecto del
 * peldaño, el tope se queda quieto y solo crece el rodaje.
 */
export const FRACCION_MAXIMA_DE_ACTIVACION = 0.15;

/**
 * Tope de activación (m o s) de un peldaño: se calcula sobre su objetivo POR
 * DEFECTO, no sobre el tamaño de la variante que se esté escribiendo.
 */
export function topeDeActivacion(objetivoPorDefecto: number | null | undefined): number | null {
  if (objetivoPorDefecto == null || !(objetivoPorDefecto > 0)) return null;
  return Math.round(objetivoPorDefecto * FRACCION_MAXIMA_DE_ACTIVACION);
}

/**
 * Guía de series de ACTIVACIÓN por nivel — la parte del crecimiento que se
 * concentra arriba. Consenso de expertos (mismo informe): para N1-N3, si hay
 * activación, pocas repeticiones y pausas MÁS largas (los menos entrenados
 * recuperan peor el estímulo intenso); arriba, más repeticiones. El techo de
 * SERIES sigue siendo `MAX_SERIES_ACTIVACION` (2): esto habla de REPETICIONES
 * dentro de la serie, no de series.
 */
export const ACTIVACION_REPS_POR_NIVEL: ReadonlyArray<{ hastaNivel: number; reps: string }> = [
  { hastaNivel: 3, reps: "0-2 repeticiones, pausas largas" },
  { hastaNivel: 7, reps: "2-4 repeticiones" },
  { hastaNivel: 10, reps: "4-6 repeticiones" },
];

/* ========================================================================== */
/* Eje VARIANTE — corta, media y larga del MISMO peldaño                      */
/* ========================================================================== */

/**
 * Los tres tamaños de una misma coordenada. **Se diferencian en VOLUMEN** (su
 * precisión del 2026-08-17), no en forma: la forma ya varía por otro eje
 * (`WARMUP_VARIANT_BRIEFS`).
 */
export const TAMANOS_DE_VARIANTE = ["corta", "media", "larga"] as const;

export type TamanoDeVariante = (typeof TAMANOS_DE_VARIANTE)[number];

/** Los tres tamaños que él escribe de verdad en una disciplina, ya medidos. */
export interface TamanosMedidos {
  /** Cuántos calentamientos suyos entraron en la medida. */
  n: number;
  /** Los tres valores más repetidos (m en natación, s fuera del agua). */
  modas: Readonly<Record<TamanoDeVariante, number>>;
  /** Medianas de los tres tercios, como contraste de las modas. */
  terciles: Readonly<Record<TamanoDeVariante, number>>;
  /** Mediana global — el ancla contra la que se calculan los factores. */
  mediana: number;
  /** Factor de cada tamaño sobre el objetivo del peldaño. `modas[t] / mediana`. */
  factores: Readonly<Record<TamanoDeVariante, number>>;
  procedencia: string;
}

/**
 * LOS TRES TAMAÑOS, MEDIDOS SOBRE SU HISTÓRICO — no elegidos por el agente.
 *
 * ⚠️ PARÁMETRO DE DOCTRINA: los números salen de sus dos temporadas de
 * TrainingPeaks (`historico-tp/y2425` + `y2526`), no de una preferencia. El
 * script que los produce es `scripts/eval/_variantes-tamanos-historico.mjs` (archivo 2026-10-11-scripts-versionados) y
 * se puede volver a correr entero.
 *
 * ── LA POBLACIÓN, Y EL FILTRO QUE LA DEFINE ──────────────────────────────────
 * Solo cuentan las sesiones con forma `completa` — las que tienen PRINCIPAL
 * detrás. Los `ritual_activacion` (rodaje suave + progresivos, sin principal)
 * se quedan fuera porque ahí el «calentamiento» ES la sesión entera: en carrera
 * metían `40' suaves + 6x40" progresivos` = 2.640 s en el tercil largo, y eso no
 * es un calentamiento de 44 minutos, es un entreno. Quitarlos baja la n de
 * carrera de 88 a 54 y el tercil largo de 1.925 s a 1.380 s. El script hermano
 * (`scripts/tmp-medir-eje-tamano-calentamiento.mjs`) NO los quita porque mide
 * otra cosa (la relación con el principal); por eso sus cifras y estas difieren.
 *
 * ── ¿HAY TRES GRUPOS DE VERDAD? NO: HAY TRES VALORES PREFERIDOS ──────────────
 * Se comprobó antes de fijar nada, y la respuesta honesta es que **no hay tres
 * modas separadas**: la silueta del agrupamiento en 3 es PEOR que en 2 (natación
 * 0,41 contra 0,55; carrera 0,37 contra 0,42, y las dos por debajo de 0,5, que
 * es el umbral de «estructura razonable»). Su reparto de tamaños es un CONTINUO.
 *
 * Lo que sí hay —y es lo que se usa— es que su notación está CUANTIZADA y tres
 * valores concretos se repiten mucho más que el resto. En natación 1.200 m
 * (17,5%), 1.600 m (14,3%) y 2.400 m (11,1%) se llevan el 43% de todos sus
 * calentamientos; y coinciden con las medianas de los tres tercios (1.050 /
 * 1.700 / 2.500). Así que los tres tamaños son **sus tres valores preferidos**,
 * no tres grupos naturales — y se dice, en vez de vender una separación que la
 * medida no sostiene.
 *
 * ── CICLISMO NO ESTÁ ────────────────────────────────────────────────────────
 * A propósito. De sus 124 sesiones de bici emitibles, **93 no llevan
 * calentamiento** —lo que confirma la doctrina que ya está arriba: sus rodajes
 * empiezan progresivos, sin pieza aparte— y solo 12 son medibles. Con n=12 los
 * «tres tamaños» serían 4, 5 y 3 casos, y los cuatro cortos (70-300 s) son
 * fragmentos de activación a los que el segmentador no les vio la entrada. No
 * hay medida, así que no hay números: ver `factoresDeVariante`.
 */
export const TAMANOS_MEDIDOS_DEL_HISTORICO: Readonly<
  Partial<Record<DisciplinaConDoctrina, TamanosMedidos>>
> = {
  natacion: {
    n: 63,
    modas: { corta: 1200, media: 1600, larga: 2400 },
    terciles: { corta: 1050, media: 1700, larga: 2500 },
    mediana: 1600,
    factores: { corta: 0.75, media: 1, larga: 1.5 },
    procedencia:
      "63 calentamientos suyos de natación con principal detrás (2 temporadas de TrainingPeaks). " +
      "Modas 1.200 / 1.600 / 2.400 m = 43% de todos; medianas de los tercios 1.050 / 1.700 / 2.500. " +
      "La mediana global (1.600) coincide con el objetivo de la banda que él eligió el 2026-08-16.",
  },
  carrera: {
    n: 54,
    modas: { corta: 900, media: 1200, larga: 1380 },
    terciles: { corta: 900, media: 1200, larga: 1380 },
    mediana: 1200,
    factores: { corta: 0.75, media: 1, larga: 1.15 },
    procedencia:
      "54 calentamientos suyos de carrera con principal detrás. Modas 900 / 1.200 / 1.380 s " +
      "(15' / 20' / 23'), y las medianas de los tercios dan EXACTAMENTE los mismos tres números. " +
      "Su calentamiento de carrera está muy estereotipado: 29 de 54 caen entre 20' y 25'.",
  },
};

/**
 * Factores de tamaño de una disciplina, y de dónde salen.
 *
 * Ciclismo NO tiene medida (n=12). Se sirven los de CARRERA marcados
 * `medido: false`, y el llamante está obligado a decirlo en pantalla — es la
 * convención de este fichero para un número provisional. Callarlo sería servir
 * un dato prestado como si fuera suyo, que es el defecto más caro de este repo.
 */
export function factoresDeVariante(disciplineCode: DisciplinaConDoctrina): {
  factores: Readonly<Record<TamanoDeVariante, number>>;
  medido: boolean;
  /** Mediana medida de SU práctica en esta disciplina. `null` si no se midió. */
  medianaMedida: number | null;
  procedencia: string;
} {
  const propio = TAMANOS_MEDIDOS_DEL_HISTORICO[disciplineCode];
  if (propio) {
    return {
      factores: propio.factores,
      medido: true,
      medianaMedida: propio.mediana,
      procedencia: propio.procedencia,
    };
  }
  const prestado = TAMANOS_MEDIDOS_DEL_HISTORICO.carrera!;
  return {
    factores: prestado.factores,
    medido: false,
    medianaMedida: null,
    procedencia:
      `PENDIENTE — ${disciplineCode} no tiene tamaños medidos: de sus 124 sesiones de bici emitibles, 93 ` +
      "no llevan calentamiento y solo 12 son medibles. Se usan PRESTADOS los factores de carrera " +
      `(${prestado.factores.corta} / 1 / ${prestado.factores.larga}). Confirmarlos o cambiarlos es decisión suya.`,
  };
}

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
export function notaDeRatioEnDisputa(disciplineCode: DisciplinaConDoctrina): string {
  if (disciplineCode === "natacion") {
    const b = SWIM_WARMUP_SCALING.bandaAbsoluta!;
    return (
      `Banda elegida por el entrenador (2026-08-16): ${b.min}-${b.max} m con objetivo ${b.objetivo} — su práctica ` +
      `medida sobre 82 calentamientos, dentro del rango de élite (1.300-2.100, McGowan 2016) y por encima del ` +
      `óptimo experimental (600-1.200); al entrenar, el calentamiento es volumen útil.`
    );
  }
  const z4 = bandaPorZonaBiciCarrera("Z4")!;
  return (
    `Banda POR ZONA elegida por el entrenador (2026-08-16): el tamaño del principal es mal predictor — manda su ` +
    `intensidad. Z1-Z2 pieza opcional de 5-10'; Z3+ ${Math.round(z4.min / 60)}-${Math.round(z4.max / 60)}' con priming ` +
    `(recalibrado por él el 2026-08-20: «no debería bajar de los 10, hasta los 20 por ejemplo de un N10» — su carrera ` +
    `medida, n=54, tiene mediana 20' y ni un solo calentamiento por debajo de 10'); tope ` +
    `${Math.round(BIKE_RUN_WARMUP_SCALING.maxAbsolute / 60)}'. ` +
    `Si esta banda salió del RATIO de respaldo es porque la zona del principal no consta.`
  );
}

/** Config de escalado + unidad de medida para una disciplina. */
export function scalingConfigForDiscipline(
  disciplineCode: DisciplinaConDoctrina,
): { config: WarmupScalingConfig; measure: WarmupMeasureUnit } {
  if (disciplineCode === "natacion") {
    return { config: SWIM_WARMUP_SCALING, measure: "meters" };
  }
  return { config: BIKE_RUN_WARMUP_SCALING, measure: "seconds" };
}

/* ========================================================================== */
/* QUÉ BANDA MANDA — la regla, en un solo sitio                               */
/* ========================================================================== */

/**
 * La COORDENADA que decide qué banda manda. Nada más hace falta.
 *
 * `mainZone` es OBLIGATORIO —`null` significa «no consta», que es una respuesta
 * distinta de «se me olvidó»—. Fuera del agua la zona ES el eje (su decisión del
 * 2026-08-16), así que un tipo que dejara omitirla permitiría construir la
 * pregunta a medias y recibir, sin un solo aviso, la banda de respaldo.
 */
export interface CoordenadaDelPeldano {
  disciplineCode: DisciplinaConDoctrina;
  /** Zona del principal (`"Z4"`). `null` = no consta. */
  mainZone: string | null;
  /** Default `"warmup"`. En `"cooldown"` el eje de tamaño se APAGA. */
  kind?: TipoDePiezaDelBloque;
}

/** De dónde salió la banda. Se DICE en pantalla: un número sin procedencia miente. */
export type FuenteDeLaBanda =
  /** Natación: SU banda absoluta 1.300-2.100 (decisión 2026-08-16). */
  | "banda_absoluta"
  /** Bici/carrera: la ZONA del principal manda (decisión 2026-08-16). */
  | "banda_por_zona"
  /** No consta la zona del principal: queda el ratio, que es red y no regla. */
  | "ratio_de_respaldo"
  /** Vuelta a la calma: no hay tamaño calibrado, así que no se opina. */
  | "sin_banda_calibrada";

/**
 * Los ratios de respaldo SIN banda.
 *
 * El tipo es la garantía: por aquí **no cabe** una banda. La banda no se pasa —
 * se deduce de la coordenada—, y eso es lo que impide volver a la avería que
 * este módulo cierra (el llamante que se acuerda de la zona al PROPONER y se
 * olvida de ella al JUZGAR). Un `WarmupScalingConfig` entero sigue siendo
 * asignable aquí, pero su `bandaAbsoluta` NO se lee.
 */
export type RatiosDeRespaldo = Omit<WarmupScalingConfig, "bandaAbsoluta">;

/**
 * LA REGLA DE TAMAÑO DEL CALENTAMIENTO, ESCRITA UNA VEZ.
 *
 * Devuelve la `WarmupScalingConfig` que le toca a esta coordenada, con la banda
 * correcta ya metida en `bandaAbsoluta` —el campo que `bandaDeCalentamiento` ya
 * trata como prioritario sobre el ratio—, y DICE de dónde salió.
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 * Esta misma decisión estaba escrita SEIS veces y no todas decían lo mismo:
 * `warmup-proposal-for-block` (por zona), `configDelBloque` del reparto (por
 * zona), `resolverBandaBikeRun` (por zona), `proposeBikeRunWarmups` (por RATIO,
 * ignorando la zona que tenía delante), la ficha del bloque (config cruda) y un
 * script de medición. Medido el 2026-08-17 sobre las filas reales: 35 de 502
 * bloques recibían un veredicto distinto según qué pantalla los mirase, y en
 * 298 de los 340 bloques de bici/carrera con zona el tamaño que se le PEDÍA al
 * modelo caía fuera de la banda con la que se JUZGABA su respuesta — así que
 * toda propuesta salía marcada «fuera de banda» sin que la pieza tuviera nada
 * malo. Ejemplo trazado: principal Z4 de 20' ⇒ por ratio `[480, 480]` (la banda
 * COLAPSA: 10% y 40% de 1.200 s caen los dos bajo el suelo de 480 s) contra
 * `[600, 900]` por zona. No se tocan.
 *
 * Ningún número cambia aquí: los cuatro caminos que ya existían se escriben una
 * sola vez y los llamantes dejan de poder elegir mal.
 */
export function configDelPeldano(
  coord: CoordenadaDelPeldano,
  /** Ratios de respaldo a medida (tests, medición). Por defecto los de la disciplina. */
  base?: RatiosDeRespaldo,
): {
  config: WarmupScalingConfig;
  measure: WarmupMeasureUnit;
  fuente: FuenteDeLaBanda;
  /** La banda por zona ENTERA (con `opcional`, `priming` y procedencia). `null` si no fue esa. */
  porZona: BandaPorZona | null;
} {
  const deLaDisciplina = scalingConfigForDiscipline(coord.disciplineCode);
  const measure = deLaDisciplina.measure;
  const config: WarmupScalingConfig = base
    ? { ...(base as WarmupScalingConfig), bandaAbsoluta: undefined }
    : deLaDisciplina.config;

  if ((coord.kind ?? "warmup") === "cooldown") {
    // Sin banda calibrada el eje de tamaño se APAGA. Un rango de 0 a infinito no
    // avisa de nada, que es justo lo correcto: no se sabe, así que no se opina.
    // Reutilizar la del calentamiento marcaba 142 de 162 bloques de natación con
    // «se queda corta» — ruido puro, y encima le pondría en la boca un número que
    // él no ha fijado para la vuelta a la calma.
    return {
      config: { ...config, bandaAbsoluta: { min: 0, objetivo: 0, max: Number.MAX_SAFE_INTEGER } },
      measure,
      fuente: "sin_banda_calibrada",
      porZona: null,
    };
  }

  if (coord.disciplineCode === "natacion") {
    // Dentro del agua manda SU banda absoluta (1.300-2.100, objetivo 1.600).
    const bandaAbsoluta = base ? SWIM_WARMUP_SCALING.bandaAbsoluta : config.bandaAbsoluta;
    return {
      config: bandaAbsoluta ? { ...config, bandaAbsoluta } : config,
      measure,
      fuente: bandaAbsoluta ? "banda_absoluta" : "ratio_de_respaldo",
      porZona: null,
    };
  }

  // Fuera del agua manda la ZONA del principal: el tamaño del principal es mal
  // predictor y la intensidad es la buena.
  const z = bandaPorZonaBiciCarrera(coord.mainZone);
  if (!z) {
    return { config, measure, fuente: "ratio_de_respaldo", porZona: null };
  }
  return {
    config: {
      ...config,
      // EL SUELO DURO SALE DE LA ZONA, no de la disciplina. Se mete en
      // `minAbsolute` —en vez de inventar un campo nuevo— para que TODO el que
      // ya leía `config.minAbsolute` reciba el suelo correcto sin cambiar de
      // API. Era exactamente el punto por donde se colaban los 8 minutos:
      // `warmup-variants.ts` subía la variante corta a un suelo de 480 s que no
      // sabía en qué zona estaba (y que en Z1-Z2 aplastaba las tres).
      minAbsolute: z.suelo,
      bandaAbsoluta: { min: z.min, objetivo: z.objetivo, max: z.max },
    },
    measure,
    fuente: "banda_por_zona",
    porZona: z,
  };
}

/* ========================================================================== */
/* LA BANDA COMO VALOR POR DEFECTO, NO COMO VERJA                             */
/* ========================================================================== */

/**
 * Declaración de que la banda se cruza **A PROPÓSITO**.
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 * Hasta ahora la banda era un JUICIO: todo lo que se saliera de 1.300-2.100 lo
 * marcaba el juez como «fuera de banda», sin distinguir un error de una
 * decisión. Y su petición del 2026-08-17 es literal: *"podemos generar varios
 * calentamientos: más largos, más cortos, **incluso más de 2.100**. Imagínate
 * que estamos en fase de volumen"*.
 *
 * Con esto, quien propone puede DECIR que se sale y por qué. El aviso no
 * desaparece —él quiere enterarse— pero deja de ser un reproche: pasa a leerse
 * *«esto se sale de tu banda normal, y es a propósito: …»*.
 *
 * Y la medida le da la razón: de sus 63 calentamientos de natación medidos,
 * solo **15 (23,8%)** caen dentro de 1.300-2.100. 26 (41,3%) quedan por debajo y
 * 22 (34,9%) por encima. La banda describe bien dónde está su CENTRO y mal
 * dónde está su práctica entera.
 *
 * ── ⚠️ LA PREGUNTA QUE ESTO **NO** CONTESTA (es suya, sigue abierta) ─────────
 * El mecanismo es capaz de las dos cosas y **no elige ninguna**:
 *
 *   (a) *el techo desaparece*  → declarar `{ direccion: "ambas", hasta: null }`
 *       siempre, y la banda queda solo como valor por defecto.
 *   (b) *solo la fase de volumen lo cruza* → declararlo únicamente cuando el
 *       contexto lo justifique, con `motivo` diciendo cuál es ese contexto.
 *
 * Por defecto NO SE DECLARA NADA: sin declaración, el juez se comporta
 * exactamente como antes. Quien quiera cruzar tiene que decirlo, y decir por
 * qué. Elegir (a) o (b) aquí sería fijar doctrina suya desde el código.
 */
export interface DeclaracionDeBanda {
  /** Hacia dónde se permite salirse. */
  direccion: "por_debajo" | "por_encima" | "ambas";
  /**
   * Hasta dónde llega el permiso, en la unidad de la disciplina. `null` = sin
   * tope: la banda deja de ser techo en esa dirección.
   */
  hasta?: number | null;
  /**
   * POR QUÉ se cruza. Se enseña TAL CUAL junto al aviso.
   *
   * Obligatorio a propósito: un permiso sin motivo es indistinguible de un
   * error que alguien decidió callar, y este repo ya sabe lo que cuesta eso.
   */
  motivo: string;
}

/** ¿Cubre esta declaración un total que se ha salido de la banda? */
export function cruceDeclarado(
  declaracion: DeclaracionDeBanda | null | undefined,
  banda: { min: number; max: number },
  total: number,
): { cubierto: boolean; direccion: "por_debajo" | "por_encima" | null } {
  const direccion =
    total < banda.min ? ("por_debajo" as const) : total > banda.max ? ("por_encima" as const) : null;
  if (direccion === null) return { cubierto: false, direccion: null };
  if (!declaracion) return { cubierto: false, direccion };
  if (declaracion.direccion !== "ambas" && declaracion.direccion !== direccion) {
    return { cubierto: false, direccion };
  }
  if (declaracion.hasta != null) {
    // El tope se lee en la dirección del cruce: por encima es un máximo, por
    // debajo un mínimo. Un solo `>` valdría para una dirección y mentiría en la
    // otra.
    const dentroDelPermiso =
      direccion === "por_encima" ? total <= declaracion.hasta : total >= declaracion.hasta;
    if (!dentroDelPermiso) return { cubierto: false, direccion };
  }
  return { cubierto: true, direccion };
}

/**
 * El objetivo de la banda ajustado por NIVEL, acotado a la propia banda.
 *
 * Su corrección del 2026-08-16: el nivel multiplica TODO el volumen del
 * calentamiento, no solo la activación. Se acota a `[min, max]` para que el
 * factor no saque a la pieza de la banda que él eligió — la banda es suya y el
 * nivel no la puede romper.
 *
 * Vive aquí porque la fórmula estaba copiada en dos sitios
 * (`warmup-proposal-for-block` y `objetivoConNivelBikeRun` de
 * `lib/ai/bike/warmup-modification.ts`) y un `Math.min`/`Math.max` duplicado es
 * exactamente el tamaño de cosa que diverge sin que nadie lo note.
 */
export function objetivoConNivel(
  banda: { min: number; max: number; objetivo: number } | null | undefined,
  nivel: number | null | undefined,
): number | null {
  if (!banda) return null;
  const factor = factorNivelCalentamiento(nivel);
  return Math.round(Math.min(Math.max(banda.objetivo * factor, banda.min), banda.max));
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
