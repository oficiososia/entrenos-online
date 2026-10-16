/**
 * LO QUE ÉL ESCRIBE DE DESCANSO, Y NADA MÁS: repertorio y horquilla. Módulo HOJA.
 *
 * La MAGNITUD del descanso la decide el eje de densidad de la fila —doctrina
 * suya, medida y ganadora: la recuperación PROPORCIONAL a la pieza acierta el
 * número exacto en carrera y bici mejor que cualquier banda absoluta, y un
 * oráculo lo demostró (`scripts/eval/_recup-banda-contra-el.ts` (archivo 2026-10-11-scripts-temporales): el techo de
 * cualquier función de zona × disciplina × tamaño de pieza es el 44,3%, y la
 * proporción saca el 62,1%). **Aquí no se sustituye esa cuenta.** Aquí se
 * comprueba una sola cosa después: que el número que sale es un número que él
 * escribe.
 *
 * Son DOS reglas para DOS disciplinas, y no se cruzan:
 *
 *   · **natación** — el descanso NO depende del tamaño de la pieza. Ajuste
 *     `log(recuperación) ~ log(pieza)` sobre 157 pares suyos: b = −0,002 con
 *     R² = 0,000, plano perfecto. Ahí la densidad la lleva el CICLO (`C/45"` →
 *     `C/30"` → `C/1’`) mientras el `r=100Z1` se queda quieto — se ve en sus
 *     tres peldaños seguidos de `docs/biblioteca/VOCABULARIO.md`. Así que el
 *     descanso se ELIGE DE UNA LISTA, y la lista es suya.
 *   · **carrera y ciclismo** — la proporción se conserva entera y sólo se le
 *     ponen el SUELO y el TECHO que él nunca cruza en esa zona.
 *
 * ── ES UN PARÁMETRO DE DOCTRINA: LO CALIBRA ÉL ────────────────────────────
 * Las dos tablas son cifras suyas contadas, no constantes de ingeniería. Cada
 * una lleva su población escrita al lado, y `scripts/eval/_recup-horquilla-desde-la-base.ts` (archivo 2026-10-11-scripts-temporales)
 * las vuelve a sacar de `workouts` cuando haga falta comprobarlas. Si él cambia
 * de repertorio, se cambian aquí — el código no las recalibra solo.
 *
 * ── RETIRADO EL 15-OCT, DE VUELTA EL 16-OCT ────────────────────────────────
 * Se retiró con la matriz aritmética (`cell-matrix.ts`, su único consumidor;
 * las menciones a `MatrixCell` y a la rejilla de abajo son de entonces). Vuelve
 * TAL CUAL —las tablas son sus cifras del 29-ago, no se recalibran aquí— porque
 * él lo pidió (16-oct: las sesiones de la IA salían «durísimas, mal enfocadas»
 * por no usar su doctrina del descanso).
 *
 * Quién lo llama hoy: `lib/library/pedido/descansos.ts` (los descansos de la
 * principal que propone «Pide un entreno»: lo que él dijo manda; si no dijo
 * nada, el que escribe la IA se ACOTA a sus extremos, y en el agua se elige
 * de su lista).
 */

import { descansoEnSuRejilla } from "@/lib/workouts/grano";
import type { DisciplineCode } from "@/lib/workouts/parser";

