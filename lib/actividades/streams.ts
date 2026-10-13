/**
 * Los STREAMS de una actividad (las series por segundo del reloj), compactados
 * a cubos de 1 s: la forma que se guarda en `streams` del detalle, venga de
 * Strava o de intervals.icu, y la que leen la curva de potencia (MMP), el
 * sparkline y la gráfica del detalle. Puro.
 *
 * Antes vivía dentro del traído de Strava de la app del atleta
 * (`lib/strava/detail.ts`); al llegar intervals.icu se movió aquí para que las
 * dos fuentes compacten IGUAL (UN concepto, UN sitio). Lo llaman ese
 * `detail.ts` y la traída de intervals.icu (`lib/intervals-icu/detalle.ts`).
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (cabecera ESPEJO idéntico en
 * entrenos-atleta).
 */

/** Las series que se guardan, además del tiempo. */
export const SERIES_STREAMS = [
  "heartrate",
  "watts",
  "velocity_smooth",
  "altitude",
  "cadence",
  "grade_smooth",
] as const;

export type SerieStream = (typeof SERIES_STREAMS)[number];

/** Streams compactados: `sampled_at_s` y una serie por clave, alineadas. */
export interface StreamsCompactos {
  bucket_s: number;
  sampled_at_s: number[];
  heartrate?: number[];
  watts?: number[];
  velocity_smooth?: number[];
  altitude?: number[];
  cadence?: number[];
  grade_smooth?: number[];
}

/** Resolución de los cubos, en segundos (1 s: la MMP sale idéntica a la de Strava). */
export const CUBO_STREAMS_S = 1;

/**
 * Promedia las series en cubos de `CUBO_STREAMS_S` segundos (descarta nulos).
 * `crudo` trae el tiempo en `time` (segundos desde el inicio) y cada serie con
 * la MISMA longitud; la que no la tenga se ignora. `null` si no hay tiempo.
 */
export function compactarStreams(
  crudo: Partial<Record<"time" | SerieStream, ReadonlyArray<number | null> | undefined>>,
): StreamsCompactos | null {
  const time = crudo.time;
  if (!time || time.length === 0) return null;

  const claves = SERIES_STREAMS.filter((k) => crudo[k]?.length === time.length);
  const cubos: number[] = [];
  const acc: Record<string, { sum: number; count: number }[]> = {};
  for (const k of claves) acc[k] = [];

  let actual = -1;
  for (let i = 0; i < time.length; i++) {
    const t = time[i];
    if (typeof t !== "number" || !Number.isFinite(t)) continue;
    const b = Math.floor(t / CUBO_STREAMS_S);
    if (b !== actual) {
      cubos.push(b * CUBO_STREAMS_S);
      for (const k of claves) acc[k].push({ sum: 0, count: 0 });
      actual = b;
    }
    const ultimo = cubos.length - 1;
    for (const k of claves) {
      const v = crudo[k]![i];
      if (typeof v === "number" && !Number.isNaN(v)) {
        acc[k][ultimo].sum += v;
        acc[k][ultimo].count += 1;
      }
    }
  }
  if (cubos.length === 0) return null;

  const out: StreamsCompactos = { bucket_s: CUBO_STREAMS_S, sampled_at_s: cubos };
  const escribible = out as unknown as Record<string, unknown>;
  for (const k of claves) {
    escribible[k] = acc[k].map((b) => (b.count > 0 ? +(b.sum / b.count).toFixed(2) : Number.NaN));
  }
  return out;
}
