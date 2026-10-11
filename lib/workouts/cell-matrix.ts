/**
 * EL ESQUELETO DE LA MATRIZ DE UNA CELDA. Puro, determinista, sin LLM.
 *
 * ── Qué es una celda (doctrina suya, 2026-08-14) ────────────────────────────
 * Una celda del catálogo NO es una lista de peldaños: es una MATRIZ.
 *
 *              vol×1      vol×1,1     vol×1,2    →  EJE VOLUMEN (la dosis)
 *   fila 1     .......    .......     .......       progresión semanal
 *   fila 2     .......    .......     .......
 *   fila N     .......    .......     .......
 *      ↓
 *   EJE CONTINUIDAD — "los peldaños van hacia hacer el esfuerzo más continuo".
 *   Mismo volumen en toda la fila; lo que cambia es la FORMA.
 *
 * ── Por qué esto es CÓDIGO y no un prompt ───────────────────────────────────
 * La primera tirada del motor (Terra, 2026-08-14, docs/diseno/rejilla-celda-z3.md)
 * pedía la matriz entera al LLM y salieron cuatro fallos, TODOS aritméticos:
 *   · `28x50Z3` — 28 repeticiones de 50 m en una zona de tempo.
 *   · Dos peldaños IDÉNTICOS (`1x1000Z3 continuo` y `1000Z3 continuo`) para
 *     rellenar hasta el número de filas que se le pidió.
 *   · Un peldaño plano: `14x100 r=25"` y `14x100 r=15"` como dos filas
 *     distintas (misma continuidad; movió el descanso, que es el otro eje).
 *   · Filas incoherentes entre columnas: la fila 3 era `4x250` a 1000 m,
 *     `4x300` a 1200 y `7x200` a 1400 — tres cosas distintas en la misma fila.
 * En cambio, el volumen total —lo ÚNICO que el prompt le obligaba a verificar
 * multiplicando— cuadró exacto en los 30 peldaños. La conclusión es directa:
 * **la forma es aritmética y no se le pide a un modelo; el descanso es doctrina
 * y ahí sí hace falta.** Este módulo hace la aritmética.
 *
 * ── La fila es una CONTINUIDAD, no una distancia ────────────────────────────
 * Medido al construir esto: los volúmenes no se llevan bien entre sí. Con
 * 1000/1200/1400 m y piezas múltiplo de 25:
 *   · repeticiones válidas comunes a los tres volúmenes: {1, 2, 4} — 3 filas.
 *   · distancias de pieza comunes a los tres: {100, 200} — 2 filas.
 * Si la fila se identifica por el número de repeticiones o por los metros de
 * la pieza, la matriz se queda en dos o tres filas. Por eso la fila se
 * identifica por CONTINUIDAD: qué fracción del volumen va de una tirada. La
 * fila «continuidad ≈ 0,25» existe en los tres volúmenes y se realiza como
 * 4x250, 4x300 y 4x350: la MISMA forma a tres dosis. Eso es una matriz; tres
 * escaleras sueltas no lo son.
 *
 * QUÉ MIDE EXACTAMENTE (cambiado el 2026-08-15). La coordenada es
 * `shapeContinuity` = 1 / piezas efectivas, y vive en `lib/workouts/hardness.ts`
 * junto a la lista de trozos que mide. Este módulo solo construye casillas de
 * N PIEZAS IGUALES, donde esa coordenada vale 1/N —el mismo número de siempre,
 * ni un valor cambia aquí—, pero se llama a la función compartida en vez de
 * escribir `1/reps` a mano: la medida vieja («pieza más larga / volumen»)
 * estaba copiada en cuatro ficheros y no separaba las composiciones, que son el
 * 38,6% de su catálogo. Una fórmula, un sitio.
 *
 * ── El número de filas SALE de la geometría ─────────────────────────────────
 * "Estamos estableciendo que sean 10 filas pero pueden ser menos, habitualmente
 * lo serán — esto es por convención que lo hizo el entrenador" (él). Aquí no se
 * pide un número: se enumeran las formas que de verdad caben y salen las que
 * salgan. Pedir un número fijo es lo que hizo al modelo duplicar un peldaño.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * REVISIÓN DE DOCTRINA — 2026-08-19: LA FILA YA NO ES UN TAMAÑO DE TROZO
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Lo de arriba se conserva porque explica de dónde viene el diseño y sigue
 * siendo verdad de la parte que sigue en pie. Lo que cambia es esto:
 *
 * ── QUÉ DECÍA ANTES (2026-08-14) ────────────────────────────────────────────
 *   1. «10 filas pero pueden ser menos, habitualmente lo serán»: las 10 eran un
 *      TECHO aspiracional y la geometría dictaba cuántas salían de verdad.
 *   2. La coordenada de fila era el TAMAÑO DE TROZO (`shapeContinuity`): qué
 *      fracción del volumen va de una tirada. El descanso quedaba fuera del eje
 *      a propósito («la forma es aritmética; el descanso es doctrina»).
 *
 * ── QUÉ DICE AHORA (él, 2026-08-19) ─────────────────────────────────────────
 *   1. «esto tendría que tener 10 filas para todos los volúmenes, MÍNIMO,
 *      porque no aparecen» — mirando natación·Z7·mantenimiento·N10, que enseña
 *      seis. Las 10 pasan de techo a SUELO.
 *   2. «sigo sin entender por qué me salen dos peldaños en la misma celda; con
 *      la semántica de ahora eso no tiene sentido», y la corrección que lo
 *      arregla: **«Es la opción 1 pero en la columna, o sea hacia abajo, porque
 *      es más concentrado manteniendo volumen.»**
 *
 * Esa segunda frase es la que mueve el eje. Las columnas siguen siendo el
 * VOLUMEN; la fila deja de ser «tamaño de trozo» y pasa a ser **DENSIDAD**, de
 * la que el tamaño de trozo y el descanso son dos expresiones. Bajar por una
 * columna = mismo volumen, más concentrado — sea por trozos más largos o por
 * menos descanso. Ver `RasgosDeFila` y `densidadDeFila`.
 *
 * ── POR QUÉ (medido, no elegido) ────────────────────────────────────────────
 * Su escalera de carrera·Z4·desarrollo_activar·N1 son **diez peldaños que son
 * todos `10x2'Z4` y solo cambian el descanso**, de `r=2'` a `r=30"` en pasos de
 * 10". Con la fila como tamaño de trozo los diez son la MISMA casilla —
 * literalmente, y en diez celdas del catálogo a la vez (N1 a N8 de esa misma
 * familia). Con la fila como densidad son diez filas de la misma columna.
 *
 * Barrido del catálogo entero antes de tocar nada (`scripts/eval/
 * _filas-descanso-medir.ts` (archivo 2026-10-11-scripts-versionados), 3.390 peldaños suyos medidos):
 *
 *   montones de 2+ entrenos en la misma casilla        607
 *   · los deshace el DESCANSO en el eje                425  (70,0%)
 *   · los deshace además separar la COMPUESTA           79 más
 *   filas que salen de sus peldaños, vara vieja      1.673
 *   filas que salen de sus peldaños, vara nueva      2.714  (+62%)
 *
 * Y el resultado sobre la rejilla entera, con el motor ya cambiado (los tres
 * barridos, `_colisiones-casilla.ts` · `_filas-panorama.ts` ·
 * `_no-caben-panorama.ts` (archivo 2026-10-11-scripts-versionados), sobre las 472 celdas-nivel del catálogo):
 *
 *                                     antes         después
 *   casillas con 2+ entrenos suyos    558 (23,7%)   245 (8,2%)
 *   entrenos suyos apilados         1.435           526
 *   filas del catálogo               2.311         3.884
 *   filas por celda (media)              4,90          8,23
 *   celdas con 10 filas o más         23 (4,9%)    225 (47,7%)
 *   entrenos suyos DENTRO             95,4%         96,4%
 *
 * ── Y EL SEGUNDO DEFECTO: promediar una compuesta la disfraza de uniforme ───
 * «Una forma compuesta no es un tamaño de trozo: es otra forma» (él, el mismo
 * día). `2x(1x100 c/4';6x25/5")` tiene un trozo EFECTIVO de 55 m y por eso
 * aterrizaba junto a `10x50` — un pico de 100 con veinticinco cortos detrás
 * enseñado como una serie plana. Medido: **639 de sus 3.230 peldaños con
 * casilla (19,8%) son compuestos y estaban representados por una casilla
 * uniforme.** El promedio los aplanaba. Desde hoy el REPARTO (uniforme /
 * compuesta) es el tercer rasgo de la fila y una casilla uniforme no puede
 * representar un entreno compuesto ni al revés.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * EL CUARTO RASGO: CUÁNTOS BLOQUES (él, 2026-08-27)
 * ══════════════════════════════════════════════════════════════════════════
 * *«Tres distintos: falta un eje.»* Mirando su celda de carrera·Z7·
 * desarrollo_generico·N10, donde `3x(4x1’Z7 r=2’)r=3’Z1`, `2x(6x1’Z7 r=2’)r=3’Z1`
 * y `12x1’Z7 r=2’` caían en la MISMA casilla. No es un empate: son tres
 * conceptos de entrenamiento y la diferencia está en cuántas veces se corta el
 * trabajo — 1.980, 1.800 y 1.440 segundos de recuperación total.
 *
 * Caían juntos por la otra mitad de una decisión suya bien tomada: la
 * recuperación ENTRE BLOQUES se resta antes de calcular el descanso de la fila
 * (2026-08-21), porque el eje significa «descanso por repetición» y su `r=3’Z1`
 * va una vez por bloque. Con esa resta los tres dan 2,00 clavado. La resta es
 * correcta; lo que faltaba era el eje que recogiera lo restado. Ver
 * `RasgosDeFila.bloques` y `bloquesDeEntreno` (`lib/library/matriz-celda.ts`).
 *
 * Sobre las 472 celdas medibles del catálogo (`scripts/eval/
 * _eje-bloques-medir.ts` (archivo 2026-10-11-scripts-versionados), 3.416 peldaños suyos, el 28,7% con más de un bloque —
 * 514 de dos, 306 de tres, y ninguno de más de diez):
 *
 *                                     antes         después
 *   casillas con 2+ entrenos suyos    418           213   (−49,0%)
 *   entrenos suyos apilados           907           447   (−50,7%)
 *   celdas con alguna apilada         228           140
 *   peldaños suyos CON casilla      3.252         3.254
 *   filas del catálogo              3.645         4.030
 *
 * Y nadie se queda fuera al separar: los peldaños sin casilla bajan de 134 a
 * 132. La contrapartida que había que vigilar —una fila de tres bloques solo
 * admite formas cuyas repeticiones se parten en tres— no se cobró ninguna.
 *
 * ── LO QUE NO CAMBIA ────────────────────────────────────────────────────────
 * El razonamiento viejo sigue mandando en su terreno: la forma sigue siendo
 * aritmética y no se le pide a un modelo; el eje sigue anclado en sus peldaños;
 * una fila sin ni una casilla se sigue cayendo; y **10 sigue sin ser un número
 * que se rellene**. Si una celda no llega a diez filas honestas, se llega hasta
 * donde se pueda y se dice cuántas faltan y por qué (ver `AVISO_SUELO_FILAS`).
 */

import { formatNumber } from "@/lib/format";
import { shapeContinuity } from "@/lib/workouts/hardness";
import { LADDER_DOCTRINE } from "@/lib/workouts/ladder-grammar";

/**
 * UNA DOSIS EN LA NOTACIÓN DEL ENTRENADOR. Metros tal cual; segundos en minutos.
 *
 * ── Por qué en minutos y NUNCA en horas (medido, 2026-08-17) ────────────────
 * `lib/format.ts::formatDuration` —el formateador general de la casa— pasa a
 * horas al llegar a 3.600 s: `1h`, `1h 6'`. Su catálogo dice que él no escribe
 * así. Barrido sobre las descripciones de `workouts`:
 *
 *   notación con horas (`1h`, `1h30`)          0 entrenos
 *   minutos de 60 para arriba                  7 entrenos: `60'`, `68'`, `76'`,
 *                                              `80'`, `84'`, `85'`, `135'`
 *
 * El peldaño 10 del bloque 21 se llama literalmente `60' PZ4, subiendo puerto`.
 * Enseñarle `1h` sería enseñarle su propio catálogo en un idioma que no usa, así
 * que la rejilla se queda en minutos aunque pase de la hora.
 *
 * Vive AQUÍ y no en el panel porque los avisos que se pintan en pantalla se
 * escriben en `matriz-celda.ts` (que no puede importar un componente cliente) y
 * la rejilla los pinta al lado de las casillas: dos formateadores para la misma
 * unidad en la misma tabla es la divergencia silenciosa que este módulo ya pagó
 * con las dos tolerancias de volumen.
 *
 * Uno de los NUEVE «segundos → texto» del repo; el índice de los nueve, y
 * por qué NO se fusionan, está en `lib/format.ts`.
 */
export function notacionDeDosis(valor: number, unidad: "m" | "s"): string {
  if (unidad === "m") return String(valor);
  const v = Math.round(valor);
  const min = Math.floor(v / 60);
  const seg = v % 60;
  if (min === 0) return `${seg}"`;
  return seg === 0 ? `${min}'` : `${min}'${String(seg).padStart(2, "0")}"`;
}

/**
 * UN VOLUMEN (el total de una columna o de una casilla), no una repetición.
 *
 * La única diferencia con `notacionDeDosis` es la unidad escrita. Dentro de una
 * casilla la repetición va pegada a la zona y sin unidad —`8x200Z4`, `16x1'Z4`,
 * como lo escribe él—, pero un total suelto («son 600 y la más próxima trae
 * 750») necesita decir de qué habla. En tiempo no hace falta: su propia notación
 * ya la lleva dentro y `48'` no se confunde con metros.
 */
export function notacionDeVolumen(valor: number, unidad: "m" | "s"): string {
  return unidad === "m" ? `${valor} m` : notacionDeDosis(valor, "s");
}

/** Una casilla del esqueleto: la FORMA, sin el descanso (que es doctrina). */
export interface MatrixCell {
  /** Nº de repeticiones de la primera parte (la de pieza LARGA). */
  reps: number;
  /** Metros (o segundos) por repetición de la primera parte. */
  piece: number;
  /**
   * Volumen REAL de la casilla. Uniforme: `reps × piece`. COMPUESTA:
   * `reps × piece + segunda.reps × segunda.piece`. Nunca es el nominal de la
   * columna: para eso está `volumeDeviation`.
   */
  volume: number;
  /**
   * La coordenada de la FILA: `shapeContinuity` de sus trozos. Con N piezas
   * iguales vale exactamente 1/N; en una compuesta vale 1 / piezas EFECTIVAS,
   * que no es el recuento (ver `piezaEfectiva`).
   */
  continuity: number;
  /**
   * Desviación relativa respecto al volumen que pedía la columna. 0 = exacto.
   * Se expone porque con la banda de tolerancia el volumen de una casilla ya no
   * es necesariamente el nominal de su columna, y ocultarlo sería mentir sobre
   * la invariante.
   */
  volumeDeviation: number;
  /**
   * LA SEGUNDA PARTE, cuando la casilla es una serie de DOS tamaños de pieza
   * (`5x50 + 2x25`). Ausente = casilla uniforme, como toda la vida.
   *
   * ── Por qué existe (su queja del 2026-08-18, viendo la pantalla) ──────────
   * «dice que NO CABE en la mayoría, esto no me gusta nada». Y era verdad: en
   * su celda de natación·Z7·desarrollo_generico·N2, **16 de 30 casillas** decían
   * «no cabe». La causa no era doctrinal sino aritmética: `validShapes` solo
   * genera N repeticiones de la MISMA pieza, así que para la casilla (7 trozos,
   * 300 m) haría falta una pieza de 42,8 m — que no existe en la cuadrícula.
   *
   * Pero eso él lo escribe todos los días: `5x50 + 2x25` son 7 trozos y 300 m
   * exactos. Medido en su base, **1.184 de sus entrenos llevan un `+` dentro**;
   * `composition.ts` ya lo tenía contado por otra vía (38,6% del catálogo). La
   * serie compuesta no es un caso raro: es su forma normal de escribir.
   *
   * ── LA UNIFORME SIEMPRE GANA ─────────────────────────────────────────────
   * Esto RELLENA lo que estaba vacío; no sustituye a nada. `buildCellMatrixSkeleton`
   * asigna primero todas las formas uniformes y solo baja aquí en las casillas
   * que quedaron en `null`.
   */
  segunda?: { reps: number; piece: number };
  /**
   * EL DESCANSO ENTRE REPETICIONES, en la unidad de la celda (metros o
   * segundos). Ausente = esta fila no lleva descanso en el eje.
   *
   * Existe desde la revisión del 2026-08-19 (ver el docblock del módulo): la
   * fila pasó a ser DENSIDAD y el descanso es la mitad de esa coordenada, así
   * que una casilla sin descanso ya no dice toda la forma. Sale de
   * `RasgosDeFila.descansoRelativo × piece` — no se inventa por casilla: **toda
   * la fila lleva el mismo descanso relativo**, que es lo que la convierte en
   * una fila y no en una lista de casillas sueltas.
   *
   * Es OPCIONAL a propósito. Los consumidores de aguas abajo
   * (`lib/library/casilla-a-estructura.ts`, `lib/ai/cell-matrix-generator.ts`)
   * trabajan con `reps × piece` y siguen funcionando sin leerlo; el día que lo
   * lean, escribirán el descanso que la fila pide en vez de dejarlo a doctrina.
   */
  descanso?: number;
  /**
   * LA SALIDA —el tiempo de CICLO— de cada parte de la casilla, en segundos.
   * Un valor si la serie es uniforme; dos si es compuesta, en el mismo orden en
   * que se escriben (`reps × piece` primero, `segunda` después).
   *
   * Ausente = esta casilla no escribe salida y su descanso se dice en la unidad
   * del trabajo, como siempre. Ver `salidasDeCasilla` para las tres condiciones
   * que hacen falta.
   *
   * ── POR QUÉ EXISTE (medido, 2026-08-21) ────────────────────────────────────
   * La rejilla escribía el descanso de natación en METROS en 4.636 de sus 4.681
   * casillas, y él lo escribe en TIEMPO: contado sobre su catálogo, la SALIDA
   * dentro de la serie va en tiempo en el 100% de sus 820 salidas de nado, y en
   * su corpus crudo de TrainingPeaks el 96,8% de la natación. La cuenta ya
   * viajaba entera por la tubería (el ritmo de la zona destapa el descanso que
   * esconde una `c/…`); lo único que faltaba era volver a escribirla como él la
   * escribe en vez de darle la vuelta a metros.
   */
  salidas?: readonly number[];
  /**
   * DE DÓNDE SALE CADA SALIDA: `true` = la escribe ÉL en esta celda para esa
   * pieza; `false` = se ha deducido del ritmo del NIVEL y del descanso de la
   * fila. Una por parte, en el mismo orden que `salidas`.
   *
   * Ausente = todas deducidas, que es lo que hacía la rejilla hasta el
   * 2026-08-22. Va aparte de `salidas` y no dentro porque el número es el mismo
   * objeto para todos los consumidores; lo que cambia es con qué autoridad se
   * escribe, y eso se ve en pantalla (`C/1'45` contra `C/≈1'55"`).
   *
   * ── POR QUÉ HACE FALTA (su queja del 2026-08-22, mirando la celda) ────────
   * «que entienda también los descansos de nado para series de Z6». Medido en
   * natación·Z6·mantenimiento·N10: de las 13 salidas comparables de su columna,
   * **8 (62%) no eran las suyas** — la rejilla escribía `C/≈1'55"` para el 100
   * donde él escribe `C/1'45`, y `C/≈55"` para el 50 donde él escribe `C/1'`.
   *
   * La causa es aritmética y exacta: `descansoRelativo` es UNO por fila, y él
   * NO usa el mismo ratio para todas las piezas. En esa celda sus tres salidas
   * implican 0,872 para el 100 y 1,139 para el 50 y el 25 — un solo ratio no
   * puede acertar en las dos piezas de una compuesta. Y no hay que adivinarlo:
   * dentro de una celda la misma pieza lleva la misma salida el 81,3% de las
   * veces, con una cuota media del 96,1% (y el 100% en las tres piezas de esta
   * celda). Es una tabla, no un juicio.
   */
  salidasSuyas?: readonly boolean[];
  /**
   * EL DESCANSO POR REPETICIÓN EN SEGUNDOS, para las filas que él escribe en
   * TIEMPO sin que sea un ciclo (`8x200Z4 r=15"`, con el trabajo en metros).
   *
   * Ausente = esta casilla no escribe el descanso en tiempo. Es hermano de
   * `salidas` y responde a lo mismo: la unidad la elige ÉL al escribir, no la
   * elige la celda. Convertir su `r=15"` a `r≈14 m` es el mismo defecto que
   * convertir su `c/1’` a `r≈45 m`, solo que con otra cara.
   */
  descansoSegundos?: number;
  /**
   * EL DESCANSO POR REPETICIÓN EN **METROS**, para las filas que él escribe en
   * distancia con el trabajo en tiempo (`5x4’Z4 R=400Z1`). Espejo exacto de
   * `descansoSegundos`, y existe por la misma razón: la unidad la elige ÉL al
   * escribir, no la elige la celda.
   *
   * ── SU CORPUS NO TIENE NINGUNO, Y SE DICE ─────────────────────────────────
   * Medido el 2026-08-29 sobre sus 2.989 peldaños: **cero** entrenos con el
   * trabajo en tiempo y una recuperación en metros de verdad. Los 62 que a
   * primera vista lo parecían son `rest` de **1 metro** exacto —92 apariciones,
   * y 1 es el ÚNICO valor que aparece— y son el relleno viejo con el que un
   * parser antiguo guardaba un descanso SIN número (`r= bajada`, `r’:bajada`):
   * 52 lo llevan escrito en el texto y los 10 restantes son el `r’=3’/2’` que
   * ese parser no supo leer. Ver `structure.ts`, DESCANSO ABIERTO.
   *
   * Se cubre igual porque el encargo son las CUATRO combinaciones y porque la
   * simetría cuesta cuatro líneas; pero la población es 0 y decirlo es parte del
   * dato. Ausente = esta casilla no escribe el descanso en metros.
   */
  descansoMetros?: number;
  /**
   * EN CUÁNTOS BLOQUES SE PARTE ESTA CASILLA. Ausente o 1 = una sola serie, que
   * es lo que fue toda casilla hasta el 2026-08-27.
   *
   * Va EN LA CASILLA y no solo en la etiqueta de su fila a propósito: es lo que
   * permite que `rasgosDeCasilla` responda «esto es lo que la casilla ES» sin
   * preguntárselo a la fila, igual que ya hace con el reparto. El esqueleto solo
   * pone en una fila de B bloques las formas cuyas repeticiones se parten en B
   * partes iguales, así que una casilla con `bloques: 3` se puede escribir de
   * verdad `3x(4x1’Z7)` y no es una etiqueta colgada de una serie que no se
   * divide.
   *
   * Es OPCIONAL por lo mismo que `descanso`: los consumidores de aguas abajo
   * que trabajan con `reps × piece` —`lib/ai/cell-matrix-generator.ts`— siguen
   * viendo el TOTAL de repeticiones y funcionando igual. Quien lo lee escribe la
   * casilla partida (`notacionDeCasilla`) o la construye partida
   * (`lib/library/casilla-a-estructura.ts`); quien no, sigue con la serie entera,
   * que es el mismo entreno sumado de otra manera.
   *
   * Ver `RasgosDeFila.bloques` para de dónde sale el eje.
   */
  bloques?: number;
  /**
   * LA RECUPERACIÓN ENTRE BLOQUES —la de UN bloque— en la unidad de la celda.
   * Ausente = esta casilla no tiene nada entre bloques que escribir.
   *
   * Sale de `RasgosDeFila.entreBloquesRelativo × piezaEfectiva`, exactamente
   * como `descanso` sale de `descansoRelativo × piezaEfectiva`: toda la fila
   * lleva la misma recuperación relativa, que es lo que la hace una fila.
   * `notacionDeDescanso` la escribe con `R=`, que es su marca (`R=200Z1`).
   */
  entreBloques?: number;
}

/** ¿Esta casilla es una serie de dos tamaños de pieza? */
export function esCompuesta(cell: Pick<MatrixCell, "segunda">): boolean {
  return cell.segunda !== undefined && cell.segunda.reps > 0 && cell.segunda.piece > 0;
}

/**
 * Los trozos de una casilla, uno por repetición: `4x50 + 4x25` son
 * [50,50,50,50,25,25,25,25]. Es lo que mide `shapeContinuity`, y expandirlo
 * aquí —en vez de reimplementar la suma de cuadrados— es lo que mantiene UNA
 * sola fórmula de continuidad en el repositorio.
 */
export function tramosDeCasilla(cell: Pick<MatrixCell, "reps" | "piece" | "segunda">): number[] {
  const out = new Array<number>(cell.reps).fill(cell.piece);
  if (cell.segunda) for (let i = 0; i < cell.segunda.reps; i++) out.push(cell.segunda.piece);
  return out;
}

/**
 * LA LONGITUD DE PIEZA EFECTIVA de una casilla: de qué tamaño son sus trozos.
 *
 * Es `volumen × continuidad` = Σp²/V, y esa igualdad no es un truco: la
 * coordenada de fila es 1 / piezas efectivas (`shapeContinuity`), así que
 * volumen partido por piezas efectivas ES el tamaño de la pieza efectiva.
 *
 * ── Para qué se necesita ────────────────────────────────────────────────────
 * Para poder ETIQUETAR una fila sin contar trozos. Su segunda queja del
 * 2026-08-18: «no quiero que ponga el número de trozos: ¿cómo lo va a medir en
 * series mixtas de más de una cosa?». Tenía dos razones, no una:
 *
 *   1. En una compuesta el recuento deja de significar nada. `5x50 + 2x25` son
 *      siete trozos literales pero 6,55 efectivos, y la fila que ocupa es la de
 *      6,55 — el número que se pintaba no era el que colocaba la casilla.
 *   2. **El recuento ni siquiera era constante a lo largo de una fila**, que es
 *      lo que la etiqueta prometía. Medido en su Z7·N2: la fila ≈0,083 son
 *      `12x25 · 14x25 · 15x25 · 16x25 · 18x25` — la etiqueta decía «12 trozos»
 *      y era falsa en cuatro de las cinco columnas. Lo que se mantiene ahí es la
 *      PIEZA (25 m en las cinco), porque la banda de fila (±15%) deja variar las
 *      repeticiones mientras el volumen sube.
 *
 * Con piezas iguales devuelve exactamente la pieza (`8x50` → 50).
 */