/**
 * SU LISTA DE DESCANSOS DE NATACIÓN, en metros. **Su decisión, literal:**
 * *«Que elija de tu lista {50, 100, 200}»*.
 *
 * No es un número fijo: es una lista, y eso es lo que conserva la variedad. La
 * rejilla sigue calculando la magnitud con la proporción de la fila y luego se
 * queda con el valor de la lista más cercano — dos casillas distintas pueden
 * seguir escribiendo descansos distintos, pero ninguna escribe uno que no se
 * pueda nadar.
 *
 * ── LO QUE ARREGLA ────────────────────────────────────────────────────────
 * Hoy la rejilla escribe en nado `r=38m`, `r=56m`, `r=63m`, `r=110m`, `r=300m`,
 * `r=400m`: restos despejados de una división, no largos de piscina.
 *
 * ── LA POBLACIÓN, contada el 2026-08-29 desde `workouts` ──────────────────
 * Sus 330 marcas `r=`/`R=` en metros del texto de natación son **330 de 330**
 * múltiplo de 50 m. Los valores que aparecen, con su cuenta:
 * 50 ×1 · 100 ×145 · 150 ×6 · 200 ×172 · 300 ×6.
 * Y dentro de la serie (sin la `R=` entre bloques), sus 157 marcas se reparten
 * natación·Z5: 25 ×3, 50 ×7, 100 ×44, 200 ×2 — y natación·Z6: 100 ×79, 200 ×22.
 *
 * **Y su lista ES su repertorio, medido: coinciden clavadas.** Separando las dos
 * marcas —cosa que la primera medición no hizo—, sus 148 `r=` de natación son
 * 50 ×1, 100 ×123 y 200 ×24. Ni un valor más. Los 150 y los 300 que también
 * aparecen en su texto son todos `R=` entre bloques, que es otra marca y otra
 * población: ver `HORQUILLA_ENTRE_BLOQUES_M`.
 */
export const REPERTORIO_DE_DESCANSO_M: readonly number[] = [50, 100, 200];

/**
 * SUS EXTREMOS DE `R=` ENTRE BLOQUES EN NATACIÓN, en metros y POR ZONA.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ESTO ES OTRA MARCA, Y AHÍ ESTABA EL DESTROZO DE VERDAD
 * ══════════════════════════════════════════════════════════════════════════
 * Los números que se citaron como el desastre del nado —`r=300m`, `r=400m`— no
 * son el `r=` de dentro de la serie: son la `R=` que separa dos bloques.
 * Medido el 2026-08-29 separando las dos marcas (`_recup-nado-repertorio.ts`):
 * de las **298** `R=` que la rejilla escribe en natación, el **31,5% (94)** es
 * un número que él no escribe NUNCA — `R=194Z1`, `R=162Z1`, `R=400Z1`,
 * `R=600Z1`. Su propia celda de natación·Z6 enseña `R=400Z1` donde él escribe
 * `R=200Z1`. El `r=` de dentro, en cambio, ya cae entero en su lista.
 *
 * ── SE ACOTA, NO SE ELIGE DE UNA LISTA — Y ESO LO DECIDIÓ UN TEST ─────────
 * La primera versión hacía aquí lo mismo que en el `r=`: elegir el valor más
 * cercano de su lista. **Aplana el eje de densidad, y ése es doctrina suya.**
 * Lo cazó `components/library/cell-matrix-panel.test.tsx` («dos casillas con la
 * MISMA serie se distinguen por su recuperación»): sus dos filas de
 * `3x(5x100Z6 + 1x50Z6)` se separan por `R=225Z1` contra `R=191Z1`, y elegir de
 * la lista mandaba las dos al `200` — dos peldaños suyos convertidos en uno.
 *
 * Así que aquí se hace lo que él dijo para carrera y bici, *«acótalo arriba y
 * abajo»*: dentro de su rango no se toca nada y la fila sigue mandando; fuera,
 * a su extremo. Es lo único que no aplana. El precio está medido y se dice: un
 * `R=194Z1` sigue sin ser un número que él nade, porque está DENTRO de su rango
 * y sacarlo de ahí costaría peldaños.
 *
 * ── POR QUÉ POR ZONA ──────────────────────────────────────────────────────
 * Porque un rango único le borraría números suyos. Su `R=` de natación·Z8 son
 * **400, 500 y 600 m** (20 marcas), y el techo de Z6 son 300.
 *
 * ── LA POBLACIÓN, contada el 2026-08-29 ───────────────────────────────────
 * Unión de dos lecturas que no se solapan del todo, porque él escribe esta
 * marca de dos maneras: la ESTRUCTURA (el `rest` hermano de un `repeat`
 * anidado) y su TEXTO (`R=NNN`). Ninguna de las dos sola las ve todas.
 *   · Z5 — {100, 200}           n=18
 *   · Z6 — {100, 150, 200, 300} n=357
 *   · Z7 — {200}                n=112
 *   · Z8 — {400, 500, 600}      n=20
 *
 * **Es un parámetro de doctrina y lo calibra él.** Aquí está su cuenta, no su
 * palabra: él decidió la lista del `r=`, no ésta.
 */
