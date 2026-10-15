/**
 * LA MATRIZ DE UNA CELDA, VISTA DESDE EL CATÁLOGO — el puente que faltaba.
 *
 * ── Por qué existe este fichero ─────────────────────────────────────────────
 * `lib/workouts/cell-matrix.ts` construye el esqueleto de una matriz y
 * `lib/workouts/composition.ts` sabe leer la forma de un entreno suyo. Los dos
 * están escritos, medidos y con test… y el 2026-08-15 **ninguno de los dos tenía
 * un solo llamante fuera de `scripts/eval/` y sus propios tests**. Es el fallo
 * que este repositorio repite: una regla que se calcula, se documenta y no la
 * ejecuta nadie desde el producto.
 *
 * Este módulo es la puerta. Coge lo que el catálogo YA tiene —los peldaños de
 * una celda, con su texto y su estructura guardada— y devuelve la matriz que le
 * corresponde, lista para pintar. No escribe nada, no llama al LLM y no tiene
 * dependencias de red: todo lo que hace es aritmética sobre entrenos suyos.
 *
 * ── LOS PARÁMETROS SALEN DE SUS ENTRENOS, NO DE AQUÍ ────────────────────────
 * `buildCellMatrixSkeleton` necesita cuatro números que son DOCTRINA: el grano
 * de la pieza (`quantum`), la pieza más corta que sigue estando en la zona
 * (`minPiece`), el tramo continuo más largo admisible (`maxPiece`) y el tope de
 * repeticiones. Los scripts de eval los escribían a mano —`minPiece: 100` para
 * Z3, `50` para Z4, `maxPiece: 800`— con un comentario justificándolos. Eso es
 * exactamente lo que él ha prohibido: los parámetros de doctrina los calibra él.
 *
 * Aquí no se elige ninguno: **se MIDEN de sus propios peldaños en esa misma
 * celda**, que es el único sitio donde su criterio ya está escrito. La pieza más
 * corta que él escribe en natación·Z4 es su piso; la más larga, su techo. Y cada
 * número viaja con su `procedencia` para que la pantalla pueda decir de dónde
 * salió: un parámetro sin procedencia es un número inventado con buena letra.
 *
 * ── LOS TRES EJES, Y DE DÓNDE SALE CADA LÍMITE (reescrito 2026-08-16) ───────
 * Hasta hoy los límites de la rejilla eran convenciones de ingeniería o
 * mediciones convertidas en techo, y la matriz salía truncada por los tres
 * lados. Ahora:
 *
 *   · FILAS (continuidad) — el eje va ANCLADO en las continuidades de sus
 *     propios peldaños; `DEFAULT_CONTINUITY_TARGETS` solo RELLENA los huecos que
 *     dejan. Antes mandaba la rejilla por defecto (1/12 → 1) y **cuatro de los
 *     diez peldaños de su celda de carrera·Z3·N5 no tenían fila, la semilla
 *     incluida**. Ver `continuityTargetsFromAnchors`.
 *   · PIEZA (techo de tramo continuo) — manda el tope DOCTRINAL de la zona
 *     (`continuousCapFor`, ya exportado de `lib/ai/rung-generator.ts`) y, si él
 *     escribe algo aún más largo, gana lo suyo CON aviso. Antes era «su pieza
 *     más larga» a secas, así que la matriz no podía proponer nada más continuo
 *     de lo que él ya había escrito aunque su propio documento lo permitiera: la
 *     medición se había convertido en techo.
 *   · VOLUMEN (columnas) — el eje sube por el escalón del nivel y se DETIENE en
 *     el techo del nivel, que es el volumen de la misma celda en N+1 y lo mide
 *     la server action (aquí no hay base de datos). Ver `techoVolumen`.
 *
 * Lo que estos anclajes NO hacen: sesgar las casillas hacia sus formas. El
 * relleno sigue proponiendo formas que él no ha escrito nunca —variedad, que es
 * el objetivo declarado del catálogo— y esas casillas se MARCAN (`✎`) para que
 * él sepa qué es nuevo, no se penalizan ni se ordenan detrás.
 *
 * ── LA COMPROBACIÓN QUE DE VERDAD IMPORTA ───────────────────────────────────
 * `semillaEnLaMatriz` responde a una pregunta que hasta ahora nadie hacía:
 * ¿cabe SU entreno en la rejilla que se ha construido para él? Cuando se probó
 * a mano (2026-08-14, dos entrenos suyos de 1800 m) la respuesta fue que no en
 * los dos casos. Una matriz que no contiene su semilla no es la matriz de esa
 * celda: es otra celda con el mismo volumen. Por eso el resultado lo dice
 * siempre, y en la pantalla se ve.
 */

import {
  COACH_CALENDAR_STEP_RATIO,
  DEFAULT_STEP_RATIO,
  DESCANSO_MATCH,
  FILAS_MINIMAS,
  NIVELES,
  STEP_RATIO_BY_LEVEL,
  VOLUME_TOLERANCE,
  buildCellMatrixSkeleton,
  descansoRelativoDeMedida,
  esCompuesta,
  esTopeDeHueco,
  firmaVisibleDeCasilla,
  filasDesdeAnclas,
  mismaBandaDeFila,
  mismaFila,
  motivoDeHueco,
  notacionDeCasilla,
  stepRatioForLevel,
  textoDeHueco,
  volumeSteps,
  type CellMatrixSkeleton,
  type FilaObjetivo,
  type MatrixCell,
  type MotivoDeHueco,
  type RasgosDeFila,
  type StepRatioByLevel,
  type StepVolume,
} from "@/lib/workouts/cell-matrix";
import { DEFAULT_MAX_REPS, notacionDeDosis, notacionDeVolumen } from "@/lib/workouts/grano";
import {
  DEFAULT_POOL_LENGTH_M,
  continuousCapFor,
  hasClimbContext,
} from "@/lib/ai/rung-generator";
import {
  anclasDeCelda,
  repartoDeFormas,
  type RepartoDeFormas,
} from "@/lib/library/anclas-de-celda";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import {
  procedenciaDeCelda,
  vozDeCelda,
  type ProcedenciaDeCelda,
} from "@/lib/library/procedencia-de-celda";
import { readComposition, type UnidadDePieza } from "@/lib/workouts/composition";
import { partesBajoPiso, pisoDescansoDeCelda, salidasBajoPiso } from "@/lib/workouts/piso-descanso";
import { acotadoDeDescanso } from "@/lib/workouts/repertorio-de-descanso";
import { formatNumber } from "@/lib/format";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";

/* ========================================================================== */
/* Entradas y salidas                                                         */
/* ========================================================================== */

/** Un peldaño del catálogo, tal como sale de `workouts`. */
export interface PeldanoDeCelda {
  /** `workouts.id`. */
  id: number;
  /** `workouts.description` — su notación. */
  texto: string;
  /** `workouts.structure` tal cual viene de la base (jsonb, puede ser nulo). */
  structure: unknown;
  /**
   * `workouts.variation_index`, si quien construye la matriz lo sabe.
   *
   * No hace falta para NINGÚN cálculo: es solo el ancla `#peldano-N` que ya
   * pinta `components/library/block-ladder-view.tsx`, y con ella la rejilla
   * puede enlazar cada casilla suya con el peldaño de la escalera que está
   * justo encima en la misma pantalla. Sin él la casilla se marca igual y
   * enseña el `workouts.id`, pero no enlaza: **un índice no se deduce de la
   * posición en el array**, porque los `variation_index` pueden tener huecos y
   * un ancla inventada apunta al peldaño equivocado sin decirlo.
   */
  indice?: number | null;
  /**
   * `workouts.source` TAL CUAL viene de la base. Se normaliza al leerlo
   * (`asWorkoutSource`), no aquí: en BD siguen vivos valores del vocabulario
   * viejo y traducirlos es cosa de `version-lineage.ts`.
   *
   * ── POR QUÉ ESTE CAMPO TIENE QUE VIAJAR (2026-08-29) ─────────────────────
   * La rejilla mide sus parámetros de los peldaños que hay en la celda y luego
   * los redacta en segunda persona: «la repetición más corta que ESCRIBES en
   * esta celda», «TU repetición más larga». Sin `source` esa frase se escribía
   * SIEMPRE, también cuando ningún peldaño lo había escrito él — y entonces la
   * pantalla le atribuye material que no es suyo.
   *
   * Medido ese día sobre los 3.416 peldaños del catálogo (paginado, contrastado
   * con `count: exact`): **150 de las 475 rejillas tienen algún peldaño que él
   * no escribió, y 122 no tienen NI UNO suyo** — natación·Z1 entera, sus 20
   * rejillas, es `machine_generated`. La etiqueta existía desde el 2026-08-13 y
   * la pantalla no la leía.
   *
   * Ausente (`undefined`) NO significa «suyo»: significa que quien construyó la
   * matriz no lo declaró, y eso se trata como `unknown`. Es la misma lección de
   * `version-lineage.ts`: NULL nunca quiso decir «suyo», quería decir «nadie lo
   * apuntó».
   */
  source?: string | null;
}

/* -------------------------------------------------------------------------- */
/* QUIÉN ESCRIBIÓ EL MATERIAL DE ESTA CELDA                                    */
/* -------------------------------------------------------------------------- */

// El censo y la voz viven en `lib/library/procedencia-de-celda.ts` — puro, sin
// nada de servidor— y se reexportan desde aquí, que es donde se usan. El porqué
// del fichero aparte está en su cabecera: `crecer-rejilla.ts` necesita `vozDeCelda`
// y también lo importa un componente de CLIENTE, así que traerlo de este módulo
// arrastraba `lib/auth.ts` (`server-only`) al bundle del navegador.
export { procedenciaDeCelda, vozDeCelda, type ProcedenciaDeCelda } from "@/lib/library/procedencia-de-celda";

/**
 * Un número de doctrina CON de dónde sale. La procedencia no es cosmética: es
 * lo que la pantalla enseña para que él pueda contradecirla.
 */
export interface ValorConProcedencia<T> {
  valor: T;
  procedencia: string;
}

export interface ParametrosDeMatriz {
  /** Grano de la pieza. En natación, la piscina. */
  quantum: ValorConProcedencia<number>;
  /** Pieza más corta admitida. */
  minPiece: ValorConProcedencia<number>;
  /** Tramo continuo más largo admitido. */
  maxPiece: ValorConProcedencia<number>;
  /** Doctrina §2.2: menos de 30 repeticiones. */
  maxReps: ValorConProcedencia<number>;
  /** Cuánto sube el volumen de una columna a la siguiente, en tanto por uno. */
  escalon: ValorConProcedencia<number>;
  /** Cuántas filas propone el eje de continuidad, y de dónde sale cada una. */
  filas: ValorConProcedencia<number>;
  /**
   * Hasta dónde puede subir la dosis dentro de este nivel. `null` = sin techo,
   * y la procedencia dice por qué (no hay N+1, o nadie lo ha buscado).
   */
  techoVolumen: ValorConProcedencia<number | null>;
}

/**
 * ¿CABE CADA PELDAÑO SUYO EN LA REJILLA? La pregunta del eje de filas, contada.
 *
 * Es la métrica del defecto que se arregló el 2026-08-16: en su celda de
 * carrera·Z3·desarrollo_activar·N5 la respuesta era 6 de 10, y entre los cuatro
 * que faltaban estaba la propia semilla.
 */
export interface ContencionDeLaCelda {
  /** Peldaños suyos con volumen medible en la zona (los que pueden tener fila). */
  medibles: number;
  /**
   * De ésos, cuántos tienen FILA en la rejilla. Es lo que el anclaje promete y
   * lo único que depende de este arreglo.
   */
  conFila: number;
  /**
   * Cuántos tienen además una casilla NO VACÍA con su forma en la columna base.
   *
   * OJO A LO QUE ESTA CIFRA NO MIRA: el VOLUMEN. Sale de `ubicarSemilla`, que
   * para la semilla no necesita comprobarlo (el volumen de la columna base ES el
   * de la semilla, por construcción), y por eso para los DEMÁS peldaños se queda
   * corta de exigencia. Medido en el bloque 21 el 2026-08-17: dice **10 de 10**
   * cuando solo dos de sus diez peldaños tienen de verdad la dosis de la columna
   * base — los otros ocho miden 3.000, 3.060 o 3.600 s. Se lee como contención
   * perfecta y no lo es.
   *
   * La cifra estricta —forma Y dosis, en cualquier columna— es `conCasilla`. Ésta
   * se conserva porque hay avisos y tests colgando de ella y porque responde a
   * otra pregunta («¿hay sitio para esta forma a la dosis de partida?»), pero no
   * es la que hay que enseñar como «cuántos entrenos suyos están en la rejilla».
   */
  conCasillaEnBase: number;
  /**
   * De ésos, cuántos tienen casilla en ALGUNA columna de la rejilla — que es la
   * pregunta que la rejilla entera pretende responder desde que es una tabla y
   * no una lista. Es ≥ `conCasillaEnBase` y ≤ `conFila`, y las tres cifras
   * miden cosas distintas: fila = «hay sitio para su forma»; casilla en base =
   * «y además a la dosis de partida»; casilla = «y además a la dosis que él le
   * puso».
   */
  conCasilla: number;
  /** `workouts.id` sin fila. Vacío = el eje de filas contiene toda su escalera. */
  sinFila: number[];
  /** `workouts.id` sin NINGUNA casilla en la rejilla, con o sin fila. */
  sinCasilla: number[];
}

export interface MedidaDeSemilla {
  workoutId: number;
  texto: string;
  /** Volumen en zona, en `unidad`. Es la columna base de la matriz. */
  volumen: number;
  unidad: "m" | "s";
  /** La coordenada de FILA de este entreno (1 / piezas efectivas). */
  continuidad: number;
  /** Trozos en zona. */
  piezas: number;
  /**
   * ¿ESCRIBIÓ ÉL el entreno del que parte la rejilla? La pantalla abre con
   * «partiendo de tu entreno», y eso solo se puede decir cuando es verdad: la
   * columna base puede salir de un peldaño propuesto por la IA. Ver
   * `PeldanoDeCelda.source`.
   */
  suya: boolean;
  /**
   * Volumen que lee `readComposition`, cuando NO coincide con el medido. Es el
   * 3,7% de herencia de zona que `composition.ts` documenta como límite
   * conocido; se expone en vez de esconderse porque cambia qué casilla es la
   * suya.
   */
  volumenSegunComposicion?: number;
}

/** Dónde cae una casilla en la rejilla: 1-indexado, como se lee en pantalla. */
export interface CoordenadaCasilla {
  fila: number;
  col: number;
}

/* -------------------------------------------------------------------------- */
/* CADA PELDAÑO SUYO EN SU CASILLA                                             */
/* -------------------------------------------------------------------------- */

/**
 * Un peldaño suyo YA MEDIDO: lo justo que hace falta para buscarle casilla.
 *
 * Se separa de `PeldanoDeCelda` a propósito: ubicar es geometría sobre dos
 * números (volumen y continuidad) y no debe volver a parsear nada. Así
 * `ubicarPeldanos` se puede probar sin parser, sin catálogo y sin base de datos,
 * y la medida se hace UNA vez —`medirPeldanos`— en vez de una por consulta.
 */
export interface PeldanoMedido {
  id: number;
  /** `workouts.description`. Va aquí para poder decir CUÁL falla sin volver a leer. */
  texto: string;
  /** Volumen en zona, en la unidad de la celda. */
  volumen: number;
  /** 1 / piezas efectivas — la coordenada de FILA (`shapeContinuity`). */
  continuidad: number;
  /** `workouts.variation_index`, si se sabe. Solo para enlazar. */
  indice?: number | null;
  /**
   * ¿LO ESCRIBIÓ ÉL? `esDelEntrenador(source)` — tecleado, dictado o transcrito de
   * su material. `coach_approved` NO cuenta: eso es contenido de máquina que él
   * dejó pasar, y ésa es justo la distinción que `version-lineage.ts` existe
   * para no perder.
   *
   * Va en el peldaño MEDIDO y no solo en el de entrada porque quien pinta —la
   * casilla de la rejilla— recibe `PeldanoEnLaMatriz`, que hereda de aquí. Sin
   * este campo la pantalla llamaba «entrenos tuyos» a los 395 peldaños de
   * máquina y a los 22 sin determinar del catálogo.
   */
  suyo: boolean;
  /**
   * LOS TRES RASGOS DE SU FILA (2026-08-19). `continuidad` se conserva y es
   * exactamente `rasgos.continuidad`: el mismo número escrito dos veces para no
   * romper a quien ya lo lee, no dos medidas que puedan divergir.
   *
   * Desde la revisión de doctrina de esa fecha la fila es DENSIDAD, no tamaño
   * de trozo, y con la continuidad sola no se puede decidir en qué fila cae un
   * peldaño: sus diez `10x2'Z4` de carrera·Z4·activar tienen la MISMA
   * continuidad y son diez filas distintas.
   */
  rasgos: RasgosDeFila;
}

/**
 * POR QUÉ un peldaño suyo se queda sin casilla. Es un código y no solo un texto
 * porque una pantalla o un test que quiera separar los casos no debería tener
 * que buscar una subcadena en castellano.
 *
 * Los cinco son distintos y ninguno se puede leer como los otros:
 *   · `sin_medida`     — no se sabe cuánto lleva en la zona: ni entra a la
 *                        geometría. Es el ÚNICO que no habla de la rejilla sino
 *                        del entreno, y por eso va el primero de la lista: los
 *                        otros cuatro presuponen que hay dos números con los
 *                        que buscar sitio, y aquí no los hay.
 *   · `sin_fila`       — el eje de continuidad no tiene fila para su forma.
 *   · `fila_vacia`     — hay fila suya, pero ninguna columna produjo casilla ahí.
 *   · `otra_forma`     — hay fila y casilla, pero la casilla NO es su forma.
 *   · `volumen_fuera`  — hay fila y su forma, pero a ninguna dosis del eje.
 */
export type MotivoSinCasilla =
  | "sin_medida"
  | "sin_fila"
  | "fila_vacia"
  | "otra_forma"
  | "volumen_fuera";

export interface PeldanoEnLaMatriz extends PeldanoMedido {
  /** Su casilla en la rejilla, 1-indexada. `null` = la rejilla no lo contiene. */
  casilla: CoordenadaCasilla | null;
  /** El código del fallo, o `null` cuando SÍ tiene casilla. */
  codigo: MotivoSinCasilla | null;
  /**
   * El motivo en castellano y concreto, o `null` cuando tiene casilla. Un
   * `null` mudo no vale: si la rejilla no puede representar un entreno suyo,
   * eso es información de primera y hay que poder leerla sin depurar.
   */
  motivo: string | null;
  /**
   * OTROS peldaños suyos que reclaman ESTA MISMA casilla. Vacío es lo normal.
   *
   * No se arbitra: los dos son suyos y los dos encajan según la vara con la que
   * la rejilla mide, así que elegir uno escondería el otro. Cuando pasa, lo que
   * hay debajo casi siempre es que **la rejilla no distingue dos formas suyas**
   * —el caso medido del bloque 21, donde `6x8'` y `4x12'` miden los dos 2.880 s
   * y continuidad 1,000 porque su notación no anota el descanso entre
   * repeticiones y el aplanado los funde en un solo tramo continuo.
   */
  disputaCon: number[];
}