export function piezaEfectiva(cell: Pick<MatrixCell, "volume" | "continuity">): number {
  return cell.volume * cell.continuity;
}

/* ========================================================================== */
/* LA FILA COMO DENSIDAD — los tres rasgos (revisión de doctrina 2026-08-19)  */
/* ========================================================================== */

/** ¿Los trozos son todos iguales, o la serie mezcla dos tamaños? */
export type RepartoDeFila = "uniforme" | "compuesta";

/**
 * LOS TRES RASGOS QUE IDENTIFICAN UNA FILA. Ver la revisión de doctrina del
 * 2026-08-19 en el docblock del módulo.
 *
 * Hasta esa fecha la fila era UN número (`shapeContinuity`). Desde ella es
 * DENSIDAD, y la densidad no cabe en la continuidad sola: dos entrenos con la
 * misma forma y distinto descanso son distinta densidad, y una serie compuesta
 * no es un tamaño de trozo por mucho que su media lo parezca.
 *
 * Los tres se comparan con su PROPIA vara, y eso no es un descuido: son tres
 * magnitudes de naturaleza distinta y una sola tolerancia las trataría mal.
 * Ver `mismaFila`.
 */
export interface RasgosDeFila {
  /**
   * Qué fracción del volumen va de una tirada: `shapeContinuity`. Con N piezas
   * iguales vale 1/N. Sigue siendo el rasgo principal y se compara con
   * `CONTINUITY_MATCH_RATIO` (±15% RELATIVO), como siempre.
   */
  continuidad: number;
  /**
   * DESCANSO POR REPETICIÓN DIVIDIDO POR EL TAMAÑO DE LA PIEZA. Sin unidad, que
   * es lo que permite compararlo entre natación (metros) y carrera (segundos):
   * `r=2'` sobre piezas de `2'` vale 1,00 igual que `r=100Z1` sobre `100`.
   *
   * 0 = no hay descanso CONTADO. No significa «sin descanso»: significa que lo
   * que hay escrito no se ha podido sumar en la unidad del trabajo. Por eso
   * viaja al lado `descansoCompleto`.
   */
  descansoRelativo: number;
  /**
   * `false` cuando parte del descanso NO se ha podido contar — el caso clásico
   * es la salida `c/…` de natación, que es un tiempo de CICLO y esconde un
   * descanso que solo se despeja con el ritmo de la zona.
   *
   * No se estima: `descansoRelativo` sigue siendo lo que sí está medido (los
   * `200Z1` escritos en metros, los `r=` en la unidad del trabajo) y esta
   * bandera dice que la cuenta está incompleta. Que `2x(5x50 c/1')r';200Z1`
   * traiga 200 m contables y `10x50 c/1'` no traiga ninguno es un hecho medido
   * aunque el descanso de la salida siga sin conocerse: la DIFERENCIA entre los
   * dos es legible aunque el valor absoluto no lo sea.
   *
   * DESDE EL 2026-08-21 ya no es el caso masivo en natación: cuando la celda
   * trae el ritmo de su zona (`EntradaMatrizCelda.ritmoZona`), la salida SÍ se
   * despeja y esto pasa a `true`. Lo que entonces hay que decir no es que falte
   * la cuenta, sino DE DÓNDE sale — ver `descansoDerivado`.
   */
  descansoCompleto: boolean;
  /**
   * `true` cuando la cuenta solo se cierra con el RITMO DEL NIVEL — no con lo
   * que él escribió.
   *
   * Es la diferencia entre leer y deducir, y por eso viaja aparte de
   * `descansoCompleto`. Un `10x2'Z4 r=2'` de carrera trae su descanso escrito en
   * la unidad del trabajo: completo y NO derivado. Un `6x25 c/1'` de natación no
   * trae ninguno —la salida es tiempo de ciclo— y su descanso se despeja con el
   * ritmo medio de la zona para ese nivel: completo y DERIVADO.
   *
   * Los dos son la cuenta entera; solo uno es SUYO. La pantalla los separa
   * (`r=` contra `r≈`) porque hacer pasar un ritmo doctrinal por una medida del
   * atleta es el defecto que esta casa ya ha pagado más de una vez: el número no
   * es del atleta, es del NIVEL, y el nivel es una convención del catálogo.
   *
   * Ausente = no hizo falta ritmo para cerrarla, que es el caso de bici y
   * carrera enteras y de la natación que él escribe con `r=` en metros.
   */
  descansoDerivado?: boolean;
  /**
   * CÓMO LO ESCRIBIÓ ÉL — la notación, no el número (2026-08-21).
   *
   * `descansoDerivado` dice si la cuenta necesitó el ritmo; esto dice **de qué
   * clase de descanso salió**, que es otra pregunta y decide con qué palabras se
   * vuelve a escribir. Las dos hacen falta y ninguna implica la otra: en
   * natación el ritmo cierra la cuenta igual venga de una salida `c/1’` que de
   * un `r=15"`, y sin embargo esas dos cosas no se escriben igual.
   *
   *   · `"salida"`  él escribió un CICLO (`c/1’`): la casilla escribe `C/≈1'`.
   *   · `"tiempo"`  escribió la recuperación en TIEMPO pero no como ciclo
   *                 (`r=15"` dentro de una serie en metros): se escribe en
   *                 tiempo, `r≈15"`.
   *   · `"trabajo"` en la unidad del trabajo, que es lo de siempre: `r=100 m`
   *                 en natación, `r=2'` en carrera y bici.
   *
   * Ausente = `"trabajo"`. No entra en `mismaFila`: es cómo se escribe una fila,
   * no dónde cae — dos filas no se separan por su ortografía.
   */
  descansoComo?: "salida" | "tiempo" | "trabajo";
  /** Trozos iguales, o serie de dos tamaños. Ver el defecto B del 2026-08-19. */
  reparto: RepartoDeFila;
  /**
   * EN CUÁNTOS BLOQUES SE PARTE EL TRABAJO. 1 = de una tirada, sin cortes.
   *
   * ══════════════════════════════════════════════════════════════════════════
   * EL TERCER EJE (2026-08-27): «TRES DISTINTOS: FALTA UN EJE»
   * ══════════════════════════════════════════════════════════════════════════
   * Su celda de carrera·Z7·desarrollo_generico·N10 tenía TRES peldaños suyos en
   * UNA sola casilla, y la rejilla encima le decía que no los separaba porque
   * eran «el mismo descanso»:
   *
   *   peldaño 1  `3x(4x1’Z7 r=2’)r=3’Z1`   720 s de trabajo · 1.980 s de recuperación
   *   peldaño 2  `2x(6x1’Z7 r=2’)r=3’Z1`   720 s            · 1.800 s
   *   peldaño 3  `12x1’Z7 r=2’`            720 s            · 1.440 s
   *
   * Los tres dan el MISMO `descansoRelativo` —2,00 clavado— y no por un error:
   * la recuperación ENTRE BLOQUES se resta antes de calcular la coordenada de
   * fila, porque el eje significa «descanso por repetición» y su `r=3’Z1` va una
   * vez por bloque, no una vez por repetición (doctrina suya del 2026-08-21,
   * medida sobre sus 388 peldaños de nado en Z6; ver `recuperacionEntreBloques`
   * en `lib/library/matriz-celda.ts`). La resta es correcta y no se toca.
   *
   * Lo que faltaba era la otra mitad de esa decisión: si la `r=3’` se saca de la
   * cuenta del descanso, entonces **cuántas veces ocurre tiene que ser un eje
   * propio**, o la rejilla tira una diferencia que él sí escribe. Su veredicto,
   * con las tres cifras delante: *«tres distintos: falta un eje»*.
   *
   * ── LO QUE MIDE, EXACTAMENTE ──────────────────────────────────────────────
   * Cuántas veces se repite el bloque, no cuántos trozos hay dentro: los trozos
   * son `continuidad` y sus tamaños son `reparto`. `3x(4x1’)` son 3 bloques de
   * cuatro trozos; `3x(100 + 6x25)` son 3 bloques compuestos. Lo cuenta
   * `bloquesDeEntreno` con el MISMO criterio que decide qué descanso se resta.
   */
  bloques: number;
  /**
   * LA RECUPERACIÓN ENTRE BLOQUES, POR BLOQUE, PARTIDA POR LA PIEZA — el
   * tamaño del eje de arriba, no una coordenada más.
   *
   * Sin unidad, exactamente igual que `descansoRelativo` y por el mismo motivo:
   * así el `r=3’` sobre piezas de `1’` de carrera (3,0) y el `R=200Z1` sobre
   * piezas de 50 m de natación (4,0) se leen con la misma vara. La casilla la
   * devuelve a su unidad multiplicando por la pieza, igual que hace con
   * `MatrixCell.descanso`.
   *
   * **NO ENTRA EN `mismaFila`, y eso está medido, no supuesto.** En la escalera
   * del caso (bloque 244, sus diez peldaños de carrera·Z7·N10) él escribe
   * `r=3’Z1` en los CINCO que parten el trabajo —con 2, 3 y 4 bloques— sin
   * cambiarlo ni una vez. Lo que separa sus peldaños es cuántos bloques hay, no
   * cuánto se descansa entre ellos; convertir esto en una segunda coordenada
   * partiría filas donde él escribe lo mismo. Vive aquí para poder ESCRIBIRLO
   * (`notacionDeDescanso`), que era la otra mitad de su queja: no podía verlo.
   *
   * Ausente = esta fila no lleva recuperación entre bloques (y entonces
   * `bloques` vale 1: sin recuperación que los separe no hay dos bloques).
   */
  entreBloquesRelativo?: number;
  /**
   * LA RECUPERACIÓN QUE ÉL ESCRIBIÓ EN LA **OTRA** UNIDAD, partida por el
   * volumen — el hermano exacto de `descansoRelativo`, y por el mismo motivo.
   *
   * ══════════════════════════════════════════════════════════════════════════
   * LAS CUATRO COMBINACIONES (2026-08-29): «QUE ENTIENDA TODA SERIE EN
   * DISTANCIA O TIEMPO Y DESCANSO EN DISTANCIA Y TIEMPO»
   * ══════════════════════════════════════════════════════════════════════════
   * `descansoRelativo` solo cuenta lo que está en la unidad del TRABAJO, porque
   * es lo único que `measureHardness` puede sumar (`crossUnit`). Su notación
   * cruza las unidades constantemente —`8x500Z4 r=1’` es trabajo en metros con
   * el descanso en segundos— y ahí ese número salía 0 y la casilla se quedaba
   * MUDA. Medido el 2026-08-29 sobre sus 2.827 peldaños con casilla: la
   * combinación «serie en distancia · descanso en tiempo» son 735 peldaños y la
   * rejilla callaba en **621 (84,5%)**, 611 de ellos de carrera.
   *
   * ── NO ES UNA CONVERSIÓN, Y ESO ES TODO EL PUNTO ──────────────────────────
   * El número se guarda **en su propia unidad** y se devuelve en su propia
   * unidad: un `r=1’` sigue siendo un minuto y no se traduce a metros ni a la
   * inversa. Su regla, literal: *«como ya está en metros, el descanso es el que
   * es»*. `measureHardness` sigue sin sumarlo (`densityReliable` sigue en
   * false, que es lo honesto: sin ritmo la densidad no se puede calcular) — esto
   * no toca la DUREZA, solo permite ESCRIBIR lo que él escribió.
   *
   * ── POR QUÉ PARTIDO POR EL VOLUMEN Y NO ABSOLUTO ──────────────────────────
   * Para que la fila signifique lo mismo en todas sus columnas, igual que
   * `descansoRelativo`. Y porque su corpus dice que su descanso ESCALA con la
   * pieza: medido sobre sus 720 peldaños de «metros con descanso en tiempo» y
   * las 74 celdas donde la pregunta se puede contestar (dos piezas distintas o
   * más), de 5.588 pares ancla→peldaño la regla proporcional acierta mejor en el
   * **60,8%** contra el 34,6% de dejarlo constante, con un error relativo medio
   * de 0,389 contra 0,474. Se ve a ojo en su natación·Z6: `50 m → 30"` y
   * `75 m → 45"` son el mismo 0,60 s/m clavado.
   *
   * La unidad es «la otra»: la que NO es la del trabajo. La celda ya sabe cuál
   * es, así que no hace falta un segundo campo para decirlo.
   *
   * ── LA UNIDAD VIAJA CON EL NÚMERO, y no es adorno ─────────────────────────
   * `descansoRelativo` puede ser un número pelado porque la celda ya sabe en qué
   * unidad está: la del trabajo. Éste está en la OTRA, y la única forma de que
   * nadie escriba metros donde van segundos es que el propio rasgo lo diga. La
   * alternativa —deducirla de la unidad de la celda— es correcta hasta que
   * alguien construye un esqueleto sin pasarla, y entonces falla en silencio y
   * en pantalla.
   *
   * Ausente = él no escribió ninguna recuperación fuera de la unidad del
   * trabajo, que es el caso de la mayor parte de bici y de toda su natación con
   * `r=` en metros.
   */
  descansoOtraUnidad?: { valor: number; unidad: "m" | "s" };
}

/**
 * CUÁNDO DOS DESCANSOS RELATIVOS SON EL MISMO. **Absoluto, no relativo**, y la
 * diferencia importa.
 *
 * La vara de la continuidad (`CONTINUITY_MATCH_RATIO`, ±15% relativo) no sirve
 * aquí y está medido: su escalera de carrera·Z4·activar·N1 baja el descanso de
 * `2'` a `30"` en pasos de 10", y de `2'` a `1'50"` hay un 8,3% — por debajo del
 * 15%. Con la vara relativa sus diez peldaños colapsarían en tres filas.
 *
 * ── DE DÓNDE SALE EL 0,05 (medido, `scripts/eval/_filas-descanso-medir.ts` (archivo 2026-10-11-scripts-versionados)) ──
 *   · el salto con el que ÉL escribe sus escaleras de descanso: 0,083 exacto
 *     (10" sobre piezas de 2') — el umbral tiene que quedar por debajo o
 *     fundiría dos peldaños que él separó a propósito;
 *   · percentil 10 de los 640 saltos observados entre peldaños que hoy
 *     comparten casilla: 0,056; el más pequeño de todos, 0,033;
 *   · y NO está en un filo: de 0,03 a 0,083 el barrido deshace los mismos
 *     425 montones de 607. Mover este número no cambia el resultado.
 *
 * Es un PARÁMETRO DE DOCTRINA: el valor lo calibra él, aquí solo se aplica y se
 * dice de dónde sale.
 */
export const DESCANSO_MATCH = 0.05;

/**
 * LA COORDENADA DE ORDEN DE UNA FILA: cuánto de concentrado es ese trabajo.
 *
 * `continuidad / (1 + descansoRelativo)` ∈ (0,1]. Sube al alargar los trozos y
 * sube al recortar el descanso — las dos expresiones que él nombró. Con un solo
 * tramo continuo y sin descanso vale 1, que es la concentración máxima.
 *
 * Es exactamente `continuidad × densidad` cuando las piezas son iguales
 * (densidad = trabajo/(trabajo+descanso) = np/(np+(n−1)r)), pero se escribe así
 * para que no dependa del número de repeticiones: la fila tiene que significar
 * lo mismo en todas las columnas, y el número de repeticiones cambia de una
 * columna a otra mientras el descanso RELATIVO se mantiene.
 *
 * Solo ORDENA. Quién comparte fila lo decide `mismaFila`, que compara los tres
 * rasgos por separado — dos formas muy distintas pueden dar el mismo producto y
 * fundirlas sería el promedio que la revisión del 2026-08-19 vino a quitar.
 */
export function densidadDeFila(r: Pick<RasgosDeFila, "continuidad" | "descansoRelativo">): number {
  const d = Math.max(0, r.descansoRelativo);
  return r.continuidad / (1 + d);
}

/**
 * ¿SON LA MISMA FILA? Los CUATRO rasgos, cada uno con su vara.
 *
 * Y las cuatro tienen que cumplirse: basta que una falle para que sean dos
 * filas. Es lo contrario de lo que hacía el promedio —una sola cifra que fundía
 * tres cosas— y es lo que separa `10x50` de `1x100 + 6x25`, `10x2' r=2'` de
 * `10x2' r=30"`, y —desde el 2026-08-27— `3x(4x1’)r=3’` de `12x1’`.
 *
 * ── POR QUÉ `bloques` SE COMPARA AQUÍ Y NO EN `mismaBandaDeFila` ───────────
 * En el mismo sitio que `reparto`, sí; pero conviene decir por qué, porque la
 * razón NO es la misma y copiar el sitio sin copiar el motivo es como divergen
 * dos partes de esta pantalla.
 *
 * `mismaBandaDeFila` es la comparación de los rasgos CONTINUOS: los que tienen
 * tolerancia porque son medidas (±15% la continuidad, ±0,05 el descanso). Ni el
 * reparto ni el número de bloques son medidas: son recuentos exactos, y una
 * tolerancia sobre ellos no significaría nada. Por eso los dos viven fuera de la
 * banda.
 *
 * Lo que NO se hereda del reparto es su válvula de escape. Una fila etiquetada
 * «uniforme» puede acabar albergando una casilla compuesta cuando ninguna serie
 * de repeticiones iguales cuadra el volumen, y esa casilla sigue siendo el
 * entreno de alguien. Con los bloques no hay tal cosa: un `12x1’` de tirada no
 * puede representar su `3x(4x1’)r=3’` por muy vacía que esté la fila — ésa es
 * literalmente la confusión que este eje viene a deshacer. Por eso el esqueleto
 * solo pone en una fila de B bloques las formas que se parten en B
 * (`buildCellMatrixSkeleton`) y la casilla LLEVA su recuento
 * (`MatrixCell.bloques`), en vez de heredarlo de la etiqueta de la fila.
 */
export function mismaFila(a: RasgosDeFila, b: RasgosDeFila, ratio = CONTINUITY_MATCH_RATIO): boolean {
  if (a.reparto !== b.reparto) return false;
  if (bloquesDe(a) !== bloquesDe(b)) return false;
  return mismaBandaDeFila(a, b, ratio);
}

/** El recuento de bloques de unos rasgos, con el 1 por defecto en un solo sitio. */
function bloquesDe(r: Pick<RasgosDeFila, "bloques">): number {
  return r.bloques > 0 ? Math.round(r.bloques) : 1;
}

/**
 * ¿ESTÁ ESTE ENTRENO EN LA BANDA DE ESTA FILA? Los dos rasgos CONTINUOS —forma y
 * descanso— sin mirar el reparto ni los bloques.
 *
 * Existe porque el reparto es un rasgo de la CASILLA, no de la banda. Una fila
 * etiquetada «uniforme» puede acabar conteniendo una serie de dos tamaños donde
 * ninguna serie de repeticiones iguales cuadra ese volumen (ver
 * `buildCellMatrixSkeleton`), y esa casilla SÍ puede ser el entreno de alguien.
 *
 * Medido: filtrando las filas por reparto, su `3x(1x75 c/5';1x50 c/2')` de
 * natación·Z7·N2 se quedaba sin casilla teniendo delante un `3x75Z7 + 3x50Z7` —
 * su forma EXACTA, en la columna de su dosis— porque esa casilla vivía en una
 * fila cuya etiqueta decía «uniforme». La fila dice qué se busca primero; la
 * casilla dice lo que es.
 */
export function mismaBandaDeFila(
  a: RasgosDeFila,
  b: RasgosDeFila,
  ratio = CONTINUITY_MATCH_RATIO,
): boolean {
  if (!sameContinuity(a.continuidad, b.continuidad, ratio)) return false;
  return Math.abs(a.descansoRelativo - b.descansoRelativo) < DESCANSO_MATCH;
}

/**
 * EL REPARTO DE UNOS TRAMOS: uniforme si todos miden lo mismo.
 *
 * Se compara con el máximo y no con una tolerancia relativa porque los tramos
 * salen de una cuadrícula (múltiplos del grano): o son iguales o no lo son, y
 * no hay ruido de medida del que protegerse.
 */
export function repartoDeTramos(tramos: readonly number[]): RepartoDeFila {
  if (tramos.length < 2) return "uniforme";
  const primero = tramos[0]!;
  return tramos.every((t) => Math.abs(t - primero) < 1e-9) ? "uniforme" : "compuesta";
}

/**
 * EL DESCANSO RELATIVO de una medida ya hecha: **recuperación partida por
 * trabajo**. Sin unidad, y por eso comparable entre natación (metros) y carrera
 * (segundos).
 *
 * ── Por qué R/W y no «descanso por repetición partido por la pieza» ─────────
 * Son el MISMO número, y el primero no necesita contar repeticiones:
 *
 *     descanso por repetición = R / piezas
 *     tamaño de la pieza      = V × continuidad = V / piezas
 *     cociente                = R / V
 *
 * El primer intento dividía entre `piezas − 1` (los huecos ENTRE repeticiones)
 * y salía torcido: su `10x2'Z4 r=2'` daba 1,111 en vez de 1,000, y la casilla
 * enseñaba `r=133"` donde él escribe `r=2'`. El parser emite un `rest` por cada
 * repetición —diez, no nueve—, así que los huecos no son `piezas − 1`. Con R/V
 * no hay nada que contar y la cuenta cuadra con su notación.
 *
 * Y hace exacta la identidad que sostiene el eje:
 * `densidadDeFila = continuidad / (1 + R/V) = continuidad × densidad`, donde
 * `densidad` es la misma que mide `measureHardness` (V / (V+R)).
 */
export function descansoRelativoDeMedida(params: {
  /** Recuperación contada en la unidad del trabajo. */
  recuperacion: number;
  /** Trabajo en zona, en la misma unidad. */
  volumen: number;
  /**
   * `shapeContinuity` de esos tramos. Solo para descartar el tramo ÚNICO: sin
   * repeticiones no hay descanso entre repeticiones que declarar, y lo que haya
   * escrito ahí es otra cosa (una vuelta a la calma, no la densidad de la serie).
   */
  continuidad: number;
}): number {
  const { recuperacion, volumen, continuidad } = params;
  if (!(volumen > 0) || !(continuidad > 0)) return 0;
  if (1 / continuidad <= 1 + 1e-9) return 0;
  return Math.max(0, recuperacion / volumen);
}

/**
 * LA NOTACIÓN DEL ENTRENADOR para una casilla: `8x200Z4`, `4x50Z7 + 4x25Z7`.
 *
 * Vive aquí, junto a `notacionDeDosis`, y no en el panel: el mismo texto lo
 * escriben la rejilla (para pintarlo y para prellenar el editor) y los avisos de
 * `matriz-celda.ts`, que no puede importar un componente cliente. Dos
 * redacciones de la misma notación en la misma pantalla es la divergencia
 * silenciosa que este módulo ya pagó con las dos tolerancias de volumen.
 *
 * La zona va en las DOS partes a propósito. Comprobado contra el parser de la
 * casa: `4x50Z7 + 4x25Z7` vuelve a leerse como dos series en Z7, mientras que
 * `4x50 + 4x25 Z7` deja la primera parte SIN zona y la composición se lee a la
 * mitad. Lo que la rejilla escribe tiene que poder volver a entrar por el
 * editor.
 *
 * ── LOS BLOQUES, CON SU PARÉNTESIS (2026-08-27) ────────────────────────────
 * Con `bloques > 1` se escribe `3x(4x1’Z7)`, que es su forma de escribirlo, y
 * las repeticiones que se pintan son las de UN bloque — no el total. Su
 * `3x(4x1’Z7 r=2’)r=3’Z1` lleva doce trozos y él escribe cuatro dentro del
 * paréntesis; pintar `3x(12x1’Z7)` sería el mismo entreno multiplicado por tres.
 *
 * El esqueleto garantiza que las repeticiones se parten en partes iguales antes
 * de poner la casilla en una fila de B bloques (`buildCellMatrixSkeleton`), así
 * que aquí no hay redondeo que decidir. Si aun así llegara una casilla que no
 * divide —una construida a mano en un test, por ejemplo— se escribe plana: es
 * preferible una notación honesta de menos a un paréntesis que miente sobre el
 * reparto.
 */
export function notacionDeCasilla(
  cell: Pick<MatrixCell, "reps" | "piece" | "segunda" | "bloques">,
  zona: string,
  unidad: "m" | "s",
): string {
  const b = divideEnBloques(cell, cell.bloques ?? 1) ? (cell.bloques ?? 1) : 1;
  const parte = (reps: number, piece: number) =>
    `${reps / b}x${notacionDeDosis(piece, unidad)}${zona}`;
  const primera = parte(cell.reps, cell.piece);
  const serie = cell.segunda ? `${primera} + ${parte(cell.segunda.reps, cell.segunda.piece)}` : primera;
  return b > 1 ? `${b}x(${serie})` : serie;
}

/**
 * ¿SE PARTEN EN `bloques` PARTES IGUALES las repeticiones de esta casilla?
 *
 * Las DOS partes de una compuesta tienen que dividir: `3x(1x100 + 6x25)` sí,
 * `3x(1x100 + 7x25)` no — repartir siete repeticiones entre tres bloques
 * obligaría a escribir un bloque distinto de los otros, que no es lo que él
 * escribe ni lo que la fila promete.
 *
 * Es la MISMA pregunta que decide si una forma puede entrar en una fila de B
 * bloques (`buildCellMatrixSkeleton`), si la casilla se escribe con paréntesis
 * (`notacionDeCasilla`) y cómo se arma la estructura que se copia
 * (`lib/library/casilla-a-estructura.ts`). Una sola respuesta para las tres, o
 * la rejilla pintaría una cosa y guardaría otra.
 */
export function divideEnBloques(
  cell: Pick<MatrixCell, "reps" | "segunda">,
  bloques: number,
): boolean {
  if (!Number.isInteger(bloques) || bloques < 2) return false;
  if (cell.reps % bloques !== 0) return false;
  return cell.segunda === undefined || cell.segunda.reps % bloques === 0;
}

/* ========================================================================== */
/* LA SALIDA: EL DESCANSO DE NATACIÓN, ESCRITO COMO ÉL LO ESCRIBE            */
/* ========================================================================== */

/**
 * LA REJILLA CON LA QUE ÉL ESCRIBE UNA SALIDA: múltiplos de 5 segundos.
 *
 * ── De dónde sale (medido, `scripts/eval/_calidad-salida-por-pieza.ts` (archivo 2026-10-11-scripts-versionados) y el
 * barrido de salidas del 2026-08-21 sobre las 768 sesiones de nado del
 * catálogo) ────────────────────────────────────────────────────────────────
 *   · las **820** salidas `c/…` que él escribe en natación son múltiplo de 5",
 *     las 820, el **100%**;
 *   · de 15" lo son el 91,8% y de 30" el 64,8%, así que 5 es su GRANO real y
 *     no un redondeo elegido aquí: subirlo a 15 borraría sus `c/1'50"` y sus
 *     `c/110"`, que existen (32 veces).
 *
 * Es un PARÁMETRO DE DOCTRINA: el valor lo calibra él; aquí solo se aplica y se
 * dice de dónde sale. Sin redondear ninguno, la rejilla escribiría `C/29"`
 * donde él escribe `C/30"` — el número correcto en una notación que no es la
 * suya.
 */
