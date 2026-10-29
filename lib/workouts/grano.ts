/**
 * LOS GRANOS — con qué rejilla escribe él cada número. Módulo HOJA, puro.
 *
 * Qué hay aquí: la notación de una dosis y de un volumen (`notacionDeDosis`,
 * `notacionDeVolumen`), la rejilla de la SALIDA (`GRANO_DE_SALIDA_S`), la zona y
 * la rejilla de la RECUPERACIÓN (`ZONA_DE_RECUPERACION`, `GRANO_DE_DESCANSO_S`,
 * `descansoEnSuRejilla`),
 * la de las DOSIS (`GRANO_DE_DOSIS_S`,
 * `GRANO_DE_DOSIS_M`, `dosisEnSuRejilla`), sus dosis en tiempo de cada
 * disciplina·zona (`SUS_DOSIS_EN_TIEMPO`), la ley de repeticiones
 * (`REPETICIONES_MAXIMAS`, que vive en `ley-dura.ts`) y la piscina (`pasoDePiscina`, `redondearAPiscina`).
 *
 * Por qué es un fichero propio (docs/specs/rejilla-derivada/propuesta.md §7 P2):
 * los granos vivían en `cell-matrix.ts`, el relleno aritmético que la rejilla
 * derivada retira, y en `rescale-notation.ts`. Son doctrina medida sobre SUS
 * textos y los necesita cualquiera que escriba un número como él: los
 * operadores de la rejilla derivada (`lib/workouts/operadores.ts`). Mudarlos no
 * cambió ni un valor; la matriz vieja se retiró el 15-oct.
 *
 * Quién lo llama: `rescale-notation.ts`, `sesion-leida.ts`, `operadores.ts`,
 * `escalado-nivel.ts`, `derivar-nivel.ts`, la comprobación de salud de la
 * rejilla, `repertorio-de-descanso.ts`, las pantallas que pintan dosis y, la SALIDA, `normalizeNotation`
 * del generador de natación (`lib/ai/swim-generator.ts`). La rejilla derivada
 * no redondea salidas: las coge de su tabla (`derivar/tabla-de-salidas.ts`).
 *
 * Todos son PARÁMETROS DE DOCTRINA: el valor lo calibra él; aquí solo se aplica
 * y se dice de dónde sale.
 */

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
 * ── QUÉ ARREGLÓ ────────────────────────────────────────────────────────────
 * En la matriz aritmética (retirada el 15-oct) el descanso de una casilla salía
 * de `descansoRelativo × piezaEfectiva`, o sea de DESPEJAR un resto, y salía
 * con segundos rotos: `r=4’53"`, `r=1’07"`, `r=2’09"`. Él lo vio en su celda de
 * carrera·Z3·N10 y lo llamó por su nombre — *«los tiempos no cuadran»*. Con su
 * rejilla salían `r=4’55"`, `r=1’05"`, `r=2’10"`… y los de 2' para arriba
 * redondos: 293" → `5’`. La rejilla derivada ya no despeja descansos: los coge
 * de su columna o su vocabulario y da los pasos sobre esta rejilla
 * (`siguienteRecuperacion` en `derivar-nivel.ts`).
 *
 * ── QUIÉN TODAVÍA NO LA USA (16-oct) ────────────────────────────────────────
 * `applyRestProgression` (`lib/library/block-resolver.ts`, la progresión de
 * densidad Z7/Z8) acorta cada descanso y lo deja en múltiplos de 5" en TODAS
 * las magnitudes: 300 × 0,85 = 255 → `4’15"`, un valor que él no escribe nunca
 * de 2' para arriba. Llevarlo a esta rejilla cambia lo que sale de la
 * progresión semanal: queda pendiente de que él lo decida.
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
 * es lo que él escribe. (Retirada el 15-oct con la matriz; vuelve el 16-oct
 * con su único consumidor nuevo, `repertorio-de-descanso.ts`.)
 */