/**
 * Una casilla en blanco, con su coordenada y su motivo ya redactado.
 *
 * El texto viaja HECHO (no solo el `MotivoDeHueco`) para que la pantalla y los
 * avisos digan literalmente lo mismo: es la misma razón por la que
 * `notacionDeCasilla` vive en `cell-matrix.ts` y no en el componente.
 */
export interface HuecoUbicado extends CoordenadaCasilla {
  motivo: MotivoDeHueco;
  /** El motivo en su idioma, sin punto final. Ver `textoDeHueco`. */
  texto: string;
  /** ¿Choca con un tope suyo? Solo entonces la casilla lo enseña. */
  esTope: boolean;
}

export interface MatrizCeldaOk {
  medible: true;
  semilla: MedidaDeSemilla;
  /**
   * DE QUIÉN ES EL MATERIAL con el que se ha levantado esta rejilla.
   *
   * La pantalla lo necesita entero y no peldaño a peldaño: la frase que hay que
   * poder escribir es «los 3 entrenos de esta celda los propuso la IA», y eso
   * no se puede componer mirando una casilla.
   */
  procedencia: ProcedenciaDeCelda;
  parametros: ParametrosDeMatriz;
  /** Una entrada por columna, con su incremento pedido y el conseguido. */
  pasos: StepVolume[];
  esqueleto: CellMatrixSkeleton;
  /**
   * La casilla que ocupa SU propio entreno, o `null` si la rejilla no tiene
   * sitio para él. Ver el docblock del módulo.
   */
  semillaEnLaMatriz: CoordenadaCasilla | null;
  /**
   * TODOS sus peldaños, cada uno con su casilla o con el motivo de no tenerla.
   *
   * Es lo que convierte la rejilla en una tabla de verdad: hasta el 2026-08-17
   * la matriz solo sabía localizar UNA casilla suya (`semillaEnLaMatriz`, y
   * además únicamente en la columna base), así que de sus diez peldaños nueve
   * eran invisibles en su propio mapa. Su corrección, viendo la pantalla: «la
   * escalera ya está dentro de la rejilla; la escalera es la interpretación de
   * la nueva rejilla». Para que eso sea cierto hay que poder marcarla entera.
   *
   * Va en el mismo orden en que llegan los peldaños (el de `variation_index`).
   */
  peldanosUbicados: PeldanoEnLaMatriz[];
  /** Las distancias de repetición que él escribe en esta celda, ordenadas. */
  vocabulario: number[];
  /**
   * Casillas cuya pieza NO está en su vocabulario de esta celda.
   *
   * `buildCellMatrixSkeleton` solo sabe de un mínimo, un máximo y un grano, y
   * con eso propone cualquier múltiplo intermedio: en natación·Z6, donde él
   * escribe 25, 50 y 100, la rejilla saca un `11x75` porque 75 cae entre medias.
   * Es el mismo fallo que `composition.ts` documenta al justificar
   * `allowedPieces` («75 no es una distancia que el entrenador escribe en Z4»).
   *
   * Se marca, NO se rechaza. Su doctrina de variedad es explícita: lo generado
   * puede diferir de lo que él prescribe siempre que sea de la familia, y la
   * FORMA se informa, no se veta. Lo innegociable —volumen, piso de descanso,
   * ley dura— es otra cosa y va aparte.
   */
  casillasFueraDeVocabulario: CoordenadaCasilla[];
  /**
   * LAS CASILLAS EN BLANCO, cada una con por qué lo está.
   *
   * Su encargo: «son huecos que le faltan al entrenador por rellenar», no
   * fallos. La pantalla los invita a escribir, y solo cuando el hueco choca con
   * un tope suyo (`esTopeDeHueco`) enseña el motivo — en su idioma y con la
   * cifra: «pediría trozos de 125 m y el más largo de esta celda son 100 m».
   *
   * Se calcula para TODAS las casillas nulas, tengan tope o no: la clase es lo
   * que decide el tono, y decidirlo en la pantalla obligaría a repetir aquí los
   * topes de la doctrina. Va indexado 1 como el resto de coordenadas.
   */
  huecos: HuecoUbicado[];
  /** Cuántos peldaños suyos se han podido leer para medir el vocabulario. */
  peldanosLeidos: number;
  peldanosTotales: number;
  /** Cuántos de sus peldaños tienen fila en la rejilla. Ver `ContencionDeLaCelda`. */
  contencion: ContencionDeLaCelda;
  /** Todo lo que hay que decir, ya deduplicado (esqueleto + columnas + éste). */
  avisos: string[];
  /**
   * DONDE LA REJILLA HA ELEGIDO POR ÉL. Vacío = no ha elegido nada.
   *
   * Su tabla pieza → salida sale de contar sus peldaños, y casi siempre hay una
   * mayoría clara (cuota media del 97,1% sobre los 167 grupos celda×pieza del
   * catálogo). Pero cuando dos salidas suyas van a la MISMA cuenta ya no hay
   * nada que contar, y quedarse con una es **una elección de la app** — hecha
   * con un parámetro que escribió un agente y que él no ha aprobado
   * (`DESEMPATE_DE_SALIDA` en `lib/library/anclas-de-celda.ts`).
   *
   * Esto existe para que la pantalla lo diga. Sin ello la casilla pinta `C/1’`
   * con exactamente la misma cara tanto si él lo escribe nueve de nueve veces
   * como si empata a dos con `C/1’15` y hemos partido nosotros — y servir lo
   * segundo como si fuera lo primero es la misma avería que este repositorio ya
   * tiene catalogada con otro nombre: un dato de la app vestido de dato suyo.
   *
   * Hoy hay UN empate en todo el catálogo (natación · Z6 · desarrollo_habilidad
   * · N6, la pieza de 50). Que sea uno no lo hace menos grave: es una casilla
   * que él mira y que le miente.
   */
  empatesDeSalida: EmpateDeSalida[];
}

/** Una pieza cuya salida empataba y la partió la app. Ver `empatesDeSalida`. */
export interface EmpateDeSalida {
  /** La pieza (metros o segundos, la unidad de la celda). */
  pieza: number;
  /** La salida que la app ha puesto, en segundos. */
  elegida: number;
  /** Todas las que empataban, de menor a mayor. Las escribió TODAS él. */
  empatadas: number[];
  /** Cuántas veces aparece cada una de las empatadas. */
  veces: number;
  /** Cuántas veces escribe esa pieza con salida en esta celda. */
  apariciones: number;
}

export interface MatrizCeldaNoMedible {
  medible: false;
  /** En castellano y concreto: qué ha faltado exactamente. */
  motivo: string;
}

export type MatrizCelda = MatrizCeldaOk | MatrizCeldaNoMedible;

export interface EntradaMatrizCelda {
  disciplina: DisciplineCode;
  /** Zona de la celda, p.ej. `"Z4"`. */
  zona: string;
  /** Nivel de la celda, N1..N10. Es quien elige el escalón del eje de volumen. */
  nivel: number;
  /** El peldaño del que se parte: su volumen en zona es la columna base. */
  semilla: PeldanoDeCelda;
  /**
   * Todos los peldaños de la celda (la semilla puede estar o no). De aquí sale
   * el vocabulario de piezas: su piso y su techo.
   */
  peldanos: readonly PeldanoDeCelda[];
  /** Columnas de volumen ADEMÁS de la base. */
  columnas?: number;
  /** Tabla de escalón por nivel. Por defecto la del módulo. */
  tablaEscalon?: StepRatioByLevel;
  /** Cómo se llama esa tabla, para poder decirlo en pantalla. */
  nombreTablaEscalon?: string;
  /**
   * Ritmo de la ZONA para el nivel de la celda, en segundos por 100 m
   * (`zonePaceSecondsPer100` sobre `level_thresholds` + `zone_definitions`).
   * Hace falta para despejar el descanso REAL de una SALIDA (`c/2'` es tiempo
   * de ciclo, no descanso) y compararlo con el piso de la zona. Sin él, un
   * entreno escrito con salidas queda con el piso SIN comprobar — y el aviso lo
   * dice, en vez de aprobar por defecto. `null` o ausente = no hay ritmo.
   */
  ritmoZona?: ValorConProcedencia<number> | null;
  /**
   * TECHO DEL EJE DE VOLUMEN: hasta dónde puede subir la dosis sin salirse del
   * nivel, en la unidad de la celda.
   *
   * Doctrina suya: «genera una rejilla sabiendo volúmenes máximos y tiempos
   * máximos que puede estar cada nivel» y «el nivel fija el volumen absoluto y
   * el techo, no la tasa». La fuente natural del número está en su propio
   * catálogo: **la MISMA celda en el nivel siguiente**. Si su N5 de carrera·Z3
   * activar son 13.000 m y su N6 son 15.000, el techo del N5 son 15.000 —
   * subir más ya no es progresar dentro del nivel, es cambiar de nivel.
   *
   * Aquí NO se lee: este módulo es puro. Lo mide `cell-matrix-actions.ts`.
   *
   * Tres estados, ninguno ambiguo:
   *   · ausente/`null` → nadie lo ha buscado. Se dice.
   *   · `{ valor: null, procedencia }` → se buscó y no hay (no existe N+1, o es
   *     N10 y no tiene siguiente). Se dice CON el motivo y no se inventa nada.
   *   · `{ valor: N, procedencia }` → hay techo y las columnas se paran ahí.
   */
  techoVolumen?: ValorConProcedencia<number | null> | null;
  /**
   * DOSIS QUE ÉL ACABA DE PEDIR, además de las que da el eje.
   *
   * Es la mitad de «generar una columna nueva» (su encargo del 2026-08-20): el
   * número lo elige `dosisVecina` con la misma banda que el eje, y se mete AQUÍ
   * para que las casillas de esa columna las calcule la MISMA tubería que
   * pinta el resto de la rejilla —filas ancladas en sus peldaños, relleno
   * compuesto, vocabulario, huecos con motivo—. Calcularlas aparte sería un
   * segundo motor de rejilla, que es exactamente el fallo que este fichero
   * existe para no repetir.
   *
   * No son anclas y no se pintan como tales: un ancla es una dosis que él ya
   * entrena; ésta no existe todavía en ninguna parte. Ver `StepVolume.esNueva`.
   *
   * El techo del nivel NO se aplica sobre ellas por el mismo motivo por el que
   * no se aplica sobre sus anclas: quien decide es él, y `dosisVecina` ya se
   * ha negado antes a proponer una dosis por encima del techo.
   */
  dosisExtra?: readonly number[];
}

/**
 * Columnas por defecto ADEMÁS de la base. Tres columnas (base + 2) es lo que
 * usan los informes de eval y lo que cabe legible en un panel; no es doctrina.
 */
export const COLUMNAS_POR_DEFECTO = 2;

/* ========================================================================== */
/* Lectura de los peldaños                                                    */
/* ========================================================================== */

/**
 * La estructura de un peldaño. **Manda la GUARDADA**, y solo se reparsea el
 * texto si no hay ninguna válida… o si la guardada no deja medir la zona.
 *
 * No es un detalle de rendimiento. `verificarColumna` hace lo contrario
 * (reparsea siempre el texto) y por eso da un `no_parsea` falso en el peldaño
 * `3x(100Z6 C/2'15 + 4x25 C/45") R=200Z1` del bloque 106: su `structure` está
 * guardada y es correcta, pero el texto tiene un paréntesis descuadrado. En una
 * escalera de 10, un falso positivo.
 *
 * ── EL RESCATE, cuando la guardada está CADUCADA (2026-08-18) ───────────────
 * «La guardada manda» tenía un agujero: una estructura guardada puede ser
 * VÁLIDA de forma y aun así no medir nada, porque la escribió un parser más
 * antiguo que el de hoy. Medido sobre el catálogo entero: los cinco
 * `N’ puerto progresivos PZ3 a PZ6` de ciclismo·Z6·habilidad (bloques 156, 161,
 * 162, 163 y 164) tienen guardada una rampa **sin duración** —`{ramp Z3→Z6}` a
 * secas—, mientras que el parser de hoy lee sus `8’`, `16’`, `18’` y `20’` sin
 * despeinarse. Con la guardada esos entrenos no miden nada y la celda entera se
 * quedaba sin rejilla desde ese peldaño; con el texto miden 480, 960, 1.080 y
 * 1.200 segundos, que es exactamente lo que él escribió.
 *
 * La regla, con la zona delante, es la más estrecha que arregla eso:
 *
 *   · sin `zona` NO hay rescate — manda la guardada, como siempre;
 *   · con `zona`, si la guardada mide en esa zona, manda la guardada;
 *   · solo cuando la guardada NO mide y el texto SÍ, gana el texto.
 *
 * Por construcción no puede sustituir NUNCA una lectura buena por otra: la
 * única puerta es «de nada a algo». Y no toca los 16 peldaños de
 * `structure_status='manual'` que él sembró a mano precisamente porque el
 * parser no los entendía, porque ésos sí miden. Alcance medido el 2026-08-18
 * sobre los 1.000 peldaños de la espina: **13 entrenos rescatados**, 0
 * cambiados, 19 que siguen sin medir por otro motivo (ver `zonasAjenas`).
 */
export function estructuraDePeldano(
  peldano: PeldanoDeCelda,
  disciplina: DisciplineCode,
  /**
   * Zona de la celda. Sin ella no hay rescate: no se puede saber si la
   * estructura guardada mide lo que esta celda necesita, y a ciegas manda la
   * guardada.
   */
  zona?: string,
): WorkoutStructure | null {
  const guardada = isValidStructure(peldano.structure) ? peldano.structure : null;
  const delTexto = (): WorkoutStructure | null => {
    const texto = (peldano.texto ?? "").trim();
    if (!texto) return null;
    const parseado = parseWorkoutDescription(texto, disciplina);
    if (!parseado.structure || !isValidStructure(parseado.structure)) return null;
    return parseado.structure;
  };

  if (guardada === null) return delTexto();
  if (!zona || mideEnZona(guardada, zona)) return guardada;

  const fresca = delTexto();
  return fresca !== null && mideEnZona(fresca, zona) ? fresca : guardada;
}

/** ¿Deja esta estructura sacar volumen en `zona`? La única vara de la casa. */
function mideEnZona(structure: WorkoutStructure, zona: string): boolean {
  const m = measureHardness(structure, { targetZone: zona });
  return m.measurable && m.zoneSeconds > 0;
}

/**
 * LAS ZONAS QUE EL ENTRENO DECLARA Y QUE NO SON LA DE LA CELDA, ordenadas.
 *
 * Es el diagnóstico de la familia que se resiste a medirse, y no es una teoría:
 * en natación·Z5·desarrollo_habilidad (bloques 69 a 72) él escribe
 * `9x300/100Z1 (95%RZ6)` —«a 95% del ritmo de Z6»— y el parser deja las series
 * etiquetadas **Z6** dentro de una celda de **Z5**. `measureHardness` no hereda
 * nada en cuanto un paso de trabajo declara otra zona (guard de unanimidad,
 * decisión del 2026-08-05, que nombra estos mismos bloques) y una serie de Z6
 * tampoco cuenta como trabajo de Z5, así que el entreno sale sin medida.
 *
 * Eso NO es un agujero de esta rejilla y no se arregla aquí: o la etiqueta está
 * mal puesta o la celda es otra, y quien lo decide es él. Lo que sí es de esta
 * casa es DECIRLO —«las series de este entreno están en Z6 y aquí se cuenta
 * Z5»— en vez de enseñar una tabla vacía sin explicación.
 *
 * Los `rest` no votan: un descanso en Z1 es un descanso, diga lo que diga su
 * etiqueta. Es la misma regla dura que aplica `canInheritZone`.
 */
export function zonasAjenas(structure: WorkoutStructure, zona: string): string[] {
  const fuera = new Set<string>();
  const visitar = (pasos: readonly WorkoutStructure["steps"][number][]): void => {
    for (const s of pasos) {
      if (s.type !== "rest" && typeof s.target?.zone === "string" && s.target.zone !== zona) {
        fuera.add(s.target.zone);
      }
      if (s.children) visitar(s.children);
    }
  };
  visitar(structure.steps ?? []);
  return [...fuera].sort();
}

/** Máximo común divisor, para el grano de las piezas de tiempo. */
function mcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y > 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export interface VocabularioDeCelda {
  /** Distancias de repetición distintas que él escribe aquí, ordenadas. */
  piezas: number[];
  peldanosLeidos: number;
  peldanosTotales: number;
}

/**
 * QUÉ PIEZAS ESCRIBE ÉL EN ESTA CELDA. Es la calibración de `minPiece` y
 * `maxPiece`, medida en vez de elegida.
 *
 * ── La unidad es un ARGUMENTO, no una suposición (2026-08-16) ───────────────
 * Esto llamaba a `readComposition` sin más, y ese lector exigía `distance_m`:
 * **una celda medida en tiempo no dejaba vocabulario y toda la bici salía «no
 * medible»**. El diagnóstico que devolvía —«ninguno de sus 10 peldaños deja
 * leer las series por distancia»— era literal y por eso engañaba: sonaba a
 * datos sucios cuando era un agujero de construcción. `measureHardness` mide
 * esos mismos entrenos sin despeinarse.
 *
 * La unidad la pone quien llama y sale de un único sitio en todo el repo
 * (`measureHardness(...).unit`). Si aun así no se lee ni un peldaño, el
 * resultado sale vacío y quien llama lo declara no medible: nada de rellenar
 * con un valor por defecto.
 */
export function vocabularioDeCelda(
  peldanos: readonly PeldanoDeCelda[],
  disciplina: DisciplineCode,
  zona: string,
  /** Unidad de la celda. `"m"` por defecto (natación y la mayor parte de carrera). */
  unidad: UnidadDePieza = "m",
): VocabularioDeCelda {
  const piezas = new Set<number>();
  let leidos = 0;

  for (const p of peldanos) {
    // La zona va delante para que un peldaño con la estructura guardada
    // caducada se lea de su texto (ver `estructuraDePeldano`). Sin ella, los
    // `20’ puerto progresivos PZ3 a PZ6` de bici no dejaban ni una repetición.
    const structure = estructuraDePeldano(p, disciplina, zona);
    if (!structure) continue;
    const comp = readComposition(structure, zona, unidad);
    if (!comp) continue;
    leidos += 1;
    for (const parte of comp.parts) {
      if (parte.piece > 0) piezas.add(parte.piece);
    }
  }

  return {
    piezas: [...piezas].sort((a, b) => a - b),
    peldanosLeidos: leidos,
    peldanosTotales: peldanos.length,
  };
}

/**
 * LA UNIDAD DE UNA CELDA a partir de su semilla: `"m"`, `"s"` o `null` si no se
 * deja medir. Puro y sin base de datos.
 *
 * Existe para que la server action pueda elegir la columna correcta al leer el
 * techo del nivel vecino (`zone_volume_meters` frente a `zone_volume_seconds`)
 * **sin volver a decidir la unidad por su cuenta**. El bloque 5 de carrera·Z3
 * tiene las dos pobladas —13.000 m y 3.000 s— así que equivocarse no da un
 * error: da un techo de 3.360 sobre un eje medido en metros, que recortaría la
 * matriz a la primera columna sin que nadie lo notara.
 */
export function unidadDeCelda(
  semilla: PeldanoDeCelda,
  disciplina: DisciplineCode,
  zona: string,
): UnidadDePieza | null {
  const st = estructuraDePeldano(semilla, disciplina, zona);
  if (!st) return null;
  const m = measureHardness(st, { targetZone: zona });
  return m.measurable ? m.unit : null;
}