export const GRANO_DE_SALIDA_S = 5;

/* ========================================================================== */
/* LA RECUPERACIÓN: SU ZONA Y SU REJILLA DE VALORES                          */
/* ========================================================================== */

/**
 * LA ZONA EN LA QUE ÉL RECUPERA: **Z1**, siempre.
 *
 * ── De dónde sale (medido, `scripts/eval/_recup-cierres.ts`, 2026-08-29) ────
 * Barrido de las 3.416 filas del catálogo, paginado; se leen las **2.989** que
 * él escribió (`source = "coach_imported"`) y se saca del texto crudo cada
 * marca de recuperación con su zona pegada (`r=3’Z1`, `R=200Z1`):
 *
 *   marcas `r=`/`R=` que declaran zona       1.735
 *   de ésas, en Z1                           1.735 — el **100%**, sin una sola
 *                                            excepción, en las tres disciplinas
 *
 * No es «casi siempre». Es que la recuperación en otra zona no existe en su
 * catálogo. Y su queja del 2026-08-29 lo dice con sus palabras: *«la
 * recuperación de los escalones es en zona uno»*.
 *
 * Es un PARÁMETRO DE DOCTRINA: el valor lo calibra él; aquí solo se aplica y se
 * dice de dónde sale.
 *
 * ── LO QUE NO SE DEDUCE DE ESTO ────────────────────────────────────────────
 * Que la zona esté SIEMPRE escrita no lo dice el corpus: dentro de la serie, en
 * carrera, solo el 39,5% de sus marcas la llevan (779 de 1.974) y el resto son
 * un `r=2’` pelado. Escribirla siempre es una elección de la app —la que él
 * pidió— y es segura precisamente porque cuando la pone nunca es otra: añadir
 * `Z1` no puede contradecir ningún peldaño suyo.
 */
export const ZONA_DE_RECUPERACION = "Z1";

/**
 * LA REJILLA CON LA QUE ÉL ESCRIBE UNA RECUPERACIÓN EN TIEMPO: 5" por debajo de
 * los dos minutos, 30" a partir de ahí.
 *
 * ── De dónde sale (medido, `scripts/eval/_recup-grano.ts`, 2026-08-29) ──────
 * Las **2.390** recuperaciones en tiempo que él escribe DENTRO de una serie en
 * carrera y ciclismo (`r=`, `r:`, y la pieza en zona menor), del texto crudo de
 * sus 2.341 peldaños de esas dos disciplinas:
 *
 *   por debajo de 2'   899 marcas   múltiplo de  5" → **100%** (899/899)
 *   de 2' en adelante  1.491 marcas múltiplo de 30" → **100%** (1.491/1.491)
 *
 * Las dos bandas al 100%, y ninguna rejilla más gruesa aguanta: por debajo del
 * minuto escribe 15", 20", 45" y 50" (el 5" no se puede subir a 10" sin borrar
 * el 44,5% de esa banda), y por encima de 2' no escribe NUNCA un valor que no
 * sea medio minuto justo. Su repertorio entero ahí son 120, 150, 180, 210, 240,
 * 300 y 600 segundos.
 *
 * Y la misma rejilla vale para la recuperación ENTRE BLOQUES, que se comprobó
 * aparte por no extrapolar: sus **985** `R=` en tiempo de esas dos disciplinas
 * la cumplen **las 985** (valores 60, 90, 120, 180, 240, 300, 360, 420, 480 y
 * 600 — ni uno fuera de medio minuto).
 *
 * ── QUÉ ARREGLA ────────────────────────────────────────────────────────────
 * El descanso de una casilla sale de `descansoRelativo × piezaEfectiva`, o sea
 * de DESPEJAR un resto, y salía con segundos rotos: `r=4’53"`, `r=1’07"`,
 * `r=2’09"`. Él lo vio en su celda de carrera·Z3·N10 y lo llamó por su nombre —
 * *«los tiempos no cuadran»*. Con su rejilla salen `r=4’55"`, `r=1’05"`,
 * `r=2’10"`… y los de 2' para arriba caen redondos: 293" → `5’`.
 *
 * Es un PARÁMETRO DE DOCTRINA: el valor lo calibra él; aquí solo se aplica.
 *
 * ── LA RAZÓN QUE LO IMPEDÍA ERA FALSA (medido, `_recup-ocho-segundos.ts`) ──
 * Hasta hoy este descanso NO se redondeaba, y la razón escrita era literal:
 * «su `18x50Z4 r=8"` existe y redondearlo a 10" sería inventarle un descanso
 * que no puso». **Ese `r=8"` no es suyo.** En todo el catálogo aparece UNA vez,
 * en el entreno #3578, y esa fila tiene `source = "unknown"` — no
 * `coach_imported`. De sus 357 marcas «r=NN"» en segundos sueltos, las 357 son
 * múltiplo de 5". La rejilla no le borra ningún número suyo porque no hay
 * ninguno que borrar.
 *
 * ── LO QUE ESTO NO HACE ────────────────────────────────────────────────────
 * NO elige la magnitud. Un `r=36"` entre repeticiones de 1' en Z3 sale de `35"`
 * después de pasar por aquí, que es su rejilla pero no su repertorio (en Z3 él
 * escribe 2', 3' y 4'). La magnitud la fija el eje de DENSIDAD de la fila, que
 * es doctrina suya y no se relitiga desde una función de notación.
 */
export const GRANO_DE_DESCANSO_S: {
  readonly fino: number;
  readonly grueso: number;
  readonly umbral: number;
} = { fino: 5, grueso: 30, umbral: 120 };

/**
 * UNA RECUPERACIÓN EN TIEMPO, LLEVADA A SU REJILLA. Ver `GRANO_DE_DESCANSO_S`.
 *
 * El grano se elige con el valor YA redondeado a la banda gruesa cuando el
 * original la alcanza, para que el umbral no baile: 118" cae en la banda fina y
 * sale 120"; 122" cae en la gruesa y sale 120" también. Los dos coinciden, que
 * es lo que él escribe.
 */
export function descansoEnSuRejilla(segundos: number): number {
  if (!(segundos > 0)) return 0;
  const { fino, grueso, umbral } = GRANO_DE_DESCANSO_S;
  const grano = segundos >= umbral ? grueso : fino;
  return Math.max(grano, Math.round(segundos / grano) * grano);
}

/**
 * LA SALIDA DE CADA PARTE DE UNA CASILLA, en segundos — o `null` cuando esta
 * casilla no tiene por qué escribir una.
 *
 * La salida es el CICLO: se nada la pieza y se espera hasta el siguiente
 * arranque. O sea `(pieza + descanso) × ritmo / 100`, con el descanso relativo
 * de la fila —que es lo que se conserva a lo largo de ella— aplicado a la pieza
 * de CADA parte. En una compuesta salen dos, y son dos de verdad: su
 * `6x50Z6 C/1’ + 12x25Z6 C/30"` lleva dos salidas distintas porque las piezas
 * son distintas, y una sola sobre la «pieza efectiva» (41,7 m) sería un número
 * que él no escribe en ninguna de las dos partes.
 *
 * ── LAS TRES CONDICIONES, y ninguna es opcional ────────────────────────────
 *   1. **Ritmo de la zona conocido.** Sin él no hay forma de pasar de metros a
 *      segundos, y estimarlo sería inventar el dato.
 *   2. **La fila escribe una SALIDA** (`descansoComo === "salida"`), o sea que
 *      él puso un `c/…`. No basta con que la cuenta se cerrara con el ritmo: un
 *      `r=15"` dentro de una serie en metros también la cierra y NO es un
 *      ciclo — ése se escribe `r≈15"`. Y cuando la recuperación va en la unidad
 *      del trabajo (`r=100Z1`), su notación para esa fila es `r=100`. Medido:
 *      dentro de la serie, en natación, el 51,4% va en tiempo y el resto en
 *      distancia; las tres formas son suyas y ninguna se traduce a otra.
 *   3. **La cuenta está completa** (`descansoCompleto`). Con parte de la
 *      recuperación sin contar, lo que hay es un SUELO: se sigue diciendo `r≥`
 *      en la unidad del trabajo y no un ciclo con pinta de exacto.
 *
 * ── SU TABLA MANDA SOBRE LA DEDUCCIÓN (2026-08-22) ────────────────────────
 * Cuando `salidasSuyas` trae la salida que ÉL escribe para esa pieza EN ESTA
 * CELDA, se escribe la suya y se marca como suya. No es una preferencia de
 * estilo: el ratio de la fila es uno solo y él no usa el mismo para todas las
 * piezas —en natación·Z6·N10 sus salidas implican 0,872 para el 100 y 1,139
 * para el 50 y el 25—, así que deducir las dos partes de una compuesta con un
 * único ratio falla necesariamente en una de ellas. Ver `MatrixCell.salidasSuyas`.
 *
 * La pieza tiene que coincidir EXACTAMENTE. Un `12x75` en una celda donde él
 * escribe 25, 50 y 100 no hereda la salida de nadie: se deduce y se dice que se
 * ha deducido. Interpolar entre sus piezas sería inventarle una salida.
 *
 * Puro: ni base de datos, ni reloj, ni disciplina. La disciplina la impone
 * quien pasa el ritmo (solo natación lo tiene, ver `medirPeldanos`).
 */
export function salidasDeCasilla(
  cell: Pick<MatrixCell, "piece" | "segunda">,
  rasgos: Pick<RasgosDeFila, "descansoRelativo" | "descansoCompleto" | "descansoComo">,
  /** Ritmo medio de la zona para el nivel, en segundos por 100 m. */
  ritmoSegundosPor100: number | null | undefined,
  opts?: {
    /** Grano con el que él escribe una salida. Ver `GRANO_DE_SALIDA_S`. */
    grano?: number;
    /**
     * SU TABLA pieza → salida (segundos) para ESTA celda, leída de sus propios
     * peldaños. Ausente = no hay tabla y todo se deduce, como hasta el
     * 2026-08-22.
     */
    salidasSuyas?: ReadonlyMap<number, number> | null;
  },
): Array<{ segundos: number; suya: boolean }> | null {
  if (!(typeof ritmoSegundosPor100 === "number" && ritmoSegundosPor100 > 0)) return null;
  if (rasgos.descansoComo !== "salida" || !rasgos.descansoCompleto) return null;
  if (!(rasgos.descansoRelativo > 0)) return null;
  const grano = opts?.grano ?? GRANO_DE_SALIDA_S;
  const suyas = opts?.salidasSuyas ?? null;

  const ciclo = (pieza: number): { segundos: number; suya: boolean } => {
    const suya = suyas?.get(pieza);
    if (typeof suya === "number" && suya > 0) return { segundos: Math.round(suya), suya: true };
    const segundos = (pieza * (1 + rasgos.descansoRelativo) * ritmoSegundosPor100) / 100;
    const redondeado = grano > 0 ? Math.round(segundos / grano) * grano : Math.round(segundos);
    return { segundos: Math.max(grano > 0 ? grano : 1, redondeado), suya: false };
  };

  const piezas = [cell.piece, ...(cell.segunda ? [cell.segunda.piece] : [])].filter((p) => p > 0);
  if (piezas.length === 0) return null;
  return piezas.map(ciclo);
}

/**
 * EL DESCANSO DE UNA CASILLA, EN SU NOTACIÓN — `"C/≈30\""`, `"r=30\"Z1"`,
 * `"r≥33Z1"`— o `null` cuando la rejilla no tiene nada que escribir ahí.
 *
 * Vive aquí, junto a `notacionDeCasilla` y `notacionDeDosis`, y no en el panel:
 * la MISMA frase la pinta la rejilla y la usa `lib/library/matriz-celda.ts` para
 * decidir si dos casillas de una columna se ven iguales (`firmaVisibleDeCasilla`),
 * y `matriz-celda.ts` no puede importar un componente cliente. Dos redacciones
 * de la misma notación en la misma tabla es la divergencia silenciosa que este
 * módulo ya pagó con las dos tolerancias de volumen.
 *
 * ── CUATRO MARCAS, CUATRO COSAS DISTINTAS, NINGUNA AMBIGUA ─────────────────
 *   · `C/30"`  la salida, en TIEMPO y dentro de la serie: su gramática de
 *              natación. **Sin `≈` cuando el número es SUYO** —la salida que
 *              él escribe para esa pieza en esta celda, ver
 *              `MatrixCell.salidasSuyas`— y con `≈` cuando se dedujo del ritmo
 *              del NIVEL, que es una convención del catálogo y no un número que
 *              él escribiera: `C/≈30"`.
 *   · `r=`     lo escribió él, en la unidad del trabajo. Es el dato.
 *   · `r≈`     la cuenta está entera, pero se dedujo del ritmo del NIVEL.
 *   · `r≥`     falta parte de la cuenta: lo que se ve es un mínimo.
 *
 * La `C/` en mayúscula porque es la que él usa más: contadas sobre el texto de
 * sus 768 sesiones de nado, `C/` 458 contra `c/` 362.
 *
 * ── LA `R=` ENTRE BLOQUES SÍ ENTRA, DESDE EL 2026-08-27 ────────────────────
 * Hasta ese día no entraba, y el motivo escrito aquí era que «una casilla de la
 * rejilla es UNA serie, no una secuencia de bloques — no tiene dónde ponerla».
 * Dejó de ser verdad: los bloques son un eje (`RasgosDeFila.bloques`) y la
 * casilla los lleva, así que ya tiene dónde. Y hacía falta que entrara, porque
 * él abrió su celda de carrera·Z7·N10 y **no podía ver en ninguna parte** que
 * sus tres peldaños se diferenciaban precisamente en eso.
 *
 * Se escribe con `R=` mayúscula y detrás del descanso de la serie: `r=2’ R=3’`.
 * La mayúscula es SUYA —`3x(6x50Z6 C/1’) R=200Z1`— y aquí carga además con una
 * desambiguación que en su papel hace el paréntesis: en carrera él escribe las
 * dos en minúscula (`3x(4x1’Z7 r=2’)r=3’Z1`) porque el paréntesis ya dice cuál
 * es cuál, y la casilla las pinta seguidas. Con `r=` y `R=` no hay dos
 * recuperaciones con el mismo nombre.
 *
 * NO lleva marca `≈`/`≥`: la `R=` sale de lo que él escribe entre bloques, no
 * de una cuenta que haya que cerrar con el ritmo del nivel. Las marcas siguen
 * siendo del descanso de la serie, que es donde vive esa duda.
 *
 * ── LA ZONA Y LA REJILLA DE VALORES, DESDE EL 2026-08-29 ───────────────────
 * Él abrió su celda de carrera·Z3·N10 y dijo dos cosas: *«la recuperación de
 * los escalones es en zona uno»* y *«los tiempos no cuadran»*. Las dos eran
 * ciertas y las dos se arreglan aquí, porque las dos son de NOTACIÓN:
 *
 *   · **la zona** — toda recuperación se escribe con la suya
 *     (`ZONA_DE_RECUPERACION`, Z1 en 1.735 de 1.735 marcas suyas con zona);
 *   · **el valor** — pasa por su rejilla (`GRANO_DE_DESCANSO_S`), que es lo que
 *     convierte el resto despejado `r=4’53"` en el `r=5’Z1` que él escribiría.
 *
 * Lo que NO se toca aquí es la MAGNITUD: de dónde sale que la recuperación sean
 * 4'53" y no 2' lo decide el eje de densidad de la fila, que es doctrina suya.
 * Ver `GRANO_DE_DESCANSO_S` para lo que esto arregla y lo que deja abierto.
 */
export function notacionDeDescanso(
  cell: Pick<
    MatrixCell,
    | "descanso"
    | "salidas"
    | "salidasSuyas"
    | "descansoSegundos"
    | "descansoMetros"
    | "entreBloques"
  >,
  rasgos: Pick<RasgosDeFila, "descansoCompleto" | "descansoDerivado">,
  unidad: "m" | "s",
  /**
   * La zona del TRABAJO de la casilla (`"Z3"`). Solo sirve para callar la zona
   * de recuperación cuando serían la misma: un `r=2’Z1` dentro de una serie que
   * ya es Z1 no distingue nada. En cualquier otro caso —y sin pasarla— la
   * recuperación se escribe con su zona. Ver `ZONA_DE_RECUPERACION`.
   */
  zonaDeTrabajo?: string,
): string | null {
  const zona =
    (zonaDeTrabajo ?? "").trim().toUpperCase() === ZONA_DE_RECUPERACION ? "" : ZONA_DE_RECUPERACION;
  const dentro = descansoDeLaSerie(cell, rasgos, unidad, zona);
  const entre = cell.entreBloques ?? 0;
  if (!(entre > 0)) return dentro;
  const cantidad = unidad === "s" ? descansoEnSuRejilla(entre) : Math.round(entre);
  const suya = `R=${cantidadDeRecuperacion(cantidad, unidad, zona)}`;
  return dentro === null ? suya : `${dentro} ${suya}`;
}

/**
 * LA CANTIDAD DE UNA RECUPERACIÓN, con su zona pegada como él la pega.
 *
 * Con zona se escribe SIN unidad —`r=100Z1`, `R=200Z1`, que es literalmente lo
 * que él escribe— y sin ella se conserva el ` m` de siempre. No es un capricho
 * de estilo: es lo único que vuelve a entrar por el parser de la casa. Medido
 * (`scripts/eval/_recup-ida-y-vuelta.ts`): `r=100Z1` parsea entero, `r=100 mZ1`
 * NO parsea (`ok:false`) y `r=100m Z1` sale a medias. Y la `Z1` hace el mismo
 * trabajo que hacía el ` m`: separar el número de lo que viene detrás.
 */
function cantidadDeRecuperacion(valor: number, unidad: "m" | "s", zona: string): string {
  return zona === ""
    ? notacionDeVolumen(valor, unidad)
    : `${notacionDeDosis(valor, unidad)}${zona}`;
}

/** El descanso de DENTRO de la serie — lo que esta función escribió siempre. */
function descansoDeLaSerie(
  cell: Pick<
    MatrixCell,
    "descanso" | "salidas" | "salidasSuyas" | "descansoSegundos" | "descansoMetros"
  >,
  rasgos: Pick<RasgosDeFila, "descansoCompleto" | "descansoDerivado">,
  unidad: "m" | "s",
  /** `"Z1"` o `""` cuando el trabajo ya va en esa zona. Ver `notacionDeDescanso`. */
  zona: string,
): string | null {
  // La salida manda cuando la hay: es la notación con la que él lo escribe.
  // Dos partes, dos salidas — y si el ciclo sale igual en las dos, una sola:
  // repetir `C/≈30" + C/≈30"` sería decir dos veces el mismo número.
  const salidas = cell.salidas ?? [];
  if (salidas.length > 0) {
    const suyas = cell.salidasSuyas ?? [];
    // Dos partes se funden en una sola SOLO si dicen exactamente lo mismo: el
    // mismo número Y la misma autoridad. `C/1’` (suya) y `C/≈1’` (deducida) son
    // dos afirmaciones distintas sobre el mismo segundo, y fundirlas borraría
    // justo la que la pantalla existe para enseñar.
    const partes = salidas.map((s, i) => ({ s, suya: suyas[i] === true }));
    const claves = [...new Set(partes.map((p) => `${p.s}:${p.suya}`))];
    const lista = claves.length === 1 ? [partes[0]!] : partes;
    return lista.map((p) => `C/${p.suya ? "" : "≈"}${notacionDeDosis(p.s, "s")}`).join(" + ");
  }
  const marca = !rasgos.descansoCompleto ? "r≥" : rasgos.descansoDerivado ? "r≈" : "r=";
  /**
   * LA MARCA DE UNA RECUPERACIÓN ESCRITA EN LA **OTRA** UNIDAD. Nunca `r≥`.
   *
   * `r≥` dice «falta parte de la cuenta: esto es un mínimo», y esa duda es
   * sobre la cuenta EN LA UNIDAD DEL TRABAJO — la que `measureHardness` no pudo
   * cerrar (`crossUnit`). Del número que se escribe aquí no hay ninguna duda:
   * está en la unidad en la que él lo escribió y vale lo que él puso. Poner un
   * `r≥1’` sobre su `8x500Z4 r=1’` sería llamar mínimo a un dato exacto.
   *
   * Lo que sí se conserva es el `r≈`: cuando la cuenta se cerró con el RITMO
   * del nivel (natación), el número que vuelve ha pasado por él y no es
   * literalmente suyo. Ver `RasgosDeFila.descansoDerivado`.
   */
  const marcaOtraUnidad = rasgos.descansoDerivado ? "r≈" : "r=";
  // La recuperación que él escribió en TIEMPO vuelve en tiempo, aunque el
  // trabajo vaya en metros — y pasa por SU rejilla de valores, que es la que
  // convierte un resto despejado (`4’53"`) en un número que él escribiría.
  // Ver `GRANO_DE_DESCANSO_S`.
  const t = cell.descansoSegundos ?? 0;
  if (t > 0)
    return `${unidad === "m" ? marcaOtraUnidad : marca}${cantidadDeRecuperacion(descansoEnSuRejilla(t), "s", zona)}`;
  // Y el espejo: la que escribió en METROS con el trabajo en tiempo. Ver
  // `MatrixCell.descansoMetros` — no hay ninguno en su catálogo y aun así se
  // escribe, porque la combinación existe aunque él no la use hoy.
  const dm = cell.descansoMetros ?? 0;
  if (dm > 0)
    return `${unidad === "s" ? marcaOtraUnidad : marca}${cantidadDeRecuperacion(Math.round(dm), "m", zona)}`;
  const d = cell.descanso ?? 0;
  if (!(d > 0)) return null;
  // En METROS no se redondea. Su rejilla ahí existe y está medida —las 330
  // recuperaciones en metros de su natación son múltiplo de 50, el 100%— pero
  // aplicarla movería un `r≈67` a `r≈50` (−25%), que es cambiar la densidad de
  // la fila y no su notación. Eso lo dicta él, no esta función.
  const cantidad = unidad === "s" ? descansoEnSuRejilla(d) : d;
  return `${marca}${cantidadDeRecuperacion(cantidad, unidad, zona)}`;
}

/**
 * LO QUE LA CASILLA ENSEÑA, en una cadena: su forma y su descanso.
 *
 * Es la vara con la que se decide que dos casillas de una misma columna son LA
 * MISMA —no la forma sola—, y la diferencia importa en los dos sentidos:
 *
 *   · dos casillas con la misma forma y DISTINTO descanso son dos peldaños
 *     suyos, no una repetición: sus diez `10x2'Z4` de carrera·Z4·activar van de
 *     `r=2'` a `r=30"` y son diez filas a propósito (la fila es DENSIDAD, y eso
 *     es doctrina suya que no se relitiga aquí);
 *   · dos casillas que se PINTAN igual son una repetición aunque nazcan de
 *     filas distintas, y ahí da igual de dónde vengan: lo que él ve es la misma
 *     casilla dos veces.
 *
 * Se construye con las mismas dos funciones que pinta la pantalla
 * (`notacionDeCasilla` + `notacionDeDescanso`) precisamente para que «se ve
 * igual» signifique literalmente eso y no una aproximación paralela.
 */
export function firmaVisibleDeCasilla(
  cell: Pick<
    MatrixCell,
    | "reps"
    | "piece"
    | "segunda"
    | "descanso"
    | "salidas"
    | "salidasSuyas"
    | "descansoSegundos"
    | "descansoMetros"
    | "bloques"
    | "entreBloques"
  >,
  rasgos: Pick<RasgosDeFila, "descansoCompleto" | "descansoDerivado">,
  zona: string,
  unidad: "m" | "s",
): string {
  return `${notacionDeCasilla(cell, zona, unidad)} ${notacionDeDescanso(cell, rasgos, unidad, zona) ?? ""}`;
}

/** Una fila de la matriz: la misma forma a distintas dosis. */
export interface MatrixRow {
  /** Continuidad nominal de la fila (la que se pidió). */
  targetContinuity: number;
  /** Una casilla por escalón de volumen. `null` = esa forma no cabe ahí. */
  cells: Array<MatrixCell | null>;
  /**
   * LOS TRES RASGOS de esta fila (2026-08-19). `targetContinuity` se conserva y
   * es exactamente `rasgos.continuidad`: no son dos números que puedan
   * divergir, es el mismo escrito dos veces para no romper a quien ya lo lee.
   */
  rasgos: RasgosDeFila;
  /**
   * LA COMPUESTA QUE SE HA DEJADO DE PROPONER, por columna. Alineado con
   * `cells`: `null` donde no había ninguna o donde la casilla tiene forma.
   *
   * Solo se rellena con `rellenoCompuesto: false`. Existe para que el hueco no
   * sea mudo: la casilla puede decir «aquí solo cuadraba `1x500 + 5x400`, y en
   * esta celda tú no mezclas dos tamaños» en vez de dejar un blanco sin motivo,
   * que es lo único que este repositorio no admite de una casilla vacía.
   */
  compuestaDescartada?: Array<MatrixCell | null>;
}

export interface CellMatrixSkeleton {
  volumes: number[];
  rows: MatrixRow[];
  /** Avisos honestos: huecos, filas descartadas, topes alcanzados. */
  avisos: string[];
}

/**
 * SEGUNDA PERSONA SOLO CUANDO EL MATERIAL ES SUYO.
 *
 * Devuelve `suya` si los peldaños de la celda los escribió él y `ajena` si hay
 * alguno que no. Este módulo no puede decidirlo —no ve `workouts.source`— así
 * que lo recibe hecho de quien sí lo sabe: `vozDeCelda`, en
 * `lib/library/matriz-celda.ts`.
 *
 * El porqué está medido: de las 475 rejillas del catálogo, 150 tienen algún
 * peldaño que él no escribió y 122 no tienen ni uno suyo. Escribir «así es como
 * lo escribes TÚ» sobre una de ésas es firmarle un entreno de máquina.
 */
export type VozDeMaterial = (suya: string, ajena: string) => string;

