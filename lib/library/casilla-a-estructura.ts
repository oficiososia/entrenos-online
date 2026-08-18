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
 * ── LO QUE LA CASILLA NO TIENE: EL DESCANSO ─────────────────────────────────
 * Una casilla del esqueleto es la FORMA (`N × pieza`) y nada más — el propio
 * `MatrixCell` lo dice: «la FORMA, sin el descanso (que es doctrina)». Al pasar
 * eso a estructura, un `6x8'` se convierte en seis intervalos pegados sin
 * recuperación entre medias, o sea 48' seguidos en Z4: un entreno imposible.
 *
 * NO se rellena con un descanso inventado. Su piso de descanso depende de la
 * zona, la disciplina y el nivel, y meter aquí un `r=2'` cualquiera sería
 * escribir doctrina que él no ha dictado. Lo que se hace es AVISAR —ver
 * `avisoDeCasillaSinDescanso`— y dejarle copiar igual. Regla suya, literal: «si
 * un entreno no se puede exportar de forma ejecutable, la pantalla tiene que
 * DECIRLO antes de dejar copiar, no publicar un entreno imposible en silencio.
 * Eso es un aviso, no un veto: él decide».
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

import { notacionDeCasilla, notacionDeVolumen } from "@/lib/workouts/cell-matrix";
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
}

/** La métrica de una zona, sin el `undefined` que ya modela el opcional. */
export type MetricaDeZona = NonNullable<Target["metric"]>;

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
}

/**
 * El resultado, con el fallo NOMBRADO. Un `null` mudo no vale: si una casilla no
 * se puede convertir, la pantalla tiene que poder decir por qué sin que nadie
 * abra el depurador — es la misma regla que ya rige `PeldanoEnLaMatriz.motivo`.
 */
export type EstructuraDeCasilla =
  | { ok: true; estructura: WorkoutStructure }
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
 * El VOLUMEN que de verdad lleva un árbol de pasos: cada `repeat` multiplica lo
 * que cuelga de él. Es la vara de la guarda — la que caza que la estructura
 * salga corta.
 *
 * Los `rest` no cuentan, y aquí ni siquiera existen: una casilla es volumen EN
 * ZONA y el descanso no se inventa (ver `avisoDeCasillaSinDescanso`).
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

  const steps: Step[] = [];
  for (const parte of partesDeLaCasilla(casilla)) {
    const repeticion: Step = {
      type: "interval",
      ...(unidad === "s" ? { duration_s: parte.piece } : { distance_m: parte.piece }),
      target,
    };
    if (parte.reps === 1) steps.push(repeticion);
    else steps.push({ type: "repeat", reps: parte.reps, children: [repeticion] });
  }

  const estructura: WorkoutStructure = { version: 1, steps };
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
  const llevado = volumenDeLosPasos(steps, unidad);
  if (!Number.isFinite(casilla.volume) || Math.abs(llevado - casilla.volume) > 1e-6) {
    return {
      ok: false,
      motivo:
        `No se puede copiar ${notacion}: sale de ${notacionDeVolumen(llevado, unidad)} y la casilla ` +
        `marca ${notacionDeVolumen(casilla.volume, unidad)}.`,
    };
  }

  return { ok: true, estructura };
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
 * Devuelve `null` cuando la casilla es de una sola repetición: ahí no falta
 * ningún descanso, un `1x48'` ES un tramo continuo y se exporta tal cual. La
 * condición puede ser falsa, y tiene que poder serlo.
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
  const trozos = (casilla.reps ?? 0) + (casilla.segunda?.reps ?? 0);
  if (!Number.isFinite(trozos) || trozos <= 1) return null;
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