/** Palabras suyas para el contexto de cuesta. Las mismas que `hasClimbContext`. */
const PUERTO_EN_TEXTO = /puerto|cuesta|subida|subiendo|climb/i;

/**
 * ¿Es una celda de PUERTO? Doctrina §2.1, bici Z4: «60' en puerto / 2' en llano
 * — el contexto manda», y de eso depende cuál de los dos topes continuos aplica.
 *
 * Se mira la estructura con `hasClimbContext` (la regla, que vive en
 * `rung-generator.ts` y no se copia) **y además el texto suyo**, porque el
 * parser no siempre conserva el contexto: medido el 2026-08-16, `16x1' PZ4 en
 * llano` deja `modifier: "en llano"` pero `6x8' PZ4, subiendo puerto` —los diez
 * peldaños del bloque 21— pierde el modificador al ir tras una coma, y la celda
 * de puerto se leía como de llano. Sin esta segunda mirada, la matriz decía que
 * su `60' PZ4 subiendo puerto` se pasaba de un tope de 2 minutos que en puerto
 * no le aplica: un aviso falso sobre un entreno suyo perfectamente ortodoxo.
 *
 * El contexto es de la CELDA, no del peldaño: basta con que UNO lo declare.
 */
export function celdaEnPuerto(
  peldanos: readonly PeldanoDeCelda[],
  disciplina: DisciplineCode,
): boolean {
  return peldanos.some((p) => {
    if (PUERTO_EN_TEXTO.test(p.texto ?? "")) return true;
    const st = estructuraDePeldano(p, disciplina);
    return st ? hasClimbContext(st) : false;
  });
}

/**
 * LAS ANCLAS DEL EJE DE FILAS: la continuidad de cada peldaño suyo que se deja
 * medir en la zona, en el orden en que los tiene la celda.
 *
 * Se mide con `measureHardness(...).shapeContinuity` —la MISMA coordenada que
 * usa `ubicarSemilla` para decidir en qué fila cae un entreno— y no con la
 * composición: si se anclara con una vara y se ubicara con otra, habría filas
 * ancladas en un número que nadie vuelve a producir.
 */
export function anclasDeContinuidad(
  peldanos: readonly PeldanoDeCelda[],
  disciplina: DisciplineCode,
  zona: string,
  ritmoZona?: number | null,
): Array<{ id: number; continuidad: number }> {
  return medirPeldanos(peldanos, disciplina, zona, ritmoZona).map((p) => ({
    id: p.id,
    continuidad: p.continuidad,
  }));
}

/**
 * SU TABLA pieza → salida PARA ESTA CELDA, en segundos. Vacía cuando él no
 * escribe ninguna salida aquí (bici, carrera, y la natación que él escribe con
 * `r=` en metros).
 *
 * ══════════════════════════════════════════════════════════════════════════
 * POR QUÉ LA SALIDA NO SE DEDUCE DEL DESCANSO DE LA FILA
 * ══════════════════════════════════════════════════════════════════════════
 * Su queja del 2026-08-22, mirando natación·Z6·mantenimiento·N10: *«lo que
 * todavía falta es que entienda también los descansos de nado para series de
 * Z6»*. Medido casilla por casilla en la columna donde viven sus peldaños
 * (`scripts/eval/_descanso-z6-cuadro.ts` (archivo 2026-10-11-scripts-versionados)): de las **13 salidas comparables, 8
 * (62%) no eran las suyas**.
 *
 * La causa es aritmética y no hace falta ningún modelo para verla.
 * `descansoRelativo` es **UNO por fila** —es lo que convierte a la fila en una
 * fila— y él **no usa el mismo ratio para todas las piezas**. Sus tres salidas
 * de esa celda, con el ritmo de Z6 para N10 (56,1 s/100 m):
 *
 *     100 m → C/1’45   ratio de descanso implícito 0,872
 *      50 m → C/1’      ratio 1,139
 *      25 m → C/30"     ratio 1,139
 *
 * El 25 y el 50 comparten ratio; el 100 lo baja. Así que un solo ratio aplicado
 * a las dos partes de una compuesta **falla necesariamente en una**: la fila de
 * ratio 1,050 escribía `C/≈1’55"` para el 100 (él pone `C/1’45`) y `C/≈55"` para
 * el 50 (él pone `C/1’`). Las dos filas que SÍ acertaban eran justo las que
 * llevaban un ratio suyo puro: la de 0,872 (todo 100) y las de 1,139 (50 y 25).
 *
 * Y no hay nada que adivinar: **dentro de una celda la misma pieza lleva la
 * misma salida el 81,3% de las veces**, con una cuota media del 96,1% (medido
 * sobre 128 grupos celda×pieza, `scripts/eval/_calidad-salida-por-pieza.ts` (archivo 2026-10-11-scripts-versionados));
 * en las tres piezas de esta celda es el 100%. Es una tabla, no un juicio.
 *
 * ── LA MISMA TABLA QUE YA USA EL OTRO CAMINO ──────────────────────────────
 * `anclasDeCelda` la construía desde el 2026-08-21 y la leía **solo el camino
 * que ESCRIBE** (`cell-matrix-write-actions.ts` → el generador de columnas).
 * El camino que él MIRA no la veía: la misma rejilla proponía una salida al
 * generar y pintaba otra al leer. Aquí se cierra esa divergencia —una sola
 * tabla, los dos caminos— en vez de escribir una segunda lectura en paralelo.
 *
 * ── LO QUE NO HACE ────────────────────────────────────────────────────────
 * No interpola. Una pieza que él no escribe en esta celda (el `12x75` de Z6) no
 * hereda la salida de nadie: se deduce del ritmo y se pinta con su `≈`, que es
 * exactamente lo que esa marca significa.
 */
function salidasSuyasDeLaCelda(
  peldanos: readonly PeldanoDeCelda[],
  disciplina: DisciplineCode,
  zona: string,
  ritmo: number | null,
): { tabla: ReadonlyMap<number, number> | null; empates: EmpateDeSalida[] } {
  if (ritmo === null || !(ritmo > 0)) return { tabla: null, empates: [] };
  const anclas = anclasDeCelda(peldanos, disciplina, zona, ritmo);
  if (anclas.salidaPorPieza.length === 0) return { tabla: null, empates: [] };
  return {
    tabla: new Map(anclas.salidaPorPieza.map((s) => [s.pieza, s.salida])),
    // LOS EMPATES VIAJAN APARTE, no dentro de la tabla. El número que la tabla
    // devuelve es el mismo objeto para todos los consumidores; lo que cambia en
    // un empate es CON QUÉ AUTORIDAD se escribe, y eso tiene que poder verse en
    // pantalla sin obligar a nadie a leer el mapa de otra manera. Es la misma
    // separación que ya hay entre `MatrixCell.salidas` y `salidasSuyas`.
    empates: anclas.salidaPorPieza
      .filter((s) => s.empate)
      .map((s) => ({
        pieza: s.pieza,
        elegida: s.salida,
        empatadas: s.empatadas,
        veces: Math.round(s.cuota * s.apariciones),
        apariciones: s.apariciones,
      })),
  };
}

/** Cuantas piezas de trabajo produce esta lista, con los `repeat` expandidos. */
function piezasDeTrabajo(lista: readonly Step[]): number {
  let n = 0;
  for (const s of lista) {
    const veces = s.type === "repeat" ? Math.max(1, s.reps ?? 1) : 1;
    if (s.children && s.children.length > 0) {
      n += veces * piezasDeTrabajo(s.children);
      continue;
    }
    if (s.type === "rest") continue;
    if ((s.duration_s ?? 0) + (s.distance_m ?? 0) > 0) n += veces;
  }
  return n;
}

/**
 * CADA `rest` DEL ENTRENO, con cuantas veces ocurre y de que clase es. Una sola
 * pasada, y de ella salen las dos preguntas que hace la rejilla: cuanto hay que
 * quitar (`recuperacionEntreBloques`) y en que notacion se devuelve lo que queda
 * (`descansoComoLoEscribe`). Dos recorridos separados podrian discrepar sobre
 * que es un descanso de bloque, y entonces la resta dejaria un residuo que nadie
 * sabria leer.
 *
 * La tercera pregunta —EN CUANTOS BLOQUES queda partido el trabajo— la responde
 * `bloquesDeEntreno`, que no recorre los `rest` uno a uno sino los NIVELES; pero
 * decide con el mismo `piezasDeTrabajo(lista) > 1` que decide aqui, para que las
 * dos no puedan discrepar sobre que es un descanso de bloque.
 */
function* descansosDe(
  lista: readonly Step[],
  veces = 1,
): Generator<{ paso: Step; veces: number; entreBloques: boolean }> {
  // Las piezas del GRUPO deciden si un descanso de este nivel es por repeticion
  // o entre bloques. Ver el docblock de `recuperacionEntreBloques`.
  const entreBloques = piezasDeTrabajo(lista) > 1;
  for (const s of lista) {
    if (s.children && s.children.length > 0) {
      yield* descansosDe(s.children, veces * (s.type === "repeat" ? Math.max(1, s.reps ?? 1) : 1));
      continue;
    }
    if (s.type !== "rest") continue;
    yield { paso: s, veces, entreBloques };
  }
}

/**
 * EN CUANTOS BLOQUES QUEDA PARTIDO EL TRABAJO. 1 = de una tirada.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * EL MISMO CRITERIO QUE LA RESTA, NO UNO NUEVO
 * ══════════════════════════════════════════════════════════════════════════
 * `recuperacionEntreBloques` ya sabe cuales de los `rest` de un entreno separan
 * bloques y cuales van dentro de la serie: los distingue por cuantas piezas de
 * trabajo tienen al lado (una -> por repeticion; varias -> separa bloques), y
 * esta comprobado peldano a peldano. Aqui se cuenta con ESE criterio y no con
 * otro. Dos definiciones del mismo concepto es exactamente como divergen dos
 * partes de esta pantalla; este modulo ya lo pago una vez con las dos
 * tolerancias de volumen.
 *
 * ── LA REGLA ──────────────────────────────────────────────────────────────
 * Manda el nivel MAS EXTERNO que lleve recuperacion entre bloques, y el numero
 * es CUANTAS VECES SE REPITE ese nivel.
 *
 *   `12x1’Z7 r=2’`                    ninguna recuperacion de bloque  -> 1
 *   `3x(4x1’Z7 r=2’)r=3’Z1`           tres vueltas                    -> 3
 *   `2x(6x1’Z7 r=2’)r=3’Z1`           dos vueltas                     -> 2
 *   `3x(100Z6 + 6x25Z6)R=200Z1`       tres vueltas                    -> 3
 *   `6x50 R=200 + 3x100 R=200 + 6x50` una sola vez                    -> 1
 *
 * ── EL ULTIMO EJEMPLO NO ES UN DESCUIDO: ES LA DEFINICION ─────────────────
 * `6x50 R=200 + 3x100 R=200 + 6x50` tiene tres trozos de trabajo separados por
 * recuperacion, y aun asi vale 1. El eje cuenta **bloques IGUALES repetidos**,
 * que es lo unico que una casilla sabe escribir: `Bx(...)` con el mismo
 * contenido B veces. Esos tres trozos no son iguales entre si —50, 100 y 50—,
 * asi que no son B repeticiones de nada: son una COMPOSICION, y a eso responde
 * el otro rasgo discreto de la fila (`reparto`, con sus dos tamanos de pieza).
 *
 * No es teoria. Contando los trozos separados en vez de las vueltas, el
 * catalogo entero pierde el mapa: los peldanos suyos SIN casilla pasan de 134 a
 * 586 (medido el 2026-08-27 sobre las 472 celdas medibles con
 * `scripts/eval/_eje-bloques-medir.ts` (archivo 2026-10-11-scripts-versionados)), porque la rejilla se pone a buscar
 * formas que se partan en tres, cinco o nueve partes iguales para representar
 * entrenos que no tienen ninguna parte igual a otra. Con las vueltas se queda en
 * 132 — dos MENOS que antes del eje.
 *
 * ── POR QUE EL NIVEL MAS EXTERNO Y NO TODOS ───────────────────────────────
 * Porque lo de dentro ya tiene su eje. En su `2x(6x50Z6 C/1’ + 6x25Z6 C/30")
 * R=200Z1` las dos series de dentro van pegadas y describen COMO ES un bloque
 * (una serie de dos tamanos, que es `reparto`); solo la `R=200` dice CUANTOS
 * hay. Bajando a contarlas saldrian cuatro donde el escribe dos, y la rejilla
 * pediria una forma partida en cuatro para representar un entreno partido en
 * dos.
 *
 * ── SIN RECUPERACION NO HAY DOS BLOQUES ───────────────────────────────────
 * Un `3x(4x1’Z7 r=2’)` sin nada escrito entre las vueltas se nada exactamente
 * igual que `12x1’Z7 r=2’`: nada las separa. Devuelve 1, y eso no es una
 * concesion sino la definicion — este eje existe porque la recuperacion entre
 * bloques es real, asi que donde no la hay tampoco hay corte que contar.
 *
 * Puro: ni base de datos, ni ritmo, ni unidad. Solo la forma del entreno.
 */
export function bloquesDeEntreno(steps: readonly Step[]): number {
  return Math.max(1, bloquesDelNivel(steps, 1));
}

/** `0` = ni en este nivel ni por debajo hay recuperacion entre bloques. */
function bloquesDelNivel(lista: readonly Step[], veces: number): number {
  // El MISMO criterio de `recuperacionEntreBloques`: con varias piezas de
  // trabajo al lado, un `rest` de este nivel separa bloques.
  if (piezasDeTrabajo(lista) > 1 && lista.some((s) => s.type === "rest")) return veces;
  for (const s of lista) {
    if (!s.children || s.children.length === 0) continue;
    const n = bloquesDelNivel(
      s.children,
      veces * (s.type === "repeat" ? Math.max(1, s.reps ?? 1) : 1),
    );
    if (n > 0) return n;
  }
  return 0;
}

/**
 * LA RECUPERACIÓN ENTRE BLOQUES de un entreno, en la unidad de la celda. Pura.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * DOS DESCANSOS DE PERIODICIDAD DISTINTA, Y SUMARLOS ERA EL FALLO DE FONDO
 * ══════════════════════════════════════════════════════════════════════════
 * Su gramática de natación tiene dos descansos y cada uno en su sitio (decisión
 * suya, 2026-08-21; medido sobre sus 388 peldaños de nado en Z6, sin una sola
 * excepción):
 *
 *   · **dentro de la serie** manda el CICLO y lo escribe en TIEMPO: `C/30"`,
 *     `C/1’`, `C/1’45`. Va UNA VEZ POR REPETICIÓN.
 *   · **entre bloques** pone una recuperación nadada, y ésa va en METROS:
 *     `R=200Z1`. Va UNA VEZ POR BLOQUE.
 *
 * `measureHardness` suma las dos en `recoverySeconds` —y hace bien, porque para
 * la DUREZA las dos son recuperación—, pero `descansoRelativo` es la coordenada
 * de una FILA y significa «descanso por repetición partido por la pieza». Meter
 * ahí la `R=` y repartirla entre todas las repeticiones infla el número y la
 * casilla escribe un descanso que él no pone en ninguna parte.
 *
 * El caso, con su propio peldaño (natación·Z6·mantenimiento·N10, ritmo 56,1
 * s/100 m), `3x(6x50Z6 C/1’) R=200Z1`:
 *
 *   recuperación total medida .... 1.625 m  (1.025 de la salida + 600 de las
 *                                            tres `R=200Z1`)
 *   con todo junto ............... r≈45 m sobre una pieza de 25 → `C/39"`
 *   quitando la `R=` ............. 28 m → **`C/30"`**, que es literalmente lo
 *                                  que él escribe en esa celda.
 *
 * ── CÓMO SE DISTINGUE UNA DE OTRA (y por qué no vale «es un `rest`») ───────
 * Un `rest` no es de bloque por ser un `rest`: el `r=2'` de sus `10x2'Z4 r=2'`
 * de carrera va DENTRO de la serie y es exactamente el descanso que la fila
 * tiene que llevar. Lo que los separa es **cuántas piezas de trabajo tiene al
 * lado**: un descanso que convive con UNA pieza en su grupo se repite con ella
 * (es por repetición); uno que convive con VARIAS separa bloques.
 *
 *   `10x2'Z4 r=2'`              → repeat(10)[ pieza, rest ]      → 1 pieza → serie
 *   `3x(6x50Z6 C/1’) R=200Z1`   → repeat(3)[ repeat(6)[…], rest ] → 6 piezas → bloque
 *   `6x50 R=150 + 12x25 R=100`  → raíz[ repeat(6), rest, repeat(12), rest, …]
 *                                                                → bloque las dos
 *
 * Comprobado peldaño a peldaño contra `scripts/eval/_calidad-probe-caso.ts` (archivo 2026-10-11-scripts-versionados) en
 * los diez de la celda del caso: los diez cuadran.
 *
 * ── LAS UNIDADES SE TRATAN COMO LAS TRATA `measureHardness` ───────────────
 * Y no «parecido»: idéntico, porque este número se RESTA del suyo. Un descanso
 * en la otra unidad solo cuenta cuando el entreno va en metros y hay ritmo con
 * el que convertirlo (`segundos × 100 / ritmo`); sin ritmo, allí sumó 0 y aquí
 * también. Si divergieran, la resta dejaría un residuo que nadie sabría leer.
 */
export function recuperacionEntreBloques(
  steps: readonly Step[],
  opts: {
    /** Unidad dominante del entreno, la que devuelve `measureHardness`. */
    unidad: "m" | "s" | null;
    /** Ritmo de la zona en s/100 m. Sin el, lo escrito en la otra unidad no suma. */
    ritmoSegundosPor100?: number | null;
  },
): number {
  const { unidad } = opts;
  if (unidad === null) return 0;
  const ritmo =
    typeof opts.ritmoSegundosPor100 === "number" && opts.ritmoSegundosPor100 > 0
      ? opts.ritmoSegundosPor100
      : null;

  let total = 0;
  for (const { paso, veces, entreBloques } of descansosDe(steps)) {
    if (!entreBloques) continue; // va dentro de la serie: es de la fila
    const propia = unidad === "s" ? (paso.duration_s ?? 0) : (paso.distance_m ?? 0);
    if (propia > 0) {
      total += propia * veces;
      continue;
    }
    // Solo el sentido que sabe convertir `hardness.ts`: tiempo -> metros con el
    // ritmo. Al reves no hay conversion alli, asi que aqui tampoco.
    const otra = unidad === "s" ? (paso.distance_m ?? 0) : (paso.duration_s ?? 0);
    if (unidad === "m" && otra > 0 && ritmo !== null) total += ((otra * 100) / ritmo) * veces;
  }
  return total;
}

