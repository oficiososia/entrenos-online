/**
 * pmc.ts — el umbral de EVIDENCIA del PMC.
 *
 * Aquí vivía `computePmcByDiscipline`, el PMC de cuatro series del entrenador,
 * con su propia carga, su propio arranque y su propia convención de TSB. Se
 * retiró el 2026-10-11: las cuatro series salen ahora de
 * `getAthletePmcCompleto` (`lib/actividades/metrics-sql.ts`), el MISMO cálculo que
 * usan el motor y la app del atleta (`cargaDiaria` + `computePMC` con la alpha
 * de `doctrina-carga.ts`). Dos funciones de PMC daban dos CTL del mismo atleta.
 * Queda el umbral, que sigue siendo de este dominio.
 */

/**
 * DÍAS CON CARGA que una serie de PMC necesita para que su último punto
 * signifique algo. **Fuente única** del criterio: lo declaraba
 * `pmc-por-disciplina.tsx` en privado (`MIN_DIAS_PARA_VEREDICTO`) para decidir
 * si pintaba un veredicto de frescura, y el mismo número gobierna ahora si el
 * CTL de ese último día puede ANCLAR una proyección (`resolveStartCtl`,
 * lib/periodization/coach-metrics.ts, vía `ctlAnclaDeHoy`).
 *
 * Por qué el criterio son los DÍAS y no el valor del CTL. El CTL es una media
 * exponencial de tau 42: su valor no dice de cuántos días sale. 91 días con
 * UNA sesión de 52 TSS dejan CTL 0,25 y 91 días de un atleta real dejan 15,8,
 * pero ninguna aritmética sobre el 0,25 distingue «un hilo» de «poco entreno»
 * — la diferencia está en la materia prima, no en el número. Medido en la base
 * el 2026-09-21: el atleta real tiene **33 días con carga de 91**; el atleta
 * de prueba con el que el tester abrió la compuerta tenía **1**.
 *
 * Por qué el mismo número sirve para las dos preguntas: proyectar 24 semanas
 * es una afirmación MÁS fuerte que decir si hoy está fresco. Si la curva no
 * sostiene lo segundo, no puede sostener lo primero — el suelo no puede ser
 * más bajo.
 *
 * `[heuristica]` el 7 en sí (una semana de entreno). Es un umbral de EVIDENCIA,
 * no un parámetro de doctrina: no describe cómo entrena el atleta, describe
 * cuánta medición hace falta para que un número no sea una anécdota.
 */
export const MIN_DIAS_CON_CARGA_PARA_VEREDICTO = 7