export const HORQUILLA_ENTRE_BLOQUES_M: Readonly<Record<string, HorquillaDeDescanso>> = {
  "natacion|Z5": { suelo: 100, techo: 200, n: 18 },
  "natacion|Z6": { suelo: 100, techo: 300, n: 357 },
  "natacion|Z7": { suelo: 200, techo: 200, n: 112 },
  "natacion|Z8": { suelo: 400, techo: 600, n: 20 },
};

/**
 * SUS EXTREMOS DE `R=` ENTRE BLOQUES EN TIEMPO, por zona — carrera y ciclismo.
 *
 * Misma marca que la de arriba y misma regla que `HORQUILLA_DE_DESCANSO_S`: sus
 * extremos observados, ni percentiles ni inventos. Se saca de la ESTRUCTURA y
 * no del texto porque **en carrera él escribe las dos recuperaciones en
 * minúscula** (`3x(4x1’Z7 r=2’)r=3’Z1`, que el paréntesis ya desambigua), así
 * que buscar `R=` mayúscula en su texto no encuentra ninguna.
 *
 * ── EL HUECO QUE IMPORTA: carrera·Z3 ──────────────────────────────────────
 * **No tiene ni una marca**, y es justo la celda que él abrió. Su
 * `2x(10+8+6+4+2’Z3 r=3’Z1)r=2’Z1` sale hoy como `2x(2x10’Z3 + 5x2’Z3) R=14’Z1`
 * y toda esa fila va de `R=5’` a `R=16’30"`. No se acota porque no hay con qué:
 * un hueco en una tabla de doctrina significa NO HAY CORPUS, no «pon el de al
 * lado». Su máximo en TODA la carrera son `5’` y en todo el ciclismo `10’`, y
 * ninguna de las dos cifras es de esta zona. **Lo decide él.**
 *
 * ── LA POBLACIÓN, contada el 2026-08-29 (591 marcas suyas en total) ───────
 */
export const HORQUILLA_ENTRE_BLOQUES_S: Readonly<Record<string, HorquillaDeDescanso>> = {
  "carrera|Z4": { suelo: 120, techo: 240, n: 50 }, //   2’ – 4’
  "carrera|Z5": { suelo: 60, techo: 300, n: 140 }, //   1’ – 5’
  "carrera|Z6": { suelo: 60, techo: 300, n: 171 }, //   1’ – 5’
  "carrera|Z7": { suelo: 180, techo: 240, n: 62 }, //   3’ – 4’
  "carrera|Z8": { suelo: 300, techo: 300, n: 4 }, //    5’ – 5’
  "ciclismo|Z6": { suelo: 300, techo: 600, n: 50 }, //  5’ – 10’
  "ciclismo|Z7": { suelo: 120, techo: 120, n: 30 }, //  2’ – 2’
  "ciclismo|Z8": { suelo: 180, techo: 600, n: 84 }, //  3’ – 10’
  // carrera|Z3 — CERO marcas suyas entre bloques. Ver el docblock de arriba.
};

/**
 * El suelo y el techo de una zona, con la población de la que salen.
 *
 * La UNIDAD la pone la tabla, no este tipo: `HORQUILLA_DE_DESCANSO_S` y
 * `HORQUILLA_ENTRE_BLOQUES_S` van en segundos y `HORQUILLA_ENTRE_BLOQUES_M` en
 * metros. Es el mismo par de números y la misma regla —sus extremos observados—
 * y por eso comparten forma.
 */
