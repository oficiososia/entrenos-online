/**
 * LA DOCTRINA DEL CALENTAMIENTO, **EJECUTADA** SOBRE LO QUE DEVUELVE EL MODELO.
 *
 * Por qué existe este fichero (y por qué no basta con el prompt):
 *
 * `warmupCoherenceBrief` (`lib/ai/swim/warmup-proposals.ts`) le CUENTA al modelo
 * la regla de activación y el piso de metros. Contarla no es aplicarla. Si el
 * modelo devuelve un calentamiento con activación para un principal de Z1 —que
 * su doctrina prohíbe— nadie se entera: la propuesta sale limpia, sin un solo
 * aviso, y el entrenador tiene que cazarlo leyendo. Es exactamente el patrón que
 * este proyecto persigue: *reglas que se calculan y no se aplican*.
 *
 * Aquí la regla se COMPRUEBA contra la salida. Módulo PURO (sin IO, sin LLM, sin
 * Supabase): entra una pieza ya generada, sale una lista de comprobaciones con
 * su veredicto. Se puede ejercitar entero desde un test.
 *
 * ── QUÉ COMPRUEBA Y QUÉ NO ────────────────────────────────────────────────────
 *
 * COMPRUEBA lo INNEGOCIABLE (doctrina dictada por él, o número de SU documento):
 *   · piso de 400 m en natación (`umbral-natacion-z4.md` §5)
 *   · Z1 NO lleva activación / de Z2 en adelante SÍ (dictado 2026-08-10)
 *   · nunca 3 series de activación (medido sobre 82 calentamientos suyos)
 *   · bici y carrera NO llevan técnica (0 de 147 sesiones de bici, 1 de 228 de
 *     carrera — medido)
 *
 * AVISA sin vetar lo que es FORMA (su corrección explícita: *«los calentamientos
 * no tienen que ser una estructura igual»*, *«si lo haces como dices se volvería
 * muy monótono»*):
 *   · la activación va la última (95% de los suyos, pero su escalera de los
 *     sábados rompe el orden y ES legítima)
 *   · el tamaño se sale de la banda del peldaño
 *
 * Un `aviso` NUNCA borra ni reescribe la propuesta. Quien juzga es el entrenador
 * leyendo; esto solo le pone delante lo que tendría que buscar a mano.
 *
 * ── DÓNDE VIVEN LOS NÚMEROS ───────────────────────────────────────────────────
 * En NINGÚN sitio de este fichero. Todos se importan de
 * `lib/library/warmup-doctrine.ts`, que es la fuente única y la que él calibra.
 * Si aquí apareciera un `400` literal, habría otra vez dos versiones de la misma
 * regla divergiendo en silencio — el fallo que ese módulo cerró.
 */

import {
  MAX_SERIES_ACTIVACION,
  WARMUP_VOLUME_FLOOR_M,
  configDelPeldano,
  cruceDeclarado,
  numeroDeZona,
  pideActivacion,
  type BandaPorZona,
  type CoordenadaDelPeldano,
  type DeclaracionDeBanda,
  type DisciplinaConDoctrina,
  type FuenteDeLaBanda,
  type RatiosDeRespaldo,
  type WarmupMeasureUnit,
  type WarmupScalingConfig,
} from "@/lib/library/warmup-doctrine";
import { bandaDeCalentamiento } from "@/lib/library/warmup-cooldown-resolver";
import { ACTIVATION_ROLE, checkSeriesOrder } from "@/lib/library/piece-series-order";

/* ========================================================================== */
/* Vocabulario de PAPELES                                                     */
/* ========================================================================== */

/**
 * Los cuatro papeles medidos sobre sus calentamientos de natación: entrada
 * (34%) · técnica (28%) · aproximación (24%) · activación (13%).
 *
 * OJO CON EL VOCABULARIO — bici y carrera llaman "aproximación" a lo que
 * natación llama "activación". Sus dos papeles de bici/carrera son *entrada +
 * aproximación*, y esa aproximación (el `4x1' Z5` de su secuencia dominante) es
 * FUNCIONALMENTE la activación de natación: el tramo que sube hacia la zona del
 * principal. Aquí se modela UNA sola cosa —`activacion`— y se ETIQUETA distinto
 * por disciplina (`nombrePapel`), en vez de fingir que son dos conceptos: si
 * fueran dos, la regla de zona habría que escribirla dos veces.
 *
 * `aproximacion` queda para lo que en natación es un tramo de rodaje que ya
 * empuja (Z2) sin llegar a ser activación.
 */