export function descansoEnSuRejilla(segundos: number): number {
  if (!(segundos > 0)) return 0;
  const { fino, grueso, umbral } = GRANO_DE_DESCANSO_S;
  const grano = segundos >= umbral ? grueso : fino;
  return Math.max(grano, Math.round(segundos / grano) * grano);
}

// LA LEY DE REPETICIONES («<30 SIEMPRE», doctrina §2.2) vive UNA vez:
// `REPETICIONES_MAXIMAS` en `ley-dura.ts` (aquí había un `DEFAULT_MAX_REPS`).

/* ========================================================================== */
/* LA PISCINA MANDA                                                            */
/* ========================================================================== */

/**
 * Paso de redondeo PREFERIDO para un conjunto de distancias.
 *
 * Doctrina suya, restricción DURA: «toda distancia debe ser múltiplo de 25 m —
 * la longitud real de la piscina — y de 50 m si el entreno ya va de 50 en 50».
 *
 * El múltiplo de 25 es la regla DURA; el de 50 es una PREFERENCIA de
 * granularidad, y por eso la (b) del escalado de nivel (`escalado-nivel.ts`)
 * prueba primero con 50 y baja a 25
 * si con 50 no hay escalón. Sin esa segunda pasada se perdía justo el ejemplo
 * que él aprobó: `8x100` → `8x75`, que con paso 50 redondea de vuelta a 100 y
 * no baja nada. Su propia doctrina lo respalda dos veces — ofrece `10x175` como
 * salida válida de `10x250`, y llama escalón a `8x50Z6` → `8x25Z6`.
 */
export function pasoDePiscina(distancias: readonly number[]): 25 | 50 {
  if (distancias.length === 0) return 25;
  return distancias.every((d) => d % 50 === 0) ? 50 : 25;
}

/**
 * Redondea al múltiplo válido, sin bajar de un largo.
 *
 * «NO EXISTE un "4x180". Por eso la mecánica (b) NO conserva la proporción
 * exacta: se REDONDEA al múltiplo válido. […] Antes una proporción aproximada
 * que una distancia que no se puede nadar.»
 */
export function redondearAPiscina(
  metros: number,
  paso: 25 | 50,
  /**
   * En un empate exacto (`37,5` con paso 25), ¿hacia abajo?
   *
   * Al BAJAR de nivel, sí: redondear hacia arriba en un empate deshace la
   * rebaja entera (`8x50Z6` al 75% da 37,5 → hacia arriba vuelve a 50 y no hay
   * escalón; hacia abajo da 25, que es el escalón que su doctrina nombra
   * explícitamente). Él mismo ofrece las dos salidas del empate como válidas:
   * «el 75% de "10x250" sería 187,5 → baja a "10x200" o "10x175"».
   */
  empateAbajo = false,
): number {
  const enPasos = metros / paso;
  const redondeado = empateAbajo
    ? Math.ceil(enPasos - 0.5) // empate exacto → hacia abajo
    : Math.round(enPasos);
  return Math.max(paso, redondeado * paso);
}

/* ========================================================================== */
/* LAS DOSIS: CON QUÉ REJILLA ESCRIBE ÉL UNA REPETICIÓN                        */
/* ========================================================================== */

/**
 * LA REJILLA DE UNA DOSIS EN TIEMPO, por tramos. Lo que él escribe como
 * `3’30`, `2’45"`, `17’` o `40"`.
 *
 * ── De dónde sale (medido el 2026-10-15) ────────────────────────────────────
 * Las **2.519** dosis en tiempo de sus **2.341** peldaños de carrera y
 * ciclismo (`source` suyo, leídas con `parseWorkoutDescription`):
 *
 *   por debajo de 1'      990 dosis   múltiplo de  5" → 97,0%  (de 15" solo 43%)
 *   de 1' a 2'            635 dosis   múltiplo de 15" → 93,1%
 *   de 2' a 5'            564 dosis   múltiplo de 30" → 95,4%
 *   de 5' en adelante     330 dosis   múltiplo de  1' → 96,3% (5'-10') y 100%
 *
 * Es lo que hace que `trocear` escriba `7x3’30` (24'/7 = 3'26" → 3'30) y
 * `3x17’` (50'/3 = 16'40" → 17'), los dos de la propuesta §4.
 *
 * Es un PARÁMETRO DE DOCTRINA (a calibrar): el valor lo pone él.
 */
