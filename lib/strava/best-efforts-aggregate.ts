/**
 * Aggregated Best Efforts (running) helper — Phase C2.
 *
 * Función pura. Cross-repo: duplicado intencionado en
 * `entrenos-atleta/lib/strava/best-efforts-aggregate.ts`.
 */

export interface BestEffortRow {
  /** Id canónico de la actividad (lib/actividades). */
  activity_id: string;
  start_date_local: string;
  best_efforts: { name: string; distance: number; moving_time: number }[] | null;
}

export interface AggregatedBestEffort {
  name: string;
  distance_m: number;
  best_seconds: number;
  activity_id: string;
  achieved_at: string;
}

export function computeBestEffortsAggregated(
  rows: BestEffortRow[],
): AggregatedBestEffort[] {
  type Acc = AggregatedBestEffort;
  const byDistance = new Map<number, Acc>();

  for (const row of rows) {
    if (!Array.isArray(row.best_efforts)) continue;
    for (const e of row.best_efforts) {
      if (
        !e ||
        typeof e.distance !== "number" ||
        typeof e.moving_time !== "number" ||
        e.distance <= 0 ||
        e.moving_time <= 0
      ) {
        continue;
      }
      const prev = byDistance.get(e.distance);
      if (!prev || e.moving_time < prev.best_seconds) {
        byDistance.set(e.distance, {
          name: e.name,
          distance_m: e.distance,
          best_seconds: e.moving_time,
          activity_id: row.activity_id,
          achieved_at: row.start_date_local,
        });
      }
    }
  }

  return Array.from(byDistance.values()).sort(
    (a, b) => a.distance_m - b.distance_m,
  );
}
