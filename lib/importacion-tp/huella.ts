/**
 * LA HUELLA DE UNA FILA DE TRAININGPEAKS — lo que hace que importar dos veces
 * lo mismo no lo duplique.
 *
 * Una fila del `workouts.csv` no trae identificador, hora ni nada único. Lo
 * que la identifica es (atleta, día, tipo, título normalizado, orden): el
 * «orden» es la posición de esa fila entre las que, EN SU FICHERO, comparten
 * día, tipo y título. Sin el orden, dos sesiones del mismo deporte con el mismo
 * título el mismo día (medido: 5 y 10 combinaciones repetidas dentro de un
 * fichero) serían una sola; con él, son dos huellas distintas.
 *
 * Lo que resuelve, medido sobre los exports reales de 12 meses:
 *   · una copia «(1)» de la misma descarga → todas sus filas repetidas;
 *   · el día frontera (1-jul) que sale en las dos descargas contiguas → una
 *     sola vez (2 filas idénticas);
 *   · una doble sesión legítima → dos huellas.
 *
 * Lo llaman `pasada-en-seco.ts`, el que escribe lo hecho (`sesiones-core.ts`:
 * `trainingpeaks_activities.huella`, único por atleta) y el que escribe lo
 * planificado (`planificadas-core.ts`: `corpus_sesiones.huella`, con el
 * SEUDÓNIMO del atleta en lugar de su id, único por perfil).
 *
 * Límite conocido: si el entrenador cambia el título de una sesión en TP entre
 * dos descargas, la huella cambia y la fila entraría otra vez. No hay
 * identificador con el que evitarlo.
 *
 * Puro.
 */

import type { FilaTp } from "./filas";

/** El título más largo que entra en la huella (el resto no distingue nada y alarga el índice). */
const LARGO_MAX_TITULO = 160;

/** Minúsculas, sin tildes, espacios colapsados y sin `|` (que separa campos). */
export function normalizarTitulo(titulo: string): string {
  return titulo
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LARGO_MAX_TITULO);
}

type ParaHuella = Pick<FilaTp, "dia" | "tipo" | "titulo">;

/** Todo de la huella menos el orden: (atleta, día, tipo, título normalizado). */
function baseDeHuella(atletaRef: string, f: ParaHuella): string {
  return `${atletaRef}|${f.dia}|${f.tipo.trim().toLowerCase()}|${normalizarTitulo(f.titulo)}`;
}

/**
 * La huella de UNA fila, dado su `orden` (1 = la primera del fichero con ese
 * día, tipo y título). Es lo que escribe el servidor al guardar una sesión:
 * recibe el `orden` que se calculó al leer el fichero y el id REAL del atleta
 * (en pantalla, para un atleta que aún no existe, `atletaRef` era `linea:N`).
 * El `orden` NO se recalcula en el servidor: las filas viajan en trozos, y un
 * trozo que solo lleva la segunda sesión del día la numeraría como la primera
 * y chocaría con la huella de la primera.
 */
export function construirHuella(atletaRef: string, f: ParaHuella, orden: number): string {
  return `${baseDeHuella(atletaRef, f)}|${orden}`;
}

/**
 * Las huellas de las filas de UN fichero y el orden de cada una, en el mismo
 * orden que `filas`.
 */
function huellasConOrden(atletaRef: string, filas: readonly ParaHuella[]): Array<{ huella: string; orden: number }> {
  const vistas = new Map<string, number>();
  return filas.map((f) => {
    const base = baseDeHuella(atletaRef, f);
    const orden = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, orden);
    return { huella: `${base}|${orden}`, orden };
  });
}

/**
 * Las huellas de las filas de UN fichero, en el mismo orden que `filas`.
 * `atletaRef` es el id del atleta (o la referencia de su línea del alta): la
 * misma fila de dos atletas distintos no es la misma sesión.
 */
export function huellasDelFichero(atletaRef: string, filas: readonly ParaHuella[]): string[] {
  return huellasConOrden(atletaRef, filas).map((h) => h.huella);
}

export interface FicheroDeUnAtleta<F extends ParaHuella & Pick<FilaTp, "hecho">> {
  /** Cómo se llama el fichero (solo para contar y enseñar). */
  nombre: string;
  filas: readonly F[];
}

export interface FilaUnica<F> {
  fila: F;
  huella: string;
  /** Su orden dentro de (día, tipo, título) en el fichero de donde se tomó: ver `construirHuella`. */
  orden: number;
  /** Posición del fichero (en el orden recibido) de donde se tomó la fila. */
  fichero: number;
}

export interface UnionDeFicheros<F> {
  /** Cada huella una sola vez, en el orden en que apareció por primera vez. */
  unicas: FilaUnica<F>[];
  /** Filas descartadas por repetir una huella que ya había (total). */
  repetidas: number;
  /** Por fichero (mismo orden de entrada): cuántas filas traía y cuántas eran repetidas. */
  porFichero: Array<{ nombre: string; filas: number; repetidas: number }>;
}

/**
 * Une los ficheros de UN atleta quitando lo repetido.
 *
 * Si una huella aparece en dos ficheros y solo una de las filas está HECHA, se
 * conserva esa (una descarga posterior puede traer ya la ejecución de una
 * sesión que en la anterior solo estaba planificada); si las dos lo están, o
 * ninguna, se queda la primera que llegó. Lo ya importado en una ocasión
 * anterior no se compara aquí: eso es «ya estaban» y lo cuenta
 * `pasada-en-seco.ts` con las huellas que ya hay guardadas.
 */
export function unirFicheros<F extends ParaHuella & Pick<FilaTp, "hecho">>(
  atletaRef: string,
  ficheros: ReadonlyArray<FicheroDeUnAtleta<F>>,
): UnionDeFicheros<F> {
  const unicas: FilaUnica<F>[] = [];
  const posicion = new Map<string, number>();
  const porFichero = ficheros.map((f) => ({ nombre: f.nombre, filas: f.filas.length, repetidas: 0 }));
  let repetidas = 0;

  ficheros.forEach((fichero, iFichero) => {
    const huellas = huellasConOrden(atletaRef, fichero.filas);
    fichero.filas.forEach((fila, i) => {
      const { huella, orden } = huellas[i];
      const ya = posicion.get(huella);
      if (ya == null) {
        posicion.set(huella, unicas.length);
        unicas.push({ fila, huella, orden, fichero: iFichero });
        return;
      }
      repetidas++;
      porFichero[iFichero].repetidas++;
      // La repetida trae más (está hecha y la guardada no): se queda ella.
      if (fila.hecho && !unicas[ya].fila.hecho) unicas[ya] = { fila, huella, orden, fichero: iFichero };
    });
  });

  return { unicas, repetidas, porFichero };
}