/**
 * EL RELLENO CON EL QUE UN PARSER VIEJO GUARDABA UN DESCANSO SIN NÚMERO: un
 * `rest` de **1 metro** dentro de un entreno medido en segundos.
 *
 * No es una heurística: es un censo. Medido el 2026-08-29 sobre sus 2.989
 * peldaños (`scripts/eval/_cuatro-relleno.ts`), en los entrenos cuya unidad de
 * trabajo son SEGUNDOS el valor `distance_m` de un `rest` aparece **92 veces y
 * siempre vale 1** — no hay ningún otro número. Los 62 entrenos que lo llevan
 * son `r= bajada`, `r’:bajada` o `/bajada` (52, con la palabra en su texto) y el
 * `4x(2’+1’ … r’=3’/2’)r’=5’ PZ1` que aquel parser no supo leer (10).
 *
 * Ver `structure.ts`, DESCANSO ABIERTO: el parser de HOY ya no pone ese relleno
 * —un descanso puede existir sin medida—, pero las estructuras guardadas lo
 * arrastran y `estructuraDePeldano` prefiere la guardada. Sin este filtro la
 * casilla escribiría `r=1Z1` sobre «la bajada», que es peor que callar: sería
 * inventarle un metro de recuperación donde él escribió un puerto entero.
 */
const RELLENO_DE_DESCANSO_ABIERTO_M = 1;

/**
 * LA RECUPERACIÓN QUE ÉL ESCRIBIÓ EN LA **OTRA** UNIDAD, dentro de la serie.
 * En su propia unidad y sin convertir nada. Ver `RasgosDeFila.descansoOtraUnidad`.
 *
 * Es el hermano de `recuperacionEntreBloques` y comparte con él el recorrido
 * (`descansosDe`) y su criterio de qué descanso es de bloque y cuál de serie:
 * los de bloque NO entran, exactamente igual que allí se restan. Dos recorridos
 * con criterios distintos sobre el mismo árbol es como divergen dos partes de
 * esta pantalla.
 *
 * Devuelve `null` cuando no hay ninguna, que es lo normal fuera de la natación
 * y de la carrera por distancia.
 */
function recuperacionEnLaOtraUnidad(
  steps: readonly Step[],
  unidad: "m" | "s" | null,
): { valor: number; unidad: "m" | "s" } | null {
  if (unidad === null) return null;
  const otra: "m" | "s" = unidad === "m" ? "s" : "m";
  let total = 0;
  for (const { paso, veces, entreBloques } of descansosDe(steps)) {
    if (entreBloques) continue; // ése ya tiene su eje, y se resta aparte
    const propia = unidad === "s" ? (paso.duration_s ?? 0) : (paso.distance_m ?? 0);
    if (propia > 0) continue; // está en la unidad del trabajo: lo cuenta `measureHardness`
    const cruzada = unidad === "s" ? (paso.distance_m ?? 0) : (paso.duration_s ?? 0);
    if (!(cruzada > 0)) continue;
    if (unidad === "s" && cruzada <= RELLENO_DE_DESCANSO_ABIERTO_M) continue;
    total += cruzada * veces;
  }
  return total > 0 ? { valor: total, unidad: otra } : null;
}

/** Lleva este entreno alguna SALIDA (`c/...`) escrita? */
function haySalida(lista: readonly Step[]): boolean {
  for (const s of lista) {
    if (typeof s.send_off_s === "number" && s.send_off_s > 0) return true;
    if (s.children && s.children.length > 0 && haySalida(s.children)) return true;
  }
  return false;
}

/**
 * CON QUE NOTACION ESCRIBE EL EL DESCANSO DE ESTE ENTRENO. Ver
 * `RasgosDeFila.descansoComo`: decide las palabras, no el numero.
 *
 * El orden importa y no es arbitrario. La SALIDA manda porque gobierna la serie
 * entera --es lo que ocurre una vez por repeticion--; un `r=` en tiempo solo se
 * declara cuando no hay ciclo que lo explique. Y los descansos ENTRE BLOQUES no
 * votan: ya se han sacado de la cuenta, asi que no pueden decidir como se
 * escribe lo que queda.
 */
function descansoComoLoEscribe(
  steps: readonly Step[],
  unidad: "m" | "s" | null,
  ritmo: number | null,
): "salida" | "tiempo" | "trabajo" {
  // Fuera del agua la unidad del trabajo YA son segundos y no hay nada que
  // traducir: su `r=2'` se escribe `r=2'`. Y sin ritmo no hay conversion posible.
  if (unidad !== "m" || ritmo === null) return "trabajo";
  if (haySalida(steps)) return "salida";
  for (const { paso, entreBloques } of descansosDe(steps)) {
    if (entreBloques) continue;
    if ((paso.distance_m ?? 0) > 0) continue;
    if ((paso.duration_s ?? 0) > 0) return "tiempo";
  }
  return "trabajo";
}

/**
 * SUS PELDAÑOS MEDIDOS: volumen y continuidad de cada uno, con la MISMA llamada.
 *
 * `anclasDeContinuidad` mide esto mismo y tira el volumen. Mientras la rejilla
 * solo sabía colocar la semilla en la columna base daba igual —el volumen de la
 * base ES el de la semilla, así que no había nada que comparar—, pero para
 * colocar la escalera entera hace falta: **sus escaleras de bici suben la dosis
 * peldaño a peldaño** (el bloque 21 va de 2.880 s a 3.600 s) y sin el volumen no
 * hay forma de saber en qué COLUMNA vive cada uno.
 *
 * Se mide una sola vez y de una sola manera (`measureHardness`), que es la misma
 * con la que se anclan las filas: anclar con una vara y ubicar con otra
 * produciría filas en un número que nadie vuelve a producir.
 *
 * ── EL RITMO DE LA ZONA, QUE ES LO QUE DESTAPA EL DESCANSO (2026-08-21) ──────
 * `measureHardness` sabe despejar el descanso que esconde una salida `c/…`
 * desde que existe `swimPaceSecondsPer100`, y `cell-matrix-actions.ts` ya
 * derivaba el ritmo del nivel para el piso de descanso. Pero el ritmo se
 * quedaba en el piso y NO bajaba hasta aquí: la rejilla medía sus peldaños de
 * nado como si el dato no existiera, `recoverySeconds` salía 0, el descanso
 * relativo salía 0 y las casillas propuestas se pintaban sin descanso ninguno.
 * Medido sobre natación·Z8·N5 (bloque 261): sus tres peldaños —`6x25 c/1'`,
 * `3x50 c/2 Z8`, `3x75 c/3 Z8`— daban recuperación 0 y las seis filas de la
 * rejilla salían mudas, teniendo el ritmo de Z8/N5 (64,9 s/100 m) al alcance.
 *
 * Con él, los tres dan R/V = 2,700 —los tres el mismo, que es justo lo que se
 * espera de tres peldaños con la misma salida relativa— y la rejilla tiene por
 * fin un descanso que enseñar.
 *
 * Lo que NO cambia al pasarlo, y por eso esto no reordena ninguna escalera:
 * `zoneSeconds`, `shapeContinuity`, `pieces` y `effectivePieces` son idénticos
 * con ritmo y sin él (el descanso nunca fue trabajo, y cortaba la racha igual
 * cuando no se podía sumar). Solo cambian `recoverySeconds` y
 * `densityReliable` — que son exactamente los dos que faltaban. `hardness` no
 * se lee aquí, así que el aviso de `swimPaceSecondsPer100` sobre medir el
 * catálogo con dos varas distintas no aplica a este camino.
 */
export function medirPeldanos(
  peldanos: readonly PeldanoDeCelda[],
  disciplina: DisciplineCode,
  zona: string,
  /**
   * Ritmo medio de la zona para el NIVEL de la celda, en **segundos por 100 m**.
   * Solo natación (ver `ritmoDeZonaParaCelda`). `null`/ausente = se mide como
   * siempre.
   */
  ritmoZona?: number | null,
): PeldanoMedido[] {
  // EL CANDADO DE DISCIPLINA, aquí y no solo en quien llama. `z4_pace_seconds`
  // NO está en la misma unidad en las tres disciplinas: en natación son
  // segundos por 100 m y en carrera por KILÓMETRO (medido: carrera·Z4·N1 da
  // 362,9, que como s/100 m sería una hora por kilómetro). Colar ese número
  // como ritmo de nado convertiría los descansos de una celda de carrera en
  // metros disparatados, y lo haría EN SILENCIO — la casilla enseñaría un
  // `r≈` con pinta de dato.
  //
  // `ritmoDeZonaParaCelda` ya devuelve `null` fuera del agua, así que hoy no
  // llega. Pero eso es una promesa del llamante, y esta función es exportada:
  // el candado vive donde se usa el número. Es exactamente el agujero en el que
  // cayó el arnés con el que se midió esto.
  const ritmo =
    disciplina === "natacion" && typeof ritmoZona === "number" && ritmoZona > 0
      ? ritmoZona
      : undefined;
  const out: PeldanoMedido[] = [];
  for (const p of peldanos) {
    const structure = estructuraDePeldano(p, disciplina, zona);
    if (!structure) continue;
    const m = measureHardness(structure, { targetZone: zona, swimPaceSecondsPer100: ritmo });
    if (!m.measurable || m.shapeContinuity <= 0) continue;
    // ¿HIZO FALTA EL RITMO para cerrar la cuenta? Es la única forma exacta de
    // saberlo: medir también sin él y comparar. Solo se paga cuando hay ritmo
    // —es decir, en natación— y es una medida más sobre una estructura ya
    // parseada, no una consulta. Sin esta comparación habría que elegir entre
    // llamar «suyo» a un número deducido o «deducido» a uno que él escribió,
    // y las dos mentiras se ven en pantalla.
    const derivado =
      ritmo !== undefined && m.densityReliable
        ? !measureHardness(structure, { targetZone: zona }).densityReliable
        : false;
    // LA `R=` ENTRE BLOQUES, FUERA. Va aparte del volumen a efectos de descanso
    // (decisión suya, 2026-08-21): la coordenada de la fila es el descanso POR
    // REPETICIÓN, y repartir entre las repeticiones una recuperación que va una
    // vez por bloque infla el número. Ver `recuperacionEntreBloques`.
    const entreBloques = recuperacionEntreBloques(structure.steps, {
      unidad: m.unit,
      ritmoSegundosPor100: ritmo,
    });
    // Y CUÁNTAS VECES OCURRE, que desde el 2026-08-27 es un eje. Se cuenta con
    // el mismo criterio con el que se acaba de restar. Ver `bloquesDeEntreno`.
    const bloques = bloquesDeEntreno(structure.steps);
    // LA QUE ESTÁ EN LA OTRA UNIDAD (2026-08-29). `measureHardness` no la puede
    // sumar y por eso `descansoRelativo` sale 0 y la casilla se iba MUDA con el
    // dato delante. Se lee aparte, EN SU UNIDAD, y se parte por el volumen igual
    // que la otra para que signifique lo mismo en toda la fila. Ver
    // `RasgosDeFila.descansoOtraUnidad`.
    const cruzada = recuperacionEnLaOtraUnidad(structure.steps, m.unit);
    out.push({
      id: p.id,
      texto: p.texto,
      volumen: Math.round(m.zoneSeconds),
      continuidad: m.shapeContinuity,
      indice: p.indice ?? null,
      suyo: esDelEntrenador(p.source),
      rasgos: {
        continuidad: m.shapeContinuity,
        // El descanso que SÍ se ha podido contar. `measureHardness` solo suma
        // los tramos que están en la unidad del trabajo y marca los demás
        // (`crossUnit`) — salvo que se le dé el ritmo, con el que los pasa a la
        // unidad del trabajo. Este número sigue sin ESTIMAR nada: o está escrito
        // o se despeja del ritmo, y `descansoDerivado` dice cuál de las dos.
        descansoRelativo: descansoRelativoDeMedida({
          recuperacion: Math.max(0, m.recoverySeconds - entreBloques),
          volumen: m.zoneSeconds,
          continuidad: m.shapeContinuity,
        }),
        descansoCompleto: m.densityReliable,
        descansoDerivado: derivado,
        // CON QUE PALABRAS se vuelve a escribir. Ver `descansoComoLoEscribe`.
        descansoComo: descansoComoLoEscribe(structure.steps, m.unit, ritmo ?? null),
        // Con trozos IGUALES `effectivePieces` vale `pieces` exacto; en cuanto
        // hay dos tamaños, baja. No hace falta volver a mirar los tramos.
        reparto:
          m.effectivePieces > 0 && m.pieces / m.effectivePieces <= 1 + 1e-6 ? "uniforme" : "compuesta",
        bloques,
        entreBloquesRelativo: entreBloquesRelativoDeMedida({
          entreBloques,
          bloques,
          volumen: m.zoneSeconds,
          continuidad: m.shapeContinuity,
        }),
        // La misma vara que `descansoRelativo` —partir por el volumen— para que
        // la casilla la devuelva con la misma regla (`relativo × pieza`). Y la
        // MISMA guarda: con un solo tramo continuo no hay «entre repeticiones»
        // que declarar. Ver `descansoRelativoDeMedida`.
        ...(cruzada
          ? {
              descansoOtraUnidad: {
                valor: descansoRelativoDeMedida({
                  recuperacion: cruzada.valor,
                  volumen: m.zoneSeconds,
                  continuidad: m.shapeContinuity,
                }),
                unidad: cruzada.unidad,
              },
            }
          : {}),
      },
    });
  }
  return out;
}

/**
 * LA RECUPERACIÓN ENTRE BLOQUES, POR BLOQUE Y PARTIDA POR LA PIEZA.
 *
 * Espejo exacto de `descansoRelativoDeMedida` y por el mismo motivo: la fila
 * tiene que significar lo mismo en todas sus columnas, y lo único que se
 * conserva a lo largo de una fila es la PIEZA (la banda de ±15% deja variar las
 * repeticiones mientras el volumen sube). Un número absoluto en metros o
 * segundos se leería igual en la columna de partida y distinto en las demás.
 *
 * Se divide entre `bloques` porque lo que él escribe es la recuperación de UN
 * bloque —`r=3’Z1`, `R=200Z1`— y `recuperacionEntreBloques` devuelve la suma de
 * todas. Con sus dos peldaños del caso la cuenta cierra en el mismo número:
 * 540 s entre 3 bloques y 360 s entre 2 dan los mismos 180 s, que sobre piezas
 * de 1’ son 3,00 — y él escribe `r=3’Z1` en los dos.
 */
function entreBloquesRelativoDeMedida(params: {
  /** La recuperación entre bloques TOTAL, en la unidad del trabajo. */
  entreBloques: number;
  /** En cuántos bloques se parte el entreno (`bloquesDeEntreno`). */
  bloques: number;
  /** Trabajo en zona, en la misma unidad. */
  volumen: number;
  /** `shapeContinuity`: `volumen × continuidad` es el tamaño de la pieza. */
  continuidad: number;
}): number {
  const { entreBloques, bloques, volumen, continuidad } = params;
  if (!(entreBloques > 0) || !(bloques > 1) || !(volumen > 0) || !(continuidad > 0)) return 0;
  return entreBloques / bloques / (volumen * continuidad);
}

/* ========================================================================== */
/* El grano de la pieza                                                       */
/* ========================================================================== */

/**
 * EL GRANO: el máximo común divisor de las piezas que él escribe en esta celda.
 * Una regla, sin ramas, sin constante por defecto.
 *
 * ── El grano de su vocabulario, PERO la piscina es un suelo ─────────────────
 * El MCD dice cuál de los múltiplos válidos escribe él: con piezas de 100 y 200,
 * un grano de 25 autorizaría un `7x175` que él no escribe jamás. Por eso el MCD
 * y no la piscina.
 *
 * PERO había aquí un razonamiento elegante y FALSO: "el MCD de sus piezas ya
 * cumple la piscina siempre, porque sus piezas son nadables". Deja de ser cierto
 * en cuanto UNA sola pieza de la celda no es múltiplo de 25 —un entreno mal
 * parseado, un texto raro, una importación sucia—. Medido el 2026-08-15 sobre
 * esta misma función: con piezas de 150 y 566 el MCD es **2 metros**, y la
 * matriz salía con `8x164`, `4x330`, `3x440`… **9 casillas innadables de 12**.
 *
 * Y era peor que un hueco: esas casillas salían con el sello BLANDO, marcadas
 * como "pieza que él no escribe aquí", cuya ayuda dice que es una VARIACIÓN y no
 * un fallo. Un `4x484` no es una variación de la forma: es físicamente
 * imposible. Mezclaba lo INNEGOCIABLE (la piscina) con la VARIACIÓN (la forma),
 * que es justo la separación que el entrenador impuso.
 *
 * La regla, entonces: en natación **se descartan del vocabulario las piezas que
 * no son nadables** —y se dice cuáles, porque eso es información sobre los
 * datos, no algo que esconder— y el MCD se calcula sobre las que quedan. Si no
 * queda ninguna, el grano es la propia piscina.
 */
export function granoDePieza(
  vocabulario: VocabularioDeCelda,
  /** Longitud de piscina. Solo se pasa en natación; sin ella no hay suelo físico. */
  poolLengthM?: number,
  /**
   * Unidad de la celda, SOLO para poder decirlo bien en la procedencia. La regla
   * es la misma en metros y en segundos: el MCD de sus piezas. Sus `1'` y `2'`
   * de bici dan un grano de 60 s igual que sus `100` y `200` dan uno de 100 m —
   * lo único que no existe en tiempo es la cuadrícula física de la piscina.
   */
  unidad: UnidadDePieza = "m",
  /**
   * Cómo nombrar el material de la celda. Por defecto se habla de la CELDA y no
   * de él: quien no declara la procedencia no ha probado que el material sea
   * suyo, y atribuírselo por omisión es exactamente el fallo del 2026-08-29.
   *
   * OJO: `BuildMatrixParams.voz` (`cell-matrix.ts`) hace lo contrario — sin voz,
   * la de siempre. La diferencia es deliberada y no es una incoherencia: aquella
   * la llaman los tests de media docena de sitios que no hablan de procedencia y
   * cambiarles el texto por omisión sería reescribir avisos que nadie ha
   * revisado; ésta solo la llama `construirMatrizCelda`, que SIEMPRE pasa la
   * voz, así que el default solo se ve desde un test.
   */
  voz: (suya: string, ajena: string) => string = (_suya, ajena) => ajena,
): ValorConProcedencia<number> | null {
  if (vocabulario.piezas.length === 0) return null;

  const nadables =
    poolLengthM && poolLengthM > 0
      ? vocabulario.piezas.filter((p) => p % poolLengthM === 0)
      : vocabulario.piezas;
  const descartadas =
    poolLengthM && poolLengthM > 0
      ? vocabulario.piezas.filter((p) => p % poolLengthM !== 0)
      : [];

  if (nadables.length === 0) {
    // Todas sus piezas legibles son innadables: el dato está sucio. Se cae al
    // suelo físico en vez de propagar un grano imposible.
    if (!poolLengthM || poolLengthM <= 0) return null;
    return {
      valor: poolLengthM,
      procedencia:
        `la longitud de piscina (${poolLengthM} m), porque NINGUNA de las repeticiones leídas en esta celda ` +
        `(${vocabulario.piezas.join(", ")}) es múltiplo de ella. Eso apunta a datos sucios en la celda, ` +
        voz(`no a una decisión tuya`, `no a una decisión de nadie`),
    };
  }

  const grano = nadables.reduce((a, b) => mcd(a, b));
  if (grano <= 0) return null;

  const hayPiscina = Boolean(poolLengthM && poolLengthM > 0);
  return {
    valor: grano,
    procedencia:
      `medido: máximo común divisor de ${nadables.length === 1 ? "la" : "las"} ${nadables.length} ${nadables.length === 1 ? "repetición" : "repeticiones"}${hayPiscina ? " NADABLES" : ""} ` +
      voz(`que escribes en esta celda`, `que hay en esta celda`) +
      ` (${nadables.map((p) => notacionDeDosis(p, unidad)).join(", ")})` +
      (hayPiscina
        ? `. NO es la longitud de piscina: ésa autorizaría distancias intermedias que ` +
          voz(`tú no escribes`, `no están escritas aquí`)
        : `. En tiempo no hay cuadrícula física que respetar: el grano es solo el ` +
          voz(`tuyo`, `de las repeticiones de esta celda`)) +
      (descartadas.length > 0
        ? `. DESCARTADAS por no ser múltiplo de ${poolLengthM} m: ${descartadas.join(", ")} — sin este filtro ` +
          `el grano habría salido de ${vocabulario.piezas.reduce((a, b) => mcd(a, b))} m y la matriz habría ` +
          `propuesto distancias que no se pueden nadar`
        : ``),
  };
}

