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
 * Este módulo es el puente, y es LO ÚNICO que hace: traduce una casilla
 * (`reps × pieza`, más la zona y la unidad de la celda) al modelo compartido de
 * `lib/workouts/structure.ts`. De ahí para adelante formatean los dos módulos
 * que YA existen —`structureToTrainingPeaksLaps` y `stepsToIcuWorkoutText`—,
 * que es justo lo que se buscaba: aquí NO se inventa un tercer formato. Un
 * formateador nuevo sería otra notación divergente que mantener, y este
 * repositorio ya pagó esa factura con las dos tolerancias de volumen.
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
 * Se importa la notación del entrenador (`notacionDeDosis`/`notacionDeVolumen`)
 * en vez de reescribirla: es la misma razón por la que esas dos funciones viven
 * allí y no en el panel. No añade nada al bundle del cliente —el panel ya
 * importa ese módulo— y evita que el aviso hable de `2880 s` mientras la
 * casilla de al lado dice `48'`.
 */

import { notacionDeDosis, notacionDeVolumen } from "@/lib/workouts/cell-matrix";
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
  /** Nº de repeticiones. */
  reps: number;
  /** Metros (o segundos) de cada repetición. */
  piece: number;
  /** Volumen real de la casilla = `reps × piece`. Es lo que sale en el aviso. */
  volume: number;
  /** Desviación relativa respecto al volumen de su columna. No se usa aquí. */
  volumeDeviation: number;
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
 * La casilla como `WorkoutStructure`:
 *
 *   `6x8'`  →  `repeat(6) { interval 480 s @ Z4 }`
 *   `1x48'` →  `interval 2880 s @ Z4`     ← sin `repeat`, ver abajo
 *
 * **`reps === 1` no se envuelve.** Un `repeat` de una repetición es ruido: el
 * árbol queda con un nodo que no repite nada, y los dos formateadores lo
 * imprimen peor (`1x 48' @ Z4` en TrainingPeaks, y un bloque `1x` suelto en
 * intervals.icu). La fila más continua de cada rejilla es exactamente ese caso
 * —`1x48'Z4`, `1x60'Z4`— así que no es un borde raro, es media columna.
 *
 * El resultado se valida con `isValidStructure` antes de devolverlo. No es
 * ceremonia: `stepSchema` exige `distance_m` XOR `duration_s` y `reps` entero
 * ≥ 1, y una casilla con números raros produciría un árbol que los formateadores
 * imprimirían a medias, en silencio.
 */
export function casillaAEstructura(entrada: EntradaDeCasilla): EstructuraDeCasilla {
  const { casilla, zona, unidad, metrica } = entrada;
  const { reps, piece } = casilla;

  if (!Number.isInteger(reps) || reps < 1) {
    return {
      ok: false,
      motivo:
        `Esa casilla dice ${reps} repeticiones, y eso no es un número de repeticiones: hace falta un ` +
        `entero de 1 para arriba. No se copia una forma que no se puede hacer.`,
    };
  }

  if (!Number.isFinite(piece) || piece <= 0) {
    return {
      ok: false,
      motivo:
        `Cada repetición de esa casilla mide ${piece}, y una repetición tiene que medir más que cero ` +
        `${unidad === "m" ? "metros" : "segundos"}.`,
    };
  }

  const zonaLimpia = zona.trim();
  if (zonaLimpia.length === 0) {
    return {
      ok: false,
      motivo:
        "Esa casilla no trae zona, y sin zona lo copiado no diría a qué intensidad se hace: llegaría al " +
        "destino como un rato de nada en particular.",
    };
  }

  // La métrica solo entra si de verdad se ha observado. Ver el docblock.
  const target: Target = metrica ? { zone: zonaLimpia, metric: metrica } : { zone: zonaLimpia };

  const repeticion: Step = {
    type: "interval",
    ...(unidad === "s" ? { duration_s: piece } : { distance_m: piece }),
    target,
  };

  const steps: Step[] =
    reps === 1 ? [repeticion] : [{ type: "repeat", reps, children: [repeticion] }];

  const estructura: WorkoutStructure = { version: 1, steps };

  if (!isValidStructure(estructura)) {
    return {
      ok: false,
      motivo:
        `La estructura de ${reps}x${notacionDeDosis(piece, unidad)}${zonaLimpia} no pasa la validación del ` +
        `modelo de entreno. Es un fallo de este código, no de tu celda — y antes de copiar algo a medias, ` +
        `no se copia.`,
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
 */
export function avisoDeCasillaSinDescanso(entrada: EntradaDeCasilla): string | null {
  const { casilla, zona, unidad } = entrada;
  if (!Number.isFinite(casilla.reps) || casilla.reps <= 1) return null;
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
