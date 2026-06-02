/**
 * Agregador puro de tiempo-en-zonas a partir de filas de
 * `strava_activity_details` (join con `strava_activities`).
 *
 * Sin dependencias de Supabase ni de Next; vale para server y testing.
 * Cross-repo: duplicado en `entrenos-atleta/lib/strava/zones-aggregate.ts`.
 */

import type { DisciplineCode } from "@/lib/workouts/stringify";
import { sportToDiscipline } from "@/lib/strava/discipline";

export type ZoneMetric = "hr" | "power" | "pace";
/** 9999 = "All" (sin límite temporal). */
export type Timeframe = 7 | 30 | 90 | 9999;

export interface ZoneBucket {
  zone?: string;
  time: number;
}

export interface AggregateZoneRow {
  hr_zone_buckets: ZoneBucket[] | null;
  power_zone_buckets: ZoneBucket[] | null;
  sport_type: string | null;
  start_date_local: string;
}

export interface AggregatedZones {
  metric: ZoneMetric;
  totalSeconds: number;
  perZone: { z: number; seconds: number; pct: number }[];
  activitiesIncluded: number;
}

/**
 * Suma tiempos por zona aplicando el filtro de disciplina (`"all"` = sin
 * filtrar). Si una actividad no tiene buckets para la métrica solicitada,
 * se ignora.
 *
 * TODO: actualmente `metric === "pace"` retorna 0s/0 actividades — no hay
 * `pace_zone_buckets` persistido en `strava_activity_details`. Cuando se
 * añadan habrá que extender `AggregateZoneRow` y el switch interno.
 */
export function aggregateZones(
  rows: AggregateZoneRow[],
  metric: ZoneMetric,
  discipline: DisciplineCode | "all",
  maxZones?: number,
): AggregatedZones {
  const max = maxZones ?? (metric === "power" ? 7 : 5);
  const filtered =
    discipline === "all"
      ? rows
      : rows.filter((r) => sportToDiscipline(r.sport_type) === discipline);

  const sums = new Array<number>(max).fill(0);
  let included = 0;

  if (metric !== "pace") {
    for (const r of filtered) {
      const b = metric === "power" ? r.power_zone_buckets : r.hr_zone_buckets;
      if (!b || b.length === 0) continue;
      included++;
      for (let i = 0; i < Math.min(b.length, max); i++) {
        sums[i] += b[i].time ?? 0;
      }
    }
  }

  const total = sums.reduce((a, x) => a + x, 0);
  return {
    metric,
    totalSeconds: total,
    activitiesIncluded: included,
    perZone: sums.map((s, i) => ({
      z: i + 1,
      seconds: s,
      pct: total > 0 ? (s / total) * 100 : 0,
    })),
  };
}