export const PAPELES_CALENTAMIENTO = [
  "entrada",
  "tecnica",
  "aproximacion",
  "activacion",
] as const;

export type PapelCalentamiento = (typeof PAPELES_CALENTAMIENTO)[number];

/** Cómo se llama cada papel en el idioma de esa disciplina. */
export function nombrePapel(
  papel: PapelCalentamiento,
  disciplineCode: DisciplinaCalentamiento,
): string {
  if (papel === "activacion" && disciplineCode !== "natacion") return "aproximación";
  switch (papel) {
    case "entrada":
      return "entrada";
    case "tecnica":
      return "técnica";
    case "aproximacion":
      return "aproximación";
    case "activacion":
      return "activación";
  }
}

/**
 * Alias de la unión que vive en `warmup-doctrine.ts`. NO se reescribe aquí: eran
 * cuatro copias del mismo conjunto de tres cadenas y una copia es una copia.
 */
export type DisciplinaCalentamiento = DisciplinaConDoctrina;

/* ========================================================================== */
/* LA BANDA DE TAMAÑO — una sola puerta para proponer Y para juzgar           */
/* ========================================================================== */

export interface BandaResueltaDelPeldano {
  banda: { min: number; max: number; objetivo: number };
  fuente: FuenteDeLaBanda;
  /** La banda por zona entera (`opcional`, `priming`, procedencia). `null` si no fue esa. */
  porZona: BandaPorZona | null;
  /** La config con la banda ya dentro — la MISMA que hay que pasarle al ajuste. */
  config: WarmupScalingConfig;
}

/**
 * LA BANDA DE ESTE PELDAÑO. Una función, un camino, los dos usos.
 *
 * Quien PROPONE un calentamiento y quien lo JUZGA llaman aquí. Antes no: el
 * proponedor de bici/carrera calculaba la banda por RATIO ignorando la zona que
 * tenía en sus propios parámetros, y el llamante pedía el tamaño por ZONA. Con
 * un principal Z4 de 20' eso daba `[480, 480]` contra `[600, 900]` — bandas que
 * ni se tocan—, así que TODA propuesta salía marcada «fuera de banda» aunque
 * fuera exactamente la que se había pedido. Medido: 298 de los 340 bloques de
 * bici y carrera con zona estaban en ese cruce.
 *
 * QUÉ BANDA MANDA lo decide `configDelPeldano` (`warmup-doctrine.ts`, donde él
 * calibra). Aquí solo se compone con `bandaDeCalentamiento`, que es quien sabe
 * hacer las cuentas del ratio — y por eso esto no vive en la doctrina: la
 * doctrina no puede importar al resolutor sin cerrar un ciclo, y duplicar las
 * cinco líneas del ratio sería volver a tener dos versiones de una misma regla.
 *
 * ⚠️ ASIMETRÍA VIVA, MEDIDA Y **NO** RESUELTA AQUÍ — es decisión suya.
 * `bandaDeCalentamiento` exige `mainAmount > 0` ANTES de mirar nada, incluso
 * cuando la banda no se calcula a partir del principal. Hoy los dos caminos que
 * existían respondían distinto a la misma pregunta, así que había que elegir uno:
 *   · banda POR ZONA sin tamaño de principal → SE SIRVE (lo que ya hacía
 *     `warmup-proposal-for-block`, el camino escrito con su decisión delante).
 *     Afecta a 7 bloques de carrera, medido el 2026-08-17.
 *   · banda ABSOLUTA de natación sin tamaño de principal → NO se sirve, se
 *     pregunta. Son 26 bloques de natación que hoy ven «no hay de dónde
 *     derivarlo». Con una banda ABSOLUTA ese mensaje es discutible —1.600 m es
 *     1.600 m mida lo que mida el principal—, pero igualarlas cambia lo que ve
 *     en pantalla y eso lo decide él, no esto.
 *
 * ── LO QUE SE MIDIÓ EL 2026-08-29, Y POR QUÉ SIGUE ABIERTO ──────────────────
 * Su decisión fue **rellenar el dato**, no cambiar esta regla: *«El problema no
 * es la banda sino que a esos 26 bloques les falta un dato. Se mide de su
 * contenido y se rellena.»* Al medirlo, la premisa resultó falsa: **esos 26
 * bloques no tienen contenido del que medir nada**. Son natación·Z5 (ids 53-68 y
 * 73-82) y en producción tienen CERO `workouts`, cero `workout_variations` y
 * `structure` a NULL — solo la cabecera del Excel en SEGUNDOS
 * (`zone_volume_seconds`), que en natación no vale porque la unidad es metros.
 * Las dos reglas que llenaron ese campo en los bloques que SÍ lo tienen miden de
 * los peldaños y por eso no alcanzan: `scripts/backfill-zone-volume-meters.ts` (archivo 2026-10-11-scripts-versionados)
 * (mediana del `zone_amount` de la espina) los cuenta a los 26 como «sin espina
 * medible», y `scripts/backfill-block-targets.ts` (archivo 2026-10-11-scripts-versionados) deriva de la estructura de la
 * variación base, que aquí no existe.
 *
 * Consecuencia VIVA y medida: sin banda, las 49 piezas encajan todas, y el
 * reparto le colgaría a 12 de esos 26 una pieza por debajo de 1.300 m —al bloque
 * 59, una de 150 m—. No se ha tocado nada: rellenar no resuelve, y cambiar esta
 * regla es decisión suya. Las salidas que quedan son suyas, no de aquí:
 * (a) dejar que la banda absoluta gobierne sin principal —lo que ya hace la rama
 * de `porZona` de arriba—, (b) no proponer nada donde no hay banda, o
 * (c) escribirle contenido a esas 26 casillas, que es lo único que hace
 * «medible» el dato que falta.
 */
