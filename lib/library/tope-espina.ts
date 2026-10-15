/**
 * EL TOPE DE LA ESPINA — cuántos peldaños caben en un nivel. Módulo hoja.
 *
 * Vivía en `crecer-rejilla.ts`, que la rejilla derivada retira (docs/specs/
 * rejilla-derivada/propuesta.md §1.2: «`TOPE_ESPINA` se muda»). Lo leen la
 * única puerta de escritura (`escribirPeldanoCore`), la generación para los diez
 * niveles (§8.4: un peldaño suyo nuevo en un nivel lleno) y las pantallas que
 * dicen cuántas plazas quedan.
 */

/**
 * CUÁNTOS PELDAÑOS CABEN EN UNA CELDA. **Diez, y lo impone la base de datos.**
 *
 * `workouts_variation_index_check` (1..10) más el UNIQUE `(block_id,
 * variation_index)`. La migración que lo dejó escrito lo dice con todas las
 * letras: *«Los 10 peldaños del coach son la ESPINA intocable de cada celda…
 * La espina sigue capada a 10»* (`20260804202544_alternativas_colgadas.sql`).
 *
 * ── POR QUÉ ESTO IMPORTA AHORA, Y NO ANTES ─────────────────────────────────
 * Ese tope se escribió cuando una celda era una ESCALERA de diez peldaños: una
 * lista, un eje. Desde el 2026-08-14 una celda es una MATRIZ —continuidad ×
 * volumen— y una rejilla de 11 filas por 3 columnas son hasta 33 entrenos. El
 * candado es de un modelo anterior al que hay hoy en pantalla.
 *
 * Medido sobre el catálogo entero el 2026-08-20 (3.416 peldaños, 475 bloques,
 * paginando porque PostgREST corta en 1.000 sin avisar): **305 de los 475
 * bloques (64,2%) ya están en diez**, y el `variation_index` más alto de todo
 * el catálogo es 10 — incluidas las dos celdas de referencia, la de sus diez
 * `10x2'Z4` (bloque 23) y la de natación·Z7·N10 (bloque 214).
 *
 * Así que en el 64% del catálogo NO CABE una columna más hoy. Aquí no se
 * levanta el candado: subir ese número es doctrina suya y se decide mirándolo,
 * no de paso. Lo que sí se hace es CONTARLO y decirlo antes de ofrecer nada —
 * un botón que se sabe que no puede funcionar no se pinta.
 */
export const TOPE_ESPINA = 10;

/** De dónde sale el tope, para que la pantalla lo pueda enseñar y él contradecirlo. */
export const PROCEDENCIA_TOPE_ESPINA =
  `la espina de una celda son ${TOPE_ESPINA} peldaños: lo fija la base de datos ` +
  `(CHECK \`workouts_variation_index_check\` 1..${TOPE_ESPINA}, migración 20260804202544) y viene de cuando una ` +
  `celda era una escalera y no una rejilla`;

/** Sitios libres en la espina de una celda. Nunca negativo. */
export function plazasLibres(peldanosActuales: number): number {
  return Math.max(0, TOPE_ESPINA - peldanosActuales);
}
