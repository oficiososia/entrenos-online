/**
 * Power Duration Curve helper — Phase C3.
 *
 * Modelo hiperbólico Monod-Scherrer: `P(t) = CP + W'/t`.
 *
 * Linealizamos multiplicando por `t`:
 *   `P · t = CP · t + W'`     →     `Y = CP · X + W'`
 *   con `Y = P · t` (trabajo en J), `X = t` (segundos).
 *
 * Ajustamos por mínimos cuadrados ordinarios (OLS de 2 parámetros) sobre los
 * puntos de la MMP que caen en la franja válida del modelo (2–20 minutos),
 * excluyendo los `degraded` (precisión limitada).
 *
 * - `cp`     → pendiente de la recta → potencia crítica (W).
 * - `wPrime` → intercepto → capacidad anaeróbica `W'` (J).
 * - `mFtp`   → `cp * 0.95` — proxy razonable a Functional Threshold Power.
 * - `r2`     → bondad de ajuste sobre `(t, P·t)`.
 *
 * Devuelve `null` si hay <2 puntos válidos.
 *
 * Cross-repo: duplicado intencionado en `entrenos-atleta/lib/actividades/power-duration.ts`.
 */

import type { MmpPoint } from "./mmp";

export type FitQuality = "good" | "fair" | "poor";

export interface PdcModel {
  /** Potencia crítica (watts). */
  cp: number;
  /** Capacidad anaeróbica W' (joules). */
  wPrime: number;
  /** Modelo de FTP = CP × 0.95 (watts). */
  mFtp: number;
  /** Coeficiente de determinación del ajuste OLS. */
  r2: number;
  /** Etiqueta cualitativa derivada de R². */
  fitQuality: FitQuality;
  /** Número de puntos usados en el ajuste. */
  pointsUsed: number;
}

/**
 * Evalúa el modelo en una duración dada (segundos) → watts.
 *
 * Esto vivía DENTRO de `PdcModel` como un método `evalAt`, y eso rompía la
 * página: el modelo se ajusta en un Server Component y se le pasa entero al
 * cliente para dibujar la curva, pero una función no cruza esa frontera. React
 * tiraba «Functions cannot be passed directly to Client Components» en cada
 * render de servidor y la página caía a render de cliente — funcionaba de
 * milagro, sin SSR y con el overlay de error en desarrollo.
 *
 * Fuera de la estructura, el modelo es un objeto de datos puro (serializable,
 * y por tanto también cacheable), y la fórmula sigue viviendo en un solo sitio.
 */
export function evalPdc(
  model: Pick<PdcModel, "cp" | "wPrime">,
  durationS: number,
): number {
  return model.cp + model.wPrime / durationS;
}

/**
 * Ajusta el modelo Monod-Scherrer sobre los puntos MMP en 120s..1200s,
 * excluyendo `degraded` y puntos a 0W.
 *
 * @example
 *   // FTP=240, MMP 5min=320W, MMP 20min=265W
 *   //   OLS sobre (300, 96000) y (1200, 318000)
 *   //   slope (CP) = (318000-96000)/(1200-300) ≈ 246.7  → 247W
 *   //   intercept (W') = 96000 - 247·300 ≈ 22000J = 22kJ
 *   //   mFtp = 247 · 0.95 ≈ 235W
 *   //   R² = 1.0 (2 puntos)
 *
 * @returns Modelo (objeto de datos puro — evalúalo con `evalPdc`), o `null`
 *          si hay <2 puntos válidos.
 */
export function fitPowerDurationModel(mmp: MmpPoint[]): PdcModel | null {
  const usable = mmp.filter(
    (p) =>
      p.duration_s >= 120 &&
      p.duration_s <= 1200 &&
      p.max_watts > 0 &&
      !p.degraded,
  );
  if (usable.length < 2) return null;

  const n = usable.length;
  // OLS de Y = a·X + b con Y = P·t, X = t:
  //   a (CP) = (n·ΣXY - ΣX·ΣY) / (n·ΣXX - (ΣX)²)
  //   b (W') = (ΣY - a·ΣX) / n
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (const p of usable) {
    const x = p.duration_s;
    const y = p.duration_s * p.max_watts; // trabajo (J)
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return null; // todos los puntos a la misma duración

  const cp = (n * sumXY - sumX * sumY) / denom;
  const wPrime = (sumY - cp * sumX) / n;

  // R² sobre el espacio linealizado (t, P·t).
  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (const p of usable) {
    const x = p.duration_s;
    const y = p.duration_s * p.max_watts;
    const yhat = cp * x + wPrime;
    ssTot += (y - meanY) * (y - meanY);
    ssRes += (y - yhat) * (y - yhat);
  }
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;

  const fitQuality: FitQuality =
    r2 > 0.95 ? "good" : r2 > 0.85 ? "fair" : "poor";

  return {
    cp: Math.round(cp),
    wPrime: Math.round(wPrime),
    mFtp: Math.round(cp * 0.95),
    r2,
    fitQuality,
    pointsUsed: n,
  };
}
