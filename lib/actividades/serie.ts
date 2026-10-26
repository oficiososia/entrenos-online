// ESPEJO de entrenos-atleta/lib/actividades/serie.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA SERIE DE UNA ACTIVIDAD — lo que el reloj grabó, segundo a segundo, con
 * UNA forma sea cual sea la fuente: los streams de intervals.icu (ya
 * compactados, `streams.ts`) o los registros de un .FIT (el de TrainingPeaks
 * hoy; el de Garmin mañana). De ella sale el detalle reconstruido
 * (`detalle-reconstruido.ts`): mapa, perfil de altitud, parciales.
 *
 *   · `serieDeStreams`: los streams compactados (de la base o recién traídos).
 *   · `serieDeRegistrosFit`: los `records` de `fit-file-parser` (m, m/s,
 *     grados), pasados por el MISMO `compactarStreams` que los de intervals.icu.
 *
 * La DISTANCIA es siempre acumulada y nunca baja; si la fuente no la trae, se
 * integra la velocidad. Lo que falta es `null` en su posición (no un 0).
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { compactarStreams, type StreamsCompactos } from "./streams";

export interface SerieActividad {
  /** Segundos desde el comienzo. Con huecos donde el reloj no grabó (pausas). */
  t: number[];
  /** Distancia acumulada (m), no decreciente; `null` si no hay forma de saberla. */
  distancia: number[] | null;
  lat: Array<number | null> | null;
  lng: Array<number | null> | null;
  altitud: Array<number | null> | null;
  fc: Array<number | null> | null;
  vatios: Array<number | null> | null;
  cadencia: Array<number | null> | null;
}

/** Un hueco entre muestras mayor que esto es una pausa: no cuenta como tiempo en marcha. */
export const PAUSA_S = 10;

const fin = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Una serie de la base (con `null` donde se guardó `NaN`), de la longitud de `n`; `null` si no hay ni un dato. */
function limpia(v: unknown, n: number): Array<number | null> | null {
  if (!Array.isArray(v) || v.length !== n) return null;
  const out = v.map(fin);
  return out.some((x) => x != null) ? out : null;
}

/** Los segundos que la muestra `i` estuvo en marcha (el hueco desde la anterior, si no es una pausa). */
export function dtEnMarcha(t: readonly number[], i: number): number {
  if (i <= 0) return 0;
  const dt = t[i] - t[i - 1];
  return dt > 0 && dt <= PAUSA_S ? dt : 0;
}

/**
 * Una serie a cubos de `bucketS` (con los huecos de la «grabación inteligente»
 * del reloj: una muestra cada 3-7 s) a UN VALOR POR CUBO DE VERDAD. Cada
 * muestra se repite tantos cubos como duró su hueco desde la anterior, salvo
 * una pausa (> `PAUSA_S`), que cuenta un cubo: la misma regla que el ritmo
 * (`mejoresDeVelocidad`, 25-oct-2026). Sin esto, la MMP y la NP contaban cada
 * muestra como 1 s: los «5 min» eran ~25 min de salida y las duraciones largas
 * no salían (26-oct-2026). Con el reloj a 1 s sale la serie tal cual; sin
 * instantes (o de otra longitud), también.
 */
export function porSegundo<T>(valores: readonly T[], t: readonly number[] | null | undefined, bucketS = 1): T[] {
  if (!t || t.length !== valores.length) return [...valores];
  const out: T[] = [];
  for (let i = 0; i < valores.length; i++) {
    const dt = i === 0 ? bucketS : t[i] - t[i - 1];
    const n = Number.isFinite(dt) && dt > 0 && dt <= PAUSA_S ? Math.max(1, Math.round(dt / bucketS)) : 1;
    for (let k = 0; k < n; k++) out.push(valores[i]);
  }
  return out;
}

/**
 * La distancia acumulada: la de la fuente, sin huecos y sin bajar nunca; si no
 * la trae, la velocidad integrada (solo en marcha).
 */