/* ========================================================================== */
/* La matriz                                                                  */
/* ========================================================================== */

/**
 * Construye la matriz de una celda a partir de un entreno SUYO. Puro: ni base
 * de datos, ni LLM, ni reloj — y sin ninguna constante de doctrina propia: los
 * cuatro parámetros de la rejilla salen medidos de sus peldaños.
 */
export function construirMatrizCelda(entrada: EntradaMatrizCelda): MatrizCelda {
  const { disciplina, zona, nivel, semilla } = entrada;

  if (!Number.isInteger(nivel) || nivel < 1 || nivel > 10) {
    return { medible: false, motivo: `Nivel ${nivel} fuera de N1..N10.` };
  }

  // ── DE QUIÉN ES EL MATERIAL, ANTES DE MEDIR NADA ──────────────────────────
  // Va lo primero porque condiciona cómo se escribe TODO lo que viene detrás:
  // la rejilla habla en segunda persona de lo que ha medido, y eso solo se
  // puede hacer si lo escribió él. Ver `vozDeCelda`.
  const procedencia = procedenciaDeCelda(entrada.peldanos);
  const voz = vozDeCelda(procedencia);
  // Y APARTE, LA SEMILLA. Las frases que hablan del entreno del que sale la
  // columna base —«tu entreno lleva r=15"»— son sobre UNO, no sobre la celda: en
  // una celda mezclada puede ser suyo aunque el resto no lo sea, y al revés.
  const semillaSuya = esDelEntrenador(semilla.source);
  const vozSemilla = (suya: string, ajena: string) => (semillaSuya ? suya : ajena);

  // EL RITMO DE LA ZONA, en una variable y usado en TODAS las medidas de esta
  // celda. Medir unos peldaños con ritmo y otros sin él sería anclar las filas
  // con una vara y ubicar los entrenos con otra — el error que este módulo lleva
  // avisado de punta a punta.
  //
  // Solo natación, y el porqué está en `medirPeldanos`: `z4_pace_seconds` no
  // está en la misma unidad en las tres disciplinas.
  const ritmo = disciplina === "natacion" ? (entrada.ritmoZona?.valor ?? null) : null;

  // POR DÓNDE SALIR, si es que hay por dónde. La pantalla parte del entreno que
  // él PULSA, así que «esta celda no se puede medir» casi nunca es verdad: lo
  // normal es que no se pueda medir DESDE ÉSE. Medido el 2026-08-18, sus cinco
  // celdas mudas de bici·Z6 lo eran desde 1 de sus 3 peldaños; decirlo le ahorra
  // dar la celda por perdida.
  const otrosMedibles = medirPeldanos(
    entrada.peldanos.filter((p) => p.id !== semilla.id),
    disciplina,
    zona,
    ritmo,
  ).length;
  const porDondeSalir =
    otrosMedibles > 0
      ? `, y la rejilla tiene que salir de otro entreno de la escalera`
      : `, y con los demás entrenos de esta celda pasa lo mismo`;

  const structureSemilla = estructuraDePeldano(semilla, disciplina, zona);
  if (!structureSemilla) {
    return {
      medible: false,
      motivo: `«${semilla.texto}» no se deja leer como entreno${porDondeSalir}.`,
    };
  }

  const medida = measureHardness(structureSemilla, {
    targetZone: zona,
    swimPaceSecondsPer100: ritmo ?? undefined,
  });
  if (!medida.measurable || medida.zoneSeconds <= 0 || medida.unit === null) {
    // POR QUÉ no se deja medir, dicho como se lo diría un entrenador a otro. El
    // caso real y masivo es la familia `(95%RZ6)` de natación·Z5 (bloques 69 a
    // 72): las series llevan escrita Z6 —«a 95% del ritmo de Z6»— dentro de una
    // celda de Z5, y con eso nadie puede saber cuánto de ese entreno cuenta
    // aquí. Ver `zonasAjenas`: no es un fallo de la rejilla y no se arregla
    // desde aquí, pero callarlo sí sería un fallo de esta pantalla.
    const ajenas = zonasAjenas(structureSemilla, zona);
    return {
      medible: false,
      motivo:
        ajenas.length > 0
          ? `Las series de «${semilla.texto}» están escritas en ${ajenas.join(" y ")} y esta celda cuenta ` +
            `${zona}, así que no hay forma de saber cuánto cuenta aquí${porDondeSalir}.`
          : `De «${semilla.texto}» no se puede sacar cuánto hay de ${zona}, porque sus series no dicen ni ` +
            `cuánto duran ni cuánto miden${porDondeSalir}.`,
    };
  }

  const base = Math.round(medida.zoneSeconds);
  // LA UNIDAD DE LA CELDA, y de aquí en adelante todo se lee con ella: el
  // vocabulario, el grano, la composición de la semilla y el tope doctrinal.
  // Sale de `measureHardness`, que es el único sitio del repo donde se decide
  // (ver `dominantUnit`). Antes se fijaba DESPUÉS de leer el vocabulario, y el
  // vocabulario leía metros siempre: por eso el ciclismo entero era ilegible.
  const unidad: UnidadDePieza = medida.unit;

  const vocabulario = vocabularioDeCelda(entrada.peldanos, disciplina, zona, unidad);
  // La piscina solo es cota en natación: en bici y carrera no hay cuadrícula
  // física que respetar.
  const poolLengthM = disciplina === "natacion" ? DEFAULT_POOL_LENGTH_M : undefined;
  const quantum = granoDePieza(vocabulario, poolLengthM, unidad, voz);
  if (vocabulario.piezas.length === 0 || quantum === null) {
    return {
      medible: false,
      // Sin «vocabulario» ni «grano»: son palabras del motor, no suyas. Lo que
      // él necesita saber es que aquí no se ve qué repeticiones escribe, y que
      // sin eso no hay tabla que levantar.
      motivo:
        voz(
          `En esta celda no se ve qué repeticiones escribes —`,
          `En esta celda no se ve qué repeticiones hay —`,
        ) +
        (vocabulario.peldanosTotales === 1
          ? `su único entreno no deja leerlas`
          : `ninguno de sus ${vocabulario.peldanosTotales} entrenos deja leerlas`) +
        `—, y sin saber cuál es la más corta y cuál la más larga no se puede armar la tabla.`,
    };
  }

  const avisos: string[] = [];

  // ── LO PRIMERO QUE HAY QUE DECIR: DE QUIÉN ES ESTO ───────────────────────
  // Antes de cualquier medida. Si los peldaños de los que sale la rejilla no los
  // escribió él, todo lo que viene detrás —el grano, la repetición más corta, el
  // eje de filas— está medido sobre material propuesto, y presentarlo como suyo
  // sería firmarle un entreno que no ha escrito.
  //
  // La redacción es la que ya usa la hoja del catálogo (`catalog-map.tsx`), y no
  // una nueva: «propuesto por la IA». Sale de su decisión del 2026-08-16 —«que
  // no haya dueños y tal; puede estar si lo ha propuesto el agente o lo ha hecho
  // el entrenador, y punto»— y de que ahí ya se comprobó que un tono de
  // acusación se lee como un reproche («¿no es mío? ¿de quién es entonces?»).
  //
  // «ENTRENOS» Y NO «PELDAÑOS», que es su palabra y aquí no encaja: esta cuenta
  // sale de `entrada.peldanos`, que incluye la SEMILLA aunque sea una alternativa
  // colgada — y una colgada, por decisión de la propia server action, «no es un
  // peldaño». Usar su palabra con un sentido que no es el suyo es peor que usar
  // jerga.
  if (procedencia.propuestos > 0) {
    const cuantos =
      procedencia.suyos === 0
        ? procedencia.total === 1
          ? `El único entreno de esta celda no lo escribiste tú: lo propuso la IA`
          : `Los ${procedencia.total} entrenos de esta celda no los escribiste tú: los propuso la IA`
        : `${procedencia.propuestos} de los ${procedencia.total} entrenos de esta celda los propuso la IA`;
    avisos.push(
      `${cuantos}` +
        (procedencia.sinDeterminar > 0
          ? procedencia.sinDeterminar === procedencia.propuestos
            ? ` —de ${procedencia.sinDeterminar === 1 ? "él" : "ellos"} no consta de dónde ` +
              `${procedencia.sinDeterminar === 1 ? "salió" : "salieron"}, que para revisarlos es lo mismo—`
            : ` (${procedencia.sinDeterminar} sin constar de dónde salieron)`
          : ``) +
        // CONCORDANCIA. Con un solo entreno propuesto, «de ellos… no te los
        // acredita» chirría: la frase la lee él, no un `printf`.
        (procedencia.propuestos === 1
          ? `. La rejilla mide sus parámetros de él igual —es el material que hay en la celda— pero no te lo ` +
            `acredita: puedes cambiarlo.`
          : `. La rejilla mide sus parámetros de ellos igual —es el material que hay en la celda— pero no te los ` +
            `acredita: puedes cambiarlos.`),
    );
  }

  const compSemilla = readComposition(structureSemilla, zona, unidad);
  const volumenSegunComposicion =
    compSemilla && compSemilla.volume !== base ? compSemilla.volume : undefined;
  if (volumenSegunComposicion !== undefined) {
    avisos.push(
      `Las dos lecturas de tu entreno no coinciden: la dureza mide ${notacionDeVolumen(base, unidad)} en ${zona} ` +
        `y la composición lee ${notacionDeVolumen(volumenSegunComposicion, unidad)}. Es el límite conocido de herencia ` +
        `de zona de \`composition.ts\` (3,7% de tus entrenos); la columna base usa la medida de dureza.`,
    );
  }

  // ── EL PISO DE DESCANSO, por fin en la ruta viva ──────────────────────────
  // Hasta el 2026-08-15 esta comprobación solo existía en el generador, al que
  // únicamente llegaban los arneses de eval: la app enseñaba la matriz sin
  // mirar el piso ni una vez. Aquí se pasa sobre la SEMILLA — que es de ÉL, así
  // que nada de esto es una violación: un descanso suyo por debajo del piso es
  // información sobre el PARÁMETRO (lo calibra él), y una salida que deja
  // descanso negativo es el fallo de datos exacto de la familia Z3 (salidas
  // ancladas al ritmo de umbral). Ambos se dicen; ninguno se esconde.
  if (compSemilla) {
    const piso = pisoDescansoDeCelda(disciplina, zona);
    if (piso !== null) {
      for (const p of partesBajoPiso(compSemilla, piso)) {
        avisos.push(
          vozSemilla(`Tu entreno`, `El entreno de la columna base`) +
            ` lleva r=${p.restSeconds}" en la parte ${p.parte} (${p.reps}x${p.piece}), por debajo del ` +
            `piso de ${zona} (${piso}"). Información sobre el parámetro, no un error del entreno: el valor lo ` +
            `calibras tú.`,
        );
      }
      const salidas = salidasBajoPiso(compSemilla, disciplina, zona, entrada.ritmoZona?.valor ?? null);
      for (const v of salidas.violaciones) {
        avisos.push(
          `La salida c/${v.sendOffSeconds}" de la parte ${v.parte} (${v.reps}x${v.piece}) incumple el piso: ` +
            `${v.check.reason}. O el ritmo del nivel está mal, o la salida está mal escrita — es el fallo de ` +
            `datos de la familia Z3 (salidas ancladas al ritmo de umbral).`,
        );
      }
      if (salidas.sinRitmo) {
        avisos.push(
          vozSemilla(`Tu entreno`, `El entreno de la columna base`) +
            ` usa salidas (c/) y no hay ritmo de ${zona} para N${nivel}: el piso de descanso NO se ha ` +
            `podido comprobar sobre ellas. Sin comprobar no es «bien» — es sin comprobar.`,
        );
      }
    }
  }

  const minPieceValor = vocabulario.piezas[0]!;
  const suPiezaMasLarga = vocabulario.piezas[vocabulario.piezas.length - 1]!;

  // ── EL TECHO DE PIEZA: primero la DOCTRINA, y lo suyo si es más largo ──────
  // Lo que había aquí era «el tramo más largo que él escribe en esta celda», con
  // un comentario que declaraba que la tabla de doctrina existía pero no se
  // podía consultar. Esa medición se comportaba como techo: la matriz no podía
  // proponer NADA más continuo de lo que él ya había escrito. En natación·Z4 su
  // doctrina permite hasta 800 m continuos y una celda suya con piezas de hasta
  // 400 se quedaba en 400 — la mitad del recorrido, cerrada por accidente.
  //
  // La regla, en este orden:
  //   1. Si la zona tiene tope doctrinal, ése es el techo.
  //   2. Si ADEMÁS él escribe algo más largo, gana lo suyo y se avisa. Nunca se
  //      corta un entreno suyo: el tope es de lo que se GENERA, y su práctica es
  //      información sobre el parámetro (la lección del `18x50Z4 r=8"`).
  //   3. Sin tope doctrinal, su pieza más larga — como hasta ahora.
  const enPuerto = celdaEnPuerto(entrada.peldanos, disciplina);
  const topeDoctrinal = continuousCapFor(disciplina, zona, unidad, enPuerto);
  const maxPieceValor = topeDoctrinal ? Math.max(topeDoctrinal.cap, suPiezaMasLarga) : suPiezaMasLarga;
  const suyaPasaElTope = topeDoctrinal !== null && suPiezaMasLarga > topeDoctrinal.cap;
  if (suyaPasaElTope) {
    avisos.push(
      voz(`Tu repetición más larga aquí`, `La repetición más larga de esta celda`) +
        ` (${notacionDeDosis(suPiezaMasLarga, unidad)}) pasa del tope doctrinal de ` +
        `${zona} (${notacionDeDosis(topeDoctrinal!.cap, unidad)}, ${topeDoctrinal!.fuente}). ` +
        voz(`Manda la tuya: el`, `Manda la de la celda: el`) +
        ` techo de la rejilla sube a ${notacionDeDosis(maxPieceValor, unidad)} para no dejar ` +
        voz(`tu propio entreno`, `ese entreno`) +
        ` fuera. El tope es de lo que se GENERA, y una práctica ` +
        voz(`tuya`, `escrita`) +
        ` por encima es información sobre el parámetro, no un error del entreno.`,
    );
  }
  const maxPieceProcedencia = topeDoctrinal
    ? suyaPasaElTope
      ? voz(`tu repetición más larga en esta celda`, `la repetición más larga de esta celda`) +
        ` (${notacionDeDosis(suPiezaMasLarga, unidad)}), que PASA del tope ` +
        `doctrinal de ${notacionDeDosis(topeDoctrinal.cap, unidad)} (${topeDoctrinal.fuente}). ` +
        voz(`Gana la tuya: nunca se corta tu propio entreno`, `Gana la de la celda: no se corta un entreno guardado`)
      : `tope de tramo continuo de ${disciplina}/${zona} en la doctrina (${topeDoctrinal.fuente})` +
        (enPuerto
          ? `, rama de PUERTO — ` +
            voz(`tus peldaños llevan`, `los peldaños de esta celda llevan`) +
            ` contexto de cuesta`
          : ``) +
        `. Aquí ` +
        voz(`escribes`, `hay`) +
        ` como mucho ${notacionDeDosis(suPiezaMasLarga, unidad)}, así que la rejilla ofrece formas ` +
        `MÁS continuas que ` +
        voz(`las tuyas`, `las de la celda`) +
        `: salen marcadas como repetición nueva (✎), que es información de novedad, no un reproche`
    : voz(`tu repetición más larga en esta celda`, `la repetición más larga de esta celda`) +
      ` (${notacionDeDosis(suPiezaMasLarga, unidad)}). \`CONTINUOUS_CAP\` no ` +
      `tiene fila para ${disciplina}/${zona} en ${unidad}, y un hueco en una tabla de doctrina significa NO ` +
      `MEDIDO, no SIN LÍMITE`;

  /* ── EL EJE DE FILAS: anclado en sus peldaños ───────────────────────────── */
  // Se mide UNA vez y de eso salen las dos cosas: las anclas del eje de filas y,
  // más abajo, la ubicación de cada peldaño en su casilla. Medir dos veces con
  // dos funciones distintas es cómo se acaba anclando filas en un número que la
  // ubicación no vuelve a producir.
  const medidos = medirPeldanos(entrada.peldanos, disciplina, zona, ritmo);
  const anclas = medidos.map((m) => ({ id: m.id, continuidad: m.continuidad }));
  // LOS TRES RASGOS, no solo la continuidad (revisión de doctrina 2026-08-19).
  // Con la continuidad sola sus diez `10x2'Z4 r=2'…30"` de carrera·Z4·activar
  // eran UNA fila y una sola casilla con diez entrenos dentro.
  const objetivos: FilaObjetivo[] = filasDesdeAnclas(medidos.map((m) => m.rasgos));
  const nAnclas = objetivos.filter((t) => t.origen === "ancla").length;
  const nRelleno = objetivos.length - nAnclas;
  // ── ¿MEZCLA ÉL DOS TAMAÑOS DE TROZO EN ESTA CELDA? (2026-08-24) ──────────
  // Sale de los MISMOS `medidos` que anclan las filas —una sola lectura, una
  // sola vara— y no de una segunda pasada: si el eje de filas dice que un
  // peldaño suyo es compuesto y el vocabulario de formas dijera que no, la
  // rejilla estaría discutiendo consigo misma sobre el mismo entreno.
  const formas: RepartoDeFormas = repartoDeFormas(medidos.map((m) => m.rasgos.reparto));
  // ¿SE PUEDE LEER EL DESCANSO EN ESTA CELDA, Y DE DÓNDE SALE? Se dice, no se
  // estima. La salida `c/…` de natación es un tiempo de CICLO: el descanso que
  // esconde solo se despeja con el ritmo de la zona. Cuando la celda lo trae, se
  // despeja — y entonces lo que hay que decir es que el número es DEDUCIDO del
  // ritmo del nivel, no leído de su notación.
  const sinDescansoCompleto = medidos.filter((m) => !m.rasgos.descansoCompleto).length;
  const conDescansoEscrito = medidos.filter((m) => m.rasgos.descansoRelativo > 0).length;
  const conDescansoDerivado = medidos.filter((m) => m.rasgos.descansoDerivado === true).length;

  const techoEntrada = entrada.techoVolumen ?? null;
  const parametros: ParametrosDeMatriz = {
    quantum,
    minPiece: {
      valor: minPieceValor,
      procedencia:
        `medido: la repetición más corta ` +
        voz(`que escribes en esta celda`, `que hay en esta celda`) +
        ` (${vocabulario.peldanosLeidos} de ${vocabulario.peldanosTotales} peldaños leídos` +
        (procedencia.propuestos > 0 ? `, ${procedencia.propuestos} propuestos por la IA` : ``) +
        `)`,
    },
    maxPiece: { valor: maxPieceValor, procedencia: maxPieceProcedencia },
    maxReps: {
      valor: DEFAULT_MAX_REPS,
      procedencia: "doctrina §2.2: «<30 repeticiones SIEMPRE» (`DEFAULT_MAX_REPS`)",
    },
    escalon: {
      valor: stepRatioForLevel(nivel, entrada.tablaEscalon),
      procedencia:
        `escalón de N${nivel} de la tabla por nivel` +
        (entrada.nombreTablaEscalon ? ` — ${entrada.nombreTablaEscalon}` : "") +
        `. LA DECISIÓN SIGUE ABIERTA Y ES TUYA: la literatura por SESIÓN da +${(DEFAULT_STEP_RATIO * 100).toFixed(0)}% ` +
        `(Frandsen 2025) y tu práctica medida da +${(COACH_CALENDAR_STEP_RATIO * 100).toFixed(0)}% ` +
        `(LADDER_DOCTRINE.volumeStepRatio, 230 escalones reales tuyos, eje de CALENDARIO). Los dos números están ` +
        `citados; ninguno se elige aquí`,
    },
    filas: {
      valor: objetivos.length,
      procedencia:
        `${nAnclas} ${nAnclas === 1 ? "fila ANCLADA" : "filas ANCLADAS"} en ` +
        voz(`tus propios peldaños`, `los peldaños de esta celda`) +
        ` (${anclas.length} peldaños medibles de ` +
        `${entrada.peldanos.length}` +
        (procedencia.propuestos > 0 ? `, ${procedencia.propuestos} propuestos por la IA` : ``) +
        `) + ${nRelleno} de relleno de la rejilla por defecto. Desde el 2026-08-19 la ` +
        `fila es DENSIDAD y no tamaño de trozo: la identifican TRES rasgos —el tamaño de trozo (±15%), el ` +
        `descanso relativo a la pieza (±${DESCANSO_MATCH}) y el reparto (uniforme o de dos tamaños)—, así que dos ` +
        `entrenos con la misma forma y distinto descanso son dos filas. ` +
        (conDescansoEscrito === 0
          ? `Aquí NINGUNO de ` +
            voz(`tus peldaños`, `los peldaños`) +
            ` trae descanso contable, así que el eje solo lo mueve el tamaño de trozo`
          : `${conDescansoEscrito} de ` +
            voz(`tus ${medidos.length} peldaños`, `los ${medidos.length} peldaños`) +
            ` traen descanso contable`) +
        (conDescansoDerivado > 0
          ? `; en ${conDescansoDerivado} el descanso NO está escrito y se ha DEDUCIDO del ritmo medio de ${zona} ` +
            `para N${nivel} (${ritmo === null ? "sin ritmo" : `${formatNumber(ritmo, 1)} s/100 m`}, de tu umbral del ` +
            `nivel por la banda de la zona): la salida \`c/…\` es tiempo de ciclo y el descanso es lo que sobra ` +
            `tras nadar la repetición. Es el ritmo DEL NIVEL, no el de un atleta`
          : ``) +
        (sinDescansoCompleto > 0
          ? `; en ${sinDescansoCompleto} el descanso está INCOMPLETO (la salida \`c/…\` es tiempo de ciclo y sin el ` +
            `ritmo de ${zona} no se despeja): se usa lo que sí está escrito y no se estima el resto`
          : ``) +
        `. Tu mínimo son ${FILAS_MINIMAS}, pero cuántas SOBREVIVEN lo dicta la geometría: una fila sin ni una ` +
        `casilla se cae y no se rellena`,
    },
    techoVolumen: {
      valor: techoEntrada?.valor ?? null,
      procedencia:
        techoEntrada?.procedencia ??
        `nadie ha buscado el techo de este nivel: la matriz se ha pedido sin \`techoVolumen\`. El eje de volumen ` +
          `sube sin tope, que NO es lo mismo que haber comprobado que no lo tiene`,
    },
  };

  if (techoEntrada === null) {
    avisos.push(
      `El eje de volumen va SIN TECHO y nadie lo ha buscado: las columnas suben mientras el escalón lo permita. ` +
        `Tu método dice que el nivel fija el volumen máximo — el techo natural es el volumen de esta misma ` +
        (nivel >= NIVELES
          ? `celda en el nivel siguiente, y N${NIVELES} no tiene siguiente: aquí el techo tendría que salir de otra ` +
            `fuente y no la hay`
          : `celda en N${nivel + 1}, y quien lo lee es la server action`) +
        `.`,
    );
  } else if (techoEntrada.valor === null) {
    avisos.push(
      `El eje de volumen no tiene techo MEDIDO: ${techoEntrada.procedencia}. No se inventa uno; las columnas ` +
        `suben mientras el escalón lo permita.`,
    );
  }

  if (vocabulario.peldanosLeidos < vocabulario.peldanosTotales) {
    avisos.push(
      `Vocabulario medido sobre ${vocabulario.peldanosLeidos} de ${vocabulario.peldanosTotales} peldaños: ` +
        `los demás no dejan leer sus series en ${zona}. La repetición más corta y la más larga pueden quedarse ` +
        `cortas.`,
    );
  }
  if (vocabulario.peldanosLeidos === 1) {
    avisos.push(
      `Un solo peldaño legible: la repetición más corta (${notacionDeDosis(minPieceValor, unidad)}) y la más larga ` +
        `(${notacionDeDosis(maxPieceValor, unidad)}) salen de ese único entreno, no del criterio de la celda.`,
    );
  }

  const columnas = Math.max(0, Math.trunc(entrada.columnas ?? COLUMNAS_POR_DEFECTO));
  const pasos = volumeSteps(
    base,
    {
      levelN: nivel,
      columns: columnas,
      table: entrada.tablaEscalon ?? STEP_RATIO_BY_LEVEL,
      // EL TECHO DEL NIVEL. Se pasa siempre que exista: sin esto la columna de
      // un N5 trepa hasta cruzarse con la de N7 y nadie lo dice.
      ceiling:
        techoEntrada && typeof techoEntrada.valor === "number"
          ? { valor: techoEntrada.valor, procedencia: techoEntrada.procedencia }
          : null,
    },
    quantum.valor,
    {
      minPiece: minPieceValor,
      maxPiece: maxPieceValor,
      maxReps: DEFAULT_MAX_REPS,
      // LA MISMA banda con la que se pinta el esqueleto (abajo). Sin ella,
      // volumeSteps elegía las columnas exigiendo divisibilidad exacta y luego
      // la rejilla se pintaba con ±3%: el eje se optimizaba contra una rejilla
      // que no es la que se ve. Una tubería, una tolerancia.
      volumeTolerance: VOLUME_TOLERANCE,
      // SUS DOSIS, COMO ANCLAS DEL EJE. Las filas llevaban ancladas desde el
      // 2026-08-16 y las columnas no, así que la rejilla podía no tener columna
      // para una dosis que él escribe: en el bloque 21, sus 50' y 51' caían
      // entre las columnas de 48' y 53' y tres entrenos suyos no cabían. Se
      // pasan TODAS las que se han podido medir; `volumeSteps` solo usa la que
      // cae dentro de la banda del escalón, así que esto no puede torcer el eje
      // más allá de lo que el propio escalón ya permitía.
      anclas: medidos.map((m) => m.volumen).filter((v) => v > 0),
      // Para que los avisos del eje se escriban en su notación (`2h15`, no
      // `8100`). No entra en ninguna cuenta.
      unidad,
    },
  );

  // ── LA COLUMNA QUE ÉL ACABA DE PEDIR ──────────────────────────────────────
  // Se inserta en el eje ya construido, en su sitio por volumen, y desde aquí
  // recorre la misma tubería que las demás: el esqueleto no sabe —ni tiene por
  // qué— cuál se generó y cuál se pidió. Ver `EntradaMatrizCelda.dosisExtra`.
  //
  // Las que caigan a menos de la tolerancia de una columna que YA existe se
  // descartan: serían esa misma columna dos veces, que es el mismo criterio con
  // el que `volumeSteps` funde sus anclas con la base.
  for (const dosis of entrada.dosisExtra ?? []) {
    const v = Math.round(dosis / quantum.valor) * quantum.valor;
    if (!(v > 0)) continue;
    if (pasos.some((p) => Math.abs(p.volume - v) / p.volume <= VOLUME_TOLERANCE)) continue;
    const donde = pasos.findIndex((p) => p.volume > v);
    const anterior = donde === -1 ? pasos[pasos.length - 1] : pasos[donde - 1];
    pasos.splice(donde === -1 ? pasos.length : donde, 0, {
      volume: v,
      nominal: 0,
      real: anterior ? v / anterior.volume - 1 : 0,
      shapes: 0,
      levelN: nivel,
      ratio: stepRatioForLevel(nivel, entrada.tablaEscalon ?? STEP_RATIO_BY_LEVEL),
      esNueva: true,
      avisos: [],
    });
  }

  // SU TABLA pieza → salida, y —aparte— dónde ha tenido que elegir la app
  // porque él escribe dos salidas distintas las mismas veces. Se resuelve una
  // sola vez: el esqueleto necesita la tabla y la pantalla necesita los empates,
  // y leerlo dos veces es como divergen dos partes de la misma rejilla.
  const salidasDeLaCelda = salidasSuyasDeLaCelda(entrada.peldanos, disciplina, zona, ritmo);

  const esqueleto = buildCellMatrixSkeleton({
    volumes: pasos.map((p) => p.volume),
    quantum: quantum.valor,
    minPiece: minPieceValor,
    maxPiece: maxPieceValor,
    maxReps: DEFAULT_MAX_REPS,
    // LA VOZ, decidida aquí porque aquí es donde se sabe quién escribió los
    // peldaños. `cell-matrix.ts` no ve `workouts.source`.
    voz,
    // EL EJE ANCLADO EN SUS PELDAÑOS, CON LOS TRES RASGOS. Pasar
    // `DEFAULT_CONTINUITY_TARGETS` (el default de esta función) es lo que dejaba
    // fuera cuatro de sus diez peldaños en carrera·Z3·N5, la semilla incluida; y
    // pasar solo continuidades (`continuityTargets`) es lo que metía sus diez
    // `10x2'Z4` de carrera·Z4·activar en una sola casilla y enseñaba
    // `2x(1x100 c/4';6x25/5")` como si fuera `10x50`.
    filas: objetivos.map((t) => t.rasgos),
    // ±3% EXPLÍCITO. Con divisibilidad exacta (el default) la rejilla se
    // convierte en la lista de divisores del número de metros y a 1800/2000/2250
    // se queda en 1 fila de 5; con la banda salen 5 de 5. Es la misma tolerancia
    // que él cerró en `cierre-columna-z3-activar.md` («volumen dentro de ±3%»),
    // y por eso cada casilla enseña su desviación: la banda solo es honesta si se ve.
    volumeTolerance: VOLUME_TOLERANCE,
    // ── LAS SERIES DE DOS TAMAÑOS, ENCENDIDAS AQUÍ ─────────────────────────
    // Éste es el único camino de la rejilla que llega a la pantalla, y es donde
    // se sabe leer una casilla compuesta. Sin esto, su celda de natación·Z7·
    // desarrollo_generico·N2 salía con 16 de 30 casillas diciendo «no cabe»
    // —«esto no me gusta nada»— por pura aritmética: la fila de 7 trozos a
    // 300 m pide una pieza de 42,8 m, que no existe, mientras que `5x50 + 2x25`
    // son los mismos 300 m y él lo escribe todos los días.
    compuestas: true,
    // Su vocabulario decide qué compuesta se propone: con las dos piezas
    // inventadas no se propone ninguna. Ver `OpcionesDeCompuesta.vocabulario`.
    vocabulario: vocabulario.piezas,
    // ── Y SI LA FORMA MISMA ES DE ESTA CELDA (2026-08-24) ──────────────────
    // *«Para mí no tiene sentido lo de una serie de una cosa y el resto de otras
    // para que cuadren los metros»*. La compuesta no está mal en general —él la
    // escribe en 1.144 de sus 3.416 peldaños—, está mal donde él no la escribe:
    // en 22 de las 52 coordenadas no hay NI UNA. Aquí se cuenta sobre esta
    // celda y se apaga el RELLENO si sale cero. Ver `repartoDeFormas`.
    rellenoCompuesto: formas.seProponen,
    // EL RITMO, para que la casilla escriba la SALIDA (`C/≈30"`) en vez de darle
    // la vuelta a metros. Es el MISMO `ritmo` con el que se han medido las filas
    // —una sola vara para toda la celda—, y fuera del agua es `null`, así que
    // bici y carrera siguen escribiendo el descanso en segundos como siempre.
    ritmoSegundosPor100: ritmo,
    // Y SU TABLA pieza → salida, que manda sobre la deducción donde la hay. Ver
    // `salidasSuyasDeLaCelda`: el ratio de la fila es uno solo y él no usa el
    // mismo para todas las piezas.
    salidasSuyas: salidasDeLaCelda.tabla,
    // ── QUE EL DESCANSO SEA UN NÚMERO QUE ÉL ESCRIBA (2026-08-29) ──────────
    // La magnitud sigue siendo la de la fila —proporcional a la pieza, que es
    // el eje de DENSIDAD y doctrina suya—; esto sólo la lleva a su repertorio
    // real de esta coordenada. En natación se elige de su lista de largos
    // ({50, 100, 200} m: ahí el descanso no depende de la pieza, b = −0,002);
    // en carrera y bici se le ponen el suelo y el techo que él nunca cruza en
    // esa zona, y por eso desaparece el `r=14’Z1` de su celda de carrera·Z3·N10
    // cuando su máximo ahí son 4’. Ver `lib/workouts/repertorio-de-descanso.ts`,
    // que es donde están las cifras y de dónde sale cada una.
    acotarDescanso: acotadoDeDescanso(disciplina, zona, unidad),
  });

  // DÓNDE está la dosis de la semilla. Ya no es «la primera columna»: el eje de
  // volumen también baja a sus dosis más cortas, así que la base puede tener
  // columnas a su izquierda. Ver `ubicarSemilla`.
  const colBase = Math.max(0, pasos.findIndex((p) => p.esBase));
  // LOS RASGOS DE LA SEMILLA, con la MISMA regla que `medirPeldanos`. Si el
  // peldño de partida está entre los medidos se reutiliza el suyo tal cual —
  // dos cálculos del mismo número es como divergen dos partes de la pantalla.
  const entreBloquesSemilla = recuperacionEntreBloques(structureSemilla.steps, {
    unidad: medida.unit,
    ritmoSegundosPor100: ritmo,
  });
  const bloquesSemilla = bloquesDeEntreno(structureSemilla.steps);
  const rasgosSemilla: RasgosDeFila = medidos.find((m) => m.id === semilla.id)?.rasgos ?? {
    continuidad: medida.shapeContinuity,
    // Con la MISMA resta que `medirPeldanos`: la `R=` entre bloques va aparte.
    // Medir la semilla con una vara y sus hermanos con otra es exactamente el
    // error que este módulo lleva avisado de punta a punta.
    descansoRelativo: descansoRelativoDeMedida({
      recuperacion: Math.max(0, medida.recoverySeconds - entreBloquesSemilla),
      volumen: medida.zoneSeconds,
      continuidad: medida.shapeContinuity,
    }),
    descansoCompleto: medida.densityReliable,
    // `medida` ya va con el ritmo de la celda (ver arriba), así que aquí la
    // pregunta es la misma que en `medirPeldanos`: ¿lo necesitó para cerrarse?
    descansoDerivado:
      ritmo !== null && medida.densityReliable
        ? !measureHardness(structureSemilla, { targetZone: zona }).densityReliable
        : false,
    descansoComo: descansoComoLoEscribe(structureSemilla.steps, medida.unit, ritmo),
    reparto:
      medida.effectivePieces > 0 && medida.pieces / medida.effectivePieces <= 1 + 1e-6
        ? "uniforme"
        : "compuesta",
    // Y EL EJE NUEVO, con la misma cuenta que sus hermanos (2026-08-27).
    bloques: bloquesSemilla,
    entreBloquesRelativo: entreBloquesRelativoDeMedida({
      entreBloques: entreBloquesSemilla,
      bloques: bloquesSemilla,
      volumen: medida.zoneSeconds,
      continuidad: medida.shapeContinuity,
    }),
    // Y LA QUE ESTÁ EN LA OTRA UNIDAD, también con la misma cuenta (2026-08-29).
    // Ver `recuperacionEnLaOtraUnidad`.
    ...(() => {
      const c = recuperacionEnLaOtraUnidad(structureSemilla.steps, medida.unit);
      return c
        ? {
            descansoOtraUnidad: {
              valor: descansoRelativoDeMedida({
                recuperacion: c.valor,
                volumen: medida.zoneSeconds,
                continuidad: medida.shapeContinuity,
              }),
              unidad: c.unidad,
            },
          }
        : {};
    })(),
  };
  const semillaEnLaMatriz = ubicarSemilla(esqueleto, rasgosSemilla, colBase);
  if (semillaEnLaMatriz === null) {
    const suFila = esqueleto.rows.find((r) => mismaBandaDeFila(r.rasgos, rasgosSemilla));
    const casilla = suFila?.cells[colBase] ?? null;
    avisos.push(
      suFila === undefined
        ? `La rejilla NO tiene fila para la continuidad ` +
          vozSemilla(`de tu entreno`, `del entreno de la columna base`) +
          ` (${formatNumber(medida.shapeContinuity, 3)}): ` +
          `la rejilla construida para esta celda no lo contiene.`
        : casilla === null
          ? vozSemilla(`Tu entreno`, `El entreno de la columna base`) +
            ` cae en la fila de continuidad ≈${formatNumber(medida.shapeContinuity, 3)}, pero esa fila está ` +
            `vacía en la columna base: la rejilla no puede representar ` +
            vozSemilla(`tu propio entreno`, `ese entreno`) +
            `.`
          : vozSemilla(`Tu entreno`, `El entreno de la columna base`) +
            ` cae en la fila ≈${formatNumber(medida.shapeContinuity, 3)} y ahí la columna base tiene un ` +
            `${notacionDeCasilla(casilla, zona, unidad)} (continuidad ` +
            `${formatNumber(casilla.continuity, 3)}), que NO es ` +
            vozSemilla(`tu forma`, `su forma`) +
            `: la rejilla reparte ese volumen de otra ` +
            `manera —en repeticiones iguales, o en dos tamaños— y ninguna cae donde ` +
            vozSemilla(`el tuyo`, `él`) +
            `. La rejilla no lo contiene.`,
    );
  }

  /* ── DE DÓNDE SALE QUE AQUÍ NO SE MEZCLAN DOS TAMAÑOS ────────────────────
     El esqueleto sabe que el relleno está apagado y cuántas casillas se ha
     dejado por el camino, pero NO sabe por qué: la cuenta sobre sus peldaños
     vive aquí. Sin esta línea el aviso de allí sería una regla sin procedencia,
     que es exactamente el defecto que este arreglo corrige. */
  if (!formas.seProponen) {
    avisos.push(
      `La rejilla NO propone series de dos tamaños en esta celda: ${formas.procedencia}. ` +
        `No es una norma de la app —donde tú las escribes, las propone: en tu catálogo entero son 1.144 de ` +
        `3.416 peldaños—; es el vocabulario de ESTA celda. Cada casilla que se queda en blanco por esto dice ` +
        `qué forma se ha descartado, para que puedas contradecirlo escribiéndola tú.`,
    );
  } else if (formas.de === "ninguno") {
    avisos.push(`Sobre las series de dos tamaños: ${formas.procedencia}.`);
  }

  const casillasFueraDeVocabulario = casillasFueraDelVocabulario(esqueleto, vocabulario.piezas);
  if (casillasFueraDeVocabulario.length > 0) {
    const suyas = new Set(vocabulario.piezas);
    const piezas = [
      ...new Set(
        casillasFueraDeVocabulario
          .flatMap((c) => piezasDeCasilla(esqueleto.rows[c.fila - 1]!.cells[c.col - 1]!))
          .filter((p) => !suyas.has(p)),
      ),
    ].sort((a, b) => a - b);
    avisos.push(
      `${casillasFueraDeVocabulario.length} ${casillasFueraDeVocabulario.length === 1 ? "casilla propone repeticiones" : "casillas proponen repeticiones"} de ` +
        `${piezas.map((p) => notacionDeDosis(p, unidad)).join(", ")}, que ` +
        voz(`no escribes en esta celda (aquí escribes`, `no están en esta celda (aquí hay`) +
        ` ${vocabulario.piezas.map((p) => notacionDeDosis(p, unidad)).join(", ")}). La rejilla solo ` +
        `conoce la más corta, la más larga y el grano, así que propone los múltiplos intermedios. Se MARCA, no ` +
        `se rechaza: la forma es variación y se informa.`,
    );
  }

  // ── ¿CABEN SUS PELDAÑOS? La comprobación del eje de filas, contada ────────
  // No basta con que quepa la SEMILLA: la matriz es el mapa de la celda entera,
  // y sirve para ADAPTAR desde donde él está. Un peldaño suyo sin casilla es un
  // punto de partida que no existe en su propio mapa.
  // ── Y LOS QUE NI SIQUIERA SE DEJAN MEDIR, que hasta hoy DESAPARECÍAN ──────
  // `medirPeldanos` descarta en silencio al que no da volumen en la zona, y de
  // ahí salían las dos mentiras que se veían en pantalla: la línea «N de tus M
  // entrenos de esta celda todavía no caben» contaba M sobre los MEDIDOS, así
  // que en su celda de natación·Z5·N10 decía «de tus 2» teniendo él 7; y los
  // otros cinco no aparecían por ninguna parte, ni en la tabla ni en los avisos.
  // Un entreno suyo que el motor no sabe leer es información de primera; irse
  // sin decir nada es aprobar por defecto, que es justo lo prohibido.
  //
  // Van al final y con `casilla: null`: la lista sigue en el orden en que llegan
  // los peldaños para los medidos, y estos no tienen coordenada que ordenar.
  const medidosPorId = new Set(medidos.map((m) => m.id));
  const sinMedida: PeldanoEnLaMatriz[] = entrada.peldanos
    .filter((p) => !medidosPorId.has(p.id))
    .map((p) => {
      const st = estructuraDePeldano(p, disciplina, zona);
      const ajenas = st ? zonasAjenas(st, zona) : [];
      return {
        id: p.id,
        texto: p.texto,
        // Sin medida no hay número: un 0 es lo único que no miente aquí, y con
        // `casilla: null` ninguna aritmética de la rejilla lo llega a mirar.
        volumen: 0,
        continuidad: 0,
        // Los rasgos tampoco se inventan: sin medida no hay ni forma, ni
        // descanso, ni reparto, ni bloques que declarar. `descansoCompleto:
        // false` es lo honesto — no se ha podido leer nada.
        rasgos: {
          continuidad: 0,
          descansoRelativo: 0,
          descansoCompleto: false,
          reparto: "uniforme" as const,
          bloques: 1,
        },
        indice: p.indice ?? null,
        // La procedencia SE CONSERVA también aquí: un peldaño que no se deja
        // medir sigue teniendo dueño, y la lista de los que no salen en la tabla
        // se pinta con estos mismos objetos.
        suyo: esDelEntrenador(p.source),
        casilla: null,
        codigo: "sin_medida" as const,
        motivo:
          (esDelEntrenador(p.source) ? `Tu «${p.texto}»` : `El «${p.texto}» propuesto por la IA`) +
          ` (workout ${p.id})` +
          (ajenas.length > 0
            ? ` tiene las series escritas en ${ajenas.join(" y ")} y esta ` +
              `celda cuenta ${zona}: no se sabe cuánto de este entreno cuenta aquí, así que no está en la tabla.`
            : ` no dice cuánto dura ni cuánto mide cada serie, así que no se ` +
              `sabe cuánto lleva de ${zona} y no está en la tabla.`),
        disputaCon: [],
      };
    });

  const peldanosUbicados = [...ubicarPeldanos(esqueleto, medidos, unidad), ...sinMedida];

  // ── UNA CASILLA NO SE OFRECE DOS VECES (su encargo, 2026-08-21) ───────────
  // Se hace DESPUÉS de ubicar sus peldaños y no antes, y ése es el orden que
  // importa: lo que se retira es una PROPUESTA repetida, nunca una casilla en la
  // que ya vive un entreno suyo. Ver `colapsarCasillasRepetidas`.
  const repetidas = colapsarCasillasRepetidas(esqueleto, peldanosUbicados, zona, unidad);
  if (repetidas.size > 0) {
    avisos.push(
      `${repetidas.size} ${repetidas.size === 1 ? "casilla propuesta se retira" : "casillas propuestas se retiran"} por ${repetidas.size === 1 ? "repetida" : "repetidas"}: se ${repetidas.size === 1 ? "pintaba" : "pintaban"} EXACTAMENTE igual que otra ` +
        `de su misma columna —misma serie y mismo descanso—, así que la rejilla ofrecía el mismo peldaño dos ` +
        `veces. Se queda la fila cuya forma es la más parecida a la casilla, y la otra se declara en blanco con ` +
        `el sitio donde está: no se rellena con una variante inventada, y ` +
        voz(`ninguna casilla tuya se toca`, `ninguna casilla con entreno guardado se toca`) +
        `.`,
    );
  }
  const tieneFila = (r: RasgosDeFila) => esqueleto.rows.some((f) => mismaBandaDeFila(f.rasgos, r));
  const sinFila = medidos.filter((m) => !tieneFila(m.rasgos)).map((m) => m.id);
  const sinCasilla = peldanosUbicados.filter((u) => u.casilla === null).map((u) => u.id);
  const contencion: ContencionDeLaCelda = {
    medibles: anclas.length,
    conFila: anclas.length - sinFila.length,
    conCasillaEnBase: medidos.filter((m) => ubicarSemilla(esqueleto, m.rasgos, colBase) !== null)
      .length,
    conCasilla: peldanosUbicados.length - sinCasilla.length,
    sinFila,
    sinCasilla,
  };
  if (sinFila.length > 0) {
    // Con el eje anclado en sus peldaños, quedarse sin fila ya solo puede pasar
    // por una razón: la fila se propuso y NINGUNA columna produjo una forma que
    // cayera en ella, así que se cayó por vacía. Es geometría, no la rejilla.
    avisos.push(
      `${sinFila.length} de ` +
        voz(`tus ${anclas.length} peldaños medibles`, `los ${anclas.length} peldaños medibles de esta celda`) +
        ` se quedan sin fila (workouts ` +
        `${sinFila.join(", ")}): el eje la propuso —va anclado en ellos— pero ninguna columna produce una forma ` +
        `con esa continuidad, ni en repeticiones iguales ni en dos tamaños, así que la fila salió vacía y se ` +
        `cayó. Con grano ` +
        `${notacionDeDosis(quantum.valor, unidad)} y repeticiones de ${notacionDeDosis(minPieceValor, unidad)} a ` +
        `${notacionDeDosis(maxPieceValor, unidad)} no hay forma que dé ese reparto.`,
    );
  }

  // ── LOS QUE NO SE DEJAN MEDIR: UNA FRASE, no una por entreno ──────────────
  // El detalle de cada uno viaja entero en `peldanosUbicados`, pero en pantalla
  // esto es un solo renglón. Cuatro párrafos debajo de la tabla es exactamente
  // el muro que él mandó quitar el 2026-08-18, y aquí además todos dirían lo
  // mismo: es un problema de la CELDA, no de cada entreno por separado.
  if (sinMedida.length > 0) {
    const ajenas = [
      ...new Set(
        sinMedida.flatMap((u) => {
          const p = entrada.peldanos.find((x) => x.id === u.id);
          const st = p ? estructuraDePeldano(p, disciplina, zona) : null;
          return st ? zonasAjenas(st, zona) : [];
        }),
      ),
    ].sort();
    avisos.push(
      `${sinMedida.length} de ` +
        voz(`tus ${entrada.peldanos.length} entrenos`, `los ${entrada.peldanos.length} entrenos`) +
        ` de esta celda no salen en la tabla` +
        (ajenas.length > 0
          ? `: tienen las series escritas en ${ajenas.join(" y ")} y aquí se cuenta ${zona}.`
          : ` porque no se sabe cuánto llevan de ${zona}.`),
    );
  }

  // ── LOS QUE NO CABEN EN NINGUNA CASILLA, uno a uno y con su motivo ────────
  // Va como aviso ADEMÁS de viajar en `peldanosUbicados` porque son dos lectores
  // distintos: la rejilla los pinta al lado de la tabla y esta lista los deja
  // legibles para quien mire los avisos. Ninguna de las dos se puede quedar en
  // «no cabe» a secas. Los `sin_medida` NO entran: ya se han dicho de una vez
  // arriba, y repetirlos uno a uno reconstruiría el muro.
  for (const u of peldanosUbicados) {
    if (u.codigo === "sin_medida") continue;
    if (u.motivo !== null) avisos.push(u.motivo);
  }

  // ── DOS PELDAÑOS TUYOS EN LA MISMA CASILLA: un hallazgo, no un empate ─────
  // Medido en el bloque 21 (ciclismo·Z4·N10): sus diez peldaños son cinco formas
  // a dos dosis, y como su notación no anota el descanso entre repeticiones el
  // aplanado funde cada uno en un solo tramo continuo. Resultado: `6x8'` y
  // `4x12'` miden LO MISMO (2.880 s, continuidad 1,000) y reclaman la misma
  // casilla. No es un fallo de la rejilla: es que la rejilla no puede distinguir
  // dos formas suyas con lo que hay escrito.
  const disputadas = new Map<string, number[]>();
  for (const u of peldanosUbicados) {
    if (u.casilla === null || u.disputaCon.length === 0) continue;
    disputadas.set(`${u.casilla.fila}:${u.casilla.col}`, [u.id, ...u.disputaCon].sort((a, b) => a - b));
  }
  for (const [clave, ids] of disputadas) {
    const [f, c] = clave.split(":");
    const textos = ids
      .map((id) => peldanosUbicados.find((u) => u.id === id)?.texto ?? String(id))
      .map((t) => `«${t}»`)
      .join(" y ");
    avisos.push(
      `${ids.length} entrenos ` +
        voz(`tuyos`, `de esta celda`) +
        ` caen en la MISMA casilla (fila ${f}, columna ${c}): ${textos} (workouts ` +
        `${ids.join(", ")}). No se elige uno ` +
        voz(`—los dos son tuyos—`, `—los dos están guardados—`) +
        ` pero conviene saber por qué pasa: la rejilla los ` +
        `mide con el mismo volumen, la misma continuidad, el mismo descanso ENTRE REPETICIONES y los mismos ` +
        `bloques, así que para ella son el mismo entreno. Si de verdad son formas distintas, lo que falta es el ` +
        `descanso escrito: sin él, ${ids.length} repeticiones seguidas se leen como un único tramo continuo.`,
    );
  }

  // ── LOS HUECOS, UNO A UNO Y CON SU MOTIVO ─────────────────────────────────
  // Se recorre el esqueleto YA construido, así que aquí solo quedan las casillas
  // que ni la forma uniforme ni la compuesta pudieron llenar. Los topes son los
  // MISMOS objetos que se pasaron a `buildCellMatrixSkeleton` —no una copia ni
  // un valor recordado—, que es lo que impide que la pantalla cite un tope
  // distinto del que de verdad cerró la casilla.
  const huecos: HuecoUbicado[] = [];
  esqueleto.rows.forEach((row, i) => {
    row.cells.forEach((cell, j) => {
      if (cell !== null) return;
      // Una casilla retirada por repetida NO es un hueco de geometría: la forma
      // cabía. Decir «no cuadra con repeticiones iguales» ahí sería mentir sobre
      // el motivo, que es justo lo que el resto de este bloque existe para
      // evitar. Ver `colapsarCasillasRepetidas`.
      const mismaQue = repetidas.get(`${i + 1}:${j + 1}`);
      // Y el otro hueco que NO es de geometría: aquí sí cabía algo —una serie de
      // dos tamaños— y se ha retirado porque en esta celda él no las escribe.
      // Decir «no cuadra con repeticiones iguales ni en dos tamaños» ahí sería
      // falso: en dos tamaños cuadraba. Ver `rellenoCompuesto`.
      const descartada = row.compuestaDescartada?.[j] ?? null;
      const motivo: MotivoDeHueco = mismaQue
        ? { clase: "repetida", pedida: 0, repes: 0, limite: null, mismaQue }
        : descartada
          ? {
              clase: "compuesta-no-tuya",
              pedida: Math.round(esqueleto.volumes[j]! * row.targetContinuity),
              repes: descartada.reps + (descartada.segunda?.reps ?? 0),
              limite: null,
              descartada: notacionDeCasilla(descartada, zona, unidad),
            }
          : motivoDeHueco({
              volumen: esqueleto.volumes[j] ?? 0,
              continuidadFila: row.targetContinuity,
              minPiece: minPieceValor,
              maxPiece: maxPieceValor,
              maxReps: DEFAULT_MAX_REPS,
            });
      huecos.push({
        fila: i + 1,
        col: j + 1,
        motivo,
        texto: textoDeHueco(motivo, unidad, voz),
        esTope: esTopeDeHueco(motivo),
      });
    });
  });

  /* ── EL EMPATE SE DICE, CON SUS DOS NÚMEROS DELANTE ──────────────────────
     No basta con marcar la casilla: la marca cabe en un símbolo y esto necesita
     una frase, porque lo que hay que decirle no es «ojo» sino QUÉ escribió él y
     QUÉ ha puesto la app en su lugar. Va en su vocabulario —salida, peldaños—
     y termina en la única pregunta que cierra esto: cuál de las dos quiere. */
  for (const e of salidasDeLaCelda.empates) {
    const enSuNotacion = e.empatadas.map((s) => `C/${notacionDeDosis(s, "s")}`);
    avisos.push(
      `La salida de los ${notacionDeVolumen(e.pieza, unidad)} la ha elegido la rejilla, no tú: ` +
        `en esta celda ` +
        voz(`escribes`, `están escritas`) +
        ` ${enSuNotacion.join(" y ")} las mismas veces ` +
        `(${e.veces} y ${e.veces}, de ${e.apariciones}). Se ha puesto ` +
        `C/${notacionDeDosis(e.elegida, "s")} por ser la más corta — es una elección de la app, ` +
        `pendiente de que digas tú cuál va.`,
    );
  }

  const todos = [
    ...avisos,
    ...pasos.flatMap((p) => p.avisos),
    ...esqueleto.avisos,
  ];

  return {
    medible: true,
    semilla: {
      workoutId: semilla.id,
      texto: semilla.texto,
      volumen: base,
      unidad,
      continuidad: medida.shapeContinuity,
      piezas: medida.pieces,
      suya: semillaSuya,
      volumenSegunComposicion,
    },
    procedencia,
    parametros,
    pasos,
    esqueleto,
    semillaEnLaMatriz,
    peldanosUbicados,
    vocabulario: vocabulario.piezas,
    casillasFueraDeVocabulario,
    huecos,
    peldanosLeidos: vocabulario.peldanosLeidos,
    peldanosTotales: vocabulario.peldanosTotales,
    contencion,
    avisos: [...new Set(todos)],
    empatesDeSalida: salidasDeLaCelda.empates,
  };
}

