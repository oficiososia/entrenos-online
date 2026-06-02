import { formatDuration } from "@/lib/format";
import type {
  AggregatedZones,
  ZoneMetric,
} from "@/lib/strava/zones-aggregate";

/**
 * Server component: barra horizontal apilada (rounded-full h-8) con leyenda.
 * Cross-repo: réplica del componente atleta. Como el coach no expone las
 * CSS vars `--zone-N`, usamos una paleta inline equivalente.
 */
const ZONE_COLORS = [
  "#64748b", // Z1 slate
  "#3b82f6", // Z2 blue
  "#10b981", // Z3 emerald
  "#f59e0b", // Z4 amber
  "#ef4444", // Z5 red
  "#f97316", // Z6 orange
  "#dc2626", // Z7 red-deep
];

export function ZonesAggregateChart({
  data,
  metric,
}: {
  data: AggregatedZones;
  metric: ZoneMetric;
}) {
  const { totalSeconds, perZone } = data;
  const metricLabel =
    metric === "hr" ? "FC" : metric === "power" ? "Potencia" : "Ritmo";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          Total {metricLabel}
        </span>
        <span className="text-sm font-semibold tabular-nums">
          {formatDuration(totalSeconds)}
        </span>
      </div>

      <div
        className="bg-muted flex h-8 w-full overflow-hidden rounded-full"
        role="img"
        aria-label={`Distribución de tiempo en zonas de ${metricLabel}`}
      >
        {perZone.map((b) => {
          if (b.pct <= 0) return null;
          const color = ZONE_COLORS[b.z - 1] ?? ZONE_COLORS[ZONE_COLORS.length - 1];
          return (
            <div
              key={b.z}
              style={{ width: `${b.pct}%`, backgroundColor: color }}
              title={`Z${b.z}: ${formatDuration(b.seconds)} (${b.pct.toFixed(0)}%)`}
            />
          );
        })}
      </div>

      <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
        {perZone.map((b) => {
          const color = ZONE_COLORS[b.z - 1] ?? ZONE_COLORS[ZONE_COLORS.length - 1];
          return (
            <li key={b.z} className="flex items-center gap-2 text-xs">
              <span
                className="inline-block size-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: color }}
                aria-hidden
              />
              <span className="w-7 font-semibold">Z{b.z}</span>
              <span className="text-muted-foreground flex-1 tabular-nums">
                {formatDuration(b.seconds)}
              </span>
              <span className="text-muted-foreground w-10 text-right tabular-nums">
                {b.pct.toFixed(0)}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
