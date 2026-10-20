/**
 * LOS PICOS DE CARRERA — el mejor tiempo por DISTANCIA (400 m, 1 km, 5 km,
 * 10 km, media, maratón…), la «Peaks - Pace: Run» de TrainingPeaks en el eje
 * que pidió el entrenador: distancia, no duración. Es a la carrera lo que la
 * MMP (`mmp.ts`, `mmp-guardada.ts`) es a la bici, y se cuenta IGUAL:
 *
 *   · la serie de velocidad a cubos de 1 s (`velocity_smooth` de los streams
 *     de Strava e intervals.icu; la `speed` del .FIT de TrainingPeaks,
 *     compactada con la misma `compactarStreams`), las pausas fuera (no hay
 *     muestra: como en la MMP);
 *   · el mejor tramo CONTINUO que cubre la distancia (`mejoresDeVelocidad`,
 *     dos punteros, con el último segundo interpolado).
 *
 * De cada sesión entra UNA fuente: sus streams si los trae; si no, sus
 * `best_efforts` de Strava (las mismas distancias, ±2 %); si no, lo guardado
 * de su fichero de TrainingPeaks (`ritmo` en `trainingpeaks_mmp`, migración
 * 20261021110000). La misma sesión nunca cuenta dos veces.
 *
 * La forma guardada es `{ "<metros>": segundos }`, solo las distancias que la
 * sesión cubre: `{"400": 82, "1000": 221, "5000": 1210}`.
 *
 * Puro. Lo llama `lib/strava/coach-queries.ts` (la curva). `ritmoDeRegistrosFit`
 * es lo que el lector de .FIT (`lib/importacion-tp/fichero-de-entreno.ts`)
 * tiene que guardar de cada carrera: está listo, pero el importador todavía no
 * lo llama (ver `leerAgregadosDeTrainingPeaks`).
 */
import type { Actividad } from "@/lib/actividades/fusion";
import { compactarStreams } from "@/lib/actividades/streams";
import { sportToDiscipline } from "./discipline";

/** Las distancias de la curva, en metros. */
export const DISTANCIAS_DE_PICOS_M: readonly number[] = [400, 800, 1000, 3000, 5000, 10000, 21097, 42195];

/** Metros (como texto: es una clave de JSON) → segundos, solo las distancias cubiertas. */
export type RitmoGuardado = Readonly<Record<string, number>>;

/**
 * Más rápido que esto (m/s, 43 km/h) no corre nadie: es un salto del GPS. Esa
 * muestra no suma distancia (si la sumara, regalaría un 400 m imposible).
 */
const VELOCIDAD_IMPOSIBLE = 12;

/** Un tiempo más corto que este para una distancia es basura (récord del mundo con margen). */
const SEGUNDOS_MINIMOS_POR_KM = 95;

/**
 * El mejor tiempo (s) para cada distancia de una serie de velocidad (m/s) a
 * cubos de `bucketS` segundos, o `null` si no cubre ninguna. Sin dato o
 * imposible = 0 m en ese cubo.
 */
export function mejoresDeVelocidad(
  velocidad: ReadonlyArray<number | null | undefined>,
  bucketS = 1,
  distancias: readonly number[] = DISTANCIAS_DE_PICOS_M,
): RitmoGuardado | null {
  if (!Number.isFinite(bucketS) || bucketS <= 0 || velocidad.length === 0) return null;
  const paso = velocidad.map((v) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= VELOCIDAD_IMPOSIBLE ? v * bucketS : 0));
  const acum = new Float64Array(paso.length + 1);
  for (let k = 0; k < paso.length; k++) acum[k + 1] = acum[k] + paso[k];
  const total = acum[paso.length];

  const out: Record<string, number> = {};
  for (const d of distancias) {
    if (total < d) continue;
    let mejor = Infinity;
    let j = 0;
    for (let i = 0; i < paso.length; i++) {
      if (j < i) j = i;
      while (j < paso.length && acum[j] - acum[i] < d) j++;
      if (acum[j] - acum[i] < d) break; // desde aquí ya no se cubre
      // El tramo [i, j) cubre `d`: el último cubo, solo la parte que hace falta.
      const sobra = acum[j] - acum[i] - d;
      const t = (j - i) * bucketS - (paso[j - 1] > 0 ? (sobra / paso[j - 1]) * bucketS : 0);
      if (t < mejor) mejor = t;
    }
    if (Number.isFinite(mejor) && mejor >= (d / 1000) * SEGUNDOS_MINIMOS_POR_KM) out[String(d)] = Math.round(mejor);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Lo que llega (del navegador o de la base) → el ritmo guardado, o `null` si no tiene la forma. */
export function leerRitmoGuardado(v: unknown): RitmoGuardado | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, s] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[1-9]\d{0,5}$/.test(k)) return null;
    if (typeof s !== "number" || !Number.isInteger(s) || s <= 0 || s > 7 * 86_400) return null;
    out[k] = s;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Los `best_efforts` de Strava de una actividad → el ritmo, con las distancias de la curva (±2 %). */