/**
 * ¿Qué casilla de la columna base ocupa el entreno del que se ha partido?
 * `null` si la rejilla no tiene sitio para él — que es una respuesta, y de las
 * importantes: significa que la matriz no representa la celda de la que nació.
 *
 * ── Se comprueba la CASILLA, no solo la etiqueta de la fila (2026-08-16) ────
 * Dos cambios, los dos por lo mismo: con el eje anclado en sus peldaños las
 * filas dejan de estar espaciadas de forma regular y la etiqueta ya no basta.
 *
 *   1. Se recorren TODAS las filas de la banda, no solo la primera. Antes, en
 *      cuanto la primera fila compatible tenía la columna base vacía se devolvía
 *      `null` sin mirar las demás.
 *   2. La casilla tiene que ser SUYA. Una fila etiquetada ≈0,042 puede acabar
 *      conteniendo un `18x100` (0,056) si es la forma más próxima que existe a
 *      ese volumen, y devolver esa coordenada equivaldría a señalar `18x100` y
 *      decir «éste es su entreno» cuando el suyo es `9x100 + 18x50`. Es la
 *      diferencia entre «hay una fila para él» —que es lo que mide
 *      `ContencionDeLaCelda.conFila`— y «esta casilla ES la suya».
 */
/**
 * LOS RASGOS DE UNA CASILLA: los de su forma más el descanso de SU fila.
 *
 * El descanso no se relee de la casilla: viene de la fila, que es quien lo
 * decide (`MatrixCell.descanso` sale de `RasgosDeFila.descansoRelativo × pieza`).
 * Derivarlo de vuelta dividiendo introduciría un redondeo que la comparación no
 * necesita y que haría que una casilla no se pareciera a su propia fila.
 */