export function bandaDelPeldano(
  coord: CoordenadaDelPeldano,
  /** Volumen (m) o duración (s) del principal. Solo lo necesita el ratio de respaldo. */
  mainAmount: number | null | undefined,
  base?: RatiosDeRespaldo,
): BandaResueltaDelPeldano | null {
  const { config, fuente, porZona } = configDelPeldano(coord, base);
  if (porZona) {
    // No depende del tamaño del principal, así que tampoco lo exige.
    return {
      banda: { min: porZona.min, max: porZona.max, objetivo: porZona.objetivo },
      fuente,
      porZona,
      config,
    };
  }
  const banda = bandaDeCalentamiento(mainAmount, config);
  return banda ? { banda, fuente, porZona: null, config } : null;
}

/**
 * Zona MÍNIMA que tiene que tocar una serie DENTRO del calentamiento para que
 * cuente como activación, la marque el modelo o no.
 *
 * PROCEDENCIA: no es doctrina suya, es una regla de LECTURA — y por eso está
 * separada de `warmup-doctrine.ts`, que solo guarda parámetros que él calibra.
 * Z1-Z2 dentro de un calentamiento es rodaje; una serie que sube a Z3+ ya está
 * activando, se haya etiquetado `preset` o no.
 *
 * Existe porque fiarse solo de la etiqueta del modelo hace la comprobación
 * inútil: si el LLM emite el puente como `role:"warmup"` en vez de `"preset"`,
 * un detector que solo mire el rol diría "no hay activación" con la activación
 * delante. Se mira el ROL **o** la ZONA, y basta con uno.
 */
export const ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION = 3;

/** Techo de zona de lo que NO es activación (rodaje: Z1-Z2). */
export const ZONA_MAXIMA_DE_RODAJE = 2;

