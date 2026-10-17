/**
 * factor-de-descarga.ts — LA PROFUNDIDAD DE LA SEMANA DE DESCARGA (REC), en un
 * solo sitio.
 *
 * Decisión del entrenador (17-oct-2026): «la descarga quita demasiadas horas:
 * cámbialo, y que los porcentajes se puedan ajustar». Hasta entonces el motor
 * dejaba la descarga en 0,55 de la media de las semanas de carga (pico único)
 * o en 0,59 (ciclos N+1 y tileado de peak-weeks), y en el repo convivían cinco
 * factores distintos. Base: `docs/investigacion/descarga-volumen-evidencia.md`
 * §7.1 (Sandbakk 2025: −25-35 %; su propia mano, P8: ×0,67; el −41-60 % de
 * Bosquet 2007 es de afinamiento y queda como cota inferior).
 *
 * EL FACTOR son las horas de la semana de descarga RESPECTO A LA MEDIA de las
 * semanas de carga del ciclo que cierra (las que van desde la descarga
 * anterior, o el inicio del bloque, hasta ella), y se gradúa por cuántas
 * cargas lleva ese ciclo: a más cargas seguidas, más fatiga acumulada y
 * descarga algo más profunda; un ciclo corto con descarga profunda tiraría una
 * de cada tres semanas.
 *
 * El entrenador lo puede AJUSTAR por bloque (`mesocycles.deload_factor`, el
 * pop-up del bloque del mapa de temporada): `factorDeDescarga(cargas, ajuste)`
 * usa su ajuste acotado al suelo y al techo.
 *
 * Lo leen `mesocycleWeekPlan` (todas sus ramas), `aplicarSemanasAMano`
 * (descargas.ts: la semana puesta a mano en descarga), `MICROCYCLE_TYPE_FACTORS`
 * (el REC por defecto) y el pop-up del bloque. Puro: sin BD.
 */

/**
 * PARÁMETROS DE DOCTRINA — A CALIBRAR POR EL ENTRENADOR. Factor de la semana
 * de descarga respecto a la MEDIA de las semanas de carga del ciclo, según
 * cuántas cargas lleva el ciclo (1+1, 2+1, 3+1, 4+1 o más).
 *   · 1+1 → 0,80 y 2+1 → 0,75: ciclo corto, menos fatiga acumulada; evita tirar
 *     una de cada dos o tres semanas (plan de Friel: 62-80 %).
 *   · 3+1 → 0,70: el centro de Sandbakk 2025 (−25-35 %) y ≈ su ×0,67 (P8).
 *   · 4+1 o más → 0,65: el extremo profundo de Sandbakk 2025, aún por encima de
 *     un afinamiento (Bosquet 2007: −41-60 %).
 */
export const FACTOR_DESCARGA_1_MAS_1 = 0.8;
export const FACTOR_DESCARGA_2_MAS_1 = 0.75;
export const FACTOR_DESCARGA_3_MAS_1 = 0.7;
export const FACTOR_DESCARGA_4_MAS_1 = 0.65;

/**
 * SUELO y TECHO del factor (también del ajuste del entrenador; los mismos del
 * CHECK de `mesocycles.deload_factor`). Por debajo de 0,60 la descarga sería
 * más profunda que un afinamiento —para eso está RECU (0,4), la descarga
 * total—; por encima de 0,95 ya no es una descarga.
 */
export const SUELO_FACTOR_DESCARGA = 0.6;
export const TECHO_FACTOR_DESCARGA = 0.95;

/** Las cargas del ciclo por defecto (3+1) cuando no se sabe cuántas lleva. */
export const CARGAS_POR_DEFECTO = 3;

/** El factor por defecto (3+1): 0,70. */
export const FACTOR_DESCARGA_POR_DEFECTO = FACTOR_DESCARGA_3_MAS_1;

/** Acota `f` al suelo y al techo. */
export function acotarFactorDeDescarga(f: number): number {
  return Math.min(TECHO_FACTOR_DESCARGA, Math.max(SUELO_FACTOR_DESCARGA, f));
}

/** ¿Es un ajuste usable (un número finito y positivo)? */
export function esAjusteDeDescarga(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

/**
 * El factor por defecto para un ciclo de `cargas` semanas de carga (sin
 * ajuste). Menos de 1 carga, o un número que no lo es, se trata como 1.
 */
export function factorDeDescargaPorDefecto(cargas: number): number {
  const n = Number.isFinite(cargas) ? Math.floor(cargas) : 1;
  if (n <= 1) return FACTOR_DESCARGA_1_MAS_1;
  if (n === 2) return FACTOR_DESCARGA_2_MAS_1;
  if (n === 3) return FACTOR_DESCARGA_3_MAS_1;
  return FACTOR_DESCARGA_4_MAS_1;
}

/**
 * EL FACTOR de la semana de descarga respecto a la media de las semanas de
 * carga del ciclo que cierra: el ajuste del entrenador (acotado a
 * [`SUELO_FACTOR_DESCARGA`, `TECHO_FACTOR_DESCARGA`]) si lo hay; si no, el de
 * la tabla por nº de cargas.
 */
export function factorDeDescarga(cargas: number, ajuste?: number | null): number {
  if (esAjusteDeDescarga(ajuste)) return acotarFactorDeDescarga(ajuste);
  return factorDeDescargaPorDefecto(cargas);
}

/**
 * Los porcentajes que se ofrecen en el pop-up del bloque. Todos los valores
 * por defecto de la tabla (65, 70, 75, 80) están en la lista.
 */
export const PORCENTAJES_DE_DESCARGA = [60, 65, 70, 75, 80, 90] as const;

/** 0,7 → 70. */
export function porcentajeDeFactor(f: number): number {
  return Math.round(f * 100);
}