/**
 * RETIRA LAS CASILLAS QUE SE PINTAN DOS VECES en una misma columna. Devuelve,
 * por coordenada retirada (`"fila:col"`, 1-indexada), dónde está la que se
 * queda.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * POR QUÉ HACÍA FALTA, Y POR QUÉ NO SE ARREGLA CAMBIANDO EL EJE
 * ══════════════════════════════════════════════════════════════════════════
 * Medido el 2026-08-21 sobre las 472 celdas: de las 21.419 casillas de la
 * rejilla, **11.160 (52,1%) eran un duplicado de otra de su misma columna**, y
 * el 62,8% de las columnas tenía al menos una. En su celda del caso se ve a
 * simple vista: tres filas dando `6x50Z6 + 12x25Z6`, dos dando `9x50Z6 + 6x25Z6`.
 *
 * El 65,6% de esos pares nace de que la fila es DENSIDAD —dos filas con la misma
 * continuidad que solo se diferencian en el descanso—. **La fila sigue siendo
 * densidad: es doctrina suya y aquí no se relitiga.** Lo que se corrige es otra
 * cosa, y más pequeña: que la rejilla OFREZCA dos veces la misma casilla.
 *
 * ── LA VARA ES LO QUE SE VE, no la forma ──────────────────────────────────
 * Y esa distinción es la que salva su escalera de descanso. Sus diez `10x2'Z4`
 * de carrera·Z4·activar tienen la MISMA forma y van de `r=2'` a `r=30"`: son
 * diez peldaños suyos, no una repetición, y con una firma de forma sola nueve
 * de ellos desaparecerían. Con `firmaVisibleDeCasilla` —forma MÁS descanso— se
 * conservan enteros, y en cambio sí caen las dos filas de natación que escriben
 * las dos `18x50Z6 C/≈1'` porque su descanso relativo, ya limpio de la `R=` de
 * bloque, da el mismo ciclo.
 *
 * ── TRES REGLAS, Y LA PRIMERA ES INNEGOCIABLE ─────────────────────────────
 *   1. **Una casilla con un entreno suyo dentro NO se toca.** Nunca. Si dos
 *      suyos se pintan igual, se quedan los dos: eso es un hallazgo sobre la
 *      rejilla (no sabe distinguirlos) y ya se dice en su propio aviso, no algo
 *      que se resuelva borrando uno.
 *   2. Se queda la fila cuya continuidad está más cerca de la de la casilla —la
 *      que de verdad le corresponde—; a igualdad, la de más arriba.
 *   3. La retirada se declara EN BLANCO con el sitio donde está la que se queda.
 *      No se rellena con otra forma: rellenar es lo que producía `2x775` cuatro
 *      veces seguidas (ver el docblock de `buildCellMatrixSkeleton`).
 */