export interface BuildMatrixParams {
  /** Escalones del eje de volumen, de menor a mayor. */
  volumes: number[];
  /**
   * Cuantización de la pieza. En natación es la longitud de piscina: no se
   * puede nadar 187 m. En disciplinas de tiempo, el redondeo de segundos que
   * se quiera (p.ej. 30 para medias piezas de minuto).
   */
  quantum: number;
  /**
   * Pieza MÍNIMA aceptable. No es cosmético: en una zona de tempo/umbral una
   * pieza demasiado corta no llega a estar EN la zona (el `28x50Z3` que soltó
   * el modelo). Depende de la zona y la disciplina, así que lo decide quien
   * llama — no hay un default universal defendible.
   */
  minPiece: number;
  /**
   * Pieza MÁXIMA: el tope de tramo continuo de la zona. Sin esto la fila más
   * continua sale siempre como `1x{volumen}`, y en Z4 de natación eso produjo
   * `1x1700Z4` — un tramo continuo de 1.700 m en umbral, cuando su propio
   * documento (docs/metodologias/umbral-natacion-z4.md, «Máximo CONTINUO en
   * umbral») pone el techo en ~800 m y manda fraccionar por encima de 600.
   * La tabla `CONTINUOUS_CAP` de rung-generator.ts NO tiene entrada para Z4 de
   * natación, así que nada lo cazaba: la regla estaba escrita en la doctrina y
   * no la aplicaba nadie.
   */
  maxPiece?: number;
  /** Doctrina §2.2: "<30 repeticiones SIEMPRE". */
  maxReps?: number;
  /**
   * Banda de tolerancia del volumen (ver `VOLUME_TOLERANCE`). Por defecto 0 —
   * divisibilidad exacta— para no cambiar en silencio lo que ya existía; quien
   * quiera la rejilla rectangular pasa `VOLUME_TOLERANCE` explícitamente.
   */
  volumeTolerance?: number;
  /**
   * CÓMO NOMBRAR EL MATERIAL DE LA CELDA. Ver `VozDeMaterial`.
   *
   * Los avisos de la rejilla hablan de los peldaños en segunda persona —«así es
   * como lo escribes tú», «esta celda necesita más formas TUYAS»— y hasta el
   * 2026-08-29 lo hacían sin saber quién los escribió. Aquí no hay `source`: la
   * decisión la toma quien SÍ lo sabe (`construirMatrizCelda`) y la pasa hecha.
   * Sin ella, la voz de siempre.
   */
  voz?: VozDeMaterial;
  /**
   * Continuidades objetivo, de más fraccionado a más continuo. El default
   * dobla aproximadamente en cada paso (1/12 → 1/8 → 1/5 → 1/4 → 1/3 → 1/2 → 1)
   * para que dos filas contiguas se distingan de verdad. SUPUESTO DE
   * INGENIERÍA: el entrenador no ha dictado esta rejilla de continuidades.
   *
   * Quien construye la matriz de una celda REAL no debería pasar el default a
   * secas: sus propios peldaños son las filas que la matriz tiene que contener,
   * y el default solo sirve de RELLENO. Ver `continuityTargetsFromAnchors`.
   */
  continuityTargets?: number[];
  /**
   * EL EJE DE FILAS CON LOS TRES RASGOS (2026-08-19). **Manda sobre
   * `continuityTargets`**, que se conserva para quien solo sepa de tamaños de
   * trozo (los arneses de eval y los tests viejos).
   *
   * La diferencia no es cosmética y hay que saberla:
   *
   *   · con `continuityTargets` el eje NO distingue reparto, así que la serie
   *     compuesta sigue rellenando los huecos de cualquier fila — el
   *     comportamiento que subió la cobertura del 69% al 95,4% y que hay que
   *     conservar para quien no ha migrado;
   *   · con `filas` cada reparto tiene SUS filas: una casilla uniforme no
   *     representa un entreno compuesto ni al revés. Es el defecto B que él
   *     señaló el 2026-08-19, y afectaba a 639 de sus 3.230 peldaños con
   *     casilla.
   *
   * Además, varias filas pueden compartir continuidad y diferenciarse solo en
   * el descanso: entonces TODAS reciben la misma forma con distinto
   * `MatrixCell.descanso`, que es literalmente su escalera de
   * carrera·Z4·activar (diez `10x2'Z4` de `r=2'` a `r=30"`).
   */
  filas?: readonly RasgosDeFila[];
  /**
   * SU TABLA pieza → salida (en segundos) para esta celda, leída de sus propios
   * peldaños. Ausente = la salida de cada casilla se deduce del ritmo del nivel
   * y del descanso de la fila, como hasta el 2026-08-22.
   *
   * Entra como un `Map` pelado y no como las anclas enteras a propósito: este
   * módulo es puro y no conoce `lib/library/`. Quien la construye es
   * `lib/library/matriz-celda.ts`, que sí sabe leer sus peldaños.
   */
  salidasSuyas?: ReadonlyMap<number, number> | null;
  /**
   * RELLENAR LOS HUECOS CON SERIES DE DOS TAMAÑOS (`5x50 + 2x25`). Ver
   * `MatrixCell.segunda` y `mejorCompuesta`.
   *
   * Va apagado por defecto, y no por prudencia decorativa: una casilla
   * compuesta rompe la invariante `reps × piece === volume` con la que trabajan
   * los dos consumidores que hay aguas abajo de este tipo —
   * `lib/library/casilla-a-estructura.ts` (que convertiría solo la primera
   * parte) y `lib/ai/cell-matrix-generator.ts`—, así que se enciende donde el
   * llamante sabe leerla. Hoy la enciende `lib/library/matriz-celda.ts`, que es
   * el único camino que llega a la pantalla.
   */
  compuestas?: boolean;
  /**
   * Las piezas que él escribe en esta celda. Solo la usa el relleno compuesto
   * (ver `OpcionesDeCompuesta.vocabulario`): las formas uniformes se marcan
   * fuera de vocabulario aguas arriba, no se filtran aquí.
   */
  vocabulario?: readonly number[];
  /**
   * ¿PUEDE LA SERIE DE DOS TAMAÑOS RELLENAR HUECOS DE LAS FILAS UNIFORMES?
   *
   * Encendido por defecto: es el comportamiento desde el 2026-08-18 y hay
   * llamantes (arneses de eval, tests) que no miden esto.
   *
   * `false` cuando quien llama ha CONTADO que él no mezcla dos tamaños en esta
   * celda (`repartoDeFormas` en `lib/library/anclas-de-celda.ts`). Entonces la
   * casilla que solo cuadraba con `1x500 + 5x400` se queda en blanco, y su
   * forma descartada viaja en `MatrixRow.compuestaDescartada` para que el hueco
   * pueda decir exactamente qué se ha dejado de proponer y por qué.
   *
   * ── LO QUE ESTO NO TOCA ───────────────────────────────────────────────────
   * **Las filas COMPUESTAS suyas se llenan igual.** Una fila compuesta existe
   * porque un peldaño suyo mezcla dos tamaños; si la hay, él escribe compuestas
   * ahí por definición y este interruptor no llega a estar en `false`. Lo que
   * apaga es solo el RELLENO: la compuesta que nadie eligió, la que sale del
   * resto de la división.
   */
  rellenoCompuesto?: boolean;
  /**
   * RITMO MEDIO DE LA ZONA para el nivel de la celda, en segundos por 100 m.
   * Solo natación: sin él las casillas escriben el descanso en la unidad del
   * trabajo, como siempre. Con él escriben la SALIDA, que es como él lo escribe.
   * Ver `MatrixCell.salidas` y `salidasDeCasilla`.
   */
  ritmoSegundosPor100?: number | null;
  /**
   * LA RECUPERACIÓN, LLEVADA A LO QUE ÉL ESCRIBE DE VERDAD EN ESTA CELDA.
   *
   * Tres funciones, una por unidad, que se aplican al FINAL — después de que la
   * fila haya calculado su magnitud. La distinción importa: **la magnitud no se
   * relitiga aquí**. El eje de densidad es doctrina suya y la recuperación
   * proporcional gana medida contra cualquier banda absoluta (el oráculo de
   * `_recup-banda-contra-el.ts` la deja en el 44,3% y la proporción saca el
   * 62,1%). Lo que esto hace es comprobar que el número resultante es un número
   * que él escribe: en carrera y bici, dentro de sus extremos de esa zona; en
   * natación, uno de su lista de largos.
   *
   * Entra como funciones y no como una tabla a propósito: este módulo no conoce
   * disciplinas ni zonas —lo dice `salidasDeCasilla` en voz alta— y meterle una
   * tabla de doctrina indexada por disciplina sería romper eso. Quien las
   * construye es `lib/workouts/repertorio-de-descanso.ts` (`acotadoDeDescanso`),
   * que sí sabe de qué celda se trata, y quien las pasa es
   * `lib/library/matriz-celda.ts`.
   *
   * Ausente = la rejilla escribe exactamente lo que escribía. Es lo que hacen
   * los arneses de eval y los tests que miden otra cosa.
   */
  acotarDescanso?: {
    /**
     * La recuperación en la unidad del TRABAJO (`MatrixCell.descanso`).
     *
     * El segundo argumento es el TAMAÑO DE LA PIEZA de la casilla. Existe
     * porque hay coordenadas suyas en las que la horquilla no es una sino DOS,
     * y la elige la pieza: ver `CORTE_DE_PIEZA_S` en
     * `lib/workouts/repertorio-de-descanso.ts`. Este módulo sólo entrega el
     * dato; qué coordenada tiene corte y dónde cae lo sabe el otro.
     */
    readonly enLaUnidadDelTrabajo: (valor: number, piezaS?: number | null) => number;
    /** La escrita en SEGUNDOS (`MatrixCell.descansoSegundos`). */
    readonly enSegundos: (segundos: number, piezaS?: number | null) => number;
    /** La escrita en METROS (`MatrixCell.descansoMetros`). */
    readonly enMetros: (metros: number) => number;
    /** La `R=` entre bloques (`MatrixCell.entreBloques`), en la unidad del trabajo. */
    readonly entreBloques: (valor: number) => number;
  };
}

export const DEFAULT_MAX_REPS = 29;

/**
 * La rejilla de RELLENO. **No es el eje**: es lo que se pone donde sus peldaños
 * no dicen nada.
 *
 * Fue el amo hasta el 2026-08-16, y por eso el eje de filas estaba truncado por
 * abajo. Medido sobre su celda de carrera·Z3·desarrollo_activar·N5 (block 5),
 * donde sus diez peldaños son diez formas de 13.000 m en zona:
 *
 *   peldaño            continuidad   ¿tenía fila con esta rejilla?
 *   26x500 r=15"          0,038      NO — por debajo de 1/12
 *   18x700 +400           0,053      NO
 *   13x1000               0,077      sí (1/12, a un 8% relativo)
 *   10x1300               0,100      NO — ni 1/12 ni 1/8 la aceptan a ±15%
 *   8x1500 +1000          0,112      sí (1/8)
 *   6x2000 +1000          0,148      NO
 *   4x3000 +1000          0,219      sí (1/5)
 *   7000+6000             0,503      sí (1/2)
 *   8000+5000             0,527      sí (1/2)
 *   13000                 1,000      sí (1)
 *
 * Seis de diez. Y el que faltaba incluía **la semilla**: `semillaEnLaMatriz`
 * salía `null` en la celda que se había construido PARA ese entreno. Una matriz
 * que no contiene el entreno del que nació no es el mapa de esa celda, y como
 * el propósito de la matriz es ADAPTAR —moverse desde donde él está— sin
 * casilla de partida no hay desde dónde moverse.
 *
 * Lo que NO significa esto: que las formas del relleno (`12x1100`, `5x2600`…)
 * sean un defecto. Son formas nuevas, que es el objetivo declarado del catálogo
 * («puede diferir de lo que él prescribe siempre que sea de la familia»). El
 * defecto era la ausencia de sus filas, no la presencia de las otras.
 */
export const DEFAULT_CONTINUITY_TARGETS = [1 / 12, 1 / 8, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1];

/** Qué es cada fila del eje: una continuidad suya, o relleno de la rejilla. */
export interface ContinuityTarget {
  continuity: number;
  /** `ancla` = sale de un peldaño suyo. `relleno` = de `DEFAULT_CONTINUITY_TARGETS`. */
  origen: "ancla" | "relleno";
}

/**
 * EL EJE DE FILAS DE UNA CELDA REAL: sus peldaños son las ANCLAS y la rejilla
 * por defecto solo rellena los huecos que dejan.
 *
 * Las dos reglas, y ninguna más:
 *
 *   1. **Toda continuidad suya es una fila.** Se recorren de más fraccionada a
 *      más continua y se descarta la que ya sea «la misma fila» que una
 *      aceptada (`sameContinuity`, ±15% relativo — la MISMA vara con la que
 *      `ubicarSemilla`, `buildComposition` y `verifyCell` deciden si dos formas
 *      comparten fila; usar aquí otra tolerancia fabricaría filas que el
 *      verificador de aguas abajo no reconocería).
 *   2. **El relleno entra donde no molesta.** Cada valor de `relleno` se acepta
 *      solo si no cae en la banda de una fila ya aceptada. Si colisiona, gana
 *      el ancla: la fila la pone él, no la convención.
 *
 * Lo que esto NO hace, a propósito: **no sesga la matriz hacia sus formas.** El
 * relleno sigue produciendo casillas que él no ha escrito nunca —que es la
 * variedad que el catálogo busca— y esas casillas no se penalizan, ni se filtran,
 * ni se ordenan detrás. Anclar solo GARANTIZA que sus peldaños tienen dónde
 * caer; lo demás del eje sigue siendo libre.
 *
 * El número de filas lo sigue dictando la geometría: esto propone objetivos, y
 * `buildCellMatrixSkeleton` deja fuera los que no llegan a tener ni una casilla.
 */
export function continuityTargetsFromAnchors(
  anclas: readonly number[],
  relleno: readonly number[] = DEFAULT_CONTINUITY_TARGETS,
  ratio = CONTINUITY_MATCH_RATIO,
): ContinuityTarget[] {
  const out: ContinuityTarget[] = [];
  const cabe = (c: number) => !out.some((t) => sameContinuity(t.continuity, c, ratio));

  for (const c of [...anclas].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(c)) out.push({ continuity: c, origen: "ancla" });
  }
  for (const c of [...relleno].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(c)) out.push({ continuity: c, origen: "relleno" });
  }
  return out.sort((a, b) => a.continuity - b.continuity);
}

/** Una fila del eje, ya con sus tres rasgos y con de dónde sale. */
export interface FilaObjetivo {
  rasgos: RasgosDeFila;
  /** `ancla` = sale de un peldaño suyo. `relleno` = de la rejilla por defecto. */
  origen: "ancla" | "relleno";
}

/**
 * EL EJE DE FILAS CON LOS TRES RASGOS — el sucesor de
 * `continuityTargetsFromAnchors` desde la revisión del 2026-08-19.
 *
 * Las dos reglas de siempre siguen siendo las mismas, y por eso el cuerpo se
 * parece tanto:
 *
 *   1. **Todo peldaño suyo es una fila.** Lo que cambia es el criterio de
 *      «ya está»: antes era la continuidad sola y ahora es `mismaFila` — los
 *      tres rasgos. Dos peldaños con la misma forma y distinto descanso dejan
 *      de fundirse, que es exactamente lo que él pidió que dejara de pasar.
 *   2. **El relleno entra donde no molesta.** Igual que antes.
 *
 * ── EL RELLENO TAMBIÉN TRAE DESCANSO, Y SALE DE ÉL ──────────────────────────
 * Una fila de relleno sin descanso sería una fila «sin descanso», que no es lo
 * mismo que «el descanso no se ha decidido» y además la colocaría en el extremo
 * más concentrado del eje sin motivo. Así que el relleno hereda el descanso
 * relativo que él escribe en esta celda (`descansoDeRelleno`, la MEDIANA de sus
 * anclas). Sin anclas con descanso, 0 — y entonces el eje es el de siempre.
 *
 * ── EL RELLENO ES UNIFORME Y DE UN SOLO BLOQUE ──────────────────────────────
 * `DEFAULT_CONTINUITY_TARGETS` propone tamaños de trozo, no repartos ni cortes.
 * Una fila COMPUESTA de relleno sería inventarse que él mezcla dos tamaños a esa
 * continuidad; una fila de tres bloques sería inventarse que parte el trabajo
 * ahí. Los dos rasgos discretos entran solo cuando un peldaño suyo los trae —
 * que es la misma regla, aplicada al eje nuevo.
 */
export function filasDesdeAnclas(
  anclas: readonly RasgosDeFila[],
  relleno: readonly number[] = DEFAULT_CONTINUITY_TARGETS,
  ratio = CONTINUITY_MATCH_RATIO,
): FilaObjetivo[] {
  const out: FilaObjetivo[] = [];
  const cabe = (r: RasgosDeFila) => !out.some((t) => mismaFila(t.rasgos, r, ratio));

  const suyas = [...anclas]
    .filter((a) => a.continuidad > 0)
    .sort((a, b) => densidadDeFila(a) - densidadDeFila(b));
  for (const r of suyas) {
    if (cabe(r)) out.push({ rasgos: r, origen: "ancla" });
  }

  const porDescanso = [...suyas].sort((a, b) => a.descansoRelativo - b.descansoRelativo);
  const mediana = porDescanso.length === 0 ? null : porDescanso[Math.floor(porDescanso.length / 2)]!;
  const descansoDeRelleno = mediana?.descansoRelativo ?? 0;
  // Si el descanso de alguna ancla no está completo, el del relleno tampoco
  // puede declararse completo: sale de ellas.
  const completoDeRelleno = suyas.length === 0 || suyas.every((a) => a.descansoCompleto);
  // Y por el mismo motivo hereda la PROCEDENCIA: si el descanso de la mediana
  // se dedujo del ritmo del nivel, el del relleno también es deducido. Basta
  // con que UNA ancla lo sea — el relleno no puede presumir de una lectura que
  // sus anclas no tienen.
  const derivadoDeRelleno = suyas.some((a) => a.descansoDerivado === true);

  // Y CON QUE PALABRAS SE ESCRIBE: las del ancla de la que copia el descanso.
  // No un `some(...)` como en `descansoDerivado` --que es una propiedad de la
  // cuenta y basta con que una la tenga-- sino la del ancla concreta cuyo numero
  // hereda: escribir `C/...` copiando el descanso de un peldano que el escribio
  // con `r=` seria ponerle una notacion que no es la de ese numero.
  const comoDeRelleno = mediana?.descansoComo ?? "trabajo";
  // Y LA RECUPERACIÓN EN LA OTRA UNIDAD, de la MISMA ancla y por el mismo
  // motivo que `descansoComo`: es su número, y el relleno que copia un descanso
  // copia el descanso entero. Sin esto, en una celda donde él escribe `8x500Z4
  // r=1’` —trabajo en metros, descanso en segundos— las filas de relleno
  // seguirían mudas mientras las ancladas escriben, que es la divergencia dentro
  // de una misma rejilla que este módulo lleva avisada de punta a punta.
  const otraUnidadDeRelleno = mediana?.descansoOtraUnidad;

  for (const c of [...relleno].filter((x) => x > 0).sort((a, b) => a - b)) {
    const r: RasgosDeFila = {
      continuidad: c,
      descansoRelativo: descansoDeRelleno,
      descansoCompleto: completoDeRelleno,
      descansoDerivado: derivadoDeRelleno,
      descansoComo: comoDeRelleno,
      reparto: "uniforme",
      bloques: 1,
      ...(otraUnidadDeRelleno ? { descansoOtraUnidad: otraUnidadDeRelleno } : {}),
    };
    if (cabe(r)) out.push({ rasgos: r, origen: "relleno" });
  }

  return out.sort((a, b) => densidadDeFila(a.rasgos) - densidadDeFila(b.rasgos));
}

/**
 * EL EJE DE VOLUMEN, ANCLADO EN SUS DOSIS REALES.
 *
 * Espejo de `continuityTargetsFromAnchors` para el otro eje, y por el mismo
 * motivo: hasta el 2026-08-16 las FILAS se anclaban en sus entrenos y las
 * COLUMNAS se generaban solas a golpe de `+10%`, así que la rejilla podía no
 * tener columna para dosis que él escribe de verdad. Medido en su bloque 21:
 * el eje daba 48'/53'/59' y tres entrenos suyos —`3x17'` (51'), `2x25'` (50') y
 * `50'`— caían en los HUECOS entre columnas, a un 3,8-4,0% de la más próxima
 * cuando la rejilla admite un 3,0%. No cabían por construcción.
 *
 * Su queja fue exactamente ésa: *«me tienes que explicar por qué no caben y
 * HACER QUE QUEPAN»*. Explicarlo mejor no era la respuesta.
 *
 * ── Dos anclas que caen dentro de la misma tolerancia son UNA columna ────────
 * Sus 50' y 51' distan un 2,0%, por debajo del ±3% con el que se pinta una
 * casilla: dos columnas ahí serían la misma columna dos veces. Se quedan
 * fundidas en la primera, y por eso esto NO multiplica el ancho de la rejilla.
 *
 * ── Lo que este anclaje NO hace ─────────────────────────────────────────────
 * No sustituye al escalón: el relleno por `+10%` sigue existiendo para las
 * dosis que él no ha escrito, que es de donde sale la variedad. Y no reordena
 * nada: el eje sale ordenado de menos a más, como se recorre.
 */
export function volumeTargetsFromAnchors(
  anclas: readonly number[],
  relleno: readonly number[] = [],
  tolerancia: number = VOLUME_TOLERANCE,
): Array<{ volume: number; origen: "ancla" | "relleno" }> {
  const out: Array<{ volume: number; origen: "ancla" | "relleno" }> = [];
  // «Cabe» = no hay ya una columna a menos de la tolerancia con la que se
  // pinta la casilla. Misma vara que el resto de la tubería, no una propia.
  const cabe = (v: number) => !out.some((t) => Math.abs(t.volume - v) / t.volume <= tolerancia);

  for (const v of [...anclas].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(v)) out.push({ volume: v, origen: "ancla" });
  }
  for (const v of [...relleno].filter((x) => x > 0).sort((a, b) => a - b)) {
    if (cabe(v)) out.push({ volume: v, origen: "relleno" });
  }
  return out.sort((a, b) => a.volume - b.volume);
}

/**
 * Formas válidas para un volumen: toda partición en repeticiones iguales cuya
 * pieza sea múltiplo de `quantum`, llegue a `minPiece` y no pase de `maxReps`.
 * Devuelta de más fraccionada a más continua.
 */
/**
 * BANDA DE TOLERANCIA del volumen. Una casilla vale si su volumen cae a menos
 * de esto del que pide su columna.
 *
 * Exigir divisibilidad EXACTA parecía lo riguroso y era lo que rompía la
 * rejilla: convierte las filas disponibles en la lista de divisores del número
 * de metros, que es aritmética y no fisiología. Medido el 2026-08-14: entre
 * 1500 y 1600 m no cambia nada del entrenamiento y las formas pasan de 9 a 4;
 * a 1700 y 1900 se quedan en DOS. El efecto sobre lo único que importa —poder
 * recorrer una fila de punta a punta, que es el propósito entero del eje de
 * volumen— era demoledor:
 *
 *   volúmenes        exacto        con ±3%
 *   1000/1100/1200   2 de 6 filas  5 de 6
 *   1400/1600/1800   2 de 5        5 de 6
 *   1800/2000/2250   1 de 5        5 de 5
 *
 * El ±3% no es una invención: ya estaba en este fichero como `STEP_TOLERANCE`
 * (la evidencia no distingue una progresión del ≤1% de una del 1-10%), y sobre
 * todo está en la columna que ÉL aprobó — `docs/specs/autoria-directa-entrenador/
 * cierre-columna-z3-activar.md` la cierra con "volumen dentro de ±3%".
 *
 * Su otra mecánica para la indivisibilidad, del mismo documento, es la **pieza
 * suelta de cierre** (`+1000Z3` para cuadrar la cuenta). Esa mantiene el volumen
 * EXACTO y es mejor donde aplica, pero produce una composición de dos partes:
 * vive en `lib/workouts/composition.ts`, no aquí.
 */
export const VOLUME_TOLERANCE = 0.03;

export function validShapes(
  volume: number,
  quantum: number,
  minPiece: number,
  maxReps: number = DEFAULT_MAX_REPS,
  maxPiece?: number,
  tolerance = 0,
): MatrixCell[] {
  const out: MatrixCell[] = [];
  if (volume <= 0 || quantum <= 0) return out;

  // Se recorre por PIEZA (múltiplos del quantum), no por repeticiones: la pieza
  // SIEMPRE cae en la cuadrícula (no existe un `4x180`), y lo que se relaja es
  // cuántas caben. Redondear la pieza a posteriori es lo que rompe el volumen.
  const firstPiece = Math.max(quantum, Math.ceil(minPiece / quantum) * quantum);
  const lastPiece = Math.min(volume, maxPiece ?? volume);
  const vistas = new Set<number>();

  for (let piece = firstPiece; piece <= lastPiece; piece += quantum) {
    // Con tolerancia 0 esto es exactamente la divisibilidad de antes.
    const reps = tolerance > 0 ? Math.round(volume / piece) : volume / piece;
    if (!Number.isInteger(reps) || reps < 1 || reps > maxReps) continue;

    const real = reps * piece;
    const desviacion = Math.abs(real - volume) / volume;
    if (desviacion > tolerance + 1e-9) continue;

    // Dos piezas distintas pueden dar la misma continuidad real (`1/reps`);
    // quedarse con la de menos desviación evita filas gemelas.
    if (vistas.has(reps)) {
      const previa = out.find((c) => c.reps === reps)!;
      if (desviacion < previa.volumeDeviation) {
        previa.piece = piece;
        previa.volume = real;
        previa.volumeDeviation = desviacion;
      }
      continue;
    }
    vistas.add(reps);
    out.push({
      reps,
      piece,
      volume: real,
      continuity: shapeContinuity(new Array<number>(reps).fill(piece)),
      volumeDeviation: desviacion,
    });
  }
  return out.sort((a, b) => a.continuity - b.continuity);
}

/* ========================================================================== */
/* FORMAS COMPUESTAS: `a×p + b×q`, que es como él escribe de verdad            */
/* ========================================================================== */

/**
 * Distancia entre dos continuidades EN LA ESCALA DEL EJE: relativa, como
 * `sameContinuity`. Una sola definición, porque la usan tres cosas que tienen
 * que estar de acuerdo: a qué fila pertenece una forma uniforme
 * (`assignShapesToTargets`), a qué fila pertenece una compuesta
 * (`mejorCompuesta`) y cuál de dos candidatas se parece más a la fila pedida.
 */
function distanciaEnElEje(a: number, b: number): number {
  const escala = Math.max(Math.abs(a), Math.abs(b));
  return escala === 0 ? 0 : Math.abs(a - b) / escala;
}