export interface HorquillaDeDescanso {
  /** Su recuperación MÁS CORTA observada en esa zona. */
  readonly suelo: number;
  /** Su recuperación MÁS LARGA observada en esa zona. */
  readonly techo: number;
  /** Cuántas marcas suyas la sostienen. Ver `N_MINIMO_DE_HORQUILLA`. */
  readonly n: number;
}

/**
 * CUÁNTAS MARCAS SUYAS HACEN FALTA para acotar una zona.
 *
 * Con dos marcas la «horquilla» es la distancia entre dos entrenos, no una
 * costumbre. Es el caso exacto de ciclismo·Z5 (n=2: un `2’` y un `3’`): ahí no
 * hay población y por eso NO tiene entrada en la tabla — acotar con eso sería
 * inventarse una doctrina a partir de dos casos.
 */
export const N_MINIMO_DE_HORQUILLA = 3;

/**
 * SUS EXTREMOS POR ZONA, en segundos — carrera y ciclismo.
 *
 * **Son los extremos observados, no percentiles.** Un techo en el p90 corta
 * valores que él SÍ escribe (sus `5’` de carrera·Z4, 26 veces); su máximo
 * observado no puede cortar ninguno por definición. Ésa es toda la garantía de
 * que acotar nunca le borre un número suyo — y se midió: gana 43 aciertos
 * exactos y pierde 0.
 *
 * ── QUÉ ARREGLA, medido (`_recup-banda-contra-el.ts`, 1.730 pares suyos) ──
 * Antes, el **8,2%** de los descansos que la rejilla escribía (131 de 1.590)
 * caía fuera de TODO lo que él escribe en esa zona. Después: **1,4%** (22).
 * El número exacto sube del **62,1% al 64,6%** —43 aciertos ganados y **ninguno
 * perdido**, que es lo que garantizan los extremos— y en carrera·Z7 su
 * repertorio pasa del 80,4% al 98,0%.
 *
 * En pantalla, su celda de carrera·Z3·N10 escribía `r=24’Z1`, `r=19’Z1`,
 * `r=16’Z1`, `r=9’30"Z1`… y también `r=40"Z1`, cuando en Z3 él no baja de `2’`
 * ni pasa de `4’`. Ahora esa rejilla entera vive entre `2’` y `4’`.
 *
 * ── LA POBLACIÓN, contada el 2026-08-29 desde `workouts` ──────────────────
 * Series suyas (`source = 'coach_imported'`) de dos repeticiones o más con
 * recuperación en segundos, por disciplina y zona de la celda. La lista de
 * valores distintos de cada zona está en la salida de
 * `scripts/eval/_recup-horquilla-desde-la-base.ts`.
 *
 * ── LOS HUECOS SON DATO ───────────────────────────────────────────────────
 * Una zona sin entrada NO se acota, y eso es deliberado: sin corpus no hay
 * horquilla que poner. Faltan **ciclismo·Z5** (n=2, por debajo de
 * `N_MINIMO_DE_HORQUILLA`) y toda zona en la que él no escribe recuperación en
 * tiempo. La natación no está aquí a propósito: su descanso va en metros y lo
 * lleva `REPERTORIO_DE_DESCANSO_M`.
 */
export const HORQUILLA_DE_DESCANSO_S: Readonly<Record<string, HorquillaDeDescanso>> = {
  "carrera|Z3": { suelo: 120, techo: 240, n: 7 }, //     2’ – 4’
  "carrera|Z4": { suelo: 30, techo: 300, n: 332 }, //   30" – 5’
  "carrera|Z5": { suelo: 45, techo: 300, n: 380 }, //   45" – 5’
  "carrera|Z6": { suelo: 15, techo: 240, n: 485 }, //   15" – 4’
  "carrera|Z7": { suelo: 60, techo: 240, n: 345 }, //     1’ – 4’
  "carrera|Z8": { suelo: 120, techo: 480, n: 77 }, //     2’ – 8’
  "ciclismo|Z3": { suelo: 180, techo: 300, n: 6 }, //     3’ – 5’
  "ciclismo|Z4": { suelo: 60, techo: 120, n: 10 }, //     1’ – 2’
  "ciclismo|Z6": { suelo: 20, techo: 120, n: 232 }, //   20" – 2’
  "ciclismo|Z7": { suelo: 60, techo: 180, n: 150 }, //     1’ – 3’
  "ciclismo|Z8": { suelo: 90, techo: 180, n: 178 }, // 1’30" – 3’
  // ciclismo|Z5 — n=2 (un 2’ y un 3’). NO HAY POBLACIÓN: sin entrada, sin acotar.
};

