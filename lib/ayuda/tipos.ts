/**
 * tipos.ts — EL FORMATO de una tarea de ayuda («¿Qué quieres hacer?»).
 *
 * Una tarea es un paso a paso SOBRE la app real: cada paso resalta un elemento
 * marcado con `data-ayuda="<donde>"` y dice una frase. La pintan
 * `components/ayuda/` (botón, panel y motor); las tareas viven como datos en
 * `lib/ayuda/tareas-*.ts`, una por sección, y se juntan en `tareas.ts`.
 *
 * Que no se rompan en silencio: `selectores.test.ts` comprueba con `git grep`
 * que cada `donde` existe en el código.
 */

export type SeccionDeAyuda = "atletas" | "periodizacion" | "reloj";

export const SECCIONES_DE_AYUDA: ReadonlyArray<{ clave: SeccionDeAyuda; titulo: string }> = [
  { clave: "atletas", titulo: "Atletas" },
  { clave: "periodizacion", titulo: "Periodización y grupo" },
  { clave: "reloj", titulo: "Reloj e intervals.icu" },
];

export interface PasoDeAyuda {
  /**
   * El valor de `data-ayuda` del elemento a resaltar. Si hay varios en
   * pantalla (una fila por atleta), se resalta el primero visible.
   */
  donde: string;
  /** Una línea, tuteando al entrenador. Sin párrafos. */
  frase: string;
  /**
   * `"toque"` (por defecto): avanza solo cuando toca el elemento.
   * `"siguiente"`: no avanza al tocar (un campo que rellenar); solo con
   * «Siguiente». En los dos casos «Siguiente» está siempre a mano.
   */
  avanza?: "toque" | "siguiente";
  /**
   * Hay pantallas en las que el elemento no sale (el botón que solo aparece
   * si falta algo). `true`: si no sale en un momento, el paso se salta solo.
   * Sin él, el paso espera y deja seguir con «Siguiente».
   */
  opcional?: boolean;
}

export interface TareaDeAyuda {
  /** Estable y único: `<seccion>-<verbo>-<cosa>`. */
  id: string;
  seccion: SeccionDeAyuda;
  /** Lo que el entrenador quiere hacer, como lo diría él. */
  titulo: string;
  /** La ruta donde empieza. Si está en otra pantalla, se le lleva aquí primero. */
  empieza: string;
  /**
   * Patrones de las pantallas donde esta tarea sale PRIMERO en el panel
   * (`/athletes/[id]` casa con cualquier atleta). Por defecto, `[empieza]`.
   */
  pantallas?: string[];
  /** Palabras extra para el buscador (sinónimos suyos). */
  palabras?: string[];
  pasos: PasoDeAyuda[];
}