export const GRANO_DE_DOSIS_S: ReadonlyArray<{ readonly hasta: number; readonly grano: number }> = [
  { hasta: 60, grano: 5 },
  { hasta: 120, grano: 15 },
  { hasta: 300, grano: 30 },
  { hasta: Number.POSITIVE_INFINITY, grano: 60 },
];

/**
 * LA REJILLA DE UNA DOSIS EN METROS FUERA DEL AGUA (carrera, y la bici que
 * va en metros). En natación manda la piscina (`pasoDePiscina`).
 *
 * ── De dónde sale (medido el 2026-10-15, las mismas filas) ──────────────────
 * Sus **986** dosis en metros de carrera y ciclismo:
 *
 *   por debajo de 1.000 m     585 dosis   múltiplo de   50 → 100%  (de 100: 92%)
 *   de 1.000 a 3.000 m        283 dosis   múltiplo de  500 → 96,8%
 *   de 3.000 m en adelante    118 dosis   múltiplo de 1000 → 96,6%
 *
 * Es un PARÁMETRO DE DOCTRINA (a calibrar).
 */
export const GRANO_DE_DOSIS_M: ReadonlyArray<{ readonly hasta: number; readonly grano: number }> = [
  { hasta: 1000, grano: 50 },
  { hasta: 3000, grano: 500 },
  { hasta: Number.POSITIVE_INFINITY, grano: 1000 },
];

/**
 * SUS DOSIS EN TIEMPO DE CADA DISCIPLINA Y ZONA, fuera del agua: los valores
 * (en segundos) que él escribe, todos los distintos. Es el vocabulario de la
 * disciplina·zona, un escalón por encima del de la celda y por debajo de la
 * rejilla general: con él se mide SU grano cuando la celda tiene pocas dosis
 * (`granoSuyo` en `derivar-nivel.ts`).
 *
 * ── Por qué hace falta (16-oct) ─────────────────────────────────────────────
 * «Pide un entreno» con «2 horas de bici con series en zona 4» para un N8 bajó
 * su `16x1’ PZ4 en llano. R’:1’PZ1` (ciclismo·Z4·mantenimiento, que solo tiene
 * N10) a `14x55" PZ4…`: la (b) en proporción, 60" × 0,9 = 54" → 55" con el
 * grano general de 5" por debajo del minuto. Él NO escribe 55" en bici: sus
 * dosis de Z4 son minutos enteros, las trece. La celda solo trae 60" y 120"
 * (dos números, por debajo del mínimo de tres), así que su grano hay que
 * medirlo en la disciplina·zona.
 *
 * ── De dónde sale (medido el 2026-10-16, SQL directo sobre `workouts`) ──────
 * Filas `source = 'coach_imported'` de carrera y ciclismo; cada dosis en
 * tiempo (`N’`, `N’SS`, `N"`) con su zona escrita detrás (`PZ4`, `Z6`), sin
 * contar recuperaciones (`r=`, `R’:`). En bici, las dosis por debajo del
 * minuto solo existen en Z6-Z8 (sprints); en Z3, Z4 y Z5 son minutos enteros,
 * el 100 %. En carrera hay 15" en Z4 (`3’15`, una vez) y 5" en Z6-Z8.
 *
 * Es un PARÁMETRO DE DOCTRINA medido: el valor lo pone él; para recalibrarlo
 * se repite el SELECT. Una zona que no está aquí usa la rejilla general.
 */
