/**
 * DE QUIÉN ES EL MATERIAL DE UNA CELDA, y cómo se le habla en consecuencia.
 *
 * ── Por qué vive en su propio fichero ───────────────────────────────────────
 * Esto empezó dentro de `lib/library/matriz-celda.ts`, que es donde se usa. Y
 * ahí se rompió la pantalla: `lib/library/crecer-rejilla.ts` necesita `vozDeCelda`
 * y lo importaba de allí, pero hasta entonces solo importaba TIPOS de ese módulo
 * (`import type`, que se borra al compilar). Un import de VALOR arrastró la
 * cadena entera —`matriz-celda` → `rung-generator` → `usage-recorder` →
 * `lib/auth.ts`, que es `server-only`— hasta un componente de cliente
 * (`progresion-blanco-dialog.tsx`), y el servidor de desarrollo empezó a
 * devolver 500 en toda la biblioteca:
 *
 *     'server-only' cannot be imported from a Client Component module
 *
 * `tsc --noEmit` pasa con eso: el error solo aparece al construir el bundle. Por
 * eso la regla del repositorio de MIRARLO en pantalla, y no solo compilarlo.
 *
 * Así que la procedencia vive aquí: sin React, sin Supabase, sin IA y sin nada
 * que sea de servidor. Su única dependencia es `version-lineage.ts`, que ya era
 * pura. `matriz-celda.ts` lo reexporta para que nadie tenga que cambiar de sitio.
 */

import { asWorkoutSource, esDelEntrenador } from "@/lib/library/version-lineage";
import type { VozDeMaterial } from "@/lib/workouts/cell-matrix";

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
 * Pide lo mínimo —`source`— y no `PeldanoDeCelda` entero, para que este módulo
 * no dependa de `matriz-celda.ts` y se pueda usar desde el cliente.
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
 * SEGUNDA PERSONA SOLO CUANDO TODO EL MATERIAL ES SUYO.
 *
 * Devuelve el fragmento `suya` cuando los peldaños que han alimentado la medida
 * los escribió él **todos**, y el `ajena` en cuanto haya uno que no.
 *
 * El corte es en «todos» y no en «alguno» porque las frases que esto reescribe
 * son afirmaciones literales sobre el conjunto —«la repetición más corta que
 * escribes en esta celda»— y basta un peldaño ajeno para que puedan salir de
 * él. En las 28 rejillas mezcladas del catálogo la frase pasa a hablar de la
 * CELDA en vez de hablar de él, que es lo único cierto sin rastrear pieza a
 * pieza de qué peldaño salió cada número.
 */
export function vozDeCelda(procedencia: ProcedenciaDeCelda): VozDeMaterial {
  const todoSuyo = procedencia.total > 0 && procedencia.propuestos === 0;
  return (suya, ajena) => (todoSuyo ? suya : ajena);
}

/**
 * EL TITULAR DE LA SECCIÓN DE PELDAÑOS, según de quién sea el material.
 *
 * Vive aquí y no en la página porque es la misma decisión que toma `vozDeCelda`
 * —¿le hablo de «lo tuyo» o no?— y tenerla en dos sitios es como se acaba con
 * una pantalla que dice «TUS PELDAÑOS» sobre un peldaño de máquina mientras la
 * de al lado, con el mismo dato, lo llama «propuesto por la IA».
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
