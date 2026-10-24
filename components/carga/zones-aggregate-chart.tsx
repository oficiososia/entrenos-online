import { formatDuration } from "@/lib/format";
import { ChartReadout, type LecturaDePunto } from "@/components/ui/chart-readout";
import type { AggregatedZones, ZoneMetric } from "@/lib/actividades/zones-aggregate";

/**
 * Tiempo en zonas — barra apilada + tabla densa (zona · tiempo · %). Los
 * colores son los de las zonas de toda la app (`--zone-zN`, `app/globals.css`).
 * Con el ratón o el dedo sobre la barra, la zona y su tiempo EXACTO.
 *
 * Lo pinta la pestaña «Carga» del análisis del atleta.
 */
const color = (z: number) => `var(--zone-z${Math.min(8, Math.max(1, z))})`;

export function ZonesAggregateChart({ data, metric }: { data: AggregatedZones; metric: ZoneMetric }) {
  const { totalSeconds, perZone, activitiesIncluded } = data;
  const nombre = metric === "hr" ? "FC" : metric === "power" ? "Potencia" : "Ritmo";
  const visibles = perZone.filter((b) => b.pct > 0);
  const lecturas: LecturaDePunto[] = visibles.map((b) => ({
    titulo: `Z${b.z}`,
    valores: [
      { nombre: "Tiempo", valor: formatDuration(b.seconds), color: color(b.z) },
      { nombre: "Del total", valor: `${b.pct.toFixed(1).replace(".", ",")} %` },
    ],
  }));

  return (
    <div className="flex flex-col gap-3" data-testid={`zonas-${metric}`}>
      <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums">
        <span className="text-muted-foreground">
          {activitiesIncluded} {activitiesIncluded === 1 ? "sesión" : "sesiones"}
        </span>
        <span className="text-sm font-semibold">{formatDuration(totalSeconds)}</span>
      </div>

      <ChartReadout lecturas={lecturas}>
        <div className="flex h-9 w-full overflow-hidden rounded-md bg-muted" role="img" aria-label={`Tiempo en zonas de ${nombre}`}>
          {visibles.map((b, k) => (
            <div key={b.z} data-chart-stop={k} style={{ width: `${b.pct}%`, backgroundColor: color(b.z) }} />
          ))}
        </div>
      </ChartReadout>

      <table className="w-full text-xs tabular-nums">
        <tbody>
          {perZone.map((b) => (
            <tr key={b.z} className="border-t border-border first:border-t-0">
              <td className="py-1 pr-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: color(b.z) }} aria-hidden />Z{b.z}
                </span>
              </td>
              <td className="py-1 text-right font-mono">{formatDuration(b.seconds)}</td>
              <td className="w-14 py-1 text-right font-mono text-muted-foreground">{b.pct.toFixed(0)} %</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