/**
 * Zona MÍNIMA que tiene que tocar el TEXTO de una pieza del catálogo para que se
 * le cuente una activación cuando no la declara de ninguna otra forma
 * (`contarActivaciones`, tercera señal — `warmup-picker.ts`).
 *
 * ⚠️ ES LA MISMA PREGUNTA QUE `ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION`, ESCRITA
 * CON OTRO NÚMERO. Aquí NO se elige entre los dos: hacerlo sería recalibrar su
 * doctrina, y eso lo decide el entrenador. Lo único que se hace es ponerlos uno
 * al lado del otro, con sus dos procedencias, para que la contradicción se lea
 * en vez de esconderse en dos ficheros que no se hablan:
 *
 *   · `ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION` = 3. Declara además que **Z2
 *     es rodaje, no activación** (`ZONA_MAXIMA_DE_RODAJE` = 2). Juzga lo que
 *     DEVUELVE EL MODELO en `comprobarCalentamiento`.
 *   · Este = 2. Venía del detector de piezas del CATÁLOGO
 *     (`tocaZonaDeActivacion`), donde es la red de último recurso para las 48 de
 *     182 series con `swim_role` a NULL: allí ser generoso equivocándose deja una
 *     pieza en la lista, y ser estricto equivocándose la borra.
 *
 * Con 2, una pieza cuyo texto solo toca Z2 CUENTA como que trae activación en el
 * selector, y la misma serie es RODAJE para el juez. Cuál cede —o si ninguna,
 * porque una es una lista de candidatas y la otra un veredicto— es SU decisión.
 */
export const ZONA_MINIMA_PARA_CONTAR_ACTIVACION_EN_EL_CATALOGO = 2;

/* ========================================================================== */
/* Entrada                                                                    */
/* ========================================================================== */

/** Una serie de la pieza propuesta, ya normalizada. */
export interface SerieCalentamiento {
  /** Notación legible tal y como se le va a enseñar al entrenador. */
  texto: string;
  /** Papel de la serie. */
  papel: PapelCalentamiento;
  /** Zona de la serie (`"Z1"`..`"Z8"`). `null` = no declarada. */
  zona: string | null;
  /** Metros (natación) o segundos (bici/carrera). `null` = no medida. */
  cantidad: number | null;
}

export interface EntradaComprobaciones {
  disciplineCode: DisciplinaCalentamiento;
  /** Unidad de `cantidad` y de `totalCantidad`. */
  measure: WarmupMeasureUnit;
  /** Zona del PRINCIPAL al que precede el calentamiento (`"Z4"`). */
  mainZone: string | null;
  series: readonly SerieCalentamiento[];
  /** Total de la pieza (m o s). Si falta se suma de las series. */
  totalCantidad?: number | null;
  /** Tamaño pedido/objetivo para este peldaño, si se conoce. */
  objetivo?: number | null;
  /** Banda aceptable del peldaño (`bandaDeCalentamiento`), si se conoce. */
  banda?: { min: number; max: number } | null;
  /**
   * Salvedad sobre la BANDA, en las palabras que correspondan a ESTA disciplina.
   *
   * Existe porque este aviso llegó a mentir: el texto venía cableado con los
   * números de natación («0,40 puesto frente al ~0,86 de sus datos») y salía
   * igual en bici y carrera, donde el ratio es 0,20 y el 0,86 no se ha medido
   * nunca. Un aviso con el número equivocado es peor que no avisar — es
   * precisamente la avería que este proyecto persigue. Quien conoce la config
   * es el llamante, así que la salvedad la pone él.
   */
  notaDeBanda?: string | null;
  /**
   * La banda se cruza A PROPÓSITO — y entonces el aviso pasa a ser informativo.
   *
   * Sin esto, la banda es una VERJA: todo lo que se sale se marca igual, dé
   * igual que sea un error o una decisión. Su petición del 2026-08-17 («podemos
   * generar varios calentamientos: más largos, más cortos, incluso más de
   * 2.100») necesita poder decir *«sí, me salgo, y por esto»* sin que el juez lo
   * trate como un fallo.
   *
   * El tipo vive en `warmup-doctrine.ts` junto a la PREGUNTA que deja abierta
   * (¿desaparece el techo, o solo lo cruza la fase de volumen?): esa la contesta
   * él. Aquí solo se ejecuta lo que el llamante haya declarado. Sin declaración,
   * el comportamiento es exactamente el de antes.
   */
  bandaSuperada?: DeclaracionDeBanda | null;
}

/* ========================================================================== */
/* Salida                                                                     */
/* ========================================================================== */

export type EstadoComprobacion = "ok" | "aviso" | "no_aplica";

export type ComprobacionId =
  | "piso_natacion"
  | "activacion_segun_zona"
  | "tope_activaciones"
  | "activacion_ultima"
  | "sin_tecnica"
  | "papeles_de_la_disciplina"
  | "rodaje_suave"
  | "tamano_en_banda";

