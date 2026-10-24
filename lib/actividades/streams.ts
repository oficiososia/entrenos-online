// ESPEJO de entrenos-atleta/lib/actividades/streams.ts — idéntico (24-oct-2026: las dos apps sin Strava, solo intervals.icu y TrainingPeaks). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * Los STREAMS de una actividad (las series por segundo del reloj), compactados
 * a cubos de 1 s: la forma que se guarda en `streams` del detalle, y la que
 * leen la curva de potencia (MMP), el sparkline y la gráfica del detalle.
 * Puro. Lo llaman la traída de intervals.icu (`lib/intervals-icu/detalle.ts`)
 * y la serie de un .FIT (`lib/actividades/serie.ts`).
 *
 * Desde el 25-oct-2026 guarda también la DISTANCIA acumulada, la POSICIÓN
 * (`lat`/`lng`) y la TEMPERATURA del reloj: con ellas se reconstruye el detalle
 * que antes daba Strava (mapa, parciales, perfil de altitud;
 * `lib/actividades/detalle-reconstruido.ts`). La posición va con 6 decimales
 * (~0,1 m); el resto, con 2.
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
  "distance",
  "lat",
  "lng",
  "temp",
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
  /** Distancia acumulada, en metros. */
  distance?: number[];
  /** Latitud y longitud, en grados. */
  lat?: number[];
  lng?: number[];
  /** Temperatura del sensor del reloj, en °C. */
  temp?: number[];
}

/** Decimales con que se guarda cada serie: la posición necesita ~0,1 m; el resto, 2. */
const DECIMALES: Partial<Record<SerieStream, number>> = { lat: 6, lng: 6 };

/** Resolución de los cubos, en segundos (1 s: la MMP sale a la resolución del reloj). */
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
    const dec = DECIMALES[k] ?? 2;
    escribible[k] = acc[k].map((b) => (b.count > 0 ? +(b.sum / b.count).toFixed(dec) : Number.NaN));
  }
  return out;
}
