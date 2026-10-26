/**
 * rampa-del-ciclo.ts — CUÁNTO SUBEN LAS HORAS de una semana de carga a la
 * siguiente dentro de un ciclo (las cargas que van de una descarga a la
 * siguiente), en un solo sitio.
 *
 * EL PARÁMETRO ES LA SUBIDA POR SEMANA DE CARGA (26-oct-2026, encargo: «sube
 * la rampa, y que pueda ser configurable cómo de rápido queremos subir»). Es
 * la cifra en la que él piensa («esta semana +13 %») y la que se ajusta por
 * plan (`periodizations.load_ramp_per_week`, `subida-del-plan-queries.ts`; el
 * plan de un atleta que viene del de su grupo hereda la del grupo). Hasta
 * entonces era la subida del CICLO ENTERO (+7 % de la primera carga a la
 * última, decisión del 22-oct), así que un 4+1 subía lo mismo que un 3+1;
 * ahora cada semana de carga sube lo mismo.
 *
 * MEDIDO en `corpus_sesiones` el 26-oct-2026 (lo planificado por él en TP, 6
 * perfiles nov-2024 → oct-2026; sin las sesiones tituladas «GRUPO», que son
 * del atleta; horas totales por semana; descarga = semana < 85 % de la media
 * de las 3 anteriores; rachas de cargas de ≥10 h sin una por debajo del 80 %
 * de la racha; los planes de grupo DEDUPLICADOS: una sola transición por
 * semana y cifra a ±1 punto):
 *   · paso de una carga a la siguiente en un 3+1: P25 +0,2 % · P50 +3,9 % ·
 *     P75 +8,8 % (36 pasos); igual de la 1ª a la 2ª (+3,9 %) que de la 2ª a
 *     la 3ª (+3,9 %);
 *   · de la 1ª a la 3ª carga: P25 +3,4 % · P50 +7,7 % · P75 +12,9 % (18 ciclos);
 *     solo resistencia (nado + bici + carrera): +2,2 · +6,0 · +9,3 %;
 *   · por época: otoño +4,3 %, invierno +1,9 %, primavera-verano +4,3 % por paso
 *     (P50; n = 5, 12 y 19: las fases no están en el corpus, es el calendario);
 *   · de un ciclo al siguiente (media de sus cargas): P50 −2,6 %, P25 −8,1 %,
 *     P75 +6,2 % (11): los ciclos NO crecen solos; lo que sube entre ciclos
 *     son las horas del bloque, que él pone.
 *   · Su +13 % del 19 al 26-oct-2026 (14h27 → 16h24) cae entre su P75 y su
 *     P90 (+15,5 %) de un paso.
 * La medición y su SQL: docs/investigacion/progresion-historico-vs-app.md §1.4b.
 *
 * LA RAMPA es lineal: la primera carga del ciclo vale 1 y cada siguiente
 * suma la subida. Con la suya (0,04) un 3+1 sale 1,00 · 1,04 · 1,08 y un 4+1
 * 1,00 · 1,04 · 1,08 · 1,12. `mesocycleWeekPlan` la re-ancla después a
 * media 1 (las horas del atleta son la semana de carga MEDIA del bloque).
 *
 * LA LARGA lleva su propio paso (`rampaDeLaLarga`, +7,5 % por semana de
 * carga, decisión 3 de la encuesta del 22-oct): sale en `WeekPlan.factorLarga`
 * y la leen las dos cuentas de la larga (`seed-plan-volume-core.ts` y
 * `reparto-de-la-semana.ts`, vía `SemanaMapa.factor_larga`).
 *
 * Lo lee `mesocycleWeekPlan` (mesocycle-progression.ts), que aplica las dos
 * rampas a cada racha de cargas seguidas de todas sus ramas (pico único,
 * ciclo del atleta, tileado por fase, sin descarga y pegado a un
 * afinamiento). Puro: sin BD.
 */

/**
 * PARÁMETRO DE DOCTRINA — A CALIBRAR POR EL ENTRENADOR. La subida de las
 * horas de una semana de carga a la siguiente: la SUYA, la mediana medida
 * (+3,9 % por paso; +7,7 % de la 1ª a la 3ª de un 3+1 → 3,85 % por paso),
 * redondeada a 0,04.
 */
export const SUBIDA_POR_SEMANA_POR_DEFECTO = 0.04;

/**
 * Los tres ritmos del control del mapa, de SU histórico: la suya es la
 * mediana; suave y rápida, su P25 y su P75 de la 1ª a la 3ª carga de un 3+1
 * (+3,4 % y +12,9 %) repartidos en sus dos pasos y redondeados.
 */
export const RITMOS_DE_SUBIDA = Object.freeze({
  suave: 0.02,
  suya: SUBIDA_POR_SEMANA_POR_DEFECTO,
  rapida: 0.065,
} as const);
export type RitmoDeSubida = keyof typeof RITMOS_DE_SUBIDA;

/**
 * SUELO y TECHO de la subida por semana (también del ajuste que llegue de
 * fuera). 0 es un ciclo plano; el techo es su P90 de un paso (+15,5 %).
 */
export const SUELO_SUBIDA_POR_SEMANA = 0;
export const TECHO_SUBIDA_POR_SEMANA = 0.15;

/** ¿Es `v` un ajuste guardable (número finito dentro de 0-0,15)? */
export function esAjusteDeSubida(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= SUELO_SUBIDA_POR_SEMANA && v <= TECHO_SUBIDA_POR_SEMANA;
}

/** La subida a usar: el ajuste si es un número finito (acotado), si no la de por defecto. */
export function subidaPorSemana(ajuste?: number | null): number {
  if (typeof ajuste !== "number" || !Number.isFinite(ajuste)) return SUBIDA_POR_SEMANA_POR_DEFECTO;
  return Math.min(TECHO_SUBIDA_POR_SEMANA, Math.max(SUELO_SUBIDA_POR_SEMANA, ajuste));
}

/** El ajuste redondeado a la décima de punto (lo que se guarda: 0,065, no 0,0650000001). */
export function redondearSubida(v: number): number {
  return Math.round(subidaPorSemana(v) * 1000) / 1000;
}

/** «4 %», «6,5 %». */
export function textoDeSubida(v: number): string {
  return `${String(Math.round(subidaPorSemana(v) * 1000) / 10).replace(".", ",")} %`;
}

/** El ritmo con nombre de una subida (null = un porcentaje suyo, fuera de los tres). */
export function ritmoDeSubida(v: number | null | undefined): RitmoDeSubida | null {
  const s = Math.round(subidaPorSemana(v) * 1000);
  const r = (Object.keys(RITMOS_DE_SUBIDA) as RitmoDeSubida[]).find((k) => Math.round(RITMOS_DE_SUBIDA[k] * 1000) === s);
  return r ?? null;
}

/**
 * Los factores crudos (sin re-anclar) de `cargas` semanas de carga seguidas:
 * 1, 1 + s, 1 + 2s… con s la subida por semana. Una sola carga vale 1; 0 o
 * menos, [].
 */
export function rampaDeCargas(cargas: number, ajuste?: number | null): number[] {
  const n = Number.isFinite(cargas) ? Math.floor(cargas) : 0;
  if (n <= 0) return [];
  const s = subidaPorSemana(ajuste);
  return Array.from({ length: n }, (_, j) => 1 + s * j);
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
 * de bici). Es más que la semana (+4 % por paso): la larga crece dentro de
 * unas horas casi planas, y las demás sesiones que crecen le dejan sitio.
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