export interface Comprobacion {
  id: ComprobacionId;
  estado: EstadoComprobacion;
  /** Qué se ha mirado, en una frase. */
  titulo: string;
  /** El veredicto CON el número medido (nunca "cumple" a secas). */
  detalle: string;
  /**
   * `true` si es una regla INNEGOCIABLE (doctrina dictada o número de su
   * documento) y `false` si es forma, que él puede romper. Lo usa la UI para
   * pintar distinto, y el volcado en markdown para ordenar.
   */
  dura: boolean;
}

export interface ResultadoComprobaciones {
  comprobaciones: Comprobacion[];
  /** Solo las que no pasaron, en texto plano (se cuelgan de `warnings`). */
  avisos: string[];
  /** ¿Falla alguna regla DURA? */
  incumpleAlgoDuro: boolean;
}

/* ========================================================================== */
/* Lectura de las series                                                      */
/* ========================================================================== */

/** ¿Esta serie es activación (por rol declarado o porque sube a Z3+)? */
export function esSerieDeActivacion(serie: SerieCalentamiento): boolean {
  if (serie.papel === "activacion") return true;
  const n = numeroDeZona(serie.zona);
  return n !== null && n >= ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION;
}

/**
 * Deriva las series desde los segmentos que emite el generador de natación
 * (`SwimSegmentMeta`: `role` + `text`, sin zona estructurada).
 *
 * La zona sale de la NOTACIÓN (`8x50Z2` → Z2), que es donde el generador la
 * escribe: el segmento no la lleva en un campo aparte. Se toma la MAYOR que
 * toque el texto, que es la que decide si la serie activa.
 */
export function seriesDesdeSegmentosNatacion(
  segmentos: readonly { role: string; text: string; mode?: string | null }[],
): SerieCalentamiento[] {
  return segmentos.map((seg) => {
    const zona = zonaMaximaDelTexto(seg.text);
    return {
      texto: seg.text,
      papel: papelDeSegmentoNatacion(seg.role, seg.mode ?? null, zona),
      zona,
      cantidad: metrosDelTexto(seg.text),
    };
  });
}

/** Papel de un segmento de natación a partir de su `swim_role`, modo y zona. */
export function papelDeSegmentoNatacion(
  role: string,
  mode: string | null,
  zona: string | null,
): PapelCalentamiento {
  if (role === ACTIVATION_ROLE) return "activacion";
  if (role === "drill" || mode === "tecnica") return "tecnica";
  const n = numeroDeZona(zona);
  if (n !== null && n >= ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION) return "activacion";
  if (n !== null && n > 1) return "aproximacion";
  return "entrada";
}

/**
 * Zona MAYOR que toca una notación (`"4x50Z2 r=15\""` → `"Z2"`).
 *
 * SIN `\b` delante de la Z a propósito: en SU notación la zona va PEGADA a la
 * distancia (`50Z2`), y entre `0` y `Z` no hay frontera de palabra — con `\b`
 * el detector no veía ni una sola zona de las que él escribe. También lee la
 * forma de bici (`PZ4`), que es la misma zona con la P de potencia delante.
 */
export function zonaMaximaDelTexto(texto: string): string | null {
  const matches = texto.match(/Z\s?([1-8])(?!\d)/gi);
  if (!matches || matches.length === 0) return null;
  const mayor = Math.max(
    ...matches.map((m) => Number(m.replace(/[^\d]/g, ""))).filter((n) => n > 0),
  );
  return Number.isFinite(mayor) && mayor > 0 ? `Z${mayor}` : null;
}

/**
 * Metros de una notación de natación (`"8x50Z2 r=15\""` → 400).
 *
 * DELIBERADAMENTE GROSERA y solo un RESPALDO para la comprobación de tamaño:
 * cubre las tres formas suyas (`Nx(A+B)`, `NxD`, distancia suelta) y devuelve
 * `null` si no reconoce nada. NO sustituye al parser (`lib/workouts/`): cuando
 * el llamante tenga la estructura parseada debe pasar `totalCantidad` con el
 * número de `summarizeWorkload`, que es el bueno.
 *
 * Las tres pasadas marcan lo que consumen para no contar dos veces el mismo
 * número (el `25` de un `4x(25+25)` no puede volver a sumar como distancia
 * suelta), y los descansos (`r=15"`, `c/1'10`) se descartan mirando lo que
 * viene justo antes.
 */
