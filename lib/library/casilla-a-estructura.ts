/**
 * UNA CASILLA DE LA REJILLA → una `WorkoutStructure` de verdad. PURO.
 *
 * ── Por qué existe ──────────────────────────────────────────────────────────
 * La rejilla de la celda (`components/library/cell-matrix-panel.tsx`) era hasta
 * hoy un callejón sin salida: el entrenador veía trece formas posibles de su
 * celda y no podía llevarse NINGUNA a ninguna parte — ni a TrainingPeaks, ni al
 * reloj del atleta por intervals.icu. La rejilla sabía dibujar `6x8'Z4` y ahí
 * se acababa el camino.
 *
 * Este módulo es el puente, y es LO ÚNICO que hace: traduce una casilla (su
 * forma, más la zona y la unidad de la celda) al modelo compartido de
 * `lib/workouts/structure.ts`. De ahí para adelante formatean los dos módulos
 * que YA existen —`structureToTrainingPeaksLaps` y `stepsToIcuWorkoutText`—,
 * que es justo lo que se buscaba: aquí NO se inventa un tercer formato. Un
 * formateador nuevo sería otra notación divergente que mantener, y este
 * repositorio ya pagó esa factura con las dos tolerancias de volumen.
 *
 * ── LA SERIE DE DOS TAMAÑOS (`4x50 + 4x25`) ─────────────────────────────────
 * Un tercio de su catálogo se escribe con un `+` dentro, y desde que la rejilla
 * sabe proponer esas formas, la mayoría de las casillas que antes decían «no
 * cabe» son compuestas. Aquí se convierten ENTERAS: cada parte emite su propio
 * tramo y el orden es el que él lee en la casilla (la pieza larga primero).
 *
 * Este módulo entendía solo `N × pieza`. Medido el 2026-08-18 sobre el catálogo
 * completo (472 celdas-nivel, 8.491 casillas): las **2.414 compuestas se
 * exportaban cortas, las 2.414**. La peor, `1x150Z6 + 6x100Z6`, marcaba 750 m
 * en pantalla y copiaba 150 — un quinto del entreno. Y no lo decía.
 *
 * ── LA GUARDA: NUNCA DE MENOS, Y NUNCA EN SILENCIO ──────────────────────────
 * Que hoy las dos partes se conviertan bien no basta para que mañana también.
 * Antes de devolver nada se SUMA lo que lleva la estructura y se compara con el
 * volumen que la casilla enseña en pantalla; si no cuadra, no se devuelve una
 * estructura a medias: se devuelve el fallo con su cifra
 * (`sale de 200 m y la casilla marca 300 m`). Un botón que copia parte del
 * entreno es peor que un botón que no está, porque el entrenador no tiene cómo
 * enterarse hasta que el atleta ha hecho la mitad de la serie.
 *
 * ── NO ESCRIBE NADA, Y NO PUBLICA NADA ──────────────────────────────────────
 * La rejilla es de solo lectura y sigue siéndolo. Esto produce un objeto en
 * memoria para que un componente lo formatee y lo ponga en el portapapeles: no
 * toca el catálogo, no toca la base, y no llama a la API de nadie.
 *
 * ── EL DESCANSO: ANTES SE PERDÍA, Y ERA TIRAR UN DATO SUYO ──────────────────
 * Esto se llevaba «la FORMA, sin el descanso», y durante un tiempo fue una
 * laguna tolerable: la casilla tampoco lo enseñaba. **Dejó de serlo el
 * 2026-08-22**, cuando la casilla pasó a escribir SU salida —leída de la tabla
 * pieza → salida de sus propios peldaños (`anclasDeCelda`)— en vez de una
 * interpolada. Desde entonces, copiar una casilla y perder el `C/1’45"` no era
 * una omisión: era **borrar un número suyo delante de él**, y encima justo el
 * que se acababa de arreglar.
 *
 * Así que ahora se lleva. Y de las tres maneras en que la casilla lo escribe,
 * porque las tres son suyas y ninguna se traduce a otra:
 *
 *   · **la SALIDA** (`cell.salidas`) es el tiempo de CICLO y va a `send_off_s`,
 *     que es el campo que el modelo ya tenía para eso. NO se convierte a un
 *     `rest`: un ciclo no es un descanso, es el reloj de la serie, y los dos
 *     formateadores lo imprimen tal cual (`c/1'45"`).
 *   · **el descanso en TIEMPO** (`cell.descansoSegundos`), su `18x50Z4 r=8"`
 *     con el trabajo en metros → un `rest` en segundos.
 *   · **el descanso en la UNIDAD DEL TRABAJO** (`cell.descanso`) → un `rest` en
 *     metros (o en segundos fuera del agua).
 *
 * El orden de precedencia es EL MISMO que el de `notacionDeDescanso`, y a
 * propósito: lo que se copia y lo que se ve tienen que salir de la misma
 * decisión. Dos reglas paralelas para elegir la notación es exactamente la
 * divergencia silenciosa que esta casa ya pagó dos veces.
 *
 * ── LAS MARCAS VIAJAN, PORQUE SON EL DATO ───────────────────────────────────
 * `WorkoutStructure` guarda números y no sabe de dónde salen, así que la marca
 * no cabe dentro: viaja al lado, en `EstructuraDeCasilla.descanso`. Y son
 * sagradas —cada una afirma una cosa distinta y ninguna es intercambiable:
 *
 *   · `C/`   la salida, y el número lo escribe ÉL para esa pieza en esta celda.
 *   · `C/≈`  la salida, deducida del ritmo del NIVEL. Suya no es.
 *   · `r=`   lo escribió él, en la unidad del trabajo. Es el dato.
 *   · `r≈`   la cuenta está entera, pero salió del ritmo del nivel.
 *   · `r≥`   falta parte de la cuenta: lo que se ve es un MÍNIMO.
 *
 * Quien copia tiene derecho a saber si lo que se lleva al reloj de su atleta es
 * su número o una deducción nuestra. Servir las cinco cosas con la misma cara
 * sería el mismo defecto que el `≈` vino a cerrar, un escalón más abajo.
 *
 * ── LO QUE SIGUE SIN INVENTARSE ─────────────────────────────────────────────
 * Cuando la casilla NO trae descanso, aquí no se rellena con uno. Su piso
 * depende de la zona, la disciplina y el nivel, y meter un `r=2'` cualquiera
 * sería escribir doctrina que él no ha dictado. Se AVISA —ver
 * `avisoDeCasillaSinDescanso`— y se le deja copiar igual. Regla suya, literal:
 * «si un entreno no se puede exportar de forma ejecutable, la pantalla tiene
 * que DECIRLO antes de dejar copiar, no publicar un entreno imposible en
 * silencio. Eso es un aviso, no un veto: él decide».
 *
 * ── LA MÉTRICA NO SE INVENTA ────────────────────────────────────────────────
 * En ciclismo una zona a secas (`Z4`) es ambigua —puede ser pulso o RPE— y por
 * eso `formatTarget` de `trainingpeaks-format.ts` no le pone %. Solo con
 * `metric: "power"` sale `PZ4 (94-105% FTP)`, que es lo que él escribe de
 * verdad: los diez peldaños del bloque 21 son todos `PZ4`.
 *
 * Esa métrica no se deduce de la disciplina («toda zona de bici es FTP» fue
 * exactamente el bug que motivó el prefijo `P`): se OBSERVA en la estructura de
 * la semilla de la celda, que el parser ya dejó resuelta. Ver
 * `metricaDeLaEstructura`. Si la semilla no la trae, la casilla sale con la
 * zona pelada — mejor un `Z4` honesto que un `PZ4` inventado.
 *
 * ── Import de `cell-matrix.ts` ──────────────────────────────────────────────
 * Se importa la notación del entrenador (`notacionDeCasilla`/`notacionDeVolumen`)
 * en vez de reescribirla: es la misma razón por la que esas funciones viven allí
 * y no en el panel. No añade nada al bundle del cliente —el panel ya importa ese
 * módulo— y evita que el aviso hable de `2880 s` mientras la casilla de al lado
 * dice `48'`. Los motivos de fallo citan la forma EXACTA que él está mirando
 * (`4x50Z7 + 4x25Z7`), no una reconstrucción parecida.
 */