/**
 * EL CORTE DE PIEZA: dónde una zona deja de tener UNA horquilla y pasa a tener
 * DOS, según lo larga que sea la pieza.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ES DECISIÓN SUYA, Y ES DE UNA SOLA DISCIPLINA
 * ══════════════════════════════════════════════════════════════════════════
 * Su decisión del 2026-08-29, literal: *«cáblealo y comprueba si aplica a las
 * otras. Se cablea en carrera y se mide si al aplicarlo a bici y nado acierta
 * o falla contra tu corpus. Si falla, se queda solo en carrera.»* Se midió, y
 * **falla en las dos**: por eso esta tabla tiene una sola entrada.
 *
 * Antes de esto, su Z7 de carrera se acotaba con **una** horquilla de `1’` a
 * `4’` para toda la zona, y eso mete en el mismo saco un `3x20"` y un `3x1’50"`.
 *
 * ── LA MEDICIÓN, sobre sus 243 piezas de carrera·Z7 con las dos cosas en tiempo
 * `scripts/eval/_z7-corte-vara.ts`, `source = 'coach_imported'`, paginado con
 * `.range()` y contrastado con `count: exact` (3.416 = 3.416).
 *
 *     corte    n≤    n>   descanso mediana      salto
 *      30 s    68   175      2’ →  3’            1,50
 *      45 s   107   136      2’ →  3’            1,50
 *    **60 s   168    75      2’ →  4’            2,00**   ← se dobla
 *      75 s   185    58      2’ →  4’            2,00
 *      90 s   207    36      2’ →  4’            2,00
 *
 * **Y CAMBIA SÓLO EL DESCANSO.** Se comprobaron los tres ejes: las repeticiones
 * van de 4 a 3 y el volumen de 150 a 300 s, pero eso se DERIVA de que la pieza
 * es mayor. El régimen que salta es el del descanso, y sólo ése.
 *
 * El salto más limpio cae entre **60 y 75 s**, que es además el mayor hueco de
 * su distribución: **entre 60 s y 75 s no usa ningún valor de pieza**.
 *
 * ── QUÉ GANA, con las dos varas de la casa (`_recup-banda-contra-el.ts`) ───
 * Sobre sus **178 peldaños** de carrera·Z7 que la rejilla coloca y que llevan
 * recuperación legible:
 *
 *     regla                        acierto EXACTO      dentro de SU REPERTORIO
 *     HOY — una horquilla          79,8 % (142/178)    99,4 % (177/178)
 *     corte 30" / 45"              80,9 % (144)       100,0 % (178)
 *     **corte 60"                  82,0 % (146)       100,0 % (178)**
 *     corte 75"                    81,5 % (145)       100,0 % (178)
 *     corte 90"                    79,8 % (142)        99,4 % (177)
 *
 * **Gana 4 casillas y no pierde ninguna**, y aguanta el control que exige la
 * casa: FUERA DE MUESTRA —recalibrando las dos horquillas sin la celda que se
 * predice— da el mismo 82,0 % / 100,0 %. El corte de 90" sí se cae fuera de
 * muestra (78,7 %), que es la señal de que el pico en 60 no es un artefacto.
 *
 * ── POR QUÉ NO ESTÁ EN BICI ───────────────────────────────────────────────
 * **Porque no se puede trazar.** Sus piezas de ciclismo·Z7 son `40"`, `45"` y
 * `50"` y nada más (n=150): por encima de 60 s hay **cero**. El único corte con
 * población a los dos lados es el de 45 s, y ahí las dos horquillas salen
 * IDÉNTICAS (`1’–3’` y `1’–3’`): sobre sus 89 peldaños medibles el acierto
 * exacto se queda en **93,3 % con corte y sin corte, gana 0 y pierde 0**. Un
 * corte que dobla el descanso no tiene nada que doblar ahí.
 *
 * ── POR QUÉ NO ESTÁ EN NADO ───────────────────────────────────────────────
 * **Porque no hay horquilla que partir.** De sus 341 series de natación·Z7,
 * **cero** escriben la recuperación en metros: ahí la lleva la SALIDA (`c/T`).
 * Y como predictor de esa salida (n=286), el corte de carrera llevado al agua
 * acierta el **36,7 %**, mientras que partir por `50 m` frente a `75 m y más`
 * —que es el largo del vaso, no una decisión de doctrina— acierta el 52,4 %.
 * Partir su Z7 de nado por duración es partirla por la longitud de la piscina.
 *
 * ── ES UN PARÁMETRO DE DOCTRINA: LO CALIBRA ÉL ────────────────────────────
 * Los tres números —dónde cae el corte y los extremos de cada lado— son cifras
 * suyas contadas, con su población escrita. `scripts/eval/_z7-corte-vara.ts`
 * las vuelve a sacar de `workouts`. Si él mueve el corte, se mueve aquí.
 */
