/**
 * doctrina-carga.ts — FUENTE ÚNICA de los parámetros de doctrina de la CARGA:
 * el suavizado del CTL y los umbrales de la rampa semanal.
 *
 * Puro. Sin DB, sin IA, sin `server-only`: lo importan el motor, el juez, las
 * proyecciones de la foto y los prompts.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ EXISTE ESTE FICHERO
 *
 * Estos números vivían copiados en CINCO sitios y NO coincidían entre sí, con
 * el resultado de que **el motor generaba exactamente lo que el juez
 * castigaba**:
 *
 *   1. `ctl-objetivo.ts` (MOTOR)     — cap de rampa `min(30% · CTL, 8)`.
 *   2. `plan-quality-score.ts` (JUEZ)— penalizaba por encima de **7** y avisaba
 *      "riesgo overreaching" a partir de 7.
 *   3. `tss-inverse.ts` (PROMPT)     — `is_safe` con **7**, texto de aviso con
 *      **8**: en la banda 7 < r ≤ 8 marcaba `is_safe:false` y NO daba motivo, y
 *      el prompt del macro (retirado en `b4aa91a`) imprimía "Es seguro: NO — ramp rate excesivo" sin
 *      una sola frase que lo explicara.
 *   4. `scripts/eval/macro-quality-battery.ts` (C8, retirada en `b4aa91a`) — FAIL por encima de 8.
 *   5. `coach-metrics.ts` — el único que ya leía el cap del motor.
 *
 * MEDIDO: `rampCapPerWeek` devuelve 7,5 con CTL 25 y 8,0 con CTL ≥ 26,7 — o
 * sea, para CUALQUIER atleta entrenado el motor topaba justo en la banda que el
 * juez puntuaba 50/100 y marcaba con un aviso de severidad `warning`. La nota
 * de ese plan no medía al plan: medía el desacuerdo entre dos constantes.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * QUÉ ES DECISIÓN DEL ENTRENADOR
 *
 * Los tres umbrales de abajo son **parámetros de doctrina configurables**, no
 * constantes del código ni ciencia cerrada: el absoluto 5-8 CTL/semana es
 * heurística de practitioner (Coggan/Allen), no evidencia — Nielsen 2014
 * (doi:10.2519/jospt.2014.5164) da un +30% de DISTANCIA de carrera en 2
 * semanas, que es de donde sale el porcentaje, no el absoluto.
 *
 * Se tocan AQUÍ y en ningún otro sitio. Cambiar `RAMPA_TOPE_CTL_SEM` mueve a la
 * vez lo que el motor genera, lo que el juez puntúa y lo que el prompt declara
 * seguro — que es justo el invariante que se había perdido (`doctrina-carga.test.ts`
 * lo fija).
 */

/* -------------------------------------------------------------------------- */
/* 1. Suavizado del CTL/ATL — una sola alpha                                  */
/* -------------------------------------------------------------------------- */

/** Constante de tiempo del CTL en días (Friel/Coggan). */
export const CTL_TC_DAYS = 42;

/** Constante de tiempo del ATL en días (Friel/Coggan). */
export const ATL_TC_DAYS = 7;

/**
 * Factor EWMA diario del CTL. **Exponencial** (`1 - e^(-1/42)`), que es la
 * fórmula de Banister/Coggan y la que usan los motores (`pmc.ts`,
 * `coach-metrics.ts`).
 *
 * NO es `1/42`. El juez (`plan-quality-score.ts`) usaba la aproximación lineal
 * `1/42` = 0,0238095 frente a 0,0235283: un 1,195% de desviación en la alpha
 * que **cambia de tramo de puntuación en casos reales**. Medido con CTL inicial
 * 50: con 666-669 TSS/semana la lectura lineal da rampa 7,01-7,07 (score 50) y
 * la exponencial 6,93-7,00 (score 80); con 576-577 TSS/semana, 80 frente a 100.
 * Un tramo entero de diferencia —30 puntos sobre una dimensión que pesa el
 * 25%— solo por qué fórmula mira el juez.
 */
