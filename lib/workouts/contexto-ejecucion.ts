/**
 * EL CONTEXTO DE EJECUCIÓN de un entreno, para que llegue al atleta.
 *
 * El entrenador escribe DOS cosas pegadas en la misma línea:
 *   `6x8’ PZ4, subiendo puerto`
 *      └── la serie (medible)   └── el contexto (no medible, pero manda)
 *
 * El parser las separa a propósito — sin separarlas, "subiendo puerto" se
 * convertía en un paso falso de 1 metro y contaminaba el volumen. La serie va a
 * `workouts.structure`; el contexto sale por `ParseResult.executionNotes` y su
 * destino es la columna `workouts.execution_notes`.
 *
 * ── EL AGUJERO QUE ESTE MÓDULO TAPA ─────────────────────────────────────────
 * Las dos vías de exportación (TrainingPeaks e intervals.icu) leen `structure`
 * y `description`, y NINGUNA leía `execution_notes`. Resultado medido el
 * 2026-08-17 con su propio texto del bloque 21: el atleta recibía `6x8'` en Z4
 * sin enterarse de que era SUBIENDO UN PUERTO — que es justo lo que decide si
 * el entreno se hace bien o no.
 *
 * Y hay un segundo agujero debajo: la columna `execution_notes` existe en
 * remoto pero está **vacía en las 0 filas del catálogo** (sonda del 2026-08-17).
 * O sea que leer solo la columna no arreglaría nada hoy. Por eso este módulo
 * tiene dos fuentes, en este orden:
 *
 *  1. `executionNotes` PERSISTIDO, si lo hay. Es lo que alguien curó a mano y
 *     manda sobre cualquier deducción.
 *  2. DERIVADO de la descripción, re-parseándola. Es el mismo `parseWorkout
 *     Description` que produjo la estructura, así que el reparto entre "serie"
 *     y "contexto" es exactamente el mismo — no una heurística nueva.
 *
 * Derivar es SOLO LECTURA: aquí no se escribe en la BD ni se toca la estructura
 * guardada. Es importante decirlo porque en esta casa re-parsear al GUARDAR sí
 * es peligroso (machaca estructuras sembradas a mano); re-parsear al EXPORTAR
 * no toca nada.
 *
 * Dónde se llama: en SERVIDOR (páginas, server actions, `lib/publish/`), nunca
 * en un componente cliente — `parser.ts` son ~2.900 líneas que no tienen por
 * qué viajar al navegador. Los componentes reciben ya la cadena por props.
 */

import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser"

export interface EntradaContextoEjecucion {
  /** `workouts.description`: la notación cruda del entrenador. */
  description?: string | null
  /** `workouts.execution_notes` si está poblado (hoy no lo está en ninguna fila). */
  executionNotes?: string | null
  disciplineCode: DisciplineCode
}

/**
 * El contexto de ejecución de un entreno, o `null` si no hay ninguno.
 *
 * ── EL CANDADO DEL `unparsed` (medido en pantalla, 2026-08-17) ──────────────
 * Solo se deriva contexto cuando el parser SACÓ ESTRUCTURA. Sin ese candado,
 * un texto que el parser no supo medir devuelve por `executionNotes` **el
 * texto entero** —no un trozo—, y entonces la línea de contexto duplicaba la
 * descripción completa dentro de los laps. Se vio copiando de verdad desde el
 * calendario: bajo "Principal:" aparecía `50' @ Z2 (75-85% umbral)` y debajo,
 * repetida, la descripción entera del entreno.
 *
 * El criterio es el correcto además de práctico: el contexto es lo que ANOTA a
 * una serie medida. Si no hay serie medida, no hay nada que anotar — y ese
 * texto ya viaja entero por su propio camino (la descripción), así que
 * repetirlo es ruido, no información.
 *
 * El `partial` SÍ deriva, y es el caso que importa: `6x8’ PZ4, subiendo
 * puerto` mide la serie y aparta el contexto — justo el reparto que buscamos.
 */
export function contextoDeEjecucion(entrada: EntradaContextoEjecucion): string | null {
  const persistido = entrada.executionNotes?.trim()
  if (persistido) return persistido

  const texto = entrada.description?.trim()
  if (!texto) return null

  const parseado = parseWorkoutDescription(texto, entrada.disciplineCode)
  if (!parseado.structure) return null

  const derivado = parseado.executionNotes?.trim()
  return derivado ? derivado : null
}