export function metrosDelTexto(texto: string): number | null {
  let total = 0;
  let visto = false;
  const consumido: Array<[number, number]> = [];
  const yaContado = (idx: number) => consumido.some(([a, b]) => idx >= a && idx < b);
  let m: RegExpExecArray | null;

  // 1. `Nx(A+B)` — su forma compuesta: la suma de dentro, N veces.
  const compuesto = /(\d{1,3})\s*[x×]\s*\(([^)]*)\)/gi;
  while ((m = compuesto.exec(texto)) !== null) {
    const dentro = [...m[2].matchAll(/(\d{2,4})/g)].map((g) => Number(g[1]));
    if (dentro.length === 0) continue;
    total += Number(m[1]) * dentro.reduce((a, b) => a + b, 0);
    visto = true;
    consumido.push([m.index, m.index + m[0].length]);
  }

  // 2. `NxD` — sin `\b` final: la zona va pegada (`8x50Z2`).
  const conRepes = /(\d{1,3})\s*[x×]\s*(\d{2,4})/gi;
  while ((m = conRepes.exec(texto)) !== null) {
    if (yaContado(m.index)) continue;
    total += Number(m[1]) * Number(m[2]);
    visto = true;
    consumido.push([m.index, m.index + m[0].length]);
  }

  // 3. Distancias sueltas que no sean un descanso (`r=`, `R=`, `c/`).
  const sueltas = /(\d{2,4})/g;
  while ((m = sueltas.exec(texto)) !== null) {
    if (yaContado(m.index)) continue;
    const antes = texto.slice(Math.max(0, m.index - 3), m.index);
    if (/[rR]\s*=\s*$|c\s*\/\s*$|[x×]\s*$/.test(antes)) continue;
    const n = Number(m[1]);
    if (n < 25 || n % 25 !== 0) continue;
    total += n;
    visto = true;
    consumido.push([m.index, m.index + m[0].length]);
  }

  return visto && total > 0 ? total : null;
}

/* ========================================================================== */
/* Las comprobaciones                                                         */
/* ========================================================================== */

/**
 * Ejecuta la doctrina sobre una pieza propuesta. PURA.
 *
 * El orden es el de `ajustarCalentamiento`: primero ZONA (doctrina dictada),
 * después tamaño (medida estadística). Así el entrenador lee primero lo que no
 * se negocia.
 */