/** Índice de la fila a la que MÁS se parece una continuidad. -1 si no hay filas. */
function filaMasCercana(continuidad: number, objetivos: readonly number[]): number {
  let mejor = -1;
  let mejorGap = Infinity;
  objetivos.forEach((t, i) => {
    const gap = distanciaEnElEje(continuidad, t);
    if (gap < mejorGap) {
      mejorGap = gap;
      mejor = i;
    }
  });
  return mejor;
}

/**
 * Un ejemplo SUYO para los avisos: 7 trozos y 300 m exactos, la casilla que la
 * rejilla no sabía construir. Que el aviso hable en su notación y no en álgebra.
 */
const EJEMPLO_COMPUESTA = "5x50 + 2x25";

/**
 * Prefijo del aviso de que se ha apagado el relleno de dos tamaños. Con código
 * propio, como `AVISO_SUELO_FILAS`, para que una pantalla o un test lo
 * encuentren sin buscar una subcadena en castellano.
 */
export const AVISO_COMPUESTA_NO_TUYA = "formas de dos tamaños:";

export interface OpcionesDeCompuesta {
  quantum: number;
  minPiece: number;
  maxPiece: number;
  /** Doctrina §2.2: «<30 repeticiones SIEMPRE», y cuenta el TOTAL de las dos partes. */
  maxReps: number;
  /** Banda de volumen. La MISMA con la que se pinta cualquier otra casilla. */
  tolerance: number;
  /**
   * Las piezas que él escribe en esta celda (`vocabularioDeCelda`). Cuando se
   * pasa, manda dos cosas:
   *   · una compuesta con las DOS piezas inventadas no se propone — un hueco
   *     honesto es mejor que una forma que él no escribiría ni de lejos;
   *   · entre dos candidatas gana la que use más piezas suyas.
   * Vacío o ausente = no se sabe, y entonces no se puntúa (ni se veta) por esto.
   */
  vocabulario?: readonly number[];
  /**
   * EN CUÁNTOS BLOQUES se parte la fila que pide esta compuesta. Ausente o 1 =
   * una sola serie, que es como funcionó esto hasta el 2026-08-27.
   *
   * Con más de uno, las DOS partes tienen que repartirse en partes iguales
   * (`a % bloques === 0` y `b % bloques === 0`): su `3x(100Z6 r=100Z1 +
   * 6x25Z6 C/45")R=200Z1` son `3x100 + 18x25` repartidos en tres bloques de
   * `1x100 + 6x25`. El filtro va DENTRO de la búsqueda y no después porque
   * después no queda nada que elegir: se habría descartado la única candidata
   * que sí se parte.
   */
  bloques?: number;
}

/**
 * LA MEJOR SERIE DE DOS TAMAÑOS para una casilla vacía, o `null` si no hay
 * ninguna razonable. Puro y determinista.
 *
 * Busca `a·p + b·q ≈ volumen` con `p` y `q` múltiplos del grano dentro de
 * [`minPiece`, `maxPiece`], `p > q`, `a ≥ 1`, `b ≥ 1` y `a + b ≤ maxReps`. De
 * todas las que cuadran se queda con UNA, y el orden de preferencia no es
 * arbitrario:
 *
 *   1. **Menos piezas fuera de su vocabulario.** Es lo que separa una forma
 *      suya de una forma legal.
 *   2. **Volumen exacto** antes que volumen dentro de la banda.
 *   3. **Más cerca del centro de su fila.** La fila tiene que significar lo
 *      mismo en todas las columnas; ése es el propósito entero del eje.
 *   4. **Menos repeticiones en total.** Entre `6x50 + 3x25` y `1x100 + 11x25`
 *      —los dos exactos a 375 m y en la misma fila— la primera es la que él
 *      escribe.
 *   5. Pieza larga mayor, solo para desempatar sin depender del orden de
 *      recorrido.
 *
 * ── DOS FILTROS QUE NO SE NEGOCIAN ─────────────────────────────────────────
 *   · La forma tiene que caer DENTRO de la banda de su fila (`sameContinuity`),
 *     la misma vara con la que el verificador juzga aguas abajo: generar con una
 *     vara y juzgar con otra hace nacer casillas ya rechazadas.
 *   · Y esa fila tiene que ser **la suya**: la más cercana de todas
 *     (`filaMasCercana`). Sin esto, una misma compuesta podría rellenar dos
 *     filas de la misma columna, que es la desalineación que
 *     `assignShapesToTargets` existe para impedir.
 *
 * `null` es una respuesta legítima y frecuente: esa fila, a esa dosis, no
 * admite ninguna forma de dos tamaños que él fuera a escribir. Entonces la
 * casilla sigue diciendo «no cabe», que es lo honesto.
 */
export function mejorCompuesta(
  volume: number,
  fila: number,
  objetivos: readonly number[],
  op: OpcionesDeCompuesta,
): MatrixCell | null {
  const objetivo = objetivos[fila];
  if (objetivo === undefined || !(volume > 0) || !(op.quantum > 0)) return null;

  const vocabulario = op.vocabulario ?? [];
  const suyas = new Set(vocabulario);
  const bloquesPedidos = op.bloques !== undefined && op.bloques > 0 ? Math.round(op.bloques) : 1;
  const primera = Math.max(op.quantum, Math.ceil(op.minPiece / op.quantum) * op.quantum);
  const ultima = Math.floor(Math.min(op.maxPiece, volume) / op.quantum) * op.quantum;
  const techoVolumen = volume * (1 + op.tolerance);

  let mejor: MatrixCell | null = null;
  let mejorNota: readonly number[] | null = null;

  /**
   * UNA CANDIDATA (a,b) para un (p,q) ya fijado — el cuerpo que antes vivía
   * dentro del `for (const b of new Set(...))`, sacado a función para poder
   * evaluar el suelo y el techo de `resto/q` sin duplicarlo (2026-08-29).
   *
   * ── LA OPTIMIZACIÓN, Y POR QUÉ NO CAMBIA UN SOLO NÚMERO ────────────────────
   * Perfilado este bucle sobre el catálogo real (bloque 7, carrera·Z3·N7:
   * 132.902 pares (p,q) y 157.902 candidatas (a,b) en una sola llamada), las
   * dos cosas que se pagaban EN CADA candidata —incluidas las que se
   * descartan enseguida— eran asignaciones que no hacía falta pagar:
   *
   *   1. `new Set([Math.floor(ideal), Math.ceil(ideal)])` asignaba un array Y
   *      un Set por cada valor de `a`, solo para no repetir `b` cuando
   *      `ideal` ya es entero. Un `if` lo hace sin asignar nada, y en el MISMO
   *      orden (suelo primero, techo después y solo si es distinto): el orden
   *      de recorrido es lo que decide qué candidata gana un empate en
   *      `esMejor`, y aquí no cambia ni una posición.
   *   2. `shapeContinuity(tramosDeCasilla(...))` construía un array de
   *      `a + b` posiciones (hasta 29) para volver a sumarlo, cuando la propia
   *      fórmula que mide (`effectivePieces`, `lib/workouts/hardness.ts`) es
   *      Σx² / (Σx)² sobre esos trozos. Con `a` copias de `p` y `b` de `q`,
   *      Σx² es exactamente `a·p² + b·q²` y Σx es `total` — álgebra, no una
   *      aproximación. Y con enteros del tamaño de una sesión de entreno
   *      (piezas y volúmenes muy por debajo de 2^53), sumar `p·p` `a` veces o
   *      multiplicar `a·(p·p)` da el MISMO double, bit a bit: no hay redondeo
   *      que pueda separar las dos cuentas.
   *
   *      **Y el orden de las operaciones se conserva a propósito.**
   *      `shapeContinuity` no divide directamente Σx²/(Σx)²: llama a
   *      `effectivePieces` —que devuelve (Σx)²/Σx²— y LUEGO invierte
   *      (`1/n`). Son dos redondeos de coma flotante, no uno, y calcular
   *      Σx²/(Σx)² de un solo paso da un double distinto en el último bit
   *      (medido: 0,13999999999999999 contra 0,14 en el bloque 21 de este
   *      barrido). Por eso abajo se repite la MISMA secuencia de dos pasos en
   *      vez de la división directa, aunque parezca un rodeo — es lo que hace
   *      el resultado bit a bit idéntico, no solo matemáticamente igual.
   *      Verificado empíricamente sobre 56 conjuntos de params reales del
   *      catálogo (2.310 casillas), no solo algebraicamente — ver
   *      `scripts/tmp-comparar-esqueletos-antes-despues.ts`.
   *
   * Ninguna de las dos toca QUÉ candidatas se generan, en qué orden se
   * recorren, ni con qué vara se comparan (`sameContinuity`, `filaMasCercana`,
   * `esMejor` siguen intactas). Solo dejan de asignar memoria por cada una.
   */
  const evaluarCandidata = (p: number, q: number, a: number, b: number, fueraDeVocabulario: number): void => {
    if (b < 1 || a + b > op.maxReps) return;
    // Los BLOQUES de la fila: las dos partes tienen que partirse en partes
    // iguales o la casilla no es de esta fila. Ver `OpcionesDeCompuesta.bloques`.
    if (bloquesPedidos > 1 && !divideEnBloques({ reps: a, segunda: { reps: b, piece: q } }, bloquesPedidos)) return;
    const total = a * p + b * q;
    const desviacion = Math.abs(total - volume) / volume;
    if (desviacion > op.tolerance + 1e-9) return;

    // Σx²/(Σx)² sobre [p×a, q×b] sin construir el array — pero en los DOS
    // pasos de `effectivePieces`→`shapeContinuity` (ver el docblock: un solo
    // paso redondea distinto).
    const sumaCuadrados = a * p * p + b * q * q;
    const piezasEfectivas = (total * total) / sumaCuadrados;
    const continuity = piezasEfectivas > 0 ? 1 / piezasEfectivas : 0;
    if (!sameContinuity(continuity, objetivo)) return;
    if (filaMasCercana(continuity, objetivos) !== fila) return;

    const nota = [
      fueraDeVocabulario,
      desviacion > 1e-9 ? 1 : 0,
      distanciaEnElEje(continuity, objetivo),
      a + b,
      -p,
    ];
    if (mejorNota !== null && !esMejor(nota, mejorNota)) return;
    mejorNota = nota;
    mejor = {
      reps: a,
      piece: p,
      volume: total,
      continuity,
      volumeDeviation: desviacion,
      segunda: { reps: b, piece: q },
    };
  };

  for (let p = primera + op.quantum; p <= ultima; p += op.quantum) {
    // Ni la q más pequeña cabe ya con esta p: con p aún mayor tampoco, así que
    // se corta el bucle entero (antes solo se cortaba el de dentro, por cada
    // p, pagando una vuelta vacía por cada una).
    if (p + primera > techoVolumen) break;
    for (let q = primera; q < p; q += op.quantum) {
      // Ni la compuesta más pequeña (una de cada) cabe en el volumen: con piezas
      // más grandes tampoco, así que se corta la rama entera.
      if (p + q > techoVolumen) break;
      const fueraDeVocabulario =
        vocabulario.length === 0 ? 0 : (suyas.has(p) ? 0 : 1) + (suyas.has(q) ? 0 : 1);
      // Las DOS inventadas: no se propone. Su doctrina de variedad admite una
      // pieza nueva —se marca con ✎ y él decide—, pero una forma entera que no
      // toca ni una de sus distancias ya no es una variación de lo suyo.
      if (fueraDeVocabulario === 2) continue;

      const maxA = Math.min(op.maxReps - 1, Math.floor(techoVolumen / p));
      for (let a = 1; a <= maxA; a++) {
        const resto = volume - a * p;
        const ideal = resto / q;
        const bSuelo = Math.floor(ideal);
        const bTecho = Math.ceil(ideal);
        evaluarCandidata(p, q, a, bSuelo, fueraDeVocabulario);
        if (bTecho !== bSuelo) evaluarCandidata(p, q, a, bTecho, fueraDeVocabulario);
      }
    }
  }

  return mejor;
}

/** Comparación lexicográfica de dos notas: la primera cifra que difiera manda. */
function esMejor(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x < y - 1e-12) return true;
    if (x > y + 1e-12) return false;
  }
  return false;
}

/**
 * Reparte las formas de UNA columna entre las filas: cada forma va a la fila
 * cuya continuidad objetivo tiene más cerca — no a la primera que la reclame.
 *
 * Repartir de forma glotona (recorrer filas y darle a cada una su forma más
 * cercana) rompe la matriz: con los objetivos 0,20 y 0,25 y un volumen de
 * 1400 m, la fila de 0,20 se llevaba el `4x350` (continuidad 0,25) porque era
 * lo más cercano que le quedaba, y la fila de 0,25 —a la que ESA forma
 * pertenece— acababa con un `2x700`. La columna dejaba de estar alineada con
 * sus vecinas, que es justo el fallo que esta clase entera existe para evitar.
 *
 * Mirándolo desde la forma en vez de desde la fila, cada `4x350` acaba en la
 * fila 0,25 de todas las columnas y la matriz se alinea sola. Si dos formas
 * reclaman la misma fila gana la más cercana y la otra se DESCARTA (se
 * devuelve para poder decirlo), porque meterla en una fila que no es la suya
 * es lo que desalinea.
 *
 * ── «Más cercana» es RELATIVO, no absoluto (2026-08-16) ─────────────────────
 * El eje es multiplicativo (1/n) y su tolerancia también lo es desde el
 * principio (`CONTINUITY_MATCH_RATIO`), pero esta función medía la distancia en
 * ABSOLUTO — dos varas para el mismo eje dentro del mismo fichero. Deja de ser
 * inofensivo en cuanto las filas dejan de estar espaciadas de forma regular,
 * que es justo lo que pasa al anclarlas en sus peldaños:
 *
 *   filas 0,042 (ancla) y 0,083 (relleno), forma `16x100` = 0,0625.
 *   absoluto → empate exacto (0,0208 a cada lado) y gana la primera del array,
 *              o sea 0,042: un `16x100` en la fila de las 24 piezas.
 *   relativo → 0,0208/0,0625 = 33% contra 0,0208/0,0833 = 25% → gana 0,083,
 *              que es la fila a la que de verdad se parece (1/16 frente a 1/12).
 *
 * Con la medida absoluta, anclar filas podía meter una forma en una fila que no
 * es la suya y romper la alineación entre columnas — el fallo exacto que esta
 * función existe para evitar.
 */
function assignShapesToTargets(
  shapes: MatrixCell[],
  targets: number[],
): { byTarget: Map<number, MatrixCell>; descartadas: MatrixCell[] } {
  const byTarget = new Map<number, MatrixCell>();
  const descartadas: MatrixCell[] = [];
  /** Distancia en la escala del eje: relativa, como `sameContinuity`. */
  const distancia = distanciaEnElEje;

  for (const shape of shapes) {
    const mejor = Math.max(0, filaMasCercana(shape.continuity, targets));
    const mejorGap = distancia(shape.continuity, targets[mejor] ?? shape.continuity);

    const actual = byTarget.get(mejor);
    if (!actual) {
      byTarget.set(mejor, shape);
      continue;
    }
    // Dos formas para la misma fila: se queda la que de verdad es de ahí.
    if (mejorGap < distancia(actual.continuity, targets[mejor]!)) {
      byTarget.set(mejor, shape);
      descartadas.push(actual);
    } else {
      descartadas.push(shape);
    }
  }

  return { byTarget, descartadas };
}


/**
 * Los rasgos de una fila cuando el llamante solo sabe de tamaños de trozo. Sin
 * descanso, uniforme y de un solo bloque: es exactamente lo que el eje
 * significaba antes del 2026-08-19, escrito una sola vez para que las dos rutas
 * no diverjan.
 */
function rasgosSoloContinuidad(continuidad: number): RasgosDeFila {
  return {
    continuidad,
    descansoRelativo: 0,
    descansoCompleto: true,
    reparto: "uniforme",
    bloques: 1,
  };
}

/**
 * Construye el esqueleto. Cada fila es una DENSIDAD objetivo (ver
 * `RasgosDeFila`); cada columna, un escalón de volumen. Una fila SOLO entra si
 * aporta una casilla en algún volumen: así el número de filas lo dicta la
 * geometría y nunca aparecen dos filas idénticas para llegar a un número.
 *
 * ── LAS FILAS QUE COMPARTEN FORMA Y SOLO CAMBIAN EL DESCANSO ────────────────
 * Se agrupan por continuidad ANTES de repartir las formas, y la forma que gana
 * el grupo se copia en todas sus filas con el descanso de cada una. Sin esa
 * agrupación, `assignShapesToTargets` daría el `10x2'` a la primera de las diez
 * filas de su escalera de descanso y declararía las otras nueve vacías: nueve
 * peldaños suyos fuera de su propio mapa por un detalle de implementación.
 */
