/**
 * CUÁNTO HACE FALTA PARA RESUMIR UNA TEMPORADA — el mínimo de días
 * planificados por debajo del cual no se ofrece ni se acepta generar su
 * resumen.
 *
 * «Días planificados» es la MISMA cuenta que la columna «Días» de «Temporadas
 * pasadas» y que «N días planificados → corpus» del importador: filas
 * planificadas del corpus en la temporada.
 *
 * El porqué de `DIAS_MINIMOS_PARA_RESUMIR`:
 *   - Lo que el resumen busca es la IDEA de la temporada —bloques con su
 *     cierre, progresiones, competiciones— y su unidad mínima es el mesociclo:
 *     la escalera del entrenador dura una mediana de 21 días, un peldaño por
 *     semana (`docs/specs/importacion-historico-coach/metodologia-destilada.md`
 *     §2), y el resumen lee además cómo cierra. Con menos de cuatro semanas a
 *     una sesión por día no hay ni un bloque entero que leer.
 *   - El coste no baja con los días: las instrucciones y la salida son fijas
 *     (`estimarCosteDeResumen`, lib/ai/resumen-temporada-historica.ts), así que
 *     resumir 1 día cuesta casi lo mismo (~0,06 $) que una temporada entera.
 * Es un parámetro, no una ley: si el entrenador lo quiere en otro sitio, se
 * cambia aquí y cambian la tabla y el servidor a la vez.
 *
 * Puro y sin dependencias (se puede importar desde el navegador). Lo usan la
 * tabla (`components/athletes/temporadas-pasadas/tabla-temporadas-pasadas.tsx`,
 * que en vez del botón pinta «< 28 días») y el servidor
 * (`lib/corpus/resumen-core.ts`, que lo niega con un 409 aunque se llame a la
 * ruta a mano).
 */

export const DIAS_MINIMOS_PARA_RESUMIR = 28;

/** ¿Tiene la temporada días planificados suficientes para resumirla? */
export function sePuedeResumir(diasPlanificados: number): boolean {
  return diasPlanificados >= DIAS_MINIMOS_PARA_RESUMIR;
}
