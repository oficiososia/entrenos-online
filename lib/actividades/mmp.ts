/**
 * Mean Maximal Power (MMP) curve helper — Phase C2.
 *
 * Función pura. No depende de Supabase. Recibe streams ya resampleados a
 * buckets fijos (típicamente 30s, ver `lib/carga/detail.ts` en repo atleta)
 * y calcula la mejor potencia media sostenida para una serie de ventanas
 * estándar (5s, 10s, 30s, 1min, 5min, 10min, 20min, 1h).
 *
 * Algoritmo: rolling sum O(n) por actividad, tracking del mejor avg + activity
 * donde se logró. `degraded=true` si `window_s < bucket_s` (precisión limitada).
 *
 * Cross-repo: duplicado intencionado en `entrenos-atleta/lib/actividades/mmp.ts`.
 */

import { porSegundo } from "./serie";

export interface MmpStreamInput {
  /** Id canónico de la actividad (lib/actividades: el de intervals.icu o el de TrainingPeaks). */
  activity_id: string;
  start_date_local: string;
  bucket_s: number;
  watts: number[];
  /**
   * El segundo de cada muestra (`StreamsCompactos.sampled_at_s`). Con él, la
   * serie se pasa a un valor por cubo de verdad antes de medir (`porSegundo`):
   * con la «grabación inteligente» cada muestra dura 3-7 s, no un cubo.
   */
  sampled_at_s?: number[];
}

export interface MmpPoint {
  duration_s: number;
  max_watts: number;
  achieved_in_activity_id: string | null;
  achieved_at: string | null;
  degraded: boolean;
}

export const STANDARD_WINDOWS_S = [5, 10, 30, 60, 300, 600, 1200, 3600];

export function computeMmp(
  streams: MmpStreamInput[],
  windows: number[] = STANDARD_WINDOWS_S,
): MmpPoint[] {
  const points: MmpPoint[] = [];
  const series = streams.map((s) => ({
    ...s,
    watts: Array.isArray(s.watts) ? porSegundo(s.watts, s.sampled_at_s, s.bucket_s) : s.watts,
  }));

  for (const windowS of windows) {
    let bestAvg = -Infinity;
    let bestActivity: string | null = null;
    let bestAt: string | null = null;
    let degraded = false;

    for (const s of series) {
      if (!Array.isArray(s.watts) || s.watts.length === 0) continue;
      if (!Number.isFinite(s.bucket_s) || s.bucket_s <= 0) continue;

      const windowBuckets = Math.max(1, Math.round(windowS / s.bucket_s));

      if (windowS < s.bucket_s) degraded = true;
      if (s.watts.length < windowBuckets) continue;

      let sum = 0;
      for (let i = 0; i < windowBuckets; i++) {
        const v = s.watts[i];
        sum += Number.isFinite(v) ? v : 0;
      }
      const firstAvg = sum / windowBuckets;
      if (firstAvg > bestAvg) {
        bestAvg = firstAvg;
        bestActivity = s.activity_id;
        bestAt = s.start_date_local;
      }

      for (let i = windowBuckets; i < s.watts.length; i++) {
        const add = s.watts[i];
        const rem = s.watts[i - windowBuckets];
        sum += (Number.isFinite(add) ? add : 0) - (Number.isFinite(rem) ? rem : 0);
        const avg = sum / windowBuckets;
        if (avg > bestAvg) {
          bestAvg = avg;
          bestActivity = s.activity_id;
          bestAt = s.start_date_local;
        }
      }
    }

    points.push({
      duration_s: windowS,
      max_watts: bestAvg === -Infinity ? 0 : Math.round(bestAvg),
      achieved_in_activity_id: bestActivity,
      achieved_at: bestAt,
      degraded,
    });
  }

  return points;
}