export function buildCellMatrixSkeleton(params: BuildMatrixParams): CellMatrixSkeleton {
  const maxReps = params.maxReps ?? DEFAULT_MAX_REPS;
  /** Ver `BuildMatrixParams.voz`. Sin declararla, la voz de siempre. */
  const voz: VozDeMaterial = params.voz ?? ((suya) => suya);
  const conRasgos = params.filas !== undefined;
  const filas: RasgosDeFila[] = [
    ...(params.filas ?? (params.continuityTargets ?? DEFAULT_CONTINUITY_TARGETS).map(rasgosSoloContinuidad)),
  ].sort((a, b) => densidadDeFila(a) - densidadDeFila(b));
  const avisos: string[] = [];

  const shapesPerVolume = params.volumes.map((v) =>
    validShapes(v, params.quantum, params.minPiece, maxReps, params.maxPiece, params.volumeTolerance ?? 0),
  );

  params.volumes.forEach((v, i) => {
    const n = shapesPerVolume[i]!.length;
    if (n === 0) {
      avisos.push(
        `volumen ${v}: ninguna forma válida (pieza entre ${params.minPiece} y ${params.maxPiece ?? v}, múltiplo de ${params.quantum}, ≤${maxReps} repeticiones).`,
      );
    } else if (n < 3) {
      // Un volumen que apenas se deja trocear no sirve como escalón: es lo que
      // pasó con 1550 m (solo `2x775` y `1x1550`), y la columna acabó
      // repitiendo `2x775` en cuatro filas. Ver `pickStepVolume`.
      avisos.push(
        `volumen ${v}: solo ${n} ${n === 1 ? "forma válida" : "formas válidas"} — se deja trocear mal y su columna saldrá casi vacía.`,
      );
    }
  });

  // ── LOS GRUPOS DE FORMA ───────────────────────────────────────────────────
  // Un grupo = las filas que comparten reparto, BLOQUES y continuidad (±15%), o
  // sea las que llevan LA MISMA forma y solo cambian el descanso. La forma se
  // reparte por grupos y luego se copia a cada fila con SU descanso.
  //
  // Los bloques entraron en la clave el 2026-08-27 y no como un adorno: una fila
  // de tres bloques necesita una forma cuyas repeticiones se partan en tres, y
  // una de un bloque no. Meterlas en el mismo grupo obligaría a repartir una
  // sola forma entre dos filas que no pueden llevar la misma.
  const grupos: Array<{
    reparto: RepartoDeFila;
    bloques: number;
    continuidad: number;
    filas: number[];
  }> = [];
  filas.forEach((f, i) => {
    const b = f.bloques > 0 ? Math.round(f.bloques) : 1;
    const suyo = grupos.find(
      (g) =>
        g.reparto === f.reparto && g.bloques === b && sameContinuity(g.continuidad, f.continuidad),
    );
    if (suyo) suyo.filas.push(i);
    else grupos.push({ reparto: f.reparto, bloques: b, continuidad: f.continuidad, filas: [i] });
  });

  const gruposUniformes = grupos.filter((g) => g.reparto === "uniforme");
  const gruposCompuestos = grupos.filter((g) => g.reparto === "compuesta");

  /* ── CADA RECUENTO DE BLOQUES, SU PROPIA COMPETICIÓN ───────────────────────
     Tanto `assignShapesToTargets` (uniformes) como `mejorCompuesta` (dos
     tamaños) reparten las formas de una columna entre las filas que se las
     disputan, y las dos deciden por CONTINUIDAD: cuál es la fila más cercana.
     Desde que los bloques son un eje eso ya no basta — dos filas pueden tener
     exactamente la misma continuidad y distinto número de bloques, y la
     comparación por continuidad se queda siempre con la primera. Medido en su
     celda del caso (carrera·Z7·N10): su `3x(2’Z7 r=4’+ 2x1’Z7 r=2’)r=3’Z1`
     perdía su casilla contra una fila de un solo bloque con la misma
     continuidad, teniendo `3x(1x2’ + 2x1’)` —su forma exacta— disponible.

     Se compite por separado, entonces: un grupo de tres bloques solo disputa
     contra otros de tres bloques y solo con formas que se parten en tres. */
  const porBloques = (gs: typeof grupos) =>
    [...new Set(gs.map((g) => g.bloques))].sort((a, b) => a - b);
  /** Las filas del mismo recuento de bloques, con su posición dentro del grupo. */
  const cohorte = (gs: typeof grupos, bloques: number) =>
    gs.map((g, i) => ({ g, i })).filter((x) => x.g.bloques === bloques);
  const posEnCohorte = (gs: typeof grupos, gi: number) =>
    cohorte(gs, gs[gi]!.bloques).findIndex((x) => x.i === gi);

  const asignacionesPorBloques = new Map<
    number,
    Array<ReturnType<typeof assignShapesToTargets>>
  >();
  for (const b of porBloques(gruposUniformes)) {
    const conts = cohorte(gruposUniformes, b).map((x) => x.g.continuidad);
    asignacionesPorBloques.set(
      b,
      shapesPerVolume.map((shapes) =>
        assignShapesToTargets(
          shapes.filter((s) => b === 1 || divideEnBloques(s, b)),
          conts,
        ),
      ),
    );
  }
  /** La forma que le toca a un grupo uniforme en una columna, o `undefined`. */
  const formaDeGrupo = (gi: number, col: number): MatrixCell | undefined =>
    asignacionesPorBloques
      .get(gruposUniformes[gi]!.bloques)
      ?.[col]?.byTarget.get(posEnCohorte(gruposUniformes, gi));

  for (const [, porColumna] of asignacionesPorBloques) {
    porColumna.forEach((a, col) => {
      for (const d of a.descartadas) {
        avisos.push(
          `volumen ${params.volumes[col]}: forma ${d.reps}x${d.piece} (continuidad ${formatNumber(d.continuity, 3)}) ` +
            `descartada — otra forma le disputa la misma fila y está más cerca.`,
        );
      }
    });
  }

  /** La casilla con el descanso y los BLOQUES que pide SU fila. `piezaEfectiva`
   * porque en una compuesta el tamaño que coloca la casilla es el efectivo, no
   * el primero.
   *
   * Y con la SALIDA cuando la celda la escribe (natación con ritmo, ver
   * `salidasDeCasilla`). Ahí sí van las piezas de VERDAD, una por parte: la
   * pieza efectiva coloca la casilla en su fila, pero no es un trozo que él
   * nade — `6x50 + 12x25` tiene dos salidas y ninguna de las dos es la de un
   * trozo de 41,7 m.
   *
   * DEVUELVE `null` cuando la forma no se parte en los bloques de su fila. No es
   * un fallo: es que a esa dosis no hay ninguna serie que se pueda partir en
   * tres partes iguales, y la casilla en blanco lo dice mejor que un `12x1’`
   * colgado de una fila que promete `3x(4x1’)`. */
  const conDescanso = (cell: MatrixCell, fila: RasgosDeFila): MatrixCell | null => {
    // SU REPERTORIO, o la identidad donde no hay corpus con que acotar. Ver
    // `BuildMatrixParams.acotarDescanso`: se aplica DESPUÉS de que la fila haya
    // decidido la magnitud. La `R=` entre bloques lleva la SUYA aparte, porque
    // es otra marca con otra población y mezclarlas borraría números suyos.
    const acotar = params.acotarDescanso;
    // EL TAMAÑO DE LA PIEZA va al acotado porque hay coordenadas suyas en las
    // que la horquilla no es una sino DOS, y la elige la pieza (el corte de
    // `CORTE_DE_PIEZA_S`). Este módulo no sabe de disciplinas ni de zonas —lo
    // dice `salidasDeCasilla` en voz alta— así que sólo entrega el dato: quién
    // tiene corte y a partir de qué segundo lo decide `repertorio-de-descanso`.
    // En una celda escrita en metros esta pieza no está en segundos, y allí el
    // acotado la ignora por construcción.
    const piezaDeLaCasilla = piezaEfectiva(cell);
    const acotarEnSegundos = acotar?.enSegundos ?? ((s: number) => s);
    const bloques = fila.bloques > 0 ? Math.round(fila.bloques) : 1;
    if (bloques > 1 && !divideEnBloques(cell, bloques)) return null;
    const extra: Partial<MatrixCell> = {};
    if (bloques > 1) {
      extra.bloques = bloques;
      // La recuperación entre bloques, devuelta a la unidad de la celda con la
      // MISMA regla que el descanso de la serie: relativa × pieza efectiva.
      const entre = Math.round((fila.entreBloquesRelativo ?? 0) * piezaEfectiva(cell));
      if (entre > 0) extra.entreBloques = acotar ? acotar.entreBloques(entre) : entre;
    }
    // ── LA RECUPERACIÓN QUE ÉL ESCRIBIÓ EN LA OTRA UNIDAD ────────────────────
    // Va ANTES del corte de `descansoRelativo` a propósito: cuando el descanso
    // cruza la unidad, ese número vale 0 —`measureHardness` no lo puede sumar—
    // y la casilla se iba muda con el dato delante. Ver
    // `RasgosDeFila.descansoOtraUnidad`. Se devuelve a SU unidad con la misma
    // regla que el descanso de la fila (`relativo × pieza`), sin convertir nada.
    const otra = fila.descansoOtraUnidad;
    if (otra && otra.valor > 0) {
      const valor = otra.valor * piezaEfectiva(cell);
      if (otra.unidad === "s") {
        // En TIEMPO pasa por su rejilla de valores, igual que cualquier otra
        // recuperación en segundos. Ver `GRANO_DE_DESCANSO_S`.
        const segundos = acotarEnSegundos(descansoEnSuRejilla(valor), piezaDeLaCasilla);
        if (segundos > 0) extra.descansoSegundos = segundos;
      } else {
        // En METROS no se redondea, por lo mismo que en `descansoDeLaSerie`:
        // su rejilla de metros existe pero aplicarla movería la MAGNITUD, y eso
        // lo dicta el eje de densidad, no la notación. Lo que sí entra es SU
        // LISTA de largos, que no es una rejilla de valores sino un repertorio:
        // en natación la pieza no manda sobre el descanso. Ver `acotarDescanso`.
        const metros = acotar ? acotar.enMetros(Math.round(valor)) : Math.round(valor);
        if (metros > 0) extra.descansoMetros = metros;
      }
    }
    if (!(fila.descansoRelativo > 0)) {
      return Object.keys(extra).length > 0 ? { ...cell, ...extra } : cell;
    }
    const descanso = Math.round(fila.descansoRelativo * piezaEfectiva(cell));
    // La MAGNITUD sale de la fila —proporcional a la pieza, doctrina suya— y
    // aquí sólo se comprueba que el número resultante es uno que él escribe.
    if (descanso > 0)
      extra.descanso = acotar
        ? acotar.enLaUnidadDelTrabajo(descanso, piezaDeLaCasilla)
        : descanso;
    const salidas = salidasDeCasilla(cell, fila, params.ritmoSegundosPor100, {
      salidasSuyas: params.salidasSuyas,
    });
    if (salidas) {
      extra.salidas = salidas.map((s) => s.segundos);
      // Solo se declara cuando hay alguna suya: un array de `false` a secas
      // sería ruido en todas las casillas que ya se deducían.
      if (salidas.some((s) => s.suya)) extra.salidasSuyas = salidas.map((s) => s.suya);
    }
    // Y el otro caso: la recuperación que él escribió en tiempo dentro de un
    // entreno en metros. Se devuelve a segundos con el MISMO ritmo con el que
    // se contó — es deshacer la conversión, no una segunda medida.
    const ritmo = params.ritmoSegundosPor100;
    if (
      !salidas &&
      fila.descansoComo === "tiempo" &&
      fila.descansoCompleto &&
      typeof ritmo === "number" &&
      ritmo > 0 &&
      descanso > 0
    ) {
      // Se deshace la conversión sobre el descanso SIN acotar: lo que se acota
      // en natación son los metros, y este número vuelve en segundos, que ahí
      // es otra notación suya y otra población. Fuera del agua no hay ritmo y
      // esta rama no se pisa nunca.
      const segundos = Math.round((fila.descansoRelativo * piezaEfectiva(cell) * ritmo) / 100);
      if (segundos > 0) extra.descansoSegundos = acotarEnSegundos(segundos, piezaDeLaCasilla);
    }
    return Object.keys(extra).length > 0 ? { ...cell, ...extra } : cell;
  };

  // La rejilla ENTERA, fila × columna, antes de decidir qué filas sobreviven:
  // el relleno compuesto puede dar casillas a una fila que las uniformes dejaban
  // vacía, y descartarla antes de mirarlo la borraría sin haberlo intentado.
  const celdas: Array<Array<MatrixCell | null>> = filas.map(() => params.volumes.map(() => null));
  gruposUniformes.forEach((g, gi) => {
    params.volumes.forEach((_, col) => {
      const forma = formaDeGrupo(gi, col);
      if (!forma) return;
      for (const i of g.filas) celdas[i]![col] = conDescanso(forma, filas[i]!);
    });
  });

  // ── LAS SERIES DE DOS TAMAÑOS ─────────────────────────────────────────────
  // DOS TRABAJOS DISTINTOS, y confundirlos costaría una de las dos cosas:
  //
  //   1. **Las filas COMPUESTAS son suyas y se llenan primero.** Una fila
  //      compuesta existe porque un peldaño suyo mezcla dos tamaños, y ahí una
  //      serie uniforme no vale: es el defecto B del 2026-08-19 («una forma
  //      compuesta no es un tamaño de trozo: es otra forma»), que afectaba a
  //      639 de sus 3.230 peldaños con casilla.
  //   2. **En las filas uniformes sigue siendo RELLENO**, como desde el
  //      2026-08-18: donde ninguna serie de repeticiones iguales cuadra ese
  //      volumen, entra una de dos tamaños. Prohibirlo aquí «por coherencia»
  //      dejaba 16 huecos donde había 7 en su celda de Z7·N2 y no arreglaba
  //      nada: quien impide que una casilla compuesta represente un entreno
  //      uniforme es `ubicarUnPeldano`, que compara los rasgos CASILLA a
  //      CASILLA. La fila dice qué se busca primero; la casilla dice lo que es.
  //
  // ── Y UN TERCER TRABAJO, DESDE EL 2026-08-24: ¿ES ESA FORMA DE ESTA CELDA? ─
  // *«Para mí no tiene sentido lo de una serie de una cosa y el resto de otras
  // para que cuadren los metros»*, mirando `carrera·Z7·desarrollo_progresion·
  // N10`, donde sus diez peldaños son `5x300 … 6x700` y la rejilla le ponía
  // diez casillas de dos tamaños. El relleno de arriba no mira si él escribe
  // compuestas AHÍ: mira si la aritmética se lo permite. Medido sobre sus 3.416
  // peldaños, escribe compuestas el 33,7% de las veces — pero en 22 de las 52
  // coordenadas no escribe NI UNA. Quien lo cuenta es `repartoDeFormas`; aquí
  // solo se obedece el interruptor (`rellenoCompuesto`).
  let compuestas = 0;
  let descartadas = 0;
  const rellenoCompuesto = params.rellenoCompuesto ?? true;
  const descartadasPorFila: Array<Array<MatrixCell | null>> = filas.map(() =>
    params.volumes.map(() => null),
  );
  if (params.compuestas) {
    // `bloques` viaja hasta aquí porque una compuesta también se parte: la fila
    // de tres bloques de su `3x(100Z6 r=100Z1 + 6x25Z6 C/45")R=200Z1` necesita
    // que las DOS partes se repartan en tres, y `mejorCompuesta` es quien
    // elige `a` y `b`. Filtrar después sería quedarse sin candidata teniendo
    // una válida.
    const opciones = (v: number, bloques: number) => ({
      quantum: params.quantum,
      minPiece: params.minPiece,
      maxPiece: params.maxPiece ?? v,
      maxReps,
      tolerance: params.volumeTolerance ?? 0,
      vocabulario: params.vocabulario,
      bloques,
    });
    if (conRasgos) {
      // LAS FILAS SUYAS SE LLENAN SIEMPRE, incluso con el relleno apagado: si
      // hay una fila compuesta es que un peldaño suyo mezcla dos tamaños, y
      // entonces la forma es de la celda por definición.
      gruposCompuestos.forEach((g, gi) => {
        const conts = cohorte(gruposCompuestos, g.bloques).map((x) => x.g.continuidad);
        const pos = posEnCohorte(gruposCompuestos, gi);
        params.volumes.forEach((v, col) => {
          const comp = mejorCompuesta(v, pos, conts, opciones(v, g.bloques));
          if (comp === null) return;
          let puesta = false;
          for (const i of g.filas) {
            const conBloques = conDescanso(comp, filas[i]!);
            if (conBloques === null) continue;
            celdas[i]![col] = conBloques;
            puesta = true;
          }
          if (puesta) compuestas += 1;
        });
      });
    }
    gruposUniformes.forEach((g, gi) => {
      const conts = cohorte(gruposUniformes, g.bloques).map((x) => x.g.continuidad);
      const pos = posEnCohorte(gruposUniformes, gi);
      params.volumes.forEach((v, col) => {
        if (g.filas.every((i) => celdas[i]![col] !== null)) return;
        const comp = mejorCompuesta(v, pos, conts, opciones(v, g.bloques));
        if (comp === null) return;
        if (!rellenoCompuesto) {
          // No se pone, pero TAMPOCO se tira: el hueco tiene que poder decir
          // qué había sobre la mesa. Un blanco sin motivo es lo único que esta
          // rejilla no se permite.
          for (const i of g.filas) {
            if (celdas[i]![col] === null) descartadasPorFila[i]![col] = comp;
          }
          descartadas += 1;
          return;
        }
        let puesta = false;
        for (const i of g.filas) {
          if (celdas[i]![col] !== null) continue;
          const conBloques = conDescanso(comp, filas[i]!);
          if (conBloques === null) continue;
          celdas[i]![col] = conBloques;
          puesta = true;
        }
        if (puesta) compuestas += 1;
      });
    });
  }

  const rows: MatrixRow[] = [];
  let filasPerdidasPorCompuesta = 0;
  filas.forEach((rasgos, i) => {
    const cells = celdas[i]!;
    // Fila vacía: ninguna columna tiene una forma que pertenezca a esta
    // continuidad. Se omite en vez de rellenarla con la de al lado — rellenar
    // es lo que producía `2x775` cuatro veces seguidas.
    if (cells.every((c) => c === null)) {
      // Y si lo único que la habría llenado era una compuesta que él no escribe
      // aquí, se cuenta aparte: la fila desaparece y hay que poder decir por qué.
      if (descartadasPorFila[i]!.some((c) => c !== null)) filasPerdidasPorCompuesta += 1;
      return;
    }
    const descartada = descartadasPorFila[i]!;
    rows.push({
      targetContinuity: rasgos.continuidad,
      cells,
      rasgos,
      ...(descartada.some((c) => c !== null) ? { compuestaDescartada: descartada } : {}),
    });
  });

  if (descartadas > 0) {
    avisos.push(
      `${AVISO_COMPUESTA_NO_TUYA} ${descartadas} ${descartadas === 1 ? "casilla se queda" : "casillas se quedan"} en blanco donde la rejilla habría puesto ` +
        `una serie de DOS tamaños (${EJEMPLO_COMPUESTA}): en esta celda tú no mezclas tamaños de trozo, y una ` +
        `serie de una cosa y el resto de otra para que cuadren los metros no es un entreno tuyo. Cada hueco dice ` +
        `cuál era la forma descartada` +
        (filasPerdidasPorCompuesta > 0
          ? `. ${filasPerdidasPorCompuesta} ${filasPerdidasPorCompuesta === 1 ? "fila se queda" : "filas se quedan"} sin ninguna casilla por este motivo y ${filasPerdidasPorCompuesta === 1 ? "desaparece" : "desaparecen"} ` +
            `de la rejilla`
          : ``) +
        `.`,
    );
  }

  if (compuestas > 0) {
    avisos.push(
      `${compuestas} ${compuestas === 1 ? "casilla se rellena" : "casillas se rellenan"} con una serie de DOS tamaños de repetición (${EJEMPLO_COMPUESTA}): ` +
        `a esa dosis y en esa fila no cabe ninguna serie de repeticiones iguales, y ` +
        voz(`así es como lo escribes tú`, `así es como está escrito en esta celda`) +
        `. ` +
        `La uniforme siempre gana: esto solo entra donde la rejilla se quedaba en blanco.`,
    );
  }

  // ── LOS HUECOS QUE QUEDAN, en UNA línea y no en una por casilla ───────────
  // Eran un aviso por hueco y en su celda de Z7·N2 eso son dieciséis párrafos
  // para decir dieciséis veces lo mismo — «muchos avisos y no sé por qué no
  // caben», literal. Se dicen todos, juntos, con su coordenada.
  //
  // ── Y LAS RETIRADAS NO SON DE ESTOS ──────────────────────────────────────
  // La frase de abajo dice «ni una serie de repeticiones iguales ni una de dos
  // tamaños reparte ese volumen», y en las casillas que ha retirado
  // `rellenoCompuesto` eso es FALSO: en dos tamaños sí cuadraba, y por eso se
  // pudo escribir la forma descartada. Meterlas aquí sería servir el motivo
  // equivocado — el defecto que el resto de este bloque existe para evitar.
  // Tienen su propio aviso (`AVISO_COMPUESTA_NO_TUYA`) y su propia clase de
  // hueco (`compuesta-no-tuya`).
  const huecos: string[] = [];
  for (const row of rows) {
    row.cells.forEach((c, i) => {
      if (c !== null) return;
      if (row.compuestaDescartada?.[i]) return;
      huecos.push(`≈${formatNumber(row.targetContinuity, 2)} a ${params.volumes[i]}`);
    });
  }
  if (huecos.length > 0) {
    avisos.push(
      `hueco: ${huecos.length} ${huecos.length === 1 ? "casilla sigue" : "casillas siguen"} sin forma (fila · volumen: ${huecos.join(" · ")}). ` +
        `Ni una serie de repeticiones iguales ni una de dos tamaños reparte ese volumen con esa continuidad con ` +
        `repeticiones de ${params.minPiece} a ${params.maxPiece ?? "el volumen"} en múltiplos de ${params.quantum}. ` +
        `Se declara en blanco: rellenar con la casilla de al lado sería inventarse un entreno.`,
    );
  }

  if (rows.length < filas.length) {
    avisos.push(
      `${rows.length} ${rows.length === 1 ? "fila" : "filas"} de ${filas.length} pedidas: el resto no llega a tener ni una casilla. ` +
        `Cuántas SOBREVIVEN lo dicta la geometría; cuántas se PIDEN sale de ` +
        voz(`tus peldaños`, `los peldaños de esta celda`) +
        `.`,
    );
  }
  // ── EL SUELO DE 10, Y CUÁNTAS FALTAN (2026-08-19) ─────────────────────────
  // Antes las 10 eran un techo del que se bajaba sin más («habitualmente serán
  // menos»). Ahora son el mínimo que él pide, así que quedarse corto deja de
  // ser normal y pasa a ser algo que hay que declarar CON el motivo. Lo que no
  // se hace es rellenar hasta diez: siete filas honestas antes que diez con
  // tres inventadas.
  if (rows.length < FILAS_MINIMAS) {
    const faltan = FILAS_MINIMAS - rows.length;
    const vacias = filas.length - rows.length;
    avisos.push(
      `${AVISO_SUELO_FILAS} esta celda da ${rows.length} ${rows.length === 1 ? "fila" : "filas"} y tu mínimo son ${FILAS_MINIMAS}: ${faltan === 1 ? "falta" : "faltan"} ` +
        `${faltan}. El eje pidió ${filas.length}` +
        (vacias > 0
          ? ` y ${vacias} se quedaron sin ninguna casilla (con repeticiones de ${params.minPiece} a ` +
            `${params.maxPiece ?? "el volumen"} en múltiplos de ${params.quantum} no hay forma que dé ese reparto)`
          : ``) +
        `. No se rellenan: una fila que no se puede nadar no es una fila. Para tener más, esta celda necesita ` +
        voz(`más formas TUYAS`, `más formas escritas`) +
        ` — otro tamaño de repetición, otra escalera de descanso o una serie de dos tamaños.`,
    );
  }
  if (rows.length > NIVELES) {
    // Su convención son 10 («pueden ser menos, habitualmente lo serán»). Anclar
    // el eje en sus peldaños puede pasarse por arriba cuando su escalera trae
    // muchas formas distintas: no se recorta —recortar significaría borrar una
    // fila suya— pero se dice.
    avisos.push(
      `${rows.length} filas, más que las ${NIVELES} de tu convención: el eje va anclado en las continuidades de ` +
        `tus propios peldaños y esta celda trae muchas formas distintas. No se recorta (recortar sería borrar una ` +
        `fila tuya), se declara.`,
    );
  }

  return { volumes: params.volumes, rows, avisos };
}

/* ========================================================================== */
/* POR QUÉ UNA CASILLA SE QUEDÓ EN BLANCO — en términos de entreno            */
/* ========================================================================== */

/**
 * Un hueco NO es un error, y la pantalla tenía que dejar de decir que lo era.
 *
 * Hasta hoy una casilla vacía se pintaba con las palabras «no cabe», que suenan
 * a avería del sistema. Para él son otra cosa —«son huecos que le faltan al
 * entrenador por rellenar»—, así que la rejilla invita a escribirlos. Pero
 * cuando de verdad hay un motivo, ese motivo hay que saber decirlo, y decirlo en
 * su idioma y no en el del motor: «pediría trozos de 112 m y el largo máximo de
 * esta zona son 100», no «shape assignment failed».
 *
 * Las tres primeras clases son TOPES: chocan con un número que él mismo puso
 * (su repetición más corta, el tope de tramo continuo, «<30 repeticiones»). La
 * cuarta no es un tope de nada — es aritmética, y ahí lo honesto es no dar
 * explicaciones que suenen a norma.
 *
 * La quinta —`repetida`— no habla de la forma sino de la COLUMNA: la casilla
 * existía y se ha retirado porque ya está en otra fila, pintada igual. Ver
 * `firmaVisibleDeCasilla`.
 *
 * Y la sexta —`compuesta-no-tuya`, 2026-08-24— tampoco es un tope ni es
 * aritmética: **la forma cabía y se ha retirado porque no es de esta celda.**
 * Aquí sí había algo que poner (`1x500 + 5x400`), y no se pone porque en esta
 * celda él no mezcla dos tamaños de trozo. Es el único hueco que no habla de la
 * geometría sino de su gramática, y por eso enseña la forma descartada: para
 * que él pueda mirarla y decir «ponla» si me he pasado de estricto.
 */
export type ClaseDeHueco =
  | "pieza-larga"
  | "pieza-corta"
  | "muchas-repes"
  | "sin-reparto"
  | "repetida"
  | "compuesta-no-tuya";

export interface MotivoDeHueco {
  clase: ClaseDeHueco;
  /** El trozo que esa fila pediría a esa dosis, redondeado a la unidad. */
  pedida: number;
  /** Cuántas repeticiones saldrían de ese reparto, redondeadas. */
  repes: number;
  /**
   * El número con el que choca (`maxPiece`, `minPiece` o `maxReps`), o `null`
   * en `sin-reparto`, donde no choca con ninguno. Nunca se rellena con un valor
   * plausible: un `null` aquí significa que no hay tope que citar.
   */
  limite: number | null;
  /**
   * SOLO en `repetida`: la fila (1-indexada) que se queda con esa casilla, y lo
   * que la casilla escribe allí. Se dice cuál y qué, porque «aquí no hay nada»
   * sin decir dónde SÍ lo hay obliga a buscarlo a ojo por la columna.
   */
  mismaQue?: { fila: number; notacion: string };
  /**
   * SOLO en `compuesta-no-tuya`: la forma que se ha dejado de proponer, en su
   * notación (`1x500Z7 + 5x400Z7`). Se enseña a propósito — un hueco que dice
   * «esto no es tuyo» sin enseñar el qué no se puede contradecir.
   */
  descartada?: string;
}

/** ¿El hueco choca con un tope suyo? `false` = es aritmética, no una norma. */
export function esTopeDeHueco(motivo: MotivoDeHueco): boolean {
  return (
    motivo.clase !== "sin-reparto" &&
    motivo.clase !== "repetida" &&
    // `compuesta-no-tuya` NO es un tope: no choca con ningún número suyo, choca
    // con su gramática. Marcarlo como tope lo pintaría con el tono que él
    // reservó «para lo que de verdad no se puede hacer», y aquí sí se puede —
    // simplemente no se propone.
    motivo.clase !== "compuesta-no-tuya"
  );
}

/**
 * Por qué esta fila, a esta dosis, se quedó sin forma.
 *
 * La pieza que una fila pide a un volumen dado es `volumen × continuidad` —la
 * misma cuenta que `piezaEfectiva`, y por eso no se reimplementa el criterio: se
 * comprueban los topes EN EL MISMO ORDEN en que `validShapes` los aplica
 * (primero el rango de la pieza, luego el número de repeticiones), de modo que
 * el motivo que se enseña es el que de verdad cerró la puerta.
 *
 * Cuando no choca con ninguno, la respuesta honesta es `sin-reparto`: el volumen
 * sencillamente no se deja partir en trozos de ese tamaño que caigan en la
 * cuadrícula (ni con repeticiones iguales ni en dos tamaños, porque para cuando
 * se llama a esto las compuestas ya se han intentado). No se inventa una norma
 * que no existe para tener algo que decir.
 */
export function motivoDeHueco(params: {
  /** Volumen de la columna. */
  volumen: number;
  /** Continuidad objetivo de la fila. */
  continuidadFila: number;
  minPiece: number;
  maxPiece: number;
  maxReps: number;
}): MotivoDeHueco {
  const { volumen, continuidadFila, minPiece, maxPiece, maxReps } = params;
  const pedidaCruda = volumen * continuidadFila;
  const pedida = Math.round(pedidaCruda);
  // Las repeticiones salen de la CONTINUIDAD (1/reps), no de dividir por la
  // pieza ya redondeada: redondear dos veces separa el número que se enseña del
  // que decidió el hueco.
  const repes = continuidadFila > 0 ? Math.round(1 / continuidadFila) : 0;

  if (pedidaCruda > maxPiece + 1e-9) {
    return { clase: "pieza-larga", pedida, repes, limite: maxPiece };
  }
  if (pedidaCruda < minPiece - 1e-9) {
    return { clase: "pieza-corta", pedida, repes, limite: minPiece };
  }
  if (repes > maxReps) {
    return { clase: "muchas-repes", pedida, repes, limite: maxReps };
  }
  return { clase: "sin-reparto", pedida, repes, limite: null };
}

/**
 * El motivo, escrito como lo leería él. Vive aquí y no en el componente por lo
 * mismo que `notacionDeCasilla`: la frase la citan la pantalla Y los avisos de
 * `matriz-celda.ts`, que no puede importar un componente cliente. Dos redacciones
 * para el mismo hecho es la divergencia silenciosa que este fichero ya pagó.
 *
 * Sin punto final: son coletillas de una casilla, no párrafos.
 */
export function textoDeHueco(
  motivo: MotivoDeHueco,
  unidad: "m" | "s",
  /** Ver `VozDeMaterial`. Por defecto, la voz de siempre. */
  voz: VozDeMaterial = (suya) => suya,
): string {
  const trozo = notacionDeVolumen(motivo.pedida, unidad);
  switch (motivo.clase) {
    case "pieza-larga":
      return `pediría trozos de ${trozo} y el más largo de esta celda son ${notacionDeVolumen(motivo.limite!, unidad)}`;
    case "pieza-corta":
      return `pediría trozos de ${trozo} y el más corto de esta celda son ${notacionDeVolumen(motivo.limite!, unidad)}`;
    case "muchas-repes":
      return `saldrían ${motivo.repes} repeticiones y el tope son ${motivo.limite}`;
    case "sin-reparto":
      return `en trozos de ≈${trozo} no cuadra con repeticiones iguales ni en dos tamaños`;
    case "repetida":
      return motivo.mismaQue
        ? `esta fila daba «${motivo.mismaQue.notacion}», que ya está en la fila ${motivo.mismaQue.fila}`
        : `esta fila daba una serie que ya está en otra fila de esta columna`;
    case "compuesta-no-tuya":
      return motivo.descartada
        ? `aquí solo cuadraba «${motivo.descartada}», y en esta celda ` +
            voz(`tú no mezclas`, `no se mezclan`) +
            ` dos tamaños de trozo`
        : `aquí solo cuadraba una serie de dos tamaños, y en esta celda ` +
            voz(`tú no las escribes`, `no las hay escritas`);
  }
}

/* ========================================================================== */
/* EL ESCALÓN DEL EJE DE VOLUMEN — UN PARÁMETRO, POR NIVEL, EN ESTE SITIO     */
/* ========================================================================== */

/**
 * Cuánto sube el volumen de una columna a la siguiente, **por nivel**: diez
 * valores en tanto por uno, índice 0 = N1 … índice 9 = N10.
 *
 * Son exactamente diez porque en la base hay exactamente diez: `athlete_levels`
 * tiene 10 filas (n = 1..10) y los 502 `workout_blocks` del catálogo usan los
 * diez, ninguno fuera de rango (medido 2026-08-15). La tupla de 10 no es
 * cosmética: hace que una tabla incompleta no compile.
 */
export type StepRatioByLevel = readonly [
  number, number, number, number, number, number, number, number, number, number,
];

/** Niveles de la escalera. Convención suya, y lo que hay en la base. */
export const NIVELES = 10;

/**
 * EL SUELO DE FILAS. Su instrucción del 2026-08-19: «esto tendría que tener 10
 * filas para todos los volúmenes, MÍNIMO».
 *
 * Son las mismas 10 de su convención de niveles (`NIVELES`) y por eso no hay
 * dos constantes: lo que cambió ese día no es el número, es de qué lado está —
 * era un techo del que se bajaba «habitualmente» y ahora es un suelo.
 *
 * **No se rellena hasta él.** Si la celda no da para diez filas honestas, salen
 * las que salgan y se dice cuántas faltan y por qué (`AVISO_SUELO_FILAS`).
 */
export const FILAS_MINIMAS = NIVELES;

/**
 * Prefijo del aviso de que la celda no llega al suelo. Tiene código propio, como
 * `AVISO_TECHO_NIVEL`, para que una pantalla o un test puedan encontrarlo sin
 * buscar una subcadena en castellano.
 */
export const AVISO_SUELO_FILAS = "suelo de filas:";

/** Una misma tasa para los diez niveles. */
export function uniformStepRatios(ratio: number): StepRatioByLevel {
  return [ratio, ratio, ratio, ratio, ratio, ratio, ratio, ratio, ratio, ratio];
}

/**
 * Incremento por defecto del eje de volumen. **+10% sobre el escalón anterior.**
 *
 * No es la "regla del 10%" de la cultura del running, que está REFUTADA: el
 * único ECA que la puso a prueba (Buist et al. 2008, Am J Sports Med 36(1):33-39,
 * n=532 corredores noveles) dio 20,8% de lesionados con el programa graduado al
 * 10%/semana frente a 20,3% con el estándar al doble de ritmo — p=0,90.
 *
 * El respaldo es OTRO y la unidad es otra: **por sesión, no por semana.**
 * Frandsen et al. 2025 (Br J Sports Med 59(17):1203-1210), 5.205 corredores y
 * 588.071 sesiones con GPS, comparó las tres definiciones en la MISMA cohorte:
 * el pico de UNA sesión frente a la más larga de los 30 días previos sí separa
 * riesgo (>10-30%: HRR 1,64 [1,31-2,05]; >30-100%: 1,52; >100%: 2,28), mientras
 * que el ACWR semanal salió PROTECTOR y el ratio semana-a-semana, nulo. La
 * categoría de referencia —la de menor tasa— es «regresión o hasta +10%», y los
 * autores recomiendan explícitamente un corte por sesión por debajo del 10%.
 *
 * El eje de volumen de una celda ES un escalón por sesión, que resulta ser la
 * única unidad donde hay señal.
 */
export const DEFAULT_STEP_RATIO = 0.1;

/**
 * Horquilla que la literatura sostiene: **5-15%**. Por debajo del 5% el escalón
 * se hunde en el ruido de medida; por encima del 15% se entra en las bandas de
 * riesgo elevado de Frandsen. Fuera de aquí el escalón no se rechaza —lo calibra
 * él— pero `volumeSteps` lo DICE en cada columna (`StepVolume.aviso`).
 */
export const STEP_RATIO_EVIDENCE_RANGE: readonly [number, number] = [0.05, 0.15];