export function comprobarCalentamiento(
  entrada: EntradaComprobaciones,
): ResultadoComprobaciones {
  const { disciplineCode, measure, mainZone, series } = entrada;
  const esNatacion = disciplineCode === "natacion";
  const comprobaciones: Comprobacion[] = [];

  const activaciones = series.filter(esSerieDeActivacion);
  const total =
    entrada.totalCantidad ??
    (series.some((s) => s.cantidad != null)
      ? series.reduce((acc, s) => acc + (s.cantidad ?? 0), 0)
      : null);
  const unidad = measure === "meters" ? "m" : "s";

  /* ── 1. ZONA: ¿lleva activación quien la pide, y no la lleva quien no? ──── */
  const quiere = pideActivacion(mainZone);
  const etiqueta = nombrePapel("activacion", disciplineCode);
  if (quiere === null) {
    comprobaciones.push({
      id: "activacion_segun_zona",
      estado: "no_aplica",
      dura: true,
      titulo: `${cap(etiqueta)} según la zona del principal`,
      detalle:
        "El principal no declara zona: no se juzga la activación. Sin saber qué viene detrás no se puede decidir, y suponer Z1 le quitaría al calentamiento algo que nadie ha dicho que sobre.",
    });
  } else if (quiere) {
    comprobaciones.push({
      id: "activacion_segun_zona",
      estado: activaciones.length > 0 ? "ok" : "aviso",
      dura: true,
      titulo: `${cap(etiqueta)} según la zona del principal`,
      detalle:
        activaciones.length > 0
          ? `El principal va en ${mainZone} (Z2+ pide ${etiqueta}) y la pieza trae ${activaciones.length}: ${activaciones
              .map((s) => `«${s.texto}»`)
              .join(", ")}.`
          : `El principal va en ${mainZone} (Z2+ pide ${etiqueta}) y la pieza NO trae ninguna serie que suba de Z${ZONA_MAXIMA_DE_RODAJE}. Se entraría en frío al esfuerzo.`,
    });
  } else {
    comprobaciones.push({
      id: "activacion_segun_zona",
      estado: activaciones.length === 0 ? "ok" : "aviso",
      dura: true,
      titulo: `${cap(etiqueta)} según la zona del principal`,
      detalle:
        activaciones.length === 0
          ? `El principal va en ${mainZone}: Z1 no lleva ${etiqueta}, y la pieza no trae ninguna. Correcto.`
          : `El principal va en ${mainZone} y Z1 NO lleva ${etiqueta}: sobran ${activaciones.length} serie(s) — ${activaciones
              .map((s) => `«${s.texto}»`)
              .join(", ")}. No hay salto que preparar.`,
    });
  }

  /* ── 2. Nunca tres activaciones ─────────────────────────────────────────── */
  comprobaciones.push({
    id: "tope_activaciones",
    estado: activaciones.length <= MAX_SERIES_ACTIVACION ? "ok" : "aviso",
    dura: true,
    titulo: `Como mucho ${MAX_SERIES_ACTIVACION} series de ${etiqueta}`,
    detalle:
      activaciones.length <= MAX_SERIES_ACTIVACION
        ? `${activaciones.length} de ${MAX_SERIES_ACTIVACION}.`
        : `${activaciones.length} series de ${etiqueta}: en dos temporadas nunca escribió más de ${MAX_SERIES_ACTIVACION}.`,
  });

  /* ── 3. La activación, la última (AVISO, no veto) ───────────────────────── */
  const ordenAvisos = checkSeriesOrder(
    series.map((s) => ({ swimRole: esSerieDeActivacion(s) ? ACTIVATION_ROLE : "warmup" })),
  ).filter((w) => w.code === "activacion_no_final");
  comprobaciones.push({
    id: "activacion_ultima",
    estado: activaciones.length === 0 ? "no_aplica" : ordenAvisos.length === 0 ? "ok" : "aviso",
    dura: false,
    titulo: `La ${etiqueta} va la última`,
    detalle:
      activaciones.length === 0
        ? `La pieza no trae ${etiqueta}: no hay orden que juzgar.`
        : ordenAvisos.length === 0
          ? `La ${etiqueta} cierra la pieza, como en 22 de sus 23 calentamientos medidos.`
          : `${ordenAvisos[0].message} Ojo: su escalera de los sábados (50→100→200→400) rompe este orden en 1 de cada 6 y ES legítima — esto avisa, no veta.`,
  });

  /* ── 4. Piso de metros (solo natación) ──────────────────────────────────── */
  if (esNatacion) {
    comprobaciones.push({
      id: "piso_natacion",
      estado: total == null ? "no_aplica" : total >= WARMUP_VOLUME_FLOOR_M ? "ok" : "aviso",
      dura: true,
      titulo: `Piso de ${WARMUP_VOLUME_FLOOR_M} m`,
      detalle:
        total == null
          ? "No se ha podido medir el metraje de la pieza."
          : total >= WARMUP_VOLUME_FLOOR_M
            ? `${total} m ≥ ${WARMUP_VOLUME_FLOOR_M} m (umbral-natacion-z4.md §5).`
            : `${total} m por debajo del piso de ${WARMUP_VOLUME_FLOOR_M} m de su metodología (umbral-natacion-z4.md §5).`,
    });
  }

  /* ── 5. Bici y carrera NO llevan técnica ────────────────────────────────── */
  if (!esNatacion) {
    const tecnicas = series.filter((s) => s.papel === "tecnica");
    comprobaciones.push({
      id: "sin_tecnica",
      estado: tecnicas.length === 0 ? "ok" : "aviso",
      dura: true,
      titulo: "Sin técnica",
      detalle:
        tecnicas.length === 0
          ? "Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido)."
          : `${tecnicas.length} serie(s) de técnica en ${disciplineCode}: en su histórico eso no existe (0 de 147 en bici, 1 de 228 en carrera).`,
    });

    /* ── 6. Sus DOS papeles, 1,5 tramos de media ──────────────────────────── */
    const entradas = series.filter((s) => !esSerieDeActivacion(s) && s.papel !== "tecnica");
    const papelesOk =
      entradas.length >= 1 &&
      series.length <= 3 &&
      (quiere === true ? activaciones.length >= 1 : true);
    comprobaciones.push({
      id: "papeles_de_la_disciplina",
      estado: papelesOk ? "ok" : "aviso",
      dura: false,
      titulo: "Entrada + aproximación, 1,5 tramos de media",
      detalle: papelesOk
        ? `${series.length} tramo(s): ${series.map((s) => nombrePapel(s.papel, disciplineCode)).join(" + ")}.`
        : `${series.length} tramo(s) (${series
            .map((s) => nombrePapel(s.papel, disciplineCode))
            .join(" + ")}): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación.`,
    });
  }

  /* ── 7. Lo que no activa, va suave ──────────────────────────────────────── */
  const duras = series.filter((s) => {
    if (esSerieDeActivacion(s)) return false;
    const n = numeroDeZona(s.zona);
    return n !== null && n > ZONA_MAXIMA_DE_RODAJE;
  });
  comprobaciones.push({
    id: "rodaje_suave",
    estado: duras.length === 0 ? "ok" : "aviso",
    dura: false,
    titulo: `El rodaje se queda en Z1-Z${ZONA_MAXIMA_DE_RODAJE}`,
    detalle:
      duras.length === 0
        ? `Todo lo que no es ${etiqueta} va en zona de rodaje.`
        : `${duras.length} serie(s) de rodaje por encima de Z${ZONA_MAXIMA_DE_RODAJE}: ${duras
            .map((s) => `«${s.texto}» (${s.zona})`)
            .join(", ")}.`,
  });

  /* ── 8. Tamaño dentro de la banda del peldaño ───────────────────────────── */
  const banda = entrada.banda ?? null;
  if (banda && total != null) {
    const dentro = total >= banda.min && total <= banda.max;
    // LA BANDA COMO VALOR POR DEFECTO, NO COMO VERJA. Si el llamante ha
    // declarado que se sale a propósito —y en la dirección en la que se sale—,
    // esto INFORMA en vez de reprochar. El número se sigue enseñando: él quiere
    // enterarse de que se ha salido, lo que no quiere es que se le llame error.
    const cruce = cruceDeclarado(entrada.bandaSuperada, banda, total);
    const haciaDonde = cruce.direccion === "por_debajo" ? "por debajo" : "por encima";
    comprobaciones.push({
      id: "tamano_en_banda",
      estado: dentro || cruce.cubierto ? "ok" : "aviso",
      dura: false,
      titulo: "Tamaño para este peldaño",
      detalle: dentro
        ? `${total} ${unidad} dentro de la banda [${banda.min}, ${banda.max}] ${unidad}${
            entrada.objetivo != null ? ` (objetivo ${entrada.objetivo} ${unidad})` : ""
          }.`
        : cruce.cubierto
          ? `${total} ${unidad} se sale ${haciaDonde} de tu banda normal [${banda.min}, ${banda.max}] ${unidad}, y es A PROPÓSITO: ${entrada.bandaSuperada!.motivo}`
          : `${total} ${unidad} fuera de la banda [${banda.min}, ${banda.max}] ${unidad}. ${
              entrada.notaDeBanda ??
              "Ojo: el ratio que define esta banda es un parámetro suyo sin calibrar, así que este aviso puede ser del ratio y no de la pieza."
            }`,
    });
  } else {
    comprobaciones.push({
      id: "tamano_en_banda",
      estado: "no_aplica",
      dura: false,
      titulo: "Tamaño para este peldaño",
      detalle:
        total == null
          ? "No se ha podido medir el tamaño de la pieza."
          : "No consta el tamaño del principal: no hay banda contra la que medir.",
    });
  }

  const avisos = comprobaciones
    .filter((c) => c.estado === "aviso")
    .map((c) => `${c.titulo}: ${c.detalle}`);

  return {
    comprobaciones,
    avisos,
    incumpleAlgoDuro: comprobaciones.some((c) => c.dura && c.estado === "aviso"),
  };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