export interface CorteDePieza {
  /**
   * El corte, en SEGUNDOS de pieza. Una pieza de exactamente este tamaño cae en
   * el lado CORTO — así lo dice su distribución: sus `1’` van con `2’` y los
   * `1’15` en adelante con `4’`.
   */
  readonly piezaS: number;
  /** El hueco de su distribución donde cae el corte: no usa ningún valor ahí. */
  readonly hueco: readonly [number, number];
  /** Su horquilla para las piezas de `piezaS` segundos o menos. */
  readonly corta: HorquillaDeDescanso;
  /** Su horquilla para las piezas de más de `piezaS` segundos. */
  readonly larga: HorquillaDeDescanso;
}

export const CORTE_DE_PIEZA_S: Readonly<Record<string, CorteDePieza>> = {
  // carrera·Z7 — el único de las tres disciplinas. Medido sobre 243 piezas suyas.
  "carrera|Z7": {
    piezaS: 60,
    hueco: [60, 75],
    corta: { suelo: 90, techo: 240, n: 168 }, // 1’30" – 4’
    larga: { suelo: 180, techo: 240, n: 75 }, //    3’ – 4’
  },
  // ciclismo|Z7 — SIN ENTRADA a propósito: sus piezas son 40/45/50 s y por
  // encima de 60 s no hay ninguna. Ver el docblock de `CorteDePieza`.
  // natacion|*  — SIN ENTRADA: su recuperación de Z7 va en la salida, no en un
  // descanso, y las «duraciones» son distancias de piscina.
};

/** La clave de la tabla para una celda. */
const clave = (disciplina: DisciplineCode, zona: string): string =>
  `${disciplina}|${(zona ?? "").trim().toUpperCase()}`;

/**
 * EL CORTE DE UNA CELDA, o `null` donde esa coordenada no tiene ninguno.
 *
 * Un `null` significa «esta zona se acota con UNA horquilla», que es lo que
 * hacía toda la casa antes del 2026-08-29 y lo que sigue haciendo en todas las
 * coordenadas menos una.
 */
export function corteDePieza(
  disciplina: DisciplineCode,
  zona: string,
): CorteDePieza | null {
  return CORTE_DE_PIEZA_S[clave(disciplina, zona)] ?? null;
}

/**
 * LA HORQUILLA DE UNA CELDA, o `null` cuando esa zona no tiene corpus con el
 * que acotarla. `null` significa «no se acota», nunca «se acota a cero».
 *
 * `piezaS` es el tamaño de la pieza EN SEGUNDOS, y sólo hace algo donde hay
 * corte (`CORTE_DE_PIEZA_S`). Sin él —o en una celda escrita en metros, donde
 * la pieza no está en segundos y convertirla exigiría un ritmo que el catálogo
 * no fija— se devuelve la horquilla de la zona entera, exactamente como antes.
 */