/**
 * LA TABLA EN USO. Diez niveles, todos al escalón de la literatura.
 *
 * ── Está uniforme A PROPÓSITO, y esto es lo que hay que decidir ─────────────
 * Que el parámetro sea por nivel no significa que deba VARIAR por nivel: son
 * dos cosas distintas y solo la primera es de ingeniería. Hoy no hay ni un
 * estudio que compare tasas de progresión entre niveles, y el único ensayo que
 * frenó a propósito a los novatos no redujo sus lesiones. Y su propio catálogo,
 * medido abajo, tampoco separa a los niveles gran cosa (de +12,3% a +16,7%, sin
 * tendencia monótona). Así que el default no inventa una curva: repite el mismo
 * número diez veces, y deja el hueco para que él escriba la suya si la tiene.
 *
 * ── LAS TRES FUENTES, QUE NO DICEN LO MISMO ────────────────────────────────
 * Ninguna se elige aquí. Las tres están medidas, las tres son citables, y la
 * decisión de cuál manda es del entrenador:
 *
 *   1. **Literatura, por sesión** → +10%  (`DEFAULT_STEP_RATIO`, arriba).
 *      Frandsen 2025. Es lo que hay en uso hoy.
 *
 *   2. **Su práctica de CALENDARIO** → +20%
 *      (`STEP_RATIO_BY_LEVEL_CALENDARIO_COACH`). Mediana ×1,20 de 230 escalones
 *      reales suyos. **Casi el doble de lo que le impone el código.** OJO A LA
 *      UNIDAD: eso es semana a semana en su histórico de planificación, no
 *      columna a columna dentro de una celda. Comparar los dos números
 *      directamente supone que los dos ejes son el mismo eje, y eso está sin
 *      demostrar (ver `docs/specs/autoria-directa-entrenador/doctrina-escalera.md`
 *      §1, que avisa justo de esto).
 *
 *   3. **Su catálogo, en ESTE eje exacto** → +14,3% de mediana
 *      (`STEP_RATIO_BY_LEVEL_CATALOGO_COACH`). Es la única de las tres medida
 *      sobre lo que aquí se calcula: peldaño → peldaño DENTRO del mismo bloque,
 *      que es la misma celda al mismo nivel con más dosis.
 *
 * Si la 2 y la 3 fueran el mismo eje darían el mismo número, y dan ×1,20 frente
 * a ×1,14. Esa distancia es la que hay que resolver antes de mover el default.
 *
 * ── CUÁNTO CAMBIA DE VERDAD MOVER ESTE NÚMERO (medido, 2026-08-15) ─────────
 * Conviene saberlo antes de calibrar: el eje NO tiene resolución continua. El
 * volumen de cada columna no es «el pedido redondeado», es el que **más filas
 * conserva** de la columna anterior (ver `volumeSteps`), y eso agrupa ratios
 * distintos en la misma respuesta. Barriendo 51 ratios entre +5% y +30% sobre
 * siete bases reales (1000-2400 m, piscina de 25, piezas de 50-800):
 *
 *   base    resultados distintos     +12,3% / +14,3% / +16,7% dan…
 *   1400    6 de 51                  [1600, 1800] las tres
 *   1800    5 de 51                  [2100, 2400] las tres
 *   2000    8 de 51                  [2250, 2400] / [2250, 2625] / igual
 *
 * Es decir: **toda su curva medida por nivel (de +12,3% a +16,7%) cae dentro de
 * un mismo escalón en 5 de las 7 bases.** Poner un valor distinto por nivel
 * dentro de esa horquilla no cambiaría ni una columna. Lo que sí separa es la
 * distancia entre +10% y +20% (a 1400 m: [1600, 1800] frente a [1600, 2000]).
 *
 * La consecuencia para la decisión es concreta: **la pregunta útil no es qué
 * decimal poner en cada nivel, sino si el escalón es el de la literatura (+10%)
 * o el suyo (+14% / +20%)** — y si el nivel debe cambiarlo, con qué salto.
 * La maquinaria por nivel está y funciona; lo que hace falta es que los valores
 * se separen lo bastante como para que se note.
 */
export const STEP_RATIO_BY_LEVEL: StepRatioByLevel = uniformStepRatios(DEFAULT_STEP_RATIO);

/**
 * SU PRÁCTICA, eje de CALENDARIO: +20% por escalón.
 *
 * No se re-teclea el 1,20: se deriva de `LADDER_DOCTRINE.volumeStepRatio`, que
 * es donde vive. Este repositorio ya tiene el tope de repeticiones en cinco
 * sitios que hoy coinciden y mañana no; una copia más del ×1,20 sería la sexta.
 * Si él recalibra la doctrina de escaleras, esta tabla se mueve sola.
 */
export const COACH_CALENDAR_STEP_RATIO = LADDER_DOCTRINE.volumeStepRatio - 1;

export const STEP_RATIO_BY_LEVEL_CALENDARIO_COACH: StepRatioByLevel =
  uniformStepRatios(COACH_CALENDAR_STEP_RATIO);

/**
 * SU CATÁLOGO, medido en ESTE eje y POR NIVEL — la única tabla de las tres que
 * de verdad tiene un valor distinto por nivel.
 *
 * Medición del 2026-08-15, reejecutable con
 * `scripts/tmp-medir-escalon-volumen-por-nivel.ts`: dentro de cada
 * `workout_blocks` (= una celda a UN nivel) se ordenan sus peldaños por
 * `variation_index` y se compara el volumen en zona de cada uno con el
 * siguiente. Se excluyen los peldaños `source='llm_variation'` (315 de 3.419:
 * son del generador, no suyos) y las transiciones que cambian de unidad.
 *
 *   nivel  transiciones  suben  mediana ↑   planas
 *   N1        240          97    ×1,143      39,2%
 *   N2        240         101    ×1,143      35,8%
 *   N3        249          94    ×1,125      42,2%
 *   N4        249          84    ×1,143      46,6%
 *   N5        260          97    ×1,167      41,5%
 *   N6        260          97    ×1,143      43,5%
 *   N7        267          98    ×1,140      41,6%
 *   N8        278         108    ×1,125      41,4%
 *   N9        278         104    ×1,123      43,5%
 *   N10       314         107    ×1,125      52,2%
 *   TOTAL   2.635         987    ×1,143      43,0%
 *
 * Tres lecturas que conviene no perder:
 *   · **El nivel casi no mueve la tasa.** De N9 (+12,3%) a N5 (+16,7%), sin
 *     tendencia. Si él quiere que el nivel importe, la variación tendrá que
 *     venir de su criterio: sus datos no la contienen.
 *   · **Nueve de sus diez niveles caben en la horquilla de la literatura; N5 no.**
 *     Su +16,7% pasa del techo del 15% y dispara `avisoDeEscalon`. Es el único.
 *     Está fijado en el test para que una medición futura tenga que declararlo
 *     si cambia.
 *   · **El 43% de las transiciones NO mueve el volumen.** Su escalera avanza
 *     casi la mitad de las veces por otra palanca (es la meseta que
 *     `LADDER_DOCTRINE.plateauProbability` ya mide). Una columna de volumen que
 *     sube SIEMPRE no reproduce su escalera aunque acierte la tasa — eso es una
 *     decisión aparte de este parámetro, y sigue abierta.
 */
export const STEP_RATIO_BY_LEVEL_CATALOGO_COACH: StepRatioByLevel = [
  0.143, 0.143, 0.125, 0.143, 0.167, 0.143, 0.14, 0.125, 0.123, 0.125,
];

/**
 * El escalón de un nivel. **Único camino** para llegar al número: no hay
 * ninguna otra forma de construir el eje de volumen (`volumeSteps` lo llama y
 * no acepta una lista de pasos suelta), así que la tabla no puede quedarse
 * calculada y sin aplicar.
 *
 * Lanza fuera de N1..N10 en vez de recortar: un nivel 0 u 11 no existe en la
 * base, y devolver calladamente el escalón de N10 para un nivel que nadie tiene
 * es cómo se fabrica un parámetro que parece configurado y no lo está.
 */
export function stepRatioForLevel(
  levelN: number,
  table: StepRatioByLevel = STEP_RATIO_BY_LEVEL,
): number {
  if (!Number.isInteger(levelN) || levelN < 1 || levelN > NIVELES) {
    throw new RangeError(
      `nivel ${levelN} fuera de N1..N${NIVELES}: el escalón del eje de volumen se fija por nivel y no hay fila para ése.`,
    );
  }
  return table[levelN - 1]!;
}

/**
 * ¿El escalón configurado para este nivel sale de lo que la evidencia sostiene?
 *
 * Devuelve el aviso o `null`. Se EJECUTA en `volumeSteps` y viaja en cada
 * columna; con la tabla por defecto (+10%) no salta nunca, y con la suya de
 * calendario (+20%) salta siempre. Las dos ramas están en el test: una
 * condición que no puede ser falsa no es un guardarraíl.
 *
 * No rechaza nada. El parámetro es suyo; lo que no puede pasar es que se salga
 * de la horquilla en silencio.
 */
export function avisoDeEscalon(
  levelN: number,
  table: StepRatioByLevel = STEP_RATIO_BY_LEVEL,
): string | null {
  const ratio = stepRatioForLevel(levelN, table);
  const [lo, hi] = STEP_RATIO_EVIDENCE_RANGE;
  if (ratio >= lo - 1e-9 && ratio <= hi + 1e-9) return null;
  // SEGUNDA PERSONA: este texto se pinta en la rejilla y quien la mira es el
  // entrenador. Los comentarios siguen en tercera («su catálogo») porque los lee
  // quien programa; lo que sale por pantalla le habla a él.
  return (
    `escalón de N${levelN} = +${formatNumber(ratio * 100, 1)}%, fuera de la horquilla con evidencia ` +
    `(+${lo * 100}% a +${hi * 100}%, Frandsen 2025 por SESIÓN). Tu catálogo da +14,3% de mediana en este eje ` +
    `y tu calendario +20% en otro. Es tu decisión: aquí solo se dice.`
  );
}

/**
 * Margen de redondeo tolerable, en puntos porcentuales sobre el incremento
 * pedido. No hay literatura sobre esto; el anclaje es que la mejor evidencia
 * disponible NO distingue una progresión del 1-10% de una del ≤1% (HRR 1,19;
 * IC 0,90-1,57; p=0,22), así que un desvío de unos pocos puntos está por debajo
 * de lo que la ciencia resuelve.
 *
 * ── Ahora se APLICA, que hasta hoy no ─────────────────────────────────────
 * Era una constante exportada, con su cita, su test de valor… y cero llamantes:
 * el docblock de `volumeSteps` llegaba a decir que la banda de búsqueda iba «a
 * lo pedido más `STEP_TOLERANCE`» y el código usa `STEP_BAND[1]` (×1,5), que es
 * otra cosa. Otro parámetro documentado que no ejecutaba nadie.
 *
 * Su trabajo, desde ahora: cuando el volumen que MEJOR alinea las filas deja el
 * incremento real a más de esto de lo pedido, la columna lo dice
 * (`StepVolume.avisos`). No se rechaza —el criterio de alineación manda a
 * propósito, ver `volumeSteps`— pero deja de pasar en silencio. Medido sobre
 * bases reales de 1000 a 2400 m con la tabla por defecto: salta en 2 de 14
 * columnas (a 1400 m se pide +10% y el eje da +14,3%).
 */
export const STEP_TOLERANCE = 0.03;

/**
 * Banda de búsqueda alrededor del incremento pedido, en múltiplos de éste. El
 * suelo (la mitad) es donde el escalón deja de distinguirse del anterior; el
 * techo (×1,5) es el 15% de la horquilla defendible cuando se pide el 10%.
 * Fuera de esta banda no se elige un volumen: se avisa.
 *
 * OJO AL ACOPLAR ESTO CON EL ESCALÓN POR NIVEL: la banda es RELATIVA al ratio
 * pedido, así que se estira con él. Con +10% busca entre +5% y +15% —que es
 * exactamente la horquilla con evidencia— pero con su +20% de calendario
 * buscaría entre +10% y +30%, y ese techo es la banda de riesgo elevado de
 * Frandsen (>10-30%: HRR 1,64). La coincidencia «banda de búsqueda = horquilla
 * defendible» solo se da al 10%; a cualquier otro ratio hay que decidir si el
 * techo sigue siendo ×1,5 o pasa a ser el 15% absoluto. Sin decidir.
 */
export const STEP_BAND: readonly [number, number] = [0.5, 1.5];

/**
 * Cuándo dos continuidades cuentan como "la misma fila". Es RELATIVA a propósito.
 *
 * Con una tolerancia ABSOLUTA de 0,02 el algoritmo daba por alineados un
 * `20x75` (continuidad 0,050) y un `28x50` (0,036): difieren en 0,014, pero eso
 * es un 28% del valor — no son la misma fila ni de lejos. En el otro extremo,
 * 0,02 sobre una continuidad de 0,5 es un 4%: demasiado estricto. La escala de
 * este eje es multiplicativa (1/n), así que la tolerancia también.
 *
 * Efecto medido: con la absoluta se elegía 1500 m como escalón desde 1400
 * (3 filas rotas); con la relativa gana 1600, donde caben 16x100, 8x200, 4x400
 * y 2x800 — la matriz sale entera y `7x200 → 8x200` es su mecánica literal.
 */
export const CONTINUITY_MATCH_RATIO = 0.15;

/** ¿Son la misma fila? Comparación relativa (ver CONTINUITY_MATCH_RATIO). */
export function sameContinuity(a: number, b: number, ratio = CONTINUITY_MATCH_RATIO): boolean {
  const escala = Math.max(Math.abs(a), Math.abs(b));
  if (escala === 0) return true;
  return Math.abs(a - b) / escala <= ratio;
}

export interface StepVolume {
  volume: number;
  /** Incremento pedido (0 en la base). */
  nominal: number;
  /** Incremento REALMENTE conseguido tras elegir un volumen que se deje trocear. */
  real: number;
  /** Cuántas formas admite este volumen. Menos de 3 y la columna sale coja. */
  shapes: number;
  /**
   * Cuántas de esas formas COINCIDEN en continuidad con la columna anterior.
   * Es la cifra que de verdad importa: son las filas que se van a poder
   * recorrer de un escalón de volumen al siguiente. 0 en la base.
   */
  aligned?: number;
  /** Nivel cuyo escalón ha construido esta columna. */
  levelN: number;
  /**
   * El escalón que se ha usado, en tanto por uno. Va en CADA columna a
   * propósito: es lo que permite comprobar desde fuera —en el informe, en un
   * test, en la pantalla— que el parámetro por nivel de verdad ha llegado
   * hasta aquí y no se ha quedado en una constante por el camino.
   */
  ratio: number;
  /**
   * `true` si esta columna existe porque él escribe esa dosis, no porque la
   * propusiera el escalón. Distinguirlo importa: una columna anclada en un
   * entreno suyo no se puede mover para cuadrar la aritmética.
   */
  esAncla?: boolean;
  /**
   * `true` en la columna del entreno del que NACE la rejilla — la dosis de
   * partida. Desde que el eje también baja (2026-08-18) puede haber columnas a
   * su izquierda, así que «la base» ya no es «la primera»: sin esta marca la
   * pantalla etiquetaría como base la columna más corta de todas.
   */
  esBase?: boolean;
  /**
   * Lo que hay que decir de esta columna. Tres cosas distintas caben aquí: que
   * el escalón configurado se sale de la horquilla con evidencia
   * (`avisoDeEscalon`), que el volumen elegido no ha podido dar lo que se pedía
   * (`STEP_TOLERANCE`), y que el eje se ha parado en el techo del nivel
   * (`AVISO_TECHO_NIVEL`). Vacío = nada que declarar.
   */
  avisos: string[];
  /**
   * true en la ÚLTIMA columna cuando el eje se ha detenido por el techo del
   * nivel. Es un booleano y no solo un texto a propósito: una pantalla o un
   * test que quiera saber si la columna se paró no debería tener que buscar una
   * subcadena en castellano.
   */
  topeDeNivel?: boolean;
  /**
   * `true` cuando esta columna la ha PEDIDO él ahora mismo — la dosis que
   * propone `dosisVecina` para la columna que está a punto de escribir, metida
   * en la rejilla para poder verla antes de decidir (`EntradaMatrizCelda.
   * dosisExtra`).
   *
   * No es lo mismo que `esAncla` y confundirlas mentiría en las dos
   * direcciones: un ancla es una dosis que él YA entrena y que el eje no puede
   * mover; ésta todavía no existe en ninguna parte y desaparece si cancela.
   */
  esNueva?: boolean;
}

/**
 * Prefijo del aviso de techo. Tiene código propio porque no es la misma clase
 * de cosa que los otros dos: los otros hablan del PARÁMETRO, éste dice que la
 * celda se ha quedado sin recorrido y que el paso siguiente es cambiar de
 * nivel.
 */
export const AVISO_TECHO_NIVEL = "techo de nivel:";

/**
 * EL TECHO DEL EJE DE VOLUMEN, con de dónde sale — o con por qué no lo hay.
 *
 * Tres estados y ninguno ambiguo, que es lo que este repositorio paga caro
 * cuando se confunden: `undefined` (nadie ha mirado) ≠ `{valor:null}` (se ha
 * mirado y no hay, con el motivo) ≠ `{valor:N}` (hay techo). «Sin comprobar»
 * no es «sin techo», igual que sin comprobar no es «bien».
 */
export interface VolumeCeiling {
  /** El techo en la unidad de la celda, o `null` si se buscó y no hay. */
  valor: number | null;
  /** De dónde sale el número — o por qué falta. Nunca vacío. */
  procedencia: string;
}

/**
 * De dónde sale el eje de volumen: del NIVEL. Es un objeto y no dos argumentos
 * sueltos para que el nivel sea obligatorio y visible en la llamada.
 */
export interface VolumeAxisSpec {
  /** Nivel de la celda, N1..N10. Es quien elige el escalón. */
  levelN: number;
  /** Cuántas columnas ADEMÁS de la base. */
  columns: number;
  /**
   * Calibración alternativa. Sirve para probar la suya
   * (`STEP_RATIO_BY_LEVEL_CATALOGO_COACH`, `…_CALENDARIO_COACH`) o una tabla
   * a mano, sin tocar el código ni duplicar el número: siga el camino que siga,
   * el ratio sale de `stepRatioForLevel`.
   */
  table?: StepRatioByLevel;
  /**
   * TECHO del eje: hasta dónde puede subir la dosis DENTRO de este nivel.
   *
   * Doctrina suya, dicha dos veces: «genera una rejilla sabiendo volúmenes
   * máximos y tiempos máximos que puede estar cada nivel» y «el nivel fija el
   * volumen absoluto y el techo, no la tasa». Encaja con lo que la literatura
   * sostiene: el PORCENTAJE de subida no se separa por nivel (ver
   * `STEP_RATIO_BY_LEVEL`), pero el volumen absoluto sí — y sin techo la
   * columna de un N5 trepa indefinidamente hasta cruzarse con la de N7 sin que
   * nadie lo diga.
   *
   * El número NO se inventa aquí ni se calcula: se MIDE en el catálogo (la
   * misma celda en el nivel siguiente) y lo pasa quien tiene base de datos —
   * `app/(app)/library/cell-matrix-actions.ts`. Este módulo es puro.
   *
   * Cuando el siguiente escalón cruzaría el techo, la columna **no se genera**
   * (o se recorta al techo si éste cae dentro de la banda de búsqueda) y se
   * dice, porque lo que toca ahí no es estirar la columna: es SUBIR DE NIVEL.
   */
  ceiling?: VolumeCeiling | null;
}

/**
 * Escalones del eje de volumen. El incremento es un PORCENTAJE, nunca una
 * repetición: "quien hace 10x100 sube uno, quien hace 20 tiene que subir 2"
 * (él, 2026-08-14). Sumar una pieza fija da +10% a uno y +5% al otro.
 *
 * Y el volumen elegido no puede ser cualquiera que caiga en el `quantum`: tiene
 * que DEJARSE TROCEAR. La primera versión cogía el múltiplo de 25 más cercano y
 * produjo 1550 m, que solo admite `2x775` y `1x1550` — la columna entera salió
 * repitiendo `2x775`. El grano efectivo no son los 25 m de la piscina sino la
 * longitud de la repetición, así que aquí se busca dentro de la banda tolerable
 * el volumen que MÁS formas admita, y solo se desempata por cercanía al ideal.
 *
 * La banda va de la mitad del incremento pedido (por debajo, el escalón deja de
 * distinguirse del anterior) a vez y media (`STEP_BAND`). Aquí ponía «a lo
 * pedido más `STEP_TOLERANCE`», que describía un comportamiento que este código
 * no tiene: son ×1,5, no +3 puntos. Corregido, y `STEP_TOLERANCE` pasa a hacer
 * el trabajo que su nombre promete — avisar cuando lo conseguido se aleja de lo
 * pedido.
 *
 * EL ESCALÓN LO PONE EL NIVEL, y no hay otra puerta: la firma pide un
 * `VolumeAxisSpec`, no una lista de pasos. Antes recibía `number[]` y los dos
 * scripts que la llaman escribían `[0.1, 0.1]` a mano, con lo que
 * `DEFAULT_STEP_RATIO` —30 líneas de docblock con su ECA— no tenía ni un
 * llamante: era el parámetro documentado que nadie aplicaba. Ahora el nivel es
 * obligatorio, el ratio sale de `stepRatioForLevel` y viaja en cada columna
 * (`StepVolume.ratio`) para que se pueda comprobar desde fuera.
 */
/**
 * EL VOLUMEN DE UNA COLUMNA, ELEGIDO DENTRO DE SU BANDA. Extraído del bucle de
 * `volumeSteps` (2026-08-20) para que la columna que se AÑADE a mano use
 * exactamente la misma aritmética que las que genera el eje: dos búsquedas del
 * mismo número es como divergen dos partes de la misma tubería, y este fichero
 * ya lo pagó con las dos tolerancias de volumen.
 *
 * ALINEACIÓN, no cantidad: gana el volumen que conserva más filas de la columna
 * de al lado, y solo se desempata por cercanía al ideal. Puntuar por "cuántas
 * formas admite" produjo 1050 m —5 formas, pero casi ninguna compartida con
 * 1000— y la matriz salió agujereada. Lo que se recorre en el eje de volumen es
 * una FILA: la que no sobrevive es un camino cortado.
 *
 * `alineadas: -1` significa que la banda estaba vacía (`lo > hi`): no se ha
 * mirado ni un volumen. NO es lo mismo que «ninguno alineaba» (`0`), y quien la
 * llama tiene que poder distinguirlo — devolver 0 en los dos casos convertiría
 * «no cabe nada ahí» en «cabe algo pero mal», que es la clase de dato parcial
 * servido como dato que aquí está prohibida.
 */
function elegirVolumenAlineado(
  lo: number,
  hi: number,
  ideal: number,
  quantum: number,
  previas: readonly number[],
  formasDe: (v: number) => ReadonlyArray<{ continuity: number }>,
): { volume: number; alineadas: number; formas: number } {
  let mejor = Math.round(ideal / quantum) * quantum;
  let mejorAlineadas = -1;
  let mejorFormas = 0;
  for (let v = lo; v <= hi; v += quantum) {
    const formas = formasDe(v);
    const alineadas = previas.filter((p) => formas.some((f) => sameContinuity(f.continuity, p))).length;
    if (
      alineadas > mejorAlineadas ||
      (alineadas === mejorAlineadas && Math.abs(v - ideal) < Math.abs(mejor - ideal))
    ) {
      mejor = v;
      mejorAlineadas = alineadas;
      mejorFormas = formas.length;
    }
  }
  return { volume: mejor, alineadas: mejorAlineadas, formas: mejorFormas };
}

