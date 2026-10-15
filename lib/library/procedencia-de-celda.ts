/**
 * DE QUIÉN ES EL MATERIAL DE UN NIVEL, y cómo se le titula en consecuencia.
 *
 * Quién lo llama: la ficha del nivel (`app/(app)/library/blocks/[blockId]/
 * page.tsx`), que corona sus peldaños con `tituloDeLosPeldanos`.
 *
 * Puro y sin nada de servidor —su única dependencia es `version-lineage.ts`—
 * a propósito: nació dentro de la matriz aritmética (retirada el 15-oct) y un
 * import de VALOR de allí arrastró `server-only` hasta un componente de cliente
 * y tumbó la biblioteca con un 500 que `tsc --noEmit` no ve.
 */

import { asWorkoutSource, esDelEntrenador } from "@/lib/library/version-lineage";

/**
 * Cuántos de los peldaños que alimentan una rejilla los escribió él.
 *
 * La rejilla no elige con qué material trabajar: mide lo que hay en la celda.
 * Lo que sí puede —y hasta el 2026-08-29 no hacía— es decir DE QUIÉN es lo que
 * ha medido, para no acreditarle un entreno que no escribió.
 */
export interface ProcedenciaDeCelda {
  /** Peldaños de la celda, medibles o no. */
  total: number;
  /** Los que escribió él: tecleados, dictados o transcritos de su material. */
  suyos: number;
  /**
   * Los que NO. Máquina y «sin determinar» van JUNTOS a propósito: es la regla
   * que él fijó el 2026-08-16 para la hoja del catálogo —«que no haya dueños y
   * tal; puede estar si lo ha propuesto el agente o lo ha hecho el entrenador,
   * y punto»— y para su trabajo «no lo escribí yo» y «no consta» son lo mismo.
   */
  propuestos: number;
  /**
   * De los propuestos, cuántos son `unknown`. Se guarda aparte porque no es lo
   * mismo saber que lo hizo la máquina que no saberlo: hoy son 22 peldaños, los
   * 22 de natación·Z4, y presentarlos como suyos es el mismo fallo con otra
   * cara.
   */
  sinDeterminar: number;
}

/**
 * El censo de procedencia de una lista de peldaños. Puro.
 *
 * Pide lo mínimo —`source`— para que se pueda usar desde el cliente.
 */
export function procedenciaDeCelda(
  peldanos: readonly { source?: string | null }[],
): ProcedenciaDeCelda {
  let suyos = 0;
  let sinDeterminar = 0;
  for (const p of peldanos) {
    if (esDelEntrenador(p.source)) suyos += 1;
    else if (asWorkoutSource(p.source) === "unknown") sinDeterminar += 1;
  }
  return {
    total: peldanos.length,
    suyos,
    propuestos: peldanos.length - suyos,
    sinDeterminar,
  };
}

/**
 * EL TITULAR DE LA SECCIÓN DE PELDAÑOS, según de quién sea el material.
 *
 * Vive aquí y no en la página porque es la decisión de ¿le hablo de «lo tuyo»
 * o no?, y tenerla en dos sitios es como se acaba con una pantalla que dice
 * «TUS PELDAÑOS» sobre un peldaño de máquina mientras la de al lado, con el
 * mismo dato, lo llama «propuesto por la IA».
 *
 * Tres casos y no dos: hay bloques MEZCLADOS (28 en el catálogo de hoy, los 28
 * de carrera), y ahí ni «tuyos» ni «propuestos» son ciertos por separado.
 *
 * «Propuesto por la IA» es la redacción que él aprobó el 2026-08-16, la misma
 * que usan el filtro de origen y el mapa. Los «sin determinar» van con los
 * propuestos, por la misma regla suya: para revisarlos son lo mismo.
 */
export function tituloDeLosPeldanos(procedencia: ProcedenciaDeCelda): string {
  if (procedencia.total === 0) return "Peldaños";
  if (procedencia.propuestos === 0) return "Tus peldaños";
  if (procedencia.suyos === 0) return "Peldaños propuestos por la IA";
  return `Peldaños: ${procedencia.suyos} tuyos y ${procedencia.propuestos} propuestos por la IA`;
}
