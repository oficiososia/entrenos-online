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
  /** 8' — mínimo funcional (la sola activación ya ronda varios minutos). */
  minAbsolute: 480,
  /** 25' — tope absoluto: pasarse penaliza (Tramontin 2022: −5% con 45'). */
  maxAbsolute: 1500,
};

/** Una banda de calentamiento de bici/carrera según la ZONA del principal. */
export interface BandaPorZona {
  /** Segundos. `min` 0 = puede no haber pieza. */
  min: number;
  objetivo: number;
  max: number;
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
 */
export function bandaPorZonaBiciCarrera(mainZone: string | null | undefined): BandaPorZona | null {
  const n = zoneNumber(mainZone);
  if (n === null) return null;
  if (n <= 2) {
    return {
      min: 0,
      objetivo: 450,
      max: 600,
      opcional: true,
      priming: null,
      procedencia:
        "Z1-Z2: el inicio progresivo ES el calentamiento (dos estudios nulos a 20-30' + triatlón sprint nulo); " +
        "pieza corta de 5-10' OPCIONAL — su decisión 2026-08-16, para quien prefiere el ritual",
    };
  }
  if (n === 3) {
    return {
      min: 600,
      objetivo: 750,
      max: 900,
      opcional: false,
      priming: "2-3 aceleraciones cortas al final",
      procedencia: "Z3: 10-15' progresivos + aceleraciones (Hajoglou 2005; Silva 2018: 10-15')",
    };
  }
  return {
    min: 600,
    objetivo: 750,
    max: 900,
    opcional: false,
    priming: `3-5×30-60" a ritmo objetivo o superior, terminando 5-10' antes del principal`,
    procedencia:
      "Z4+: 10-15' progresivos + priming al ritmo (Burnley 2005, Ingham 2013, Alves 2023; efecto real 1-3%). " +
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
 */
export function factorNivelCalentamiento(nivel: number | null | undefined): number {
  if (nivel == null || !Number.isFinite(nivel)) return 1;
  const n = Math.min(10, Math.max(1, Math.round(nivel)));
  return 0.8 + ((n - 1) / 9) * 0.3;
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
  return (
    `Banda POR ZONA elegida por el entrenador (2026-08-16): el tamaño del principal es mal predictor — manda su ` +
    `intensidad. Z1-Z2 pieza opcional de 5-10'; Z3+ 10-15' con priming; tope ${Math.round(BIKE_RUN_WARMUP_SCALING.maxAbsolute / 60)}'. ` +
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
    config: { ...config, bandaAbsoluta: { min: z.min, objetivo: z.objetivo, max: z.max } },
    measure,
    fuente: "banda_por_zona",
    porZona: z,
  };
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
