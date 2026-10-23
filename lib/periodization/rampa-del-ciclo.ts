/**
 * rampa-del-ciclo.ts — CUÁNTO SUBEN LAS HORAS de una semana de carga a la
 * siguiente dentro de un ciclo (las cargas que van de una descarga a la
 * siguiente), en un solo sitio.
 *
 * Decisión del entrenador (22-oct-2026, encuesta, pregunta 1): «casi nada,
 * +5-10 % de la semana 1 a la 3, como sale de mis planes». Medido en sus 11
 * ciclos 3+1 limpios: la semana 3 queda +7 % sobre la 1 (rango −8 % a +13 %),
 * docs/investigacion/progresion-historico-vs-app.md §1.4. Hasta entonces el
 * motor tenía TRES rampas: 0,82→1,18 en el bloque de pico único (+44 % de la
 * semana 1 a la 3), 0,7/0,85/1,0 en los ciclos del atleta y en el tileado de
 * `peak-weeks.ts` (+43 %). Las tres se sustituyen por esta.
 *
 * LA RAMPA es lineal: la primera carga del ciclo vale 1 y la última
 * 1 + `subida`. Con la subida por defecto (0,07) un 3+1 sale 1,00 · 1,035 ·
 * 1,07, y un 4+1 1,00 · 1,023 · 1,047 · 1,07: la subida es la del ciclo
 * entero, no la de cada semana. `mesocycleWeekPlan` la re-ancla después a
 * media 1 (las horas del atleta son la semana de carga MEDIA del bloque).
 *
 * LA LARGA lleva su propio paso (`rampaDeLaLarga`, +7,5 % por semana de
 * carga, decisión 3 de la misma encuesta): sale en `WeekPlan.factorLarga` y la
 * leen las dos cuentas de la larga (`seed-plan-volume-core.ts` y
 * `reparto-de-la-semana.ts`, vía `SemanaMapa.factor_larga`).
 *
 * Lo lee `mesocycleWeekPlan` (mesocycle-progression.ts), que aplica las dos
 * rampas a cada racha de cargas seguidas de todas sus ramas (pico único,
 * ciclo del atleta, tileado por fase, sin descarga y pegado a un
 * afinamiento). Puro: sin BD.
 */

/**
 * PARÁMETRO DE DOCTRINA — A CALIBRAR POR EL ENTRENADOR. Subida de las horas
 * de la primera a la última semana de carga de un ciclo (0,07 = +7 %, el
 * centro de su «+5-10 %» y la mediana de sus 11 ciclos).
 */
export const SUBIDA_DEL_CICLO_POR_DEFECTO = 0.07;

/**
 * SUELO y TECHO de la subida (también del ajuste que llegue de fuera). 0 es
 * un ciclo plano; por encima de 0,5 deja de ser «casi plano» y se acerca a la
 * rampa que él descartó (+44 %).
 */
export const SUELO_SUBIDA_DEL_CICLO = 0;
export const TECHO_SUBIDA_DEL_CICLO = 0.5;

/** La subida a usar: el ajuste si es un número finito (acotado), si no la de por defecto. */
export function subidaDelCiclo(ajuste?: number | null): number {
  if (typeof ajuste !== "number" || !Number.isFinite(ajuste)) return SUBIDA_DEL_CICLO_POR_DEFECTO;
  return Math.min(TECHO_SUBIDA_DEL_CICLO, Math.max(SUELO_SUBIDA_DEL_CICLO, ajuste));
}

/**
 * Los factores crudos (sin re-anclar) de `cargas` semanas de carga seguidas:
 * de 1 a 1 + subida, en línea recta. Una sola carga vale 1; 0 o menos, [].
 */
export function rampaDeCargas(cargas: number, ajuste?: number | null): number[] {
  const n = Number.isFinite(cargas) ? Math.floor(cargas) : 0;
  if (n <= 0) return [];
  if (n === 1) return [1];
  const subida = subidaDelCiclo(ajuste);
  return Array.from({ length: n }, (_, j) => 1 + (subida * j) / (n - 1));
}

/* -------------------------------------------------------------------------- */
/* La larga: su propio paso                                                    */
/* -------------------------------------------------------------------------- */

/**
 * PARÁMETRO DE DOCTRINA — A CALIBRAR POR EL ENTRENADOR. Lo que sube la sesión
 * LARGA de una semana de carga a la siguiente (0,075 = +7,5 %). Decisión del
 * 22-oct-2026 (pregunta 4 de la encuesta, interpretada en
 * docs/investigacion/progresion-historico-vs-app.md §6): el largo SÍ progresa,
 * y en sus planes lo hace a +7-8 % por paso (§1.6: 110 largos de carrera y 169
 * de bici). Es más que la rampa de la semana (+7 % en todo el ciclo): la larga
 * crece dentro de unas horas casi planas, y las demás sesiones que crecen le
 * dejan sitio.
 */
export const SUBIDA_DE_LA_LARGA_POR_PASO = 0.075;

/**
 * El factor de la LARGA en cada una de `cargas` semanas de carga seguidas:
 * +`porPaso` por semana, CENTRADO en 1 (la larga de la semana de carga media
 * del bloque es la de la fase; la primera queda por debajo y la última por
 * encima). Un 3+1 por defecto: 0,925 · 1 · 1,075. Una carga sola vale 1.
 * El techo absoluto lo pone la distancia (`resolveLongSessionDuration`).
 */
export function rampaDeLaLarga(cargas: number, porPaso: number = SUBIDA_DE_LA_LARGA_POR_PASO): number[] {
  const n = Number.isFinite(cargas) ? Math.floor(cargas) : 0;
  if (n <= 0) return [];
  const paso = Number.isFinite(porPaso) && porPaso >= 0 ? porPaso : SUBIDA_DE_LA_LARGA_POR_PASO;
  const centro = (n - 1) / 2;
  return Array.from({ length: n }, (_, j) => 1 + paso * (j - centro));
}