export function horquillaDeDescanso(
  disciplina: DisciplineCode,
  zona: string,
  piezaS?: number | null,
): HorquillaDeDescanso | null {
  if (disciplina === "natacion") return null; // su descanso ahí va en metros
  const corte = corteDePieza(disciplina, zona);
  if (corte && piezaS != null && piezaS > 0) {
    const lado = piezaS <= corte.piezaS ? corte.corta : corte.larga;
    if (lado.n >= N_MINIMO_DE_HORQUILLA) return lado;
  }
  const h = HORQUILLA_DE_DESCANSO_S[clave(disciplina, zona)];
  return h && h.n >= N_MINIMO_DE_HORQUILLA ? h : null;
}

/**
 * SU LISTA DE DESCANSOS EN METROS para una celda, o `null` donde no la hay.
 *
 * Sólo natación: fuera del agua no hay ninguna recuperación suya escrita en
 * metros que medir —cero en sus 2.989 entrenos—, así que ahí no hay lista y no
 * se elige de ninguna.
 */
export function repertorioDeDescansoM(disciplina: DisciplineCode): readonly number[] | null {
  return disciplina === "natacion" ? REPERTORIO_DE_DESCANSO_M : null;
}

/**
 * EL VALOR DE LA LISTA MÁS CERCANO A `valor`. Nunca devuelve nada de fuera.
 *
 * El empate exacto (un 75 entre el 50 y el 100) sube, que es la misma
 * convención que `descansoEnSuRejilla` y que `Math.round`. Con la lista vacía
 * devuelve el valor tal cual: sin lista no hay de dónde elegir.
 */
export function delRepertorio(valor: number, lista: readonly number[]): number {
  if (lista.length === 0) return valor;
  let mejor = lista[0]!;
  let dist = Math.abs(valor - mejor);
  for (const v of lista) {
    const d = Math.abs(valor - v);
    if (d < dist || (d === dist && v > mejor)) {
      mejor = v;
      dist = d;
    }
  }
  return mejor;
}

/**
 * LA RECUPERACIÓN ACOTADA A LO QUE ÉL ESCRIBE, por unidad.
 *
 * Tres funciones y no una porque `MatrixCell` guarda la recuperación en tres
 * sitios distintos y cada uno está en su unidad: `descanso` va en la del
 * TRABAJO de la celda (que el esqueleto no conoce), `descansoSegundos` siempre
 * en segundos y `descansoMetros` siempre en metros. Quien construye esto sí
 * sabe la unidad del trabajo, así que la resuelve aquí y el esqueleto se limita
 * a aplicar la que toca en cada campo.
 */
export interface AcotadoDeDescanso {
  /**
   * La recuperación escrita en la unidad del TRABAJO (`MatrixCell.descanso`).
   *
   * `piezaS` es el tamaño de la pieza EN SEGUNDOS y sólo lo usan las
   * coordenadas con corte (`CORTE_DE_PIEZA_S`, hoy sólo carrera·Z7). Se puede
   * pasar siempre: en una celda escrita en metros se ignora, porque ahí la
   * pieza no está en segundos y convertirla exigiría un ritmo que el catálogo
   * no fija a propósito.
   */
  readonly enLaUnidadDelTrabajo: (valor: number, piezaS?: number | null) => number;
  /** La escrita en SEGUNDOS (`MatrixCell.descansoSegundos`). */
  readonly enSegundos: (segundos: number, piezaS?: number | null) => number;
  /** La escrita en METROS (`MatrixCell.descansoMetros`). */
  readonly enMetros: (metros: number) => number;
  /**
   * LA `R=` ENTRE BLOQUES (`MatrixCell.entreBloques`), en la unidad del trabajo.
   *
   * Va aparte porque es OTRA marca con OTRA población, y las dos se contaron por
   * separado: `HORQUILLA_ENTRE_BLOQUES_M` en el agua y
   * `HORQUILLA_ENTRE_BLOQUES_S` fuera. Donde esa coordenada no tiene marcas
   * suyas —carrera·Z3, por ejemplo— no se toca.
   */
  readonly entreBloques: (valor: number) => number;
}