import {
  divideEnBloques,
  notacionDeCasilla,
  notacionDeDescanso,
} from "@/lib/workouts/cell-matrix";
import { ZONA_DE_RECUPERACION, descansoEnSuRejilla, notacionDeVolumen } from "@/lib/workouts/grano";
import {
  isValidStructure,
  type Step,
  type Target,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Entradas y salidas                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Una casilla de la rejilla, con la forma exacta con la que la pinta el panel.
 *
 * Es un subconjunto estructural de `MatrixCell` (`lib/workouts/cell-matrix.ts`)
 * a propósito: aquí solo hacen falta la forma y el volumen, y declararlo suelto
 * permite probar este módulo sin construir una matriz entera.
 */
export interface CasillaDeRejilla {
  /** Nº de repeticiones de la primera parte (la de pieza LARGA). */
  reps: number;
  /** Metros (o segundos) de cada repetición de la primera parte. */
  piece: number;
  /**
   * Volumen real de la casilla, LAS DOS PARTES INCLUIDAS. Es lo que la rejilla
   * pinta debajo de la forma y lo que sale en el aviso — y es también contra lo
   * que se comprueba que la estructura no salga corta (ver la guarda).
   */
  volume: number;
  /** Desviación relativa respecto al volumen de su columna. No se usa aquí. */
  volumeDeviation: number;
  /**
   * LA SEGUNDA PARTE de una serie de dos tamaños (`4x50 + 4x25`). Ausente =
   * casilla uniforme. Mismo campo y mismo significado que `MatrixCell.segunda`,
   * de donde llega tal cual: el panel pasa la casilla entera.
   */
  segunda?: { reps: number; piece: number };
  /**
   * EL DESCANSO ENTRE REPETICIONES, en la unidad de la celda. Mismo campo y
   * mismo significado que `MatrixCell.descanso`, de donde llega tal cual.
   * Ausente = esta fila no lleva descanso en el eje.
   */
  descanso?: number;
  /**
   * LA SALIDA —el tiempo de CICLO— de cada parte, en segundos. Una por parte y
   * en el mismo orden en que se escriben. Espejo de `MatrixCell.salidas`.
   */
  salidas?: readonly number[];
  /**
   * DE DÓNDE SALE CADA SALIDA: `true` = la escribe ÉL para esa pieza en esta
   * celda; `false` = deducida del ritmo del NIVEL. Espejo de
   * `MatrixCell.salidasSuyas`. Ausente = todas deducidas.
   */
  salidasSuyas?: readonly boolean[];
  /**
   * EL DESCANSO POR REPETICIÓN EN SEGUNDOS, para las filas que él escribe en
   * TIEMPO sin que sea un ciclo (`8x200Z4 r=15"`). Espejo de
   * `MatrixCell.descansoSegundos`.
   */
  descansoSegundos?: number;
  /**
   * EL DESCANSO POR REPETICIÓN EN **METROS**, para las filas que él escribe en
   * distancia con el trabajo en tiempo (`5x4’Z4 R=400Z1`). Espejo de
   * `MatrixCell.descansoMetros` — y con la misma advertencia: su catálogo no
   * tiene ninguno, pero la combinación existe.
   */
  descansoMetros?: number;
  /**
   * EN CUÁNTOS BLOQUES se parte esta casilla. Espejo de `MatrixCell.bloques`;
   * ausente o 1 = una sola serie.
   */
  bloques?: number;
  /**
   * LA RECUPERACIÓN ENTRE BLOQUES —la de UN bloque— en la unidad de la celda.
   * Espejo de `MatrixCell.entreBloques`.
   */
  entreBloques?: number;
}

/** La métrica de una zona, sin el `undefined` que ya modela el opcional. */
export type MetricaDeZona = NonNullable<Target["metric"]>;

/**
 * LOS DOS RASGOS DE LA FILA que deciden con qué MARCA se escribe su descanso.
 * Subconjunto estructural de `RasgosDeFila`, igual que `CasillaDeRejilla` lo es
 * de `MatrixCell`: llegan de la misma fila que pinta la casilla.
 */
export interface RasgosDeDescanso {
  /** ¿La recuperación se ha podido contar entera? `false` → marca `r≥`. */
  descansoCompleto: boolean;
  /** ¿La cuenta salió del ritmo del nivel y no de su notación? → marca `r≈`. */
  descansoDerivado?: boolean;
}

/** Las cinco marcas. Cada una afirma una cosa distinta; ver el docblock. */
export type MarcaDeDescanso = "C/" | "C/≈" | "r=" | "r≈" | "r≥";

/**
 * EL DESCANSO QUE SE LLEVA LA COPIA, con de dónde sale.
 *
 * Va al lado de la estructura y no dentro porque `WorkoutStructure` guarda
 * números y no procedencias. Quien copia tiene derecho a saber si el `C/1’45"`
 * que va a pegar en el reloj de su atleta lo escribió él o lo dedujimos
 * nosotros del ritmo del nivel.
 */
export interface DescansoDeLaCasilla {
  /**
   * SU notación, la misma cadena que pinta la casilla: `C/1’45"`, `C/≈55"`,
   * `r=15"`, `r≈67 m`, `r≥33 m`. Sale de `notacionDeDescanso`, no de una
   * reconstrucción parecida.
   */
  notacion: string;
  /**
   * La marca MÁS DÉBIL de las que lleva la casilla. En una compuesta con una
   * salida suya y otra deducida (`C/1’45" + C/≈55"`) vale `C/≈`: lo que se
   * afirma del conjunto no puede ser más fuerte que su parte más floja.
   */
  marca: MarcaDeDescanso;
  /** `true` solo si TODOS los números los escribió él (marca `C/` o `r=`). */
  suyo: boolean;
}

export interface EntradaDeCasilla {
  casilla: CasillaDeRejilla;
  /** La zona de la celda: `"Z4"`. Va tal cual al `target.zone`. */
  zona: string;
  /** La unidad de la celda: metros o segundos. Decide `distance_m` vs `duration_s`. */
  unidad: "m" | "s";
  /**
   * La métrica OBSERVADA en la semilla de la celda, si la trae. `null`/ausente
   * = no se sabe, y entonces no se pone ninguna. Ver el docblock del módulo.
   */
  metrica?: MetricaDeZona | null;
  /**
   * Los rasgos de la FILA de esta casilla, que son los que deciden la marca del
   * descanso. Ausente = no se sabe con qué autoridad está escrito, y entonces
   * se marca con lo más flojo (`r≥`, un mínimo) en vez de con lo más fuerte:
   * en la duda, nunca se atribuye un número a quien no lo escribió.
   *
   * No hace falta para las SALIDAS: ahí la autoridad la trae la propia casilla
   * en `salidasSuyas`, pieza a pieza.
   */
  rasgos?: RasgosDeDescanso;
}

/**
 * El resultado, con el fallo NOMBRADO. Un `null` mudo no vale: si una casilla no
 * se puede convertir, la pantalla tiene que poder decir por qué sin que nadie
 * abra el depurador — es la misma regla que ya rige `PeldanoEnLaMatriz.motivo`.
 */
export type EstructuraDeCasilla =
  | {
      ok: true;
      estructura: WorkoutStructure;
      /**
       * El descanso que va DENTRO de la estructura, con su marca — o `null`
       * cuando la casilla no trae ninguno y por tanto no se ha escrito nada.
       * Un `null` aquí significa «esta casilla no lo tiene», nunca «no se sabe»:
       * eso último se dice con la marca `r≥`.
       */
      descanso: DescansoDeLaCasilla | null;
    }
  | { ok: false; motivo: string };

/* -------------------------------------------------------------------------- */
/* La conversión                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Las partes de una casilla, en el ORDEN EN QUE ÉL LAS LEE: la pieza larga
 * primero y la corta después, igual que `notacionDeCasilla` las escribe. El
 * texto que copia y el texto que ve tienen que decir lo mismo, y en el mismo
 * orden — si no, al pegarlo tendría que comprobar a mano que es su entreno.
 *
 * Una uniforme es el caso de UNA parte, no un caso distinto. Tener un solo
 * camino es lo que impide que la compuesta vuelva a quedarse a medias mientras
 * la uniforme sigue bien: ese fue exactamente el defecto.
 */
function partesDeLaCasilla(
  casilla: CasillaDeRejilla,
): Array<{ reps: number; piece: number; segunda: boolean }> {
  const partes = [{ reps: casilla.reps, piece: casilla.piece, segunda: false }];
  if (casilla.segunda) {
    partes.push({ reps: casilla.segunda.reps, piece: casilla.segunda.piece, segunda: true });
  }
  return partes;
}

/**
 * CUÁNTOS TROZOS tiene una casilla, las dos partes contadas. Un `1x150 + 6x100`
 * son siete, aunque su `reps` valga 1.
 *
 * Es la vara de «¿falta descanso aquí?», y la comparten la conversión y el
 * aviso a propósito: mirar dos cosas distintas para responder a la misma
 * pregunta es lo que dejó **831 casillas compuestas sin aviso** (medido el
 * 2026-08-18), justo las que más volumen llevan fuera de la primera serie.
 */
function trozosDeLaCasilla(casilla: CasillaDeRejilla): number {
  return (casilla.reps ?? 0) + (casilla.segunda?.reps ?? 0);
}

/**
 * EL `rest` QUE PIDE ESTA CASILLA, o `null` si no pide ninguno.
 *
 * Mismo orden de precedencia que `notacionDeDescanso`, y no por casualidad: lo
 * que se copia y lo que se ve tienen que salir de la misma decisión. Primero el
 * descanso que él escribe en TIEMPO (su `18x50Z4 r=8"` con el trabajo en
 * metros, que no se redondea ni se pasa a metros), y si no lo hay, el de la
 * unidad del trabajo.
 *
 * La SALIDA no entra aquí: un ciclo va a `send_off_s` y quien llama ya lo ha
 * resuelto antes de preguntar por esto.
 *
 * Con UN solo trozo en toda la casilla devuelve `null`: no hay «entre
 * repeticiones» que rellenar, y un `1x48'` es el tramo continuo que dice ser.
 */
function pasoDeDescanso(
  casilla: CasillaDeRejilla,
  unidad: "m" | "s",
  /** La zona del TRABAJO. Ver `zonaDelDescanso`. */
  zonaDeTrabajo: string,
): Step | null {
  if (trozosDeLaCasilla(casilla) <= 1) return null;
  const target = zonaDelDescanso(zonaDeTrabajo);
  const segundos = casilla.descansoSegundos ?? 0;
  if (Number.isFinite(segundos) && segundos > 0) {
    return { type: "rest", duration_s: descansoEnSuRejilla(segundos), ...target };
  }
  // Y su espejo: el que él escribe en METROS con el trabajo en tiempo. Va en
  // metros y no se traduce, por lo mismo que el de arriba no se traduce a
  // metros. Ver `MatrixCell.descansoMetros`.
  const metros = casilla.descansoMetros ?? 0;
  if (Number.isFinite(metros) && metros > 0) {
    return { type: "rest", distance_m: Math.round(metros), ...target };
  }
  const cantidad = casilla.descanso ?? 0;
  if (!Number.isFinite(cantidad) || cantidad <= 0) return null;
  return unidad === "s"
    ? { type: "rest", duration_s: descansoEnSuRejilla(cantidad), ...target }
    : { type: "rest", distance_m: cantidad, ...target };
}

/**
 * LA ZONA QUE LLEVA UN `rest` COPIADO — la de recuperación, o ninguna cuando el
 * trabajo ya va en ella.
 *
 * Es la misma decisión que toma `notacionDeDescanso` para escribirla, y por el
 * mismo motivo que todo lo demás en este módulo: lo que se copia y lo que se ve
 * salen de la misma decisión o acaban diciendo cosas distintas del mismo
 * descanso. Y el árbol que sale es EL MISMO que el parser saca de su notación:
 * su `10+8+6+4+2’Z3 r=3’Z1` se lee como `rest 180 s @ Z1`, con la zona dentro
 * del `target`, no como un hueco mudo.
 */
function zonaDelDescanso(zonaDeTrabajo: string): { target?: Target } {
  return zonaDeTrabajo.trim().toUpperCase() === ZONA_DE_RECUPERACION
    ? {}
    : { target: { zone: ZONA_DE_RECUPERACION } };
}

/**
 * EL `rest` ENTRE BLOQUES, o `null` si esta casilla no lleva ninguno.
 *
 * Va en la unidad de la celda y sin traducir, igual que el de la serie: su
 * `R=200Z1` de natación son metros y su `r=3’Z1` de carrera son segundos, y cada
 * uno se escribe donde nació. Aquí no hay el caso de `descansoSegundos` —el
 * descanso en tiempo dentro de una serie en metros— porque la recuperación
 * entre bloques la mide `recuperacionEntreBloques` ya en la unidad del trabajo.
 */
function pasoEntreBloques(
  casilla: CasillaDeRejilla,
  unidad: "m" | "s",
  zonaDeTrabajo: string,
): Step | null {
  const cantidad = casilla.entreBloques ?? 0;
  if (!Number.isFinite(cantidad) || cantidad <= 0) return null;
  const target = zonaDelDescanso(zonaDeTrabajo);
  return unidad === "s"
    ? { type: "rest", duration_s: descansoEnSuRejilla(cantidad), ...target }
    : { type: "rest", distance_m: Math.round(cantidad), ...target };
}

/**
 * El VOLUMEN que de verdad lleva un árbol de pasos: cada `repeat` multiplica lo
 * que cuelga de él. Es la vara de la guarda — la que caza que la estructura
 * salga corta.
 *
 * Los `rest` NO cuentan: una casilla es volumen EN ZONA, y el descanso que
 * ahora sí viaja (ver el docblock del módulo) no es trabajo. Que la guarda
 * siguiera cuadrando al meter el descanso es justo lo que prueba que se ha
 * añadido recuperación y no volumen de más.
 */
function volumenDeLosPasos(steps: ReadonlyArray<Step>, unidad: "m" | "s"): number {
  let total = 0;
  for (const step of steps) {
    if (step.type === "repeat") {
      total += (step.reps ?? 1) * volumenDeLosPasos(step.children ?? [], unidad);
      continue;
    }
    if (step.type !== "interval") continue;
    total += (unidad === "m" ? step.distance_m : step.duration_s) ?? 0;
  }
  return total;
}

/**
 * La casilla como `WorkoutStructure`:
 *
 *   `6x8'`          →  `repeat(6) { interval 480 s @ Z4 }`
 *   `1x48'`         →  `interval 2880 s @ Z4`             ← sin `repeat`, ver abajo
 *   `4x50 + 4x25`   →  `repeat(4){ 50 m } , repeat(4){ 25 m }`
 *
 * **`reps === 1` no se envuelve.** Un `repeat` de una repetición es ruido: el
 * árbol queda con un nodo que no repite nada, y los dos formateadores lo
 * imprimen peor (`1x 48' @ Z4` en TrainingPeaks, y un bloque `1x` suelto en
 * intervals.icu). La fila más continua de cada rejilla es exactamente ese caso
 * —`1x48'Z4`, `1x60'Z4`— así que no es un borde raro, es media columna. Y en
 * las compuestas pasa a cada rato en cualquiera de las dos partes: su
 * `8x100 + 1x50` son ocho repeticiones y un cien pelado.
 *
 * **Las dos partes van SEGUIDAS, no anidadas.** `4x50 + 4x25` son dos series
 * consecutivas, no una serie de series: en TrainingPeaks salen dos líneas y en
 * intervals.icu dos bloques `4x`, que es como se escriben ahí a mano. Anidarlas
 * sería inventar una estructura que él no ha escrito.
 *
 * El resultado se valida con `isValidStructure` antes de devolverlo. No es
 * ceremonia: `stepSchema` exige `distance_m` XOR `duration_s` y `reps` entero
 * ≥ 1, y una casilla con números raros produciría un árbol que los formateadores
 * imprimirían a medias, en silencio.
 */
export function casillaAEstructura(entrada: EntradaDeCasilla): EstructuraDeCasilla {
  const { casilla, zona, unidad, metrica } = entrada;

  for (const parte of partesDeLaCasilla(casilla)) {
    // El «en la segunda serie» no es decoración: sin él, una casilla compuesta
    // con la segunda parte rota daría un motivo indistinguible del de la
    // primera y no habría por dónde mirar.
    const donde = parte.segunda ? "En la segunda serie, " : "";
    if (!Number.isInteger(parte.reps) || parte.reps < 1) {
      return {
        ok: false,
        motivo:
          `${donde}${parte.reps} no es un número de repeticiones: hace falta un entero de 1 para arriba.`,
      };
    }
    if (!Number.isFinite(parte.piece) || parte.piece <= 0) {
      return {
        ok: false,
        motivo:
          `${donde}cada repetición mide ${parte.piece}, y tiene que medir más que cero ${unidad === "m" ? "metros" : "segundos"}.`,
      };
    }
  }

  const zonaLimpia = zona.trim();
  if (zonaLimpia.length === 0) {
    return {
      ok: false,
      motivo:
        "Esa casilla no trae zona: sin zona no se sabe a qué intensidad se hace.",
    };
  }

  // La métrica solo entra si de verdad se ha observado. Ver el docblock.
  const target: Target = metrica ? { zone: zonaLimpia, metric: metrica } : { zone: zonaLimpia };

  const partes = partesDeLaCasilla(casilla);

  /* ── LA SALIDA, PARTE A PARTE — Y ENTERA O NADA ────────────────────────────
     `salidasDeCasilla` emite una salida POR PIEZA, así que en una compuesta
     vienen dos. Si vinieran menos que partes, aplicarlas por índice dejaría la
     segunda serie sin su ciclo y el texto copiado saldría con la mitad del
     reloj puesto — un dato parcial servido como si fuera el dato, que es
     exactamente lo que la guarda de volumen vino a impedir un piso más abajo.
     Así que o cubren todas las partes o no se usa ninguna, y se dice. */
  const salidas = casilla.salidas ?? [];
  if (salidas.length > 0 && salidas.length !== partes.length) {
    return {
      ok: false,
      motivo:
        `No se puede copiar ${notacionDeCasilla(casilla, zonaLimpia, unidad)}: trae ${salidas.length} ` +
        `${salidas.length === 1 ? "salida" : "salidas"} para ${partes.length} series, y copiarla dejaría una sin su ciclo.`,
    };
  }
  const salidaValida = (s: number | undefined): s is number =>
    typeof s === "number" && Number.isFinite(s) && s > 0;

  /* ── LOS BLOQUES (2026-08-27) ──────────────────────────────────────────────
     Con `bloques > 1` la estructura se envuelve en un `repeat(bloques)` y las
     repeticiones que van DENTRO son las de un bloque: su `3x(4x1’Z7 r=2’)r=3’Z1`
     es `repeat(3){ repeat(4){ 1’, r=2’ }, r=3’ }`, no doce repeticiones sueltas.

     Es la MISMA división que hace `notacionDeCasilla` para escribirla, y con la
     misma guarda (`divideEnBloques`): lo que se copia y lo que se ve tienen que
     ser el mismo entreno. Una casilla que no divide se copia plana, exactamente
     igual que se escribe plana. */
  const bloques = divideEnBloques(casilla, casilla.bloques ?? 1) ? (casilla.bloques ?? 1) : 1;

  const steps: Step[] = [];
  for (const [i, parte] of partes.entries()) {
    const salida = salidas.length > 0 ? salidas[i] : undefined;
    const repeticion: Step = {
      type: "interval",
      ...(unidad === "s" ? { duration_s: parte.piece } : { distance_m: parte.piece }),
      target,
      // EL CICLO NO ES UN DESCANSO. Va a `send_off_s`, que es el campo que el
      // modelo tiene para eso y que los dos formateadores ya imprimen (`c/1'45"`).
      // Convertirlo a un `rest` sería inventarse una resta —el descanso es lo
      // que sobra tras nadar la repetición— y encima escribirla en una notación
      // que él reserva para otra cosa.
      ...(salidaValida(salida) ? { send_off_s: Math.round(salida) } : {}),
    };
    // EL DESCANSO VA ENTRE TROZOS. Con un solo trozo en toda la casilla no hay
    // «entre», y por eso `1x48'` sale como el tramo continuo que es. Es la misma
    // condición que usa `avisoDeCasillaSinDescanso`, y comparten motivo: mirar
    // dos cosas distintas para decidir si falta descanso fue el defecto que dejó
    // 831 casillas compuestas sin aviso.
    const descansoDelTrozo = salidaValida(salida)
      ? null
      : pasoDeDescanso(casilla, unidad, zonaLimpia);
    const hijos: Step[] = descansoDelTrozo ? [repeticion, descansoDelTrozo] : [repeticion];
    const repes = parte.reps / bloques;
    if (repes === 1) steps.push(...hijos);
    else steps.push({ type: "repeat", reps: repes, children: hijos });
  }

  // Y la recuperación ENTRE bloques, dentro del `repeat` que los repite: va una
  // vez por bloque, que es literalmente lo que dice el eje.
  const pasos: Step[] =
    bloques > 1
      ? [
          {
            type: "repeat",
            reps: bloques,
            children: (() => {
              const entre = pasoEntreBloques(casilla, unidad, zonaLimpia);
              return entre ? [...steps, entre] : steps;
            })(),
          },
        ]
      : steps;

  const estructura: WorkoutStructure = { version: 1, steps: pasos };
  const notacion = notacionDeCasilla(casilla, zonaLimpia, unidad);

  if (!isValidStructure(estructura)) {
    return {
      ok: false,
      motivo: `No se puede copiar ${notacion}: la app no sabe construir esa forma.`,
    };
  }

  /* ── LA GUARDA ──────────────────────────────────────────────────────────
     Lo copiado tiene que sumar lo que la casilla enseña. Esta comprobación es
     la que faltaba: durante semanas las 2.414 casillas compuestas del catálogo
     copiaron menos de lo que decían, y como nadie sumaba, nadie se enteró.
     Aquí no se «arregla» redondeando ni se completa con nada inventado — se
     dice, con las dos cifras, y el entrenador decide. */
  const llevado = volumenDeLosPasos(pasos, unidad);
  if (!Number.isFinite(casilla.volume) || Math.abs(llevado - casilla.volume) > 1e-6) {
    return {
      ok: false,
      motivo:
        `No se puede copiar ${notacion}: sale de ${notacionDeVolumen(llevado, unidad)} y la casilla ` +
        `marca ${notacionDeVolumen(casilla.volume, unidad)}.`,
    };
  }

  return { ok: true, estructura, descanso: descansoDeLaCasilla(entrada) };
}

/* -------------------------------------------------------------------------- */
/* De dónde sale el descanso que se copia                                      */
/* -------------------------------------------------------------------------- */

/**
 * LA MARCA MÁS DÉBIL de las que lleva la casilla.
 *
 * En una compuesta con una salida suya y otra deducida —`C/1’45" + C/≈55"`,
 * que es un caso corriente en cuanto una de las dos piezas no está en su
 * vocabulario de la celda— lo que se puede afirmar del CONJUNTO no puede ser
 * más fuerte que su parte más floja. Decir «este descanso es tuyo» de un par
 * donde la mitad la dedujimos nosotros es exactamente la clase de media verdad
 * que la marca `≈` existe para impedir.
 *
 * El orden va de más fuerte a más flojo: `r=` y `C/` son el dato; `r≈` y `C/≈`
 * están deducidos del ritmo del NIVEL; `r≥` es un mínimo y por eso es el suelo.
 */
function marcaMasDebil(marcas: readonly MarcaDeDescanso[]): MarcaDeDescanso {
  const fuerza: Record<MarcaDeDescanso, number> = {
    "r=": 3,
    "C/": 3,
    "r≈": 2,
    "C/≈": 2,
    "r≥": 1,
  };
  return marcas.reduce((peor, m) => (fuerza[m] < fuerza[peor] ? m : peor), marcas[0]!);
}

/**
 * EL DESCANSO QUE SE LLEVA LA COPIA, CON SU PROCEDENCIA — o `null` si la
 * casilla no trae ninguno.
 *
 * La cadena la escribe `notacionDeDescanso` (`lib/workouts/cell-matrix.ts`), la
 * MISMA que pinta la rejilla: si aquí se reescribiera, el texto del botón y el
 * de la casilla acabarían diciendo cosas distintas del mismo número, que es la
 * divergencia silenciosa que este repositorio ya pagó con las dos tolerancias
 * de volumen. Aquí solo se decide la MARCA, que la notación lleva embebida y
 * quien copia necesita suelta.
 *
 * ── SIN RASGOS, SE MARCA CON LO MÁS FLOJO ──────────────────────────────────
 * Los rasgos de la fila son opcionales, y sin ellos no hay forma de saber si la
 * cuenta está entera ni si salió del ritmo. En la duda se marca `r≥` —un
 * mínimo— y nunca `r=`: atribuirle un número que no se sabe si escribió él es
 * el error que no se puede cometer en esta dirección. Con las SALIDAS no pasa:
 * ahí la autoridad viaja en la propia casilla (`salidasSuyas`), pieza a pieza.
 */
function descansoDeLaCasilla(entrada: EntradaDeCasilla): DescansoDeLaCasilla | null {
  const { casilla, unidad, rasgos } = entrada;

  const salidas = casilla.salidas ?? [];
  if (salidas.length > 0) {
    const suyas = casilla.salidasSuyas ?? [];
    const marcas: MarcaDeDescanso[] = salidas.map((_, i) => (suyas[i] === true ? "C/" : "C/≈"));
    const notacion = notacionDeDescanso(casilla, rasgosOSuelo(rasgos), unidad, entrada.zona);
    if (notacion === null) return null;
    return { notacion, marca: marcaMasDebil(marcas), suyo: marcas.every((m) => m === "C/") };
  }

  // Sin salida y sin descanso escrito no hay nada que decir. Ojo: se pregunta
  // por el PASO, no por los campos sueltos, para que un `1x48'` —un trozo, sin
  // «entre»— no anuncie un descanso que la estructura no lleva.
  if (pasoDeDescanso(casilla, unidad, entrada.zona) === null) return null;

  const r = rasgosOSuelo(rasgos);
  const notacion = notacionDeDescanso(casilla, r, unidad, entrada.zona);
  if (notacion === null) return null;
  // LA MARCA SE LEE DE LA PROPIA NOTACIÓN, no se vuelve a decidir aquí.
  //
  // Se decidía aparte —`!descansoCompleto ? "r≥" : ...`— y era una segunda copia
  // de la misma regla. Dejó de coincidir el 2026-08-29, cuando la recuperación
  // que él escribe en la OTRA unidad pasó a escribirse con `r=`: la cuenta en la
  // unidad del trabajo sigue incompleta (`descansoCompleto` false) pero el
  // número que se copia es exactamente el suyo, así que la notación pone `r=`
  // y esto ponía `r≥`. El mismo descanso con dos procedencias distintas según a
  // quién se le pregunte es la divergencia que este módulo lleva avisada de
  // punta a punta; ahora hay una sola decisión y ésta la lee.
  const marca: MarcaDeDescanso = notacion.startsWith("r≥")
    ? "r≥"
    : notacion.startsWith("r≈")
      ? "r≈"
      : "r=";
  return { notacion, marca, suyo: marca === "r=" };
}

/** Los rasgos, o el suelo: sin saberlo, un descanso es un MÍNIMO. Ver arriba. */
function rasgosOSuelo(rasgos: RasgosDeDescanso | undefined): {
  descansoCompleto: boolean;
  descansoDerivado: boolean;
} {
  return {
    descansoCompleto: rasgos?.descansoCompleto === true,
    descansoDerivado: rasgos?.descansoDerivado === true,
  };
}

/* -------------------------------------------------------------------------- */
/* El aviso: esta casilla no lleva descanso                                    */
/* -------------------------------------------------------------------------- */

/**
 * EL AVISO, en su notación y con el número concreto de ESA casilla:
 *
 *   `sin descanso: sale como 48' seguidos en Z4`
 *
 * Corto a propósito. La rejilla lo pinta dentro de cada casilla, y la lección ya
 * está pagada en `cell-matrix-panel.tsx`: enumerar ahí el vocabulario entero
 * repetía trece veces el mismo texto y tapaba la tabla, que es lo único que él
 * viene a mirar. Así que la casilla lleva la marca con SU cifra y la frase
 * entera —qué hacer con ello— vive una sola vez en la leyenda de debajo,
 * visible sin pasar el ratón.
 *
 * ── AHORA CALLA MUCHO MÁS, PORQUE YA CASI NUNCA ES VERDAD ──────────────────
 * Devuelve `null` en cuanto la casilla TRAE descanso —salida, `r=` en tiempo o
 * en la unidad del trabajo—, porque desde el 2026-08-22 eso se copia. Seguir
 * avisando de que «el descanso lo pones tú en el destino» cuando el descanso va
 * dentro sería mentir en la dirección contraria: el entrenador lo escribiría
 * dos veces.
 *
 * Y sigue devolviendo `null` con una sola repetición: ahí no falta ningún
 * descanso, un `1x48'` ES un tramo continuo y se exporta tal cual. La condición
 * puede ser falsa, y tiene que poder serlo.
 *
 * ── SE CUENTAN LOS TROZOS DE LAS DOS PARTES ─────────────────────────────────
 * Un `1x150 + 6x100` tiene siete trozos y seis huecos de descanso sin escribir,
 * pero su `reps` vale 1. Mirando solo la primera parte el aviso NO salía:
 * medido el 2026-08-18 sobre el catálogo entero, **831 casillas compuestas**
 * —de 2.414— se quedaban sin él. Eran justo las peores: las que más volumen
 * llevan fuera de la primera serie.
 */
export function avisoDeCasillaSinDescanso(entrada: EntradaDeCasilla): string | null {
  const { casilla, zona, unidad } = entrada;
  const trozos = trozosDeLaCasilla(casilla);
  if (!Number.isFinite(trozos) || trozos <= 1) return null;
  // El descanso YA VIAJA. Avisar de su ausencia mirando la casilla es lo que se
  // hacía cuando de verdad no viajaba; hoy hay que preguntárselo a lo que se va
  // a copiar, que es lo único que responde a la pregunta de verdad.
  if (descansoDeLaCasilla(entrada) !== null) return null;
  return `sin descanso: sale como ${notacionDeVolumen(casilla.volume, unidad)} seguidos en ${zona.trim()}`;
}

/* -------------------------------------------------------------------------- */
/* De dónde sale la métrica: de SU entreno, no de la disciplina                */
/* -------------------------------------------------------------------------- */

/**
 * El primer `target.metric` que aparece en el árbol de una estructura, o
 * `undefined` si no hay ninguno (o si el jsonb no es una estructura válida).
 *
 * Se recorre en PREORDEN —el nodo antes que sus hijos, y los hijos en orden— y
 * dentro de cada nodo se mira `target`, luego `ramp_from` y luego `ramp_to`: una
 * rampa no tiene `target` propio, así que su métrica solo vive en los extremos y
 * saltársela sería no encontrar lo que sí está escrito.
 *
 * Lo llama la server action de la rejilla sobre la estructura de la SEMILLA, que
 * es el entreno del que nace la celda y el único de la pantalla que trae la
 * métrica ya parseada (`PZ4` → `{ zone: "Z4", metric: "power" }`). No se busca
 * en todos los peldaños ni se vota entre ellos: la semilla es la referencia de
 * la que se construye todo lo demás en esta rejilla, y mezclar peldaños abriría
 * la puerta a que dos entrenos suyos discrepen y algo decida por él.
 */
export function metricaDeLaEstructura(structure: unknown): MetricaDeZona | undefined {
  if (!isValidStructure(structure)) return undefined;
  return primeraMetrica(structure.steps);
}

function primeraMetrica(steps: ReadonlyArray<Step>): MetricaDeZona | undefined {
  for (const step of steps) {
    const propia = step.target?.metric ?? step.ramp_from?.metric ?? step.ramp_to?.metric;
    if (propia) return propia;
    if (step.children && step.children.length > 0) {
      const deLosHijos = primeraMetrica(step.children);
      if (deLosHijos) return deLosHijos;
    }
  }
  return undefined;
}