function distanciaAcumulada(
  t: readonly number[],
  distancia: Array<number | null> | null,
  velocidad: Array<number | null> | null,
): number[] | null {
  if (distancia) {
    const out: number[] = [];
    let ultima = 0;
    let primera: number | null = null;
    for (const d of distancia) {
      if (d != null && d >= 0) {
        if (primera == null) primera = d;
        if (d >= ultima) ultima = d;
      }
      out.push(ultima);
    }
    // Algunas fuentes no arrancan en 0 (el reloj sigue contando de otra actividad).
    const base = primera ?? 0;
    return out.some((d) => d - base > 0) ? out.map((d) => Math.max(0, d - base)) : null;
  }
  if (velocidad) {
    const out: number[] = [];
    let acum = 0;
    for (let i = 0; i < t.length; i++) {
      const v = velocidad[i];
      if (i > 0 && v != null && v > 0) acum += v * dtEnMarcha(t, i);
      out.push(acum);
    }
    return acum > 0 ? out : null;
  }
  return null;
}

/** Los streams compactados (de intervals.icu, de la base) → la serie. `null` si no hay tiempo. */
export function serieDeStreams(s: Partial<StreamsCompactos> | null | undefined): SerieActividad | null {
  const t = Array.isArray(s?.sampled_at_s) ? s.sampled_at_s.map(fin) : null;
  if (!s || !t || t.length < 2 || t.some((x) => x == null)) return null;
  const tt = t as number[];
  const n = tt.length;
  const lat = limpia(s.lat, n);
  const lng = limpia(s.lng, n);
  return {
    t: tt,
    distancia: distanciaAcumulada(tt, limpia(s.distance, n), limpia(s.velocity_smooth, n)),
    lat: lat && lng ? lat : null,
    lng: lat && lng ? lng : null,
    altitud: limpia(s.altitude, n),
    fc: limpia(s.heartrate, n),
    vatios: limpia(s.watts, n),
    cadencia: limpia(s.cadence, n),
  };
}

const ms = (v: unknown): number | null => (v instanceof Date ? fin(v.getTime()) : null);

/**
 * Los `records` de un .FIT (los de `fit-file-parser` con sus unidades por
 * defecto: m, m/s, grados, °C) → la serie, a cubos de 1 s con
 * `compactarStreams`. `null` si no hay dos muestras con hora.
 */
export function serieDeRegistrosFit(registros: ReadonlyArray<Record<string, unknown>>): SerieActividad | null {
  const conTiempo = registros.filter((r) => ms(r.timestamp) != null);
  if (conTiempo.length < 2) return null;
  const t0 = ms(conTiempo[0].timestamp)!;
  const col = (f: (r: Record<string, unknown>) => unknown) => conTiempo.map((r) => fin(f(r)));
  const compactos = compactarStreams({
    time: conTiempo.map((r) => (ms(r.timestamp)! - t0) / 1000),
    distance: col((r) => r.distance),
    velocity_smooth: col((r) => r.enhanced_speed ?? r.speed),
    lat: col((r) => r.position_lat),
    lng: col((r) => r.position_long),
    altitude: col((r) => r.enhanced_altitude ?? r.altitude),
    heartrate: col((r) => r.heart_rate),
    watts: col((r) => r.power),
    cadence: col((r) => r.cadence),
    temp: col((r) => r.temperature),
  });
  return serieDeStreams(compactos);
}

/** La media ponderada por tiempo en marcha de una serie entre dos índices (incluidos), o `null`. */
export function mediaEnMarcha(
  serie: SerieActividad,
  valores: ReadonlyArray<number | null> | null,
  desde: number,
  hasta: number,
  { sinCeros = false }: { sinCeros?: boolean } = {},
): number | null {
  if (!valores) return null;
  let suma = 0;
  let peso = 0;
  for (let i = Math.max(1, desde); i <= hasta; i++) {
    const v = valores[i];
    const dt = dtEnMarcha(serie.t, i);
    if (v == null || dt === 0 || (sinCeros && v <= 0)) continue;
    suma += v * dt;
    peso += dt;
  }
  return peso > 0 ? suma / peso : null;
}