function colapsarCasillasRepetidas(
  esqueleto: CellMatrixSkeleton,
  peldanosUbicados: readonly PeldanoEnLaMatriz[],
  zona: string,
  unidad: "m" | "s",
): Map<string, { fila: number; notacion: string }> {
  const retiradas = new Map<string, { fila: number; notacion: string }>();
  const suyas = new Set(
    peldanosUbicados
      .filter((u) => u.casilla !== null)
      .map((u) => `${u.casilla!.fila}:${u.casilla!.col}`),
  );

  esqueleto.volumes.forEach((_, col) => {
    const porFirma = new Map<string, number[]>();
    esqueleto.rows.forEach((row, i) => {
      const cell = row.cells[col];
      if (!cell) return;
      const firma = firmaVisibleDeCasilla(cell, row.rasgos, zona, unidad);
      const grupo = porFirma.get(firma);
      if (grupo) grupo.push(i);
      else porFirma.set(firma, [i]);
    });

    for (const [firma, filas] of porFirma) {
      if (filas.length < 2) continue;
      const conEntrenoSuyo = filas.filter((i) => suyas.has(`${i + 1}:${col + 1}`));
      // Quién se queda. Con un entreno suyo dentro, ninguna de esas se retira.
      const seQuedan =
        conEntrenoSuyo.length > 0
          ? conEntrenoSuyo
          : [
              filas.reduce((mejor, i) => {
                const d = (k: number) => {
                  const cell = esqueleto.rows[k]!.cells[col]!;
                  return Math.abs(esqueleto.rows[k]!.rasgos.continuidad - cell.continuity);
                };
                return d(i) < d(mejor) ? i : mejor;
              }, filas[0]!),
            ];
      const referencia = seQuedan[0]!;
      for (const i of filas) {
        if (seQuedan.includes(i)) continue;
        esqueleto.rows[i]!.cells[col] = null;
        retiradas.set(`${i + 1}:${col + 1}`, {
          fila: referencia + 1,
          notacion: firma.trim(),
        });
      }
    }
  });

  return retiradas;
}

function rasgosDeCasilla(row: { rasgos: RasgosDeFila }, cell: MatrixCell): RasgosDeFila {
  return {
    continuidad: cell.continuity,
    descansoRelativo: row.rasgos.descansoRelativo,
    descansoCompleto: row.rasgos.descansoCompleto,
    descansoDerivado: row.rasgos.descansoDerivado,
    reparto: esCompuesta(cell) ? "compuesta" : "uniforme",
    // LOS BLOQUES SALEN DE LA CASILLA, no de la etiqueta de su fila — igual que
    // el reparto y por la misma razón: aquí se responde «qué ES esta casilla»,
    // no «qué buscaba su fila». El esqueleto solo pone una forma en una fila de
    // B bloques cuando de verdad se parte en B, así que las dos respuestas
    // coinciden; leerlo de la casilla es lo que mantiene esa promesa
    // comprobable en vez de darla por buena.
    bloques: cell.bloques ?? 1,
    entreBloquesRelativo: row.rasgos.entreBloquesRelativo,
    // De la FILA, como el descanso relativo y por lo mismo: es el eje de
    // densidad de la fila, no algo que la casilla decida por su cuenta.
    descansoOtraUnidad: row.rasgos.descansoOtraUnidad,
  };
}

export function ubicarSemilla(
  esqueleto: CellMatrixSkeleton,
  /**
   * LOS TRES RASGOS de la semilla, no solo su continuidad (2026-08-19). Con la
   * continuidad sola esta función daba por colocado un `10x2' r=30"` en la
   * casilla de un `10x2' r=2'`: la misma forma con la mitad de descanso, que es
   * otro entreno.
   */
  rasgosSemilla: RasgosDeFila,
  /**
   * En qué columna está la dosis de la semilla, 0-indexado. **Dejó de ser
   * siempre la primera el 2026-08-18**: desde que el eje de volumen también baja
   * a las dosis suyas por debajo de la semilla, la columna base puede tener
   * columnas a su izquierda. Con el 0 de antes, esta función miraba la columna
   * MÁS CORTA y devolvía una coordenada que `ubicarPeldanos` —que sí compara el
   * volumen— declaraba inexistente: dos partes de la misma pantalla diciendo
   * cosas contrarias del mismo entreno.
   */
  colBase = 0,
): CoordenadaCasilla | null {
  for (let i = 0; i < esqueleto.rows.length; i++) {
    const row = esqueleto.rows[i]!;
    if (!mismaBandaDeFila(row.rasgos, rasgosSemilla)) continue;
    const casilla = row.cells[colBase];
    if (casilla === null || casilla === undefined) continue;
    if (!mismaFila(rasgosDeCasilla(row, casilla), rasgosSemilla)) continue;
    return { fila: i + 1, col: colBase + 1 };
  }
  return null;
}

/** `0.0625` → `"6,3"`. La coma decimal la pone `formatNumber` (fuente única). */
function porcentaje(x: number, decimales = 1): string {
  return formatNumber(x * 100, decimales);
}

/**
 * Distancia RELATIVA entre dos volúmenes, en la escala del mayor.
 *
 * El denominador es el mayor de los dos —no «el volumen de la columna»— por una
 * razón concreta: `MatrixCell.volumeDeviation` se mide contra la columna, y si
 * aquí se dividiera por el volumen del peldaño, una casilla que la rejilla
 * considera dentro de la banda podría salir fuera al mirarla desde el otro lado
 * justo en el borde. Con la escala del mayor las dos lecturas no se pueden
 * contradecir, y es además la misma forma que usa `sameContinuity` en el otro
 * eje: una tubería, una vara.
 */
function distanciaDeVolumen(a: number, b: number): number {
  const escala = Math.max(Math.abs(a), Math.abs(b));
  return escala === 0 ? 0 : Math.abs(a - b) / escala;
}

/**
 * CADA PELDAÑO SUYO EN SU CASILLA — o el motivo exacto de que no la tenga.
 *
 * ── Qué arregla, y por qué era grave ───────────────────────────────────────
 * `ubicarSemilla` responde a UNA pregunta («¿cabe el entreno del que nació la
 * rejilla?») y la responde solo en la COLUMNA BASE. Con eso, de una escalera de
 * diez peldaños la rejilla podía marcar uno. Su corrección del 2026-08-16,
 * mirando la pantalla, es que la escalera y la rejilla no son dos cosas: «la
 * escalera ya está dentro de la rejilla, la escalera es la interpretación de la
 * nueva rejilla». Para que eso sea verdad hay que poder marcarla entera.
 *
 * Y buscar en todas las columnas no es un detalle: **sus escaleras de bici suben
 * la dosis peldaño a peldaño.** El bloque 21 va de 2.880 s a 3.600 s, así que
 * cinco de sus diez peldaños no viven en la columna base ni pueden vivir.
 *
 * ── LA CASILLA TIENE QUE SER SUYA DE VERDAD ────────────────────────────────
 * Dos condiciones, y las dos hacen falta:
 *   1. misma CONTINUIDAD que la casilla (no solo que la etiqueta de la fila:
 *      una fila ≈0,042 puede acabar conteniendo un `18x100` de 0,056 si es lo
 *      más próximo que existe a ese volumen), y
 *   2. mismo VOLUMEN dentro de `VOLUME_TOLERANCE` — la tolerancia ÚNICA con la
 *      que esta tubería elige columnas y pinta casillas. No se inventa otra.
 * Señalar una casilla que solo cae cerca y decir «éste es tu entreno» es el
 * error que el docblock de `ubicarSemilla` prohíbe, y con tres columnas en vez
 * de una hay tres veces más ocasiones de cometerlo.
 *
 * ── DOS PELDAÑOS EN LA MISMA CASILLA: se declara, no se arbitra ────────────
 * Ver `PeldanoEnLaMatriz.disputaCon`. Elegir un ganador escondería un entreno
 * suyo detrás de otro y, sobre todo, escondería el hallazgo: cuando pasa, lo
 * que hay debajo es que la rejilla no distingue dos formas suyas.
 *
 * Puro: ni base de datos, ni parser, ni reloj. La medida ya viene hecha.
 *
 * @param unidad     solo para escribir los motivos en su notación (`48'` / `1400`).
 * @param tolerancia banda de volumen. Por defecto la de la tubería.
 */
export function ubicarPeldanos(
  esqueleto: CellMatrixSkeleton,
  peldanos: readonly PeldanoMedido[],
  unidad: UnidadDePieza = "m",
  tolerancia: number = VOLUME_TOLERANCE,
): PeldanoEnLaMatriz[] {
  const ubicados = peldanos.map((p) => ubicarUnPeldano(esqueleto, p, unidad, tolerancia));

  // LA DISPUTA, después de ubicarlos a todos: solo se sabe quién comparte
  // casilla cuando están todos colocados.
  const porCasilla = new Map<string, PeldanoEnLaMatriz[]>();
  for (const u of ubicados) {
    if (u.casilla === null) continue;
    const clave = `${u.casilla.fila}:${u.casilla.col}`;
    const grupo = porCasilla.get(clave);
    if (grupo) grupo.push(u);
    else porCasilla.set(clave, [u]);
  }
  for (const grupo of porCasilla.values()) {
    if (grupo.length < 2) continue;
    for (const u of grupo) u.disputaCon = grupo.filter((o) => o.id !== u.id).map((o) => o.id);
  }

  return ubicados;
}

function ubicarUnPeldano(
  esqueleto: CellMatrixSkeleton,
  p: PeldanoMedido,
  unidad: UnidadDePieza,
  tolerancia: number,
): PeldanoEnLaMatriz {
  // AQUÍ LA PROCEDENCIA ES EXACTA, no de la celda: se habla de UN peldaño y se
  // sabe quién lo escribió. Llamarle «tu «…»» a un entreno que propuso la IA es
  // firmárselo, y estas frases se leen enteras debajo de la tabla.
  const suyo = p.suyo
    ? `Tu «${p.texto}» (workout ${p.id})`
    : `El «${p.texto}» propuesto por la IA (workout ${p.id})`;
  /** Segunda persona solo para SU material. Ver `PeldanoMedido.suyo`. */
  const v = (suya: string, ajena: string) => (p.suyo ? suya : ajena);
  const base: PeldanoEnLaMatriz = {
    ...p,
    casilla: null,
    codigo: null,
    motivo: null,
    disputaCon: [],
  };

  // 1. TODAS las filas cuya continuidad case — no solo la primera. Con el eje
  //    anclado en sus peldaños las filas dejan de estar espaciadas de forma
  //    regular y dos pueden caer dentro de la misma banda.
  const filas: number[] = [];
  esqueleto.rows.forEach((r, i) => {
    if (mismaBandaDeFila(r.rasgos, p.rasgos)) filas.push(i);
  });

  if (filas.length === 0) {
    const hay = esqueleto.rows.map((r) => formatNumber(r.targetContinuity, 3)).join(" · ");
    return {
      ...base,
      codigo: "sin_fila",
      motivo:
        `${suyo} reparte el volumen con una continuidad de ` +
        `${formatNumber(p.continuidad, 3)}` +
        (p.rasgos.descansoRelativo > 0
          ? ` y un descanso de ${porcentaje(p.rasgos.descansoRelativo)}% de la pieza`
          : ``) +
        ` (${p.rasgos.reparto === "compuesta" ? "serie de dos tamaños" : "repeticiones iguales"}` +
        (p.rasgos.bloques > 1 ? `, en ${p.rasgos.bloques} bloques` : ``) +
        `), y la rejilla no tiene ninguna fila con esos rasgos` +
        (hay ? `. Las filas que hay son ${hay}` : `: la rejilla se ha quedado sin filas`) +
        v(`. Este entreno tuyo no está en su propio mapa.`, `. Este entreno no está en el mapa de su celda.`),
    };
  }

  // 2. TODAS las columnas, no solo la base. La mejor casilla es la de menos
  //    diferencia de volumen; a igualdad, la columna más baja (la más cercana a
  //    la dosis de partida).
  let mejor: { fila: number; col: number; dist: number } | null = null;
  let suFormaEn: { volumen: number; dist: number } | null = null;
  let otraForma: { notacion: string; continuity: number; reparto: string } | null = null;

  for (const i of filas) {
    const row = esqueleto.rows[i]!;
    row.cells.forEach((c, j) => {
      if (c === null || c === undefined) return;
      // LOS TRES RASGOS, no solo la continuidad (2026-08-19). El que más
      // rechaza aquí es el REPARTO: una casilla `10x50` no puede representar su
      // `2x(1x100 c/4';6x25/5")` por mucho que el trozo efectivo se parezca.
      if (!mismaFila(rasgosDeCasilla(row, c), p.rasgos)) {
        if (otraForma === null) {
          // Sin zona: este texto va en una lista de avisos, no en una casilla.
          otraForma = {
            notacion: notacionDeCasilla(c, "", unidad),
            continuity: c.continuity,
            reparto: esCompuesta(c) ? "compuesta" : "uniforme",
          };
        }
        return;
      }
      const dist = distanciaDeVolumen(p.volumen, c.volume);
      if (suFormaEn === null || dist < suFormaEn.dist) suFormaEn = { volumen: c.volume, dist };
      if (dist > tolerancia + 1e-9) return;
      if (mejor === null || dist < mejor.dist) mejor = { fila: i + 1, col: j + 1, dist };
    });
  }

  if (mejor !== null) {
    const m: { fila: number; col: number } = mejor;
    return { ...base, casilla: { fila: m.fila, col: m.col } };
  }

  // 3. Sin casilla: se dice CUÁL de los tres estorbos ha sido, en este orden de
  //    precisión decreciente. Un `null` mudo no vale.
  if (suFormaEn !== null) {
    const s: { volumen: number; dist: number } = suFormaEn;
    const volumenes = esqueleto.volumes;
    return {
      ...base,
      codigo: "volumen_fuera",
      motivo:
        `${suyo} tiene su forma en la rejilla pero no su dosis: son ` +
        `${notacionDeVolumen(p.volumen, unidad)} y la casilla más próxima con esa forma trae ` +
        `${notacionDeVolumen(s.volumen, unidad)} — un ${porcentaje(s.dist)}% de diferencia, por encima del ` +
        `${porcentaje(tolerancia)}% que admite la rejilla. El eje de volumen va de ` +
        `${notacionDeVolumen(volumenes[0] ?? 0, unidad)} a ` +
        `${notacionDeVolumen(volumenes[volumenes.length - 1] ?? 0, unidad)}: para llegar a ` +
        v(`este entreno tuyo`, `este entreno`) +
        ` haría falta otra columna.`,
    };
  }

  if (otraForma !== null) {
    const o: { notacion: string; continuity: number; reparto: string } = otraForma;
    const distintoReparto = o.reparto !== p.rasgos.reparto;
    return {
      ...base,
      codigo: "otra_forma",
      motivo:
        `${suyo} cae en una fila de continuidad ≈${formatNumber(p.continuidad, 3)} y lo que hay ahí ` +
        `es ${o.notacion} (continuidad ${formatNumber(o.continuity, 3)}), que NO es ` +
        v(`tu forma`, `su forma`) +
        `: ` +
        (distintoReparto
          ? p.rasgos.reparto === "compuesta"
            ? v(`tu entreno`, `ese entreno`) +
              ` mezcla DOS tamaños de repetición y esa casilla los tiene todos iguales. Aterrizaban ` +
              `juntos porque su trozo EFECTIVO se parece, y ese promedio es justo lo que dejó de valer el ` +
              `2026-08-19: una forma compuesta no es un tamaño de trozo, es otra forma`
            : v(`tu entreno`, `ese entreno`) +
              ` lleva todas las repeticiones iguales y esa casilla mezcla dos tamaños`
          : `la rejilla reparte ese volumen de otra manera y no da con ` +
            v(`el tuyo`, `el suyo`)) +
        v(
          `. Marcar esa casilla como tuya sería señalar un entreno que no escribiste.`,
          `. Marcar esa casilla como si llevara ese entreno sería señalar algo que no está ahí.`,
        ),
    };
  }

  // Solo queda una posibilidad: la(s) fila(s) que le tocan están vacías en TODAS
  // las columnas. Cualquier casilla no nula habría caído en una de las dos ramas
  // de arriba.
  return {
    ...base,
    codigo: "fila_vacia",
    motivo:
      `${suyo} tiene fila (continuidad ≈${formatNumber(p.continuidad, 3)}) pero esa fila está vacía ` +
      `en las ${esqueleto.volumes.length} columnas: ninguna dosis del eje produce repeticiones iguales con ese ` +
      `reparto.`,
  };
}

/**
 * Las piezas de una casilla: una, o las DOS cuando es compuesta. Se saca aparte
 * porque la marca de «repetición nueva» y el aviso que la enumera tienen que
 * mirar exactamente lo mismo — mirar solo la primera dejaría sin marcar la mitad
 * de una serie de dos tamaños.
 */
function piezasDeCasilla(cell: { piece: number; segunda?: { piece: number } }): number[] {
  return cell.segunda ? [cell.piece, cell.segunda.piece] : [cell.piece];
}

/**
 * Las casillas con ALGUNA pieza que él no escribe en esta celda. Con el
 * vocabulario vacío devuelve vacío: sin nada medido no se puede acusar a ninguna
 * casilla de salirse de un vocabulario que no existe.
 */
export function casillasFueraDelVocabulario(
  esqueleto: CellMatrixSkeleton,
  vocabulario: readonly number[],
): CoordenadaCasilla[] {
  if (vocabulario.length === 0) return [];
  const suyas = new Set(vocabulario);
  const fuera: CoordenadaCasilla[] = [];
  esqueleto.rows.forEach((row, i) => {
    row.cells.forEach((cell, j) => {
      if (cell && piezasDeCasilla(cell).some((p) => !suyas.has(p))) {
        fuera.push({ fila: i + 1, col: j + 1 });
      }
    });
  });
  return fuera;
}
