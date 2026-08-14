/**
 * GUARDAR NO DESTRUYE — la mitad de cliente: enseñar el número y preguntar.
 *
 * Las acciones de guardado del catálogo PARAN cuando escribir reduciría lo que
 * ya está guardado, y devuelven `perdida` con la cuenta exacta (el núcleo, en
 * `lib/workouts/structure-loss.ts`; el camino de escritura, en
 * `lib/library/catalog-cell-core.ts`). Este helper es lo que convierte ese
 * `{ ok:false, perdida }` en una pregunta con el número delante, y reintenta
 * solo si el entrenador dice que sí.
 *
 * Vive aquí y no copiado en cada pantalla porque son varias las que guardan
 * celdas —la hoja, la pantalla de niveles de una celda, el editor de
 * peldaños— y la regla tiene que ser la misma en todas.
 */

/** La forma mínima que necesita: un resultado de acción que puede traer pérdida. */
interface ResultadoConPerdida {
  ok: boolean;
  perdida?: { resumen: string };
}

/**
 * Intenta guardar. Si la acción se para por pérdida, enseña CUÁNTO se perdería
 * y reintenta confirmando solo si el entrenador acepta.
 *
 * Devuelve:
 *  - el resultado (ok o error normal) para que el llamante siga como siempre;
 *  - `null` cuando el entrenador ha dicho que NO quiere perderlo — ya ha
 *    contestado, así que el llamante no debe enseñar además un toast de error.
 *
 * `window.confirm` a propósito, y no un toast con botón: es la misma puerta que
 * ya usa "vaciar la celda", y un toast se puede ignorar sin querer. Perder
 * 6.600 metros no debería poder pasar por no mirar una esquina de la pantalla.
 */
export async function guardarAunquePierda<T extends ResultadoConPerdida>(
  intentar: (confirmarPerdida: boolean) => Promise<T>,
): Promise<T | null> {
  const primero = await intentar(false);
  if (primero.ok) return primero;
  const perdida = primero.perdida;
  if (!perdida) return primero;
  const sigue =
    typeof window !== "undefined" &&
    window.confirm(`${perdida.resumen}\n\n¿Guardar de todas formas y perder eso?`);
  if (!sigue) return null;
  return intentar(true);
}
