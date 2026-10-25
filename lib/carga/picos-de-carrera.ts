// ESPEJO de entrenos-atleta/lib/carga/picos-de-carrera.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LOS PICOS DE CARRERA — el mejor tiempo por DISTANCIA (400 m, 1 km, 5 km,
 * 10 km, media, maratón…), la «Peaks - Pace: Run» de TrainingPeaks en el eje
 * que pidió el entrenador: distancia, no duración. Es a la carrera lo que la
 * MMP (`mmp.ts`, `mmp-guardada.ts`) es a la bici, y se cuenta IGUAL:
 *
 *   · la serie de velocidad a cubos de 1 s (`velocity_smooth` de los streams
 *     de intervals.icu; la `speed` del .FIT de TrainingPeaks,
 *     compactada con la misma `compactarStreams`), las pausas fuera (no hay
 *     muestra: como en la MMP);
 *   · el mejor tramo CONTINUO que cubre la distancia (`mejoresDeVelocidad`,
 *     dos punteros, con el último segundo interpolado; vive en
 *     `lib/actividades/mejores-marcas.ts`, que lo comparte con el detalle de
 *     una actividad en las dos apps).
 *
 * De cada sesión entra UNA fuente: sus streams si los trae; si no, lo guardado
 * de su fichero de TrainingPeaks (`ritmo` en `trainingpeaks_mmp`, migración
 * 20261021110000). La misma sesión nunca cuenta dos veces.
 *
 * La forma guardada es `{ "<metros>": segundos }`, solo las distancias que la
 * sesión cubre: `{"400": 82, "1000": 221, "5000": 1210}`.
 *
 * Puro. Lo llama `lib/carga/coach-queries.ts` (la curva). `ritmoDeRegistrosFit`
 * es lo que el lector de .FIT (`lib/importacion-tp/fichero-de-entreno.ts`)
 * tiene que guardar de cada carrera: está listo, pero el importador todavía no
 * lo llama (ver `leerAgregadosDeTrainingPeaks`).
 */
import type { Actividad } from "@/lib/actividades/fusion";
import { DISTANCIAS_DE_PICOS_M, mejoresDeVelocidad, type RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { compactarStreams } from "@/lib/actividades/streams";
import { sportToDiscipline } from "@/lib/actividades/discipline";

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
  /** De ellas, las que traen con qué medir (streams de velocidad o lo guardado de su fichero). */
  conRitmo: number;
  /** Día (`AAAA-MM-DD`) de la primera carrera con ritmo del rango, o `null`. */
  primera: string | null;
}

/** El ritmo de UNA actividad por su fuente (ver la cabecera), o `null`. */
export function ritmoDeActividad(a: Actividad, ritmoTp: ReadonlyMap<string, RitmoGuardado>): RitmoGuardado | null {
  const s = a.detalle?.streams;
  if (s && Array.isArray(s.velocity_smooth) && s.velocity_smooth.some((v) => Number.isFinite(v) && v > 0)) {
    return mejoresDeVelocidad(s.velocity_smooth, s.bucket_s, undefined, s.sampled_at_s);
  }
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
 * streams de intervals.icu: la MISMA cuenta que la curva.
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
  return series?.velocity_smooth ? mejoresDeVelocidad(series.velocity_smooth, series.bucket_s, undefined, series.sampled_at_s) : null;
}
