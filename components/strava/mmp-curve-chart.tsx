import { formatNumber } from "@/lib/format";
import { ChartReadout } from "@/components/ui/chart-readout";
import type { MmpPoint } from "@/lib/strava/mmp";

/**
 * Curva MMP (Mean Maximal Power) — server component, SVG inline.
 *
 * Cross-repo: réplica del componente atleta usando tokens shadcn
 * (text-muted-foreground, bg-muted, primary). El coach no tiene página
 * `/strava/actividad/[id]`, así que los puntos no son clicables.
 */

const WIDTH = 720;
const HEIGHT = 280;
const PAD_LEFT = 48;
const PAD_RIGHT = 16;
const PAD_TOP = 16;
const PAD_BOTTOM = 36;

const TICK_LABELS: Array<{ s: number; label: string }> = [
  { s: 5, label: "5s" },
  { s: 30, label: "30s" },
  { s: 60, label: "1m" },
  { s: 300, label: "5m" },
  { s: 1200, label: "20m" },
  { s: 3600, label: "1h" },
];

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function fmtDuration(s: number): string {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}min`;
  return `${formatNumber(s / 3600, s % 3600 === 0 ? 0 : 1)}h`;
}

export function MmpCurveChart({
  current,
  previous,
}: {
  current: MmpPoint[];
  previous?: MmpPoint[];
}) {
  const hasCurrent = current.some((p) => p.max_watts > 0);
  if (!hasCurrent) {
    return (
      <p className="text-muted-foreground text-sm">
        Aún no hay datos suficientes. Sincroniza salidas de ciclismo con
        potencia para ver la curva MMP.
      </p>
    );
  }

  const degraded = current.some((p) => p.degraded);

  const allPoints = [
    ...current.filter((p) => p.max_watts > 0),
    ...(previous ?? []).filter((p) => p.max_watts > 0),
  ];
  const minDuration = Math.min(...allPoints.map((p) => p.duration_s));
  const maxDuration = Math.max(...allPoints.map((p) => p.duration_s));
  const maxWatts = Math.max(...allPoints.map((p) => p.max_watts));

  const logMin = Math.log10(minDuration);
  const logMax = Math.log10(maxDuration);
  const innerW = WIDTH - PAD_LEFT - PAD_RIGHT;
  const innerH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const yMax = Math.ceil(maxWatts / 50) * 50;

  function xOf(durationS: number): number {
    const t = (Math.log10(durationS) - logMin) / (logMax - logMin || 1);
    return PAD_LEFT + t * innerW;
  }
  function yOf(watts: number): number {
    const t = watts / (yMax || 1);
    return PAD_TOP + innerH - t * innerH;
  }

  function pathFor(points: MmpPoint[]): string {
    const filtered = points.filter((p) => p.max_watts > 0);
    if (filtered.length === 0) return "";
    return filtered
      .map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(p.duration_s).toFixed(1)} ${yOf(p.max_watts).toFixed(1)}`)
      .join(" ");
  }

  const dCurrent = pathFor(current);
  const dPrevious = previous ? pathFor(previous) : "";

  const yTickCount = 4;
  const yTicks: number[] = [];
  for (let i = 0; i <= yTickCount; i++) {
    yTicks.push(Math.round((yMax / yTickCount) * i));
  }

  // Lectura con el dedo (iPad): el mismo texto que el <title> de cada punto.
  const puntosActuales = current.filter((p) => p.max_watts > 0);
  const textosPuntos = puntosActuales.map(
    (p) =>
      `${fmtDuration(p.duration_s)} · ${p.max_watts}W${p.achieved_at ? ` · ${fmtDate(p.achieved_at)}` : ""}`,
  );
  const xsPuntos = puntosActuales.map((p) => xOf(p.duration_s) / WIDTH);

  return (
    <div className="flex flex-col gap-3">
      {degraded && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
          Precisión ≤30s aproximada — streams resampleados a buckets de 30s.
        </p>
      )}

      <ChartReadout textos={textosPuntos} xs={xsPuntos} marcoClassName="[&>svg]:block">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full"
        role="img"
        aria-label="Curva de potencia media máxima sostenida"
      >
        {yTicks.map((w, i) => {
          const y = yOf(w);
          return (
            <g key={`y-${i}`}>
              <line
                x1={PAD_LEFT}
                x2={WIDTH - PAD_RIGHT}
                y1={y}
                y2={y}
                stroke="hsl(var(--border))"
                strokeWidth="0.5"
                strokeDasharray="2 3"
              />
              <text
                x={PAD_LEFT - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="hsl(var(--muted-foreground))"
              >
                {w}W
              </text>
            </g>
          );
        })}

        <line
          x1={PAD_LEFT}
          x2={WIDTH - PAD_RIGHT}
          y1={HEIGHT - PAD_BOTTOM}
          y2={HEIGHT - PAD_BOTTOM}
          stroke="hsl(var(--border))"
          strokeWidth="1"
        />
        {TICK_LABELS.map((t) => {
          if (t.s < minDuration || t.s > maxDuration) return null;
          const x = xOf(t.s);
          return (
            <g key={`x-${t.s}`}>
              <line
                x1={x}
                x2={x}
                y1={HEIGHT - PAD_BOTTOM}
                y2={HEIGHT - PAD_BOTTOM + 4}
                stroke="hsl(var(--border))"
                strokeWidth="1"
              />
              <text
                x={x}
                y={HEIGHT - PAD_BOTTOM + 16}
                textAnchor="middle"
                fontSize="10"
                fill="hsl(var(--muted-foreground))"
              >
                {t.label}
              </text>
            </g>
          );
        })}

        {dPrevious && (
          <path
            d={dPrevious}
            fill="none"
            stroke="hsl(var(--muted-foreground))"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            opacity="0.6"
          />
        )}

        {dCurrent && (
          <path
            d={dCurrent}
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="2"
          />
        )}

        {current
          .filter((p) => p.max_watts > 0)
          .map((p) => {
            const cx = xOf(p.duration_s);
            const cy = yOf(p.max_watts);
            const tooltip = `${fmtDuration(p.duration_s)} · ${p.max_watts}W${p.achieved_at ? ` · ${fmtDate(p.achieved_at)}` : ""}`;
            return (
              <circle
                key={`pt-${p.duration_s}`}
                cx={cx}
                cy={cy}
                r="4"
                fill="hsl(var(--primary))"
                stroke="hsl(var(--background))"
                strokeWidth="1.5"
              >
                <title>{tooltip}</title>
              </circle>
            );
          })}
      </svg>
      </ChartReadout>

      <div className="text-muted-foreground flex items-center gap-4 text-[11px]">
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-4 bg-primary"
            aria-hidden
          />
          Actual
        </span>
        {previous && previous.some((p) => p.max_watts > 0) && (
          <span className="flex items-center gap-1.5">
            <span
              className="border-muted-foreground inline-block h-0.5 w-4 border-t border-dashed"
              aria-hidden
            />
            Periodo anterior
          </span>
        )}
      </div>
    </div>
  );
}