export function volumeSteps(
  base: number,
  eje: VolumeAxisSpec,
  quantum: number,
  opts: {
    minPiece?: number;
    maxPiece?: number;
    maxReps?: number;
    /**
     * LA MISMA banda que usará quien pinte la rejilla. Sin este parámetro,
     * volumeSteps elegía las columnas con divisibilidad exacta (tolerancia 0)
     * mientras `buildCellMatrixSkeleton` pintaba con ±3%: el eje de volumen se
     * optimizaba contra una rejilla QUE NO ES LA QUE SE VE. Cazado por el
     * escéptico del flujo del 2026-08-15 — dos tolerancias para la misma regla
     * dentro de la misma tubería es la clase de divergencia silenciosa que este
     * repo ya ha pagado con el piso de descanso (300/400) y la lectura de zona.
     */
    volumeTolerance?: number;
    /**
     * SUS DOSIS REALES en esta celda. Cuando una cae dentro de la banda del
     * escalón, GANA como volumen de esa columna aunque otro alinee alguna fila
     * más: una columna que contiene un entreno suyo vale más que una columna
     * teóricamente mejor donde él no tiene nada. Es el mismo criterio que ya
     * rige las filas (`continuityTargetsFromAnchors`), aplicado al otro eje.
     */
    anclas?: readonly number[];
    /**
     * La unidad de la celda, SOLO para redactar los avisos en su notación. Sin
     * ella una celda de bici dice «el eje se detiene en 8100» donde él lee
     * «2h15». No entra en ninguna cuenta.
     */
    unidad?: "m" | "s";
  } = {},
): StepVolume[] {
  const minPiece = opts.minPiece ?? quantum;
  const maxReps = opts.maxReps ?? DEFAULT_MAX_REPS;
  const tolerance = opts.volumeTolerance ?? 0;
  const shapeCount = (v: number) =>
    validShapes(v, quantum, minPiece, maxReps, opts.maxPiece, tolerance).length;

  const ratio = stepRatioForLevel(eje.levelN, eje.table);
  const deHorquilla = avisoDeEscalon(eje.levelN, eje.table);
  const columnas = Math.max(0, Math.trunc(eje.columns));
  const steps = new Array<number>(columnas).fill(ratio);

  // EL TECHO, ya cuantizado. `undefined` = nadie ha mirado; `{valor:null}` = se
  // miró y no hay. Los dos casos dejan el eje sin tope, pero el motivo se dice
  // aguas arriba (`construirMatrizCelda`) y no se confunden.
  const techo =
    eje.ceiling && typeof eje.ceiling.valor === "number" && eje.ceiling.valor > 0
      ? { q: Math.floor(eje.ceiling.valor / quantum) * quantum, ...eje.ceiling }
      : null;

  const out: StepVolume[] = [
    {
      volume: base,
      nominal: 0,
      real: 0,
      shapes: shapeCount(base),
      levelN: eje.levelN,
      ratio,
      esBase: true,
      avisos: deHorquilla ? [deHorquilla] : [],
    },
  ];
  let acumulado = base;

  /** Para el eje aquí y dilo en la última columna que sí existe. */
  const pararEnElTecho = (motivo: string) => {
    const ultima = out[out.length - 1]!;
    ultima.topeDeNivel = true;
    ultima.avisos = [
      ...ultima.avisos,
      `${AVISO_TECHO_NIVEL} el eje de volumen se detiene en ${ultima.volume} porque el techo de N${eje.levelN} es ` +
        `${techo!.valor} (${techo!.procedencia}). ${motivo} Lo que toca a partir de aquí no es estirar la columna: ` +
        `es SUBIR DE NIVEL — más dosis con la misma celda ya es la celda del nivel siguiente.`,
    ];
  };

  for (const step of steps) {
    const ideal = acumulado * (1 + step);
    const lo = Math.ceil((acumulado * (1 + step * STEP_BAND[0])) / quantum) * quantum;
    let hi = Math.floor((acumulado * (1 + step * STEP_BAND[1])) / quantum) * quantum;

    if (techo !== null) {
      if (acumulado >= techo.q) {
        pararEnElTecho(`La columna base ya está en el techo o por encima.`);
        break;
      }
      if (lo > techo.q) {
        // Ni el escalón MÁS PEQUEÑO de la banda cabe por debajo del techo: la
        // columna no se genera. Recortarla al techo daría un escalón por debajo
        // de la mitad del pedido, que es donde el propio `STEP_BAND` dice que
        // deja de distinguirse del anterior.
        pararEnElTecho(
          `El escalón más corto de la banda (${lo}) ya lo cruzaría, así que esa columna no se genera.`,
        );
        break;
      }
      // El techo cae DENTRO de la banda: se recorta la búsqueda, no se salta la
      // columna. Ese último escalón es más pequeño de lo pedido y `STEP_TOLERANCE`
      // ya lo dirá por su cuenta.
      hi = Math.min(hi, techo.q);
    }

    // Continuidades de la columna ANTERIOR: es contra ellas contra las que hay
    // que alinearse.
    const previas = validShapes(acumulado, quantum, minPiece, maxReps, opts.maxPiece, tolerance).map(
      (s) => s.continuity,
    );

    const elegida = elegirVolumenAlineado(lo, hi, ideal, quantum, previas, (v) =>
      validShapes(v, quantum, minPiece, maxReps, opts.maxPiece, tolerance),
    );
    const mejor = elegida.volume;
    const mejorAlineadas = elegida.alineadas;
    const mejorFormas = elegida.formas;

    // ── UNA COLUMNA QUE NO AVANZA NO ES UNA COLUMNA ─────────────────────────
    // Cuando la banda del escalón sale vacía (`lo > hi`), `elegirVolumenAlineado`
    // devuelve el ideal cuantizado — que puede caer EN la columna anterior. Y
    // aquí se empujaba igual: el eje pintaba la misma dosis dos y tres veces.
    //
    // Medido sobre el catálogo entero el 2026-08-21 (472 celdas medibles): **13
    // celdas (2,8%) con al menos dos columnas idénticas, 26 columnas repetidas
    // en total** — su natación·Z6·mantenimiento·N1 salía «75 m · 75 m · 75 m» y
    // su ciclismo·Z2·N-alto «8100 s · 8100 s · 8100 s». El propio eje lo estaba
    // diciendo en un aviso («se pidió +10,0% y el eje da +0,0%») y la rejilla las
    // pintaba igual, con sus casillas repetidas dentro.
    //
    // No es cosmético: la rejilla es de donde se COPIA y ahora también de donde
    // se ESCRIBE, y dos columnas iguales ofrecen escribir dos veces el mismo
    // entreno. Así que el eje se para, como se para en el techo, y dice por qué
    // en la última columna que sí existe.
    //
    // La causa es el GRANO, no el escalón: en múltiplos de 25 m, un +10% sobre
    // 75 m pide 82,5 m y el múltiplo más cercano vuelve a ser 75. No se arregla
    // bajando la exigencia del escalón —eso es doctrina suya— sino diciendo que
    // a esa dosis y con ese grano no hay columna siguiente.
    //
    // LO QUE ESTA CONDICIÓN NO HACE: cortar cuando la banda sale vacía pero el
    // múltiplo más cercano SÍ avanza. Ahí la columna es buena —solo tiene un
    // escalón distinto del pedido, y de eso ya avisa `STEP_TOLERANCE` dos
    // líneas más abajo—. Probado en vivo: cortar también ese caso le quitaba a
    // su natación·Z8·N5 la columna de 175 m, que no repetía nada.
    if (mejor - acumulado <= acumulado * tolerance) {
      const ultima = out[out.length - 1]!;
      const escrito = (v: number) => notacionDeVolumen(v, opts.unidad ?? "m");
      ultima.avisos = [
        ...ultima.avisos,
        `El eje de volumen se detiene en ${escrito(ultima.volume)}: el escalón de +${formatNumber(step * 100, 1)}% ` +
          `pediría ${escrito(Math.round(ideal))} y en múltiplos de ${escrito(quantum)} no hay ninguna dosis que ` +
          `se distinga de ésta. Otra columna sería ${escrito(ultima.volume)} otra vez.`,
      ];
      break;
    }

    const real = mejor / acumulado - 1;
    const avisos = deHorquilla ? [deHorquilla] : [];
    // EJECUTA `STEP_TOLERANCE`: el volumen que mejor alinea las filas puede no
    // ser el que pedía el escalón, y eso hay que decirlo. Es lo que separa
    // «el parámetro se aplicó» de «el parámetro se cumplió».
    if (Math.abs(real - step) > STEP_TOLERANCE) {
      avisos.push(
        `columna ${mejor}: se pidió +${formatNumber(step * 100, 1)}% y el eje da +${formatNumber(real * 100, 1)}% ` +
          `(${formatNumber((real - step) * 100, 1)} pp, más de los ${STEP_TOLERANCE * 100} de margen). ` +
          `Manda la alineación de filas: el volumen que conserva más filas de la columna anterior no es el que pedía el escalón.`,
      );
    }
    out.push({
      volume: mejor,
      nominal: step,
      real,
      shapes: mejorFormas || shapeCount(mejor),
      aligned: Math.max(0, mejorAlineadas),
      levelN: eje.levelN,
      ratio,
      avisos,
    });
    acumulado = mejor;
  }

  // ── SUS DOSIS MANDAN SOBRE EL EJE GENERADO ────────────────────────────────
  //
  // Hasta aquí el eje es el del escalón, sin mirar lo que él escribe. Anclarlo
  // COLUMNA A COLUMNA (el primer intento, 2026-08-16) sale mal y está medido:
  // al fijar su 51' en la segunda columna, la tercera arrancaba desde ahí y se
  // quedaba en 56', de modo que sus cinco entrenos de 60' dejaban de caber.
  // Se ganaban tres y se perdían cinco. El anclaje tiene que decidirse sobre el
  // EJE ENTERO, no paso a paso.
  //
  // Así que las columnas se recomponen: primero SUS dosis (fundidas entre sí
  // por la misma tolerancia con la que se pinta una casilla, porque dos dosis
  // que distan menos que eso serían la misma columna dos veces), y después las
  // generadas por el escalón rellenan lo que quede libre. Si sobran, se van
  // primero las generadas: una columna donde él tiene un entreno vale más que
  // una que solo propone el escalón.
  //
  // ── EL EJE TAMBIÉN BAJA (2026-08-18) ──────────────────────────────────────
  // Aquí ponía `filter((v) => v > base + base * tolerance)`: solo se anclaban
  // las dosis que SUPERAN la columna base. Y la columna base es la del primer
  // peldaño de la celda, así que todo entreno suyo más corto que ése se quedaba
  // sin columna por construcción. Medido sobre el catálogo entero
  // (`scripts/eval/_no-caben-panorama.ts` (archivo 2026-10-11-scripts-versionados), 963 entrenos suyos en 310
  // celdas-nivel): **163 de los 204 que no cabían eran esto** — el 80%, y una
  // sola condición.
  //
  // El escalón sigue subiendo (el eje de volumen es una progresión, y generar
  // hacia abajo sería proponer descargas que nadie ha pedido). Lo que cambia es
  // que sus dosis reales entran estén donde estén, también a la izquierda de la
  // base. Y el techo del nivel sigue acotando SOLO por arriba: por debajo no hay
  // nada que acotar.
  const cuantizar = (v: number) => Math.round(v / quantum) * quantum;
  // La BASE no se mueve: es la dosis del entreno del que nace la rejilla. Sus
  // dosis a menos de la tolerancia de ella serían esa misma columna otra vez.
  const anclas = (opts.anclas ?? [])
    .filter((v) => v > 0)
    .map(cuantizar)
    .filter((v) => Math.abs(v - base) / base > tolerance);
  if (anclas.length === 0) return out;
  const generadas = out.slice(1).map((c) => c.volume);
  // EL TECHO NO PUEDE ECHAR A SUS PROPIOS ENTRENOS.
  //
  // Cazado en vivo el 2026-08-17 en su celda de natación·Z7·desarrollo·N1: el
  // techo del nivel la paraba en 300 m —una sola columna, «de 300 m a 300 m»—
  // mientras sus diez peldaños de esa celda miden 350, 375, 400 y 450 m. Al
  // filtrar las anclas por el techo, SIETE DE SUS DIEZ ENTRENOS quedaban fuera
  // de su propia rejilla, con siete párrafos explicando por qué. Su reacción
  // fue exacta: «muchos avisos de que no caben y no sé por qué no caben».
  //
  // El techo acota lo que se GENERA —cuánto puede crecer la dosis dentro del
  // nivel antes de que eso sea el nivel siguiente—, no lo que él ya escribió.
  // Si su entreno lo cruza, el dato raro es el techo, no el entreno: es el
  // mismo criterio que este fichero ya aplica al tope de pieza («si él escribe
  // algo más largo, gana lo suyo CON aviso»). Así que sus dosis entran siempre
  // y las generadas siguen respetando el techo.
  const cabenTodas = volumeTargetsFromAnchors(
    anclas,
    generadas.filter((v) => (techo === null ? true : v <= techo.q)),
    tolerance,
  );
  const anclasSobreElTecho =
    techo === null ? [] : cabenTodas.filter((t) => t.origen === "ancla" && t.volume > techo.q);

  // EL ANCHO LO DICTAN SUS DOSIS, NO LA CONVENCIÓN.
  //
  // El primer intento recortaba a `columnas` (2 por defecto) y con eso volvían
  // a quedarse fuera entrenos suyos: en su celda de Z7·N1 tiene CUATRO dosis
  // distintas (350, 375, 400 y 450) y sólo cabían dos. Es exactamente el mismo
  // razonamiento que este fichero ya aplica al eje de filas —«el número de
  // filas lo dicta la geometría, no la convención de 10»—: una rejilla que no
  // contiene sus entrenos no es la rejilla de su celda.
  //
  // Así que TODAS sus dosis entran, y las generadas rellenan hasta el ancho
  // pedido si aún queda sitio. Si él tiene cuatro dosis, la rejilla tiene cinco
  // columnas y no hay nada que explicar.
  const anclasElegidas = cabenTodas.filter((t) => t.origen === "ancla");
  const huecosLibres = Math.max(0, columnas - anclasElegidas.length);
  // La BASE entra en la lista como una columna más y se ordena con las demás:
  // desde que el eje también baja puede no ser la primera.
  const elegidas: Array<{ volume: number; origen: "base" | "ancla" | "relleno" }> = [
    { volume: base, origen: "base" as const },
    ...anclasElegidas,
    ...cabenTodas.filter((t) => t.origen !== "ancla").slice(0, huecosLibres),
  ].sort((a, b) => a.volume - b.volume);

  const recompuesto: StepVolume[] = [];
  let anterior: number | null = null;
  for (const t of elegidas) {
    if (t.origen === "base") {
      // La columna del entreno del que nace la rejilla. Conserva su ficha
      // original (avisos incluidos) y se marca para que la pantalla pueda
      // decir «base» donde de verdad está, no en la primera de la izquierda.
      const col: StepVolume = { ...out[0]! };
      if (anterior !== null) {
        col.nominal = ratio;
        col.real = t.volume / anterior - 1;
      }
      recompuesto.push(col);
      anterior = t.volume;
      continue;
    }
    const formas = validShapes(t.volume, quantum, minPiece, maxReps, opts.maxPiece, tolerance);
    const previas =
      anterior === null
        ? []
        : validShapes(anterior, quantum, minPiece, maxReps, opts.maxPiece, tolerance).map(
            (f) => f.continuity,
          );
    // La columna MÁS A LA IZQUIERDA no tiene anterior contra la que medirse: su
    // escalón es 0 y la pantalla no pinta porcentaje. Enseñar ahí un «−25%»
    // respecto a la base sería un número sin pregunta detrás.
    const real = anterior === null ? 0 : t.volume / anterior - 1;
    const avisos = deHorquilla ? [deHorquilla] : [];
    if (anterior !== null && t.origen !== "ancla" && Math.abs(real - ratio) > STEP_TOLERANCE) {
      avisos.push(
        `columna ${t.volume}: se pidió +${formatNumber(ratio * 100, 1)}% y el eje da +${formatNumber(real * 100, 1)}%. ` +
          `Manda que el eje contenga tus dosis reales: las columnas se colocan donde tú entrenas.`,
      );
    }
    recompuesto.push({
      volume: t.volume,
      nominal: anterior === null ? 0 : ratio,
      real,
      shapes: formas.length,
      aligned: previas.filter((p) => formas.some((f) => sameContinuity(f.continuity, p))).length,
      levelN: eje.levelN,
      ratio,
      esAncla: t.origen === "ancla",
      avisos,
    });
    anterior = t.volume;
  }

  // Si alguna dosis suya cruza el techo, se DICE en su columna: ni se esconde
  // el entreno ni se calla que el techo del nivel se ha quedado corto.
  if (anclasSobreElTecho.length > 0 && techo !== null) {
    for (const col of recompuesto) {
      if (!col.esAncla || col.volume <= techo.q) continue;
      col.avisos = [
        ...col.avisos,
        `Esta columna es una dosis TUYA (${col.volume}) y pasa del techo de N${eje.levelN}, que está en ` +
          `${techo.valor} (${techo.procedencia}). Entra igual —la rejilla no puede dejar fuera un entreno que ` +
          `ya escribiste—, pero el techo de este nivel se te ha quedado corto: o es el techo el que hay que ` +
          `revisar, o este entreno pertenece al nivel de arriba.`,
      ];
    }
  }

  // El tope de nivel se conserva si el eje recompuesto llega hasta él.
  const ultimaVieja = out[out.length - 1]!;
  const ultimaNueva = recompuesto[recompuesto.length - 1]!;
  if (ultimaVieja.topeDeNivel && ultimaNueva.volume >= ultimaVieja.volume) {
    ultimaNueva.topeDeNivel = true;
    ultimaNueva.avisos = [...ultimaNueva.avisos, ...ultimaVieja.avisos.filter((a) => a.includes(AVISO_TECHO_NIVEL))];
  }

  return recompuesto;
}

/* ========================================================================== */
/* UNA COLUMNA MÁS — el eje crece a mano, arriba o abajo                      */
/* ========================================================================== */

/** Hacia dónde crece el eje de volumen. */
export type SentidoDeDosis = "arriba" | "abajo";

/** La dosis que tendría la columna nueva, con lo que hay que saber de ella. */
export interface DosisVecina {
  cabe: true;
  /** El volumen elegido, en la unidad de la celda. */
  volume: number;
  /** El escalón del nivel, en tanto por uno. Siempre positivo. */
  ratio: number;
  /** El escalón CONSEGUIDO, con signo: negativo cuando la dosis baja. */
  real: number;
  /** Cuántas formas admite ese volumen. */
  shapes: number;
  /** Cuántas filas de la columna vecina sobreviven en la nueva. */
  aligned: number;
  /** Lo que hay que decir de esta columna. Puede ir vacío. */
  avisos: string[];
}

/**
 * POR QUÉ NO CABE una columna más. Es un código y no solo una frase porque la
 * pantalla decide con él si pinta un botón o una explicación, y buscar una
 * subcadena en castellano para eso es exactamente lo que este repositorio no
 * hace.
 *
 *   · `techo_de_nivel`      — subir más ya es el nivel de arriba. Es doctrina
 *                             suya y viaja con su procedencia.
 *   · `suelo_de_repeticion` — la dosis quedaría por debajo de la repetición más
 *                             corta de esta celda: no hay entreno que escribir
 *                             ahí, ni uno.
 *   · `grano_de_la_celda`   — el escalón del nivel pide una dosis que NO CAE en
 *                             la cuadrícula de la celda: entre lo que ya hay y
 *                             lo que pediría el escalón no existe ningún
 *                             múltiplo del grano. No es que no haya forma —es
 *                             que no hay número—, y confundirlo con `sin_forma`
 *                             hacía que el mensaje culpara a las repeticiones
 *                             de un problema del múltiplo. Medido: su
 *                             natación·Z8·N5 decía «la dosis de abajo caería en
 *                             136 m y tu repetición más corta son 25 m» — con
 *                             136 muy por encima de 25.
 *   · `sin_forma`           — hay dosis posibles en la banda, pero ninguna se
 *                             deja trocear con las repeticiones de esta celda.
 *                             La columna saldría entera en blanco.
 */
export type MotivoSinDosis =
  | "techo_de_nivel"
  | "suelo_de_repeticion"
  | "grano_de_la_celda"
  | "sin_forma";

export interface DosisQueNoCabe {
  cabe: false;
  codigo: MotivoSinDosis;
  /** En su idioma, con la cifra, y sin punto final. */
  motivo: string;
}

export interface DosisVecinaSpec {
  /** Nivel de la celda: es quien elige el escalón. */
  levelN: number;
  sentido: SentidoDeDosis;
  /** Calibración alternativa del escalón. Ver `VolumeAxisSpec.table`. */
  table?: StepRatioByLevel;
  /**
   * TECHO del nivel. Solo acota hacia ARRIBA — por debajo no hay nada que
   * acotar, que es lo mismo que ya dice `volumeSteps` al recomponer el eje.
   */
  ceiling?: VolumeCeiling | null;
}

/**
 * LA DOSIS DE LA COLUMNA SIGUIENTE, arriba o abajo — o por qué no la hay.
 *
 * ── Por qué existe (su encargo, 2026-08-20) ────────────────────────────────
 * *«Ver dónde está el botón de generar una nueva columna o progresar esta
 * fila.»* El eje que construye `volumeSteps` sale entero de una vez y solo
 * crece hacia arriba: «generar hacia abajo sería proponer descargas que nadie
 * ha pedido». Eso sigue siendo verdad para lo que se genera SOLO; pero cuando
 * él PIDE otra columna, pedirla es exactamente la petición que faltaba, y
 * entonces las dos direcciones valen — el eje ya baja a sus dosis cortas
 * (2026-08-18), lo que no sabía era proponer una.
 *
 * ── La misma aritmética, no otra ───────────────────────────────────────────
 * La banda (`STEP_BAND`), la cuantización y el criterio de elección son los de
 * `volumeSteps`, compartidos en `elegirVolumenAlineado`. Hacia abajo la banda
 * se refleja: bajar un escalón `r` es DIVIDIR por `1+r`, no restar el mismo
 * número de metros — «quien hace 10x100 sube uno, quien hace 20 tiene que subir
 * 2» vale igual en las dos direcciones.
 *
 * ── Y NUNCA UNA COLUMNA IMPOSIBLE ──────────────────────────────────────────
 * Los tres noes se devuelven con su código y su frase (ver `MotivoSinDosis`).
 * Una columna que saldría entera en blanco no es una columna: son once casillas
 * diciendo «no cabe», que es el muro que él ya cortó dos veces.
 */
export function dosisVecina(
  desde: number,
  eje: DosisVecinaSpec,
  quantum: number,
  opts: {
    minPiece?: number;
    maxPiece?: number;
    maxReps?: number;
    volumeTolerance?: number;
    /** La unidad de la celda, solo para redactar los motivos en su notación. */
    unidad?: "m" | "s";
    /** Ver `VozDeMaterial`: el motivo dice de quién es la repetición que lo topa. */
    voz?: VozDeMaterial;
  } = {},
): DosisVecina | DosisQueNoCabe {
  const minPiece = opts.minPiece ?? quantum;
  const maxReps = opts.maxReps ?? DEFAULT_MAX_REPS;
  const tolerance = opts.volumeTolerance ?? 0;
  const unidad = opts.unidad ?? "m";
  const voz: VozDeMaterial = opts.voz ?? ((suya) => suya);
  const formasDe = (v: number) => validShapes(v, quantum, minPiece, maxReps, opts.maxPiece, tolerance);

  const ratio = stepRatioForLevel(eje.levelN, eje.table);
  const deHorquilla = avisoDeEscalon(eje.levelN, eje.table);
  const avisos = deHorquilla ? [deHorquilla] : [];

  let lo: number;
  let hi: number;
  let ideal: number;

  if (eje.sentido === "arriba") {
    ideal = desde * (1 + ratio);
    lo = Math.ceil((desde * (1 + ratio * STEP_BAND[0])) / quantum) * quantum;
    hi = Math.floor((desde * (1 + ratio * STEP_BAND[1])) / quantum) * quantum;

    // EL TECHO DEL NIVEL, con las MISMAS tres ramas que `volumeSteps`: ya
    // estamos en él, ni el escalón más corto cabe, o cae dentro de la banda y
    // se recorta la búsqueda.
    const techo =
      eje.ceiling && typeof eje.ceiling.valor === "number" && eje.ceiling.valor > 0
        ? { q: Math.floor(eje.ceiling.valor / quantum) * quantum, valor: eje.ceiling.valor, procedencia: eje.ceiling.procedencia }
        : null;
    if (techo !== null) {
      if (desde >= techo.q) {
        return {
          cabe: false,
          codigo: "techo_de_nivel",
          motivo:
            `el techo de N${eje.levelN} es ${notacionDeVolumen(techo.valor, unidad)} y esta celda ya está ahí ` +
            `(${techo.procedencia}). Lo que toca no es estirar la columna: es SUBIR DE NIVEL`,
        };
      }
      if (lo > techo.q) {
        return {
          cabe: false,
          codigo: "techo_de_nivel",
          motivo:
            `el escalón más corto que se distingue del anterior llevaría a ` +
            `${notacionDeVolumen(lo, unidad)} y el techo de N${eje.levelN} está en ` +
            `${notacionDeVolumen(techo.valor, unidad)} (${techo.procedencia}). Lo que toca no es estirar la ` +
            `columna: es SUBIR DE NIVEL`,
        };
      }
      hi = Math.min(hi, techo.q);
    }
  } else {
    // ── HACIA ABAJO ────────────────────────────────────────────────────────
    // Bajar un escalón `r` es DIVIDIR por `1+r`. La banda se refleja: `hi` es
    // el escalón más CORTO (el que menos baja) y `lo` el más largo.
    ideal = desde / (1 + ratio);
    hi = Math.floor(desde / (1 + ratio * STEP_BAND[0]) / quantum) * quantum;
    lo = Math.ceil(desde / (1 + ratio * STEP_BAND[1]) / quantum) * quantum;
    // EL SUELO: la repetición más corta de esta celda. Por debajo de ella no
    // hay serie que escribir —ni `1x`—, así que la columna no existiría.
    // Aquí NO acota el techo del nivel: por debajo no hay nada que acotar.
    //
    // SE MIRA CONTRA `hi`, que es la dosis MÁS LARGA de la banda: si ni ésa
    // llega a una repetición, ninguna llega. Compararlo después de recortar la
    // banda mezclaba este «no» con el del grano y el mensaje acusaba a la
    // repetición de un problema del múltiplo.
    const suelo = Math.ceil(minPiece / quantum) * quantum;
    if (hi < suelo || hi <= 0) {
      return {
        cabe: false,
        codigo: "suelo_de_repeticion",
        motivo:
          `la dosis de abajo caería en ${notacionDeVolumen(Math.max(0, Math.round(ideal)), unidad)} y la ` +
          `repetición más corta ` +
          voz(`que escribes en esta celda`, `que hay en esta celda`) +
          ` es ${notacionDeDosis(minPiece, unidad)}: por debajo ` +
          `de una repetición no hay serie que escribir`,
      };
    }
    lo = Math.max(lo, suelo);
  }

  // ── LA DOSIS NO CAE EN LA CUADRÍCULA ──────────────────────────────────────
  // La banda del escalón existe, pero no contiene ningún múltiplo del grano: no
  // hay NÚMERO que poner en esa columna. Es el mismo muro con el que se para el
  // eje generado (ver `volumeSteps`), y aquí se dice con el grano delante en vez
  // de culpar a las repeticiones.
  if (lo > hi) {
    return {
      cabe: false,
      codigo: "grano_de_la_celda",
      motivo:
        `el escalón de N${eje.levelN} pediría ${notacionDeVolumen(Math.max(0, Math.round(ideal)), unidad)} y en ` +
        `múltiplos de ${notacionDeVolumen(quantum, unidad)} no hay ninguna dosis que se distinga de ` +
        `${notacionDeVolumen(desde, unidad)} sin salirse del escalón`,
    };
  }

  // Las continuidades de la columna de la que se parte: es contra ellas contra
  // las que hay que alinearse, igual que en `volumeSteps`.
  const previas = formasDe(desde).map((s) => s.continuity);
  const elegida = elegirVolumenAlineado(lo, hi, ideal, quantum, previas, formasDe);

  if (elegida.alineadas < 0 || elegida.formas === 0) {
    return {
      cabe: false,
      codigo: "sin_forma",
      motivo:
        `entre ${notacionDeVolumen(lo, unidad)} y ${notacionDeVolumen(hi, unidad)} no hay ninguna dosis que se ` +
        `deje repartir con repeticiones de ${notacionDeDosis(minPiece, unidad)} en adelante: la columna saldría ` +
        `entera en blanco`,
    };
  }

  const real = elegida.volume / desde - 1;
  // EJECUTA `STEP_TOLERANCE`, igual que el eje: el volumen que mejor alinea las
  // filas puede no ser el que pedía el escalón, y eso se dice.
  const pedido = eje.sentido === "arriba" ? ratio : -(1 - 1 / (1 + ratio));
  if (Math.abs(real - pedido) > STEP_TOLERANCE) {
    avisos.push(
      `${notacionDeVolumen(elegida.volume, unidad)}: se pidió ${formatNumber(pedido * 100, 1)}% y sale ` +
        `${formatNumber(real * 100, 1)}%. Manda la alineación de filas: la dosis que conserva más filas de la ` +
        `columna de al lado no es la que pedía el escalón.`,
    );
  }

  return {
    cabe: true,
    volume: elegida.volume,
    ratio,
    real,
    shapes: elegida.formas,
    aligned: Math.max(0, elegida.alineadas),
    avisos,
  };
}