export function ritmoDeBestEfforts(be: unknown, distancias: readonly number[] = DISTANCIAS_DE_PICOS_M): RitmoGuardado | null {
  if (!Array.isArray(be)) return null;
  const out: Record<string, number> = {};
  for (const e of be as Array<{ distance?: unknown; moving_time?: unknown }>) {
    const dist = typeof e?.distance === "number" ? e.distance : NaN;
    const t = typeof e?.moving_time === "number" ? e.moving_time : NaN;
    if (!Number.isFinite(dist) || !Number.isFinite(t) || t <= 0) continue;
    const d = distancias.find((x) => Math.abs(dist - x) <= x * 0.02);
    if (d == null) continue;
    const k = String(d);
    if (out[k] == null || t < out[k]) out[k] = Math.round(t);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** El mejor tiempo de una distancia, de qué sesión y de qué día. */
export interface PicoDeRitmo {
  distancia_m: number;
  /** `null` = ninguna sesión del rango cubre la distancia. */
  segundos: number | null;
  actividad_id: string | null;
  /** `start_date_local` de esa sesión. */
  dia: string | null;
}

export interface CurvaDeRitmo {
  puntos: PicoDeRitmo[];
  /** Carreras del rango. */
  carreras: number;
  /** De ellas, las que traen con qué medir (streams de velocidad, best efforts o lo guardado de su fichero). */
  conRitmo: number;
  /** Día (`AAAA-MM-DD`) de la primera carrera con ritmo del rango, o `null`. */
  primera: string | null;
}

/** El ritmo de UNA actividad por su fuente (ver la cabecera), o `null`. */
export function ritmoDeActividad(a: Actividad, ritmoTp: ReadonlyMap<string, RitmoGuardado>): RitmoGuardado | null {
  const s = a.detalle?.streams;
  if (s && Array.isArray(s.velocity_smooth) && s.velocity_smooth.some((v) => Number.isFinite(v) && v > 0)) {
    return mejoresDeVelocidad(s.velocity_smooth, s.bucket_s);
  }
  const be = ritmoDeBestEfforts(a.detalle?.best_efforts);
  if (be) return be;
  return a.trainingpeaks_id ? (ritmoTp.get(a.trainingpeaks_id) ?? null) : null;
}

/** La curva de las carreras cuyo día cae en `[desde, hasta]` (`desde` null = sin límite). */
export function curvaDeRitmoDelRango(
  actividades: readonly Actividad[],
  desde: string | null,
  hasta: string,
  ritmoTp: ReadonlyMap<string, RitmoGuardado> = new Map(),
  distancias: readonly number[] = DISTANCIAS_DE_PICOS_M,
): CurvaDeRitmo {
  const carreras = actividades.filter((a) => {
    if (sportToDiscipline(a.sport_type) !== "carrera") return false;
    const dia = a.start_date_local.slice(0, 10);
    return (desde == null || dia >= desde) && dia <= hasta;
  });
  const puntos: PicoDeRitmo[] = distancias.map((d) => ({ distancia_m: d, segundos: null, actividad_id: null, dia: null }));
  let conRitmo = 0;
  let primera: string | null = null;
  for (const a of carreras) {
    const r = ritmoDeActividad(a, ritmoTp);
    if (!r) continue;
    conRitmo++;
    const dia = a.start_date_local.slice(0, 10);
    if (primera == null || dia < primera) primera = dia;
    for (const p of puntos) {
      const t = r[String(p.distancia_m)];
      if (t != null && (p.segundos == null || t < p.segundos)) {
        p.segundos = t;
        p.actividad_id = a.id;
        p.dia = a.start_date_local;
      }
    }
  }
  return { puntos, carreras: carreras.length, conRitmo, primera };
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const ms = (v: unknown): number | null => (v instanceof Date ? num(v.getTime()) : null);

/**
 * El ritmo por distancia de los registros de una carrera de un .FIT (los de
 * `fit-file-parser`, en m/s y m): la velocidad del reloj (`enhanced_speed` o
 * `speed`) o, si no la trae, la que sale de la distancia acumulada entre una
 * muestra y la anterior. A cubos de 1 s con `compactarStreams`, como los
 * streams de Strava e intervals.icu: la MISMA cuenta que la curva.
 */
export function ritmoDeRegistrosFit(registros: ReadonlyArray<Record<string, unknown>>): RitmoGuardado | null {
  const conTiempo = registros.filter((r) => ms(r.timestamp) != null);
  if (conTiempo.length < 2) return null;
  const t0 = ms(conTiempo[0].timestamp)!;
  const time = conTiempo.map((r) => (ms(r.timestamp)! - t0) / 1000);
  let velocidad: Array<number | null> = conTiempo.map((r) => num(r.enhanced_speed) ?? num(r.speed));
  if (!velocidad.some((v) => v != null && v > 0)) {
    const dist = conTiempo.map((r) => num(r.distance));
    if (!dist.some((d) => d != null && d > 0)) return null;
    velocidad = dist.map((d, i) => {
      const prev = i > 0 ? dist[i - 1] : null;
      const dt = i > 0 ? time[i] - time[i - 1] : 0;
      return d != null && prev != null && dt > 0 && d >= prev ? (d - prev) / dt : null;
    });
  }
  const series = compactarStreams({ time, velocity_smooth: velocidad });
  return series?.velocity_smooth ? mejoresDeVelocidad(series.velocity_smooth, series.bucket_s) : null;
}