export const ALPHA_CTL = 1 - Math.exp(-1 / CTL_TC_DAYS);

/** Factor EWMA diario del ATL, misma familia que `ALPHA_CTL`. */
export const ALPHA_ATL = 1 - Math.exp(-1 / ATL_TC_DAYS);

/**
 * Un paso EWMA diario: `prev + (carga - prev) * alpha`. Fuente única de la
 * recursión para que nadie vuelva a escribirla con otra alpha.
 */
export function pasoEwma(prev: number, carga: number, alpha: number): number {
  return prev + (carga - prev) * alpha;
}

/* -------------------------------------------------------------------------- */
/* 2. Umbrales de la RAMPA semanal (CTL/semana)                               */
/* -------------------------------------------------------------------------- */

/**
 * Rampa que no exige justificación: por debajo de aquí nadie discute que sea
 * sostenible. Es también el sub-cap absoluto de la carga de IMPACTO de CARRERA
 * (`rampCapPerWeek` con `discipline: "running"`).
 *
 * `[heuristica]` Friel: ≤5 TSS/día/sem = seguro para principiante.
 */
export const RAMPA_COMODA_CTL_SEM = 5;

/**
 * **TOPE DURO de la rampa.** El motor NUNCA genera por encima (`rampCapPerWeek`
 * lo impone como techo absoluto del `min(30% · CTL, tope)`), el juez NO penaliza
 * por debajo, y el cálculo inverso lo declara seguro. Un solo número para las
 * tres cosas: si el motor pudiera cruzar la línea que el juez castiga, el juez
 * no estaría midiendo el plan.
 *
 * `[heuristica]` Practitioner Coggan/Allen; nunca `[evidencia]` para el valor
 * exacto. **DECISIÓN DEL ENTRENADOR**: bajarlo a 7 hace al motor generar planes
 * más conservadores (menos CTL alcanzable en las mismas semanas); subirlo
 * relaja también al juez. No lo cambies en un solo lado.
 */
export const RAMPA_TOPE_CTL_SEM = 8;

/**
 * Rampa a partir de la cual el aviso pasa de `warning` a `critical`. Por
 * construcción el motor no puede llegar aquí (topa en `RAMPA_TOPE_CTL_SEM`):
 * esta banda solo la alcanza un plan EDITADO a mano o importado, que es
 * exactamente cuando el aviso informa de algo.
 */
export const RAMPA_CRITICA_CTL_SEM = 9;

/**
 * Porcentaje del CTL actual que acota la rampa antes que el absoluto.
 *
 * `[evidencia, parcial]` Nielsen 2014: +30% de distancia de carrera en 2
 * semanas. Es un cap de DISTANCIA, no de CTL — el traslado es juicio de
 * ingeniería, documentado como tal.
 */
export const RAMPA_CAP_PCT = 0.30;

/**
 * Puntuación 0-100 de una rampa semanal (CTL/semana), en los tramos de
 * doctrina. Fuente única para el juez y para cualquier informe que quiera
 * hablar de "qué tal va la progresión".
 *
 * Bajar de CTL (rampa ≤ 0) es válido: detraining, mantenimiento, taper.
 */
export function puntuaRampa(rampaCtlSemana: number): number {
  if (rampaCtlSemana <= RAMPA_COMODA_CTL_SEM) return 100; // incluye rampas ≤ 0
  if (rampaCtlSemana <= RAMPA_TOPE_CTL_SEM) return 80;
  if (rampaCtlSemana <= RAMPA_CRITICA_CTL_SEM) return 50;
  return 0;
}

/**
 * ¿Esta rampa merece un aviso al coach? Solo por ENCIMA del tope que el motor
 * se impone: un aviso que salta en todo plan generado no informa de nada
 * (mismo criterio que `lib/coaching/principles.ts`).
 */
export function rampaExcedeElTope(rampaCtlSemana: number): boolean {
  return rampaCtlSemana > RAMPA_TOPE_CTL_SEM;
}