/** No tocar nada: lo que se hacía antes de que existiera este módulo. */
const TAL_CUAL = (v: number): number => v;

/**
 * EL ACOTADO DE UNA CELDA, listo para pasárselo a `buildCellMatrixSkeleton`.
 *
 * `unidadDelTrabajo` es la unidad en la que está escrito el TRABAJO de la celda
 * (`MatrizCelda.semilla.unidad`), no la del descanso: es la que decide si
 * `MatrixCell.descanso` son metros o segundos.
 *
 * Sin corpus para esa coordenada, las tres funciones son la identidad — la
 * rejilla escribe exactamente lo que escribía. Un hueco no se rellena con una
 * horquilla inventada.
 */
export function acotadoDeDescanso(
  disciplina: DisciplineCode,
  zona: string,
  unidadDelTrabajo: "m" | "s",
): AcotadoDeDescanso {
  const lista = repertorioDeDescansoM(disciplina);
  // La pieza sólo se puede leer en segundos cuando el TRABAJO va en segundos.
  // En una celda en metros no hay corte que aplicar: ver `horquillaDeDescanso`.
  const conPieza = unidadDelTrabajo === "s";

  // En SEGUNDOS: la proporción se conserva y sólo se le ponen sus extremos. El
  // resultado vuelve a pasar por su rejilla de valores porque acotar puede dejar
  // el número justo en un extremo suyo y ésos ya están en la rejilla, pero un
  // valor de dentro sigue siendo el que la fila calculó. Ver `GRANO_DE_DESCANSO_S`.
  //
  // La horquilla se pide POR LLAMADA y no una vez, porque donde hay corte de
  // pieza (`CORTE_DE_PIEZA_S`) no es una sola: es la del lado en el que caiga
  // esta casilla. Sin corte devuelve siempre la misma y no cambia nada.
  const enSegundos = (s: number, piezaS?: number | null): number => {
    const h = horquillaDeDescanso(disciplina, zona, conPieza ? piezaS : null);
    return h ? descansoEnSuRejilla(Math.min(h.techo, Math.max(h.suelo, s))) : s;
  };

  // En METROS: se ELIGE de su lista. No se acota — se sustituye, porque en
  // natación el tamaño de la pieza no manda sobre el descanso (b = −0,002).
  const enMetros = lista ? (m: number): number => delRepertorio(m, lista) : TAL_CUAL;

  // Y la `R=` entre bloques, con SU población, que no es la misma. Las dos
  // formas se ACOTAN —nunca se eligen de una lista— porque esta marca es la que
  // separa dos peldaños suyos y elegir aplana: ver `HORQUILLA_ENTRE_BLOQUES_M`.
  // En metros lo de su zona en metros; en tiempo, lo de su zona en tiempo.
  const hEntre =
    (unidadDelTrabajo === "m"
      ? HORQUILLA_ENTRE_BLOQUES_M[clave(disciplina, zona)]
      : HORQUILLA_ENTRE_BLOQUES_S[clave(disciplina, zona)]) ?? null;
  const entreBloques =
    hEntre && hEntre.n >= N_MINIMO_DE_HORQUILLA
      ? unidadDelTrabajo === "m"
        ? (v: number): number => Math.min(hEntre.techo, Math.max(hEntre.suelo, v))
        : (v: number): number =>
            descansoEnSuRejilla(Math.min(hEntre.techo, Math.max(hEntre.suelo, v)))
      : TAL_CUAL;

  return {
    enLaUnidadDelTrabajo: unidadDelTrabajo === "m" ? enMetros : enSegundos,
    enSegundos,
    enMetros,
    entreBloques,
  };
}