export const SUS_DOSIS_EN_TIEMPO: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>> = {
  ciclismo: {
    Z2: [45, 60, 75, 120],
    Z3: [180, 360, 540, 720, 840, 900],
    Z4: [60, 120, 420, 480, 600, 720, 900, 1020, 1200, 1500, 1800, 3000, 3600],
    Z5: [120, 180, 240, 300, 360, 600, 900],
    Z6: [20, 30, 40, 60, 70, 80, 90, 120, 180, 240],
    Z7: [40, 45, 50],
  },
  carrera: {
    Z1: [20, 60, 90, 120, 180, 240, 300],
    Z3: [120, 360, 420, 480, 2400, 4800],
    Z4: [
      60, 120, 150, 180, 195, 210, 240, 270, 300, 330, 360, 390, 420, 480, 540, 600, 660, 720, 780, 840, 900, 960,
      1080, 1200, 1320, 1380, 1440, 1500, 1560, 1680, 1800, 2100, 2400, 2700, 3000, 3300,
    ],
    Z5: [
      30, 45, 60, 75, 90, 120, 150, 165, 180, 210, 240, 270, 300, 330, 360, 420, 450, 480, 510, 540, 600, 660, 720,
      840, 960, 1080, 1200, 1320, 1440, 1560, 1680, 1800, 1920,
    ],
    Z6: [15, 30, 40, 45, 50, 60, 70, 75, 80, 90, 100, 105, 110, 120, 130, 135, 140, 150, 165, 180, 195, 210, 225, 240],
    Z7: [15, 20, 25, 30, 40, 45, 50, 60, 75, 80, 90, 100, 105, 110, 120],
    Z8: [10, 15, 20, 30, 40, 45, 60],
  },
};

/** El grano que toca a una dosis de ese tamaño en esa rejilla. */
export function granoDeDosis(
  valor: number,
  rejilla: ReadonlyArray<{ readonly hasta: number; readonly grano: number }>,
): number {
  for (const t of rejilla) if (valor < t.hasta) return t.grano;
  return rejilla[rejilla.length - 1]!.grano;
}

/**
 * UNA DOSIS LLEVADA A SU REJILLA, hacia arriba (`"techo"`), hacia abajo
 * (`"suelo"`) o a la más cercana. Nunca por debajo de un grano.
 *
 * El grano se elige con el valor de PARTIDA y se vuelve a mirar con el de
 * llegada: 4'48" sube a 5' con el grano de 30" y 5' ya está en la rejilla
 * de 1'.
 */
export function dosisEnSuRejilla(
  valor: number,
  rejilla: ReadonlyArray<{ readonly hasta: number; readonly grano: number }>,
  sentido: "techo" | "suelo" | "cercana" = "cercana",
): number {
  if (!(valor > 0)) return 0;
  const redondear = (x: number, g: number) => {
    let q = x / g;
    // 210 / 30 no siempre da 7 exacto en coma flotante: lo que está a un pelo
    // de un entero ES ese entero, o el techo se saltaría un grano.
    if (Math.abs(q - Math.round(q)) < 1e-9) q = Math.round(q);
    const f = sentido === "techo" ? Math.ceil : sentido === "suelo" ? Math.floor : Math.round;
    return Math.max(g, f(q) * g);
  };
  const v = redondear(valor, granoDeDosis(valor, rejilla));
  const g2 = granoDeDosis(v, rejilla);
  return v % g2 === 0 ? v : redondear(v, g2);
}

/**
 * ⚠️ PARÁMETRO — el grano de un TROZO de nado en metros: con él se redondea
 * cada trozo al escalar a otro nivel (el factor es UNO para toda la sesión y
 * la proporción técnica/serie se conserva; `lib/grupos/alternativas-del-hueco.ts`,
 * `nado-en-su-notacion.ts`) y sube o baja el nado continuo con el − / + de la
 * vista previa del grupo (`lib/grupos/retoque-de-la-copia.ts`): 25 m hasta
 * 100, 50 hasta 400, 100 después. Vivía en `alternativas-del-hueco.ts` (que
 * arrastra el generador de natación y no se puede importar en el navegador).
 */
export function granoAlEscalar(metros: number): number {
  if (metros <= 100) return 25;
  return metros < 400 ? 50 : 100;
}
