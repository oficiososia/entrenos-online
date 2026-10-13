import { formatNumber } from "@/lib/format";
import { ChartReadout } from "@/components/ui/chart-readout";
import type { AggregatedBestEffort } from "@/lib/strava/best-efforts-aggregate";

/**
 * Curva tiempo↔distancia para mejores marcas (running). Server SVG inline.
 * Cross-repo: réplica del componente atleta con tokens shadcn. Sin links
 * a páginas de actividad (no existen en coach).
 */

const WIDTH = 720;
const HEIGHT = 280;
const PAD_LEFT = 52;
const PAD_RIGHT = 16;
const PAD_TOP = 16;
const PAD_BOTTOM = 36;

function fmtDistance(m: number): string {
  if (m < 1000) return `${m}m`;
  const km = m / 1000;
  if (Math.abs(m - 1609.34) < 1) return "1mi";
  if (Math.abs(m - 21097.5) < 1) return "HM";
  if (Math.abs(m - 42195) < 1) return "M";
  if (Number.isInteger(km)) return `${km}k`;
  return `${formatNumber(km, 1)}k`;
}

function fmtTime(secsIn: number | null | undefined): string {
  if (secsIn == null || !Number.isFinite(secsIn) || secsIn < 0) return "—";
  const total = Math.round(secsIn);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });
}

export function PaceCurveChart({
  efforts,
}: {
  efforts: AggregatedBestEffort[];
}) {
  if (efforts.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Sin mejores marcas en el periodo. Sincroniza actividades de carrera.
      </p>
    );
  }

  const minDist = Math.min(...efforts.map((e) => e.distance_m));
  const maxDist = Math.max(...efforts.map((e) => e.distance_m));
  const maxSec = Math.max(...efforts.map((e) => e.best_seconds));

  const logMin = Math.log10(minDist);
  const logMax = Math.log10(maxDist);
  const innerW = WIDTH - PAD_LEFT - PAD_RIGHT;
  const innerH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const yMax = Math.ceil(maxSec / 600) * 600 || 600;

  function xOf(m: number): number {
    const t = (Math.log10(m) - logMin) / (logMax - logMin || 1);
    return PAD_LEFT + t * innerW;
  }
  function yOf(sec: number): number {
    const t = sec / (yMax || 1);
    return PAD_TOP + t * innerH;
  }

  const d = efforts
    .map(
      (e, i) =>
        `${i === 0 ? "M" : "L"} ${xOf(e.distance_m).toFixed(1)} ${yOf(e.best_seconds).toFixed(1)}`,
    )
    .join(" ");

  const tickStep = Math.max(1, Math.ceil(efforts.length / 6));
  const xTicks = efforts.filter((_, i) => i % tickStep === 0);

  const yTickCount = 4;
  const yTicks: number[] = [];
  for (let i = 0; i <= yTickCount; i++) {
    yTicks.push(Math.round((yMax / yTickCount) * i));
  }

  // Lectura con el dedo (iPad): el mismo texto que el <title> de cada punto.
  const textosPuntos = efforts.map(
    (e) => `${fmtDistance(e.distance_m)} · ${fmtTime(e.best_seconds)} · ${fmtDate(e.achieved_at)}`,
  );
  const xsPuntos = efforts.map((e) => xOf(e.distance_m) / WIDTH);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
      <ChartReadout textos={textosPuntos} xs={xsPuntos}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full"
        role="img"
        aria-label="Curva de mejores marcas por distancia"
      >
        {yTicks.map((s, i) => {
          const y = yOf(s);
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
                {fmtTime(s)}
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
        {xTicks.map((e) => {
          const x = xOf(e.distance_m);
          return (
            <g key={`x-${e.distance_m}`}>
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
                {fmtDistance(e.distance_m)}
              </text>
            </g>
          );
        })}

        <path d={d} fill="none" stroke="hsl(var(--primary))" strokeWidth="2" />

        {efforts.map((e) => {
          const cx = xOf(e.distance_m);
          const cy = yOf(e.best_seconds);
          const tooltip = `${fmtDistance(e.distance_m)} · ${fmtTime(e.best_seconds)} · ${fmtDate(e.achieved_at)}`;
          return (
            <circle
              key={`pt-${e.distance_m}`}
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

      <ul className="flex flex-col gap-1 text-xs">
        {efforts.map((e) => (
          <li
            key={`row-${e.distance_m}`}
            className="bg-card flex items-center justify-between gap-2 rounded-md border px-3 py-2"
          >
            <span className="w-12 font-semibold">{fmtDistance(e.distance_m)}</span>
            <span className="text-muted-foreground flex-1 truncate">
              <span className="tabular-nums">{fmtTime(e.best_seconds)}</span>
              <span className="ml-1 text-[10px]">{fmtDate(e.achieved_at)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
