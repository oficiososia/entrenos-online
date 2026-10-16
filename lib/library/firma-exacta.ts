/**
 * LA FIRMA EXACTA DE UN ENTRENO — y la ÚNICA comprobación de «ya está en este
 * nivel».
 *
 * Qué hace: `firmaExacta` reduce un texto a su notación CANÓNICA (lo que lee el
 * lector, `leerSesion`, vuelto a escribir con `stringifyStructure`): dos
 * maneras de escribir la misma sesión (espacios, comillas, `2'` o `2’`) firman
 * igual, y cualquier cambio de dosis, de descanso o de salida firma distinto
 * —su doctrina del 25-ago: dos salidas distintas para la misma pieza son dos
 * sesiones—. Si el lector no lo lee, la firma es el texto normalizado.
 * `buscarDuplicado` dice si un texto ya es OTRO peldaño de la lista.
 *
 * Quién lo llama: todas las puertas que escriben peldaños
 * (`lib/library/catalog-cell-core.ts`: `escribirPeldanoCore`, `setLadderCore`,
 * `upsertCellCore`, `upsertCellsBatchCore`, `insertNextVariation`), la rejilla
 * derivada (`rejilla-derivada.ts`: la referencia de cada casilla y la clave de
 * «Descartar»). Una sola definición para «es el mismo entreno»: si cada sitio
 * comparase a su manera, la rejilla diría «nueva» de lo que la puerta luego
 * rechaza como duplicado. Puro: sin BD.
 */

import { leerSesion, normalizarTexto } from "@/lib/workouts/sesion-leida";
import { stringifyStructure } from "@/lib/workouts/stringify";
import type { DisciplineCode } from "@/lib/workouts/parser";

/** La notación canónica de un texto en esa celda (disciplina y zona). */
export function firmaExacta(texto: string, disciplina: DisciplineCode, zona: string): string {
  const s = leerSesion(texto, disciplina, { zonaDeCelda: zona });
  return s ? normalizarTexto(stringifyStructure(s.structure, disciplina)) : normalizarTexto(texto);
}

/** Un peldaño con el que comparar. */
export interface PeldanoComparable {
  workout_id: number;
  variation_index: number;
  texto: string;
}

/**
 * El peldaño de `otros` que es el MISMO entreno que `texto`, sin contar el que
 * está en `indice` (reescribir un peldaño con su propio texto no es
 * duplicarlo). `null` si no hay ninguno.
 */
export function buscarDuplicado(
  texto: string,
  indice: number | null,
  otros: readonly PeldanoComparable[],
  disciplina: DisciplineCode,
  zona: string,
): PeldanoComparable | null {
  const firma = firmaExacta(texto, disciplina, zona);
  if (!firma) return null;
  return otros.find((o) => o.variation_index !== indice && firmaExacta(o.texto, disciplina, zona) === firma) ?? null;
}
