import { formatNumber } from "@/lib/format";
import { ChartReadout } from "@/components/ui/chart-readout";
import type { MmpPoint } from "@/lib/strava/mmp";
import { evalPdc, type PdcModel } from "@/lib/strava/power-duration";

/**
 * Curva Power-Duration con modelo Monod-Scherrer superpuesto — server component.
 *
 * Cross-repo: réplica del componente atleta usando tokens shadcn
 * (hsl(var(--primary)) etc.). El coach no tiene página /strava/actividad/[id]
 * — los puntos se muestran como dots sin Link.
 */

const WIDTH = 560;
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

const MODEL_T_MIN = 60;
const MODEL_T_MAX = 1800;
const MODEL_SAMPLES = 50;

function fmtDuration(s: number): string {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}min`;
  return `${formatNumber(s / 3600, s % 3600 === 0 ? 0 : 1)}h`;
}

interface Props {
  mmp: MmpPoint[];
  model: PdcModel | null;
  /** FTP actual del atleta (athlete_physiology.ftp_watts) para detectar drift. */
  currentFtp?: number | null;
}

export function PowerDurationCurve({ mmp, model, currentFtp }: Props) {
  if (!model) {
    return (
      <p className="text-muted-foreground text-sm">
        Modelo no disponible. Necesitas al menos un esfuerzo máximo de 5min y
        otro de 20min recientes (no degradados) para modelar la curva.
      </p>
    );
  }

  const visible = mmp.filter((p) => p.max_watts > 0);
  if (visible.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Sin datos de potencia en los últimos 90 días.
      </p>
    );
  }

  const minDuration = Math.min(...visible.map((p) => p.duration_s), MODEL_T_MIN);
  const maxDuration = Math.max(...visible.map((p) => p.duration_s), MODEL_T_MAX);
  const maxWatts = Math.max(
    ...visible.map((p) => p.max_watts),
    evalPdc(model, MODEL_T_MIN),
  );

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

  const modelPathD = (() => {
    const samples: string[] = [];
    const lo = Math.log10(MODEL_T_MIN);
    const hi = Math.log10(MODEL_T_MAX);
    for (let i = 0; i < MODEL_SAMPLES; i++) {
      const lt = lo + ((hi - lo) * i) / (MODEL_SAMPLES - 1);
      const t = Math.pow(10, lt);
      const w = evalPdc(model, t);
      samples.push(
        `${i === 0 ? "M" : "L"} ${xOf(t).toFixed(1)} ${yOf(w).toFixed(1)}`,
      );
    }
    return samples.join(" ");
  })();

  const yTickCount = 4;
  const yTicks: number[] = [];
  for (let i = 0; i <= yTickCount; i++) {
    yTicks.push(Math.round((yMax / yTickCount) * i));
  }

  const drift =
    currentFtp != null && currentFtp > 0
      ? (model.mFtp - currentFtp) / currentFtp
      : null;
  const driftPct = drift != null ? Math.round(drift * 100) : null;
  const showDrift = drift != null && Math.abs(drift) > 0.03;

  const qualityBg: Record<typeof model.fitQuality, string> = {
    good: "bg-emerald-600",
    fair: "bg-amber-600",
    poor: "bg-red-600",
  };
  const qualityLabel: Record<typeof model.fitQuality, string> = {
    good: "Buen ajuste",
    fair: "Ajuste regular",
    poor: "Ajuste débil",
  };

  // Lectura con el dedo (iPad): el mismo texto que el <title> de cada punto.
  const textosPuntos = visible.map(
    (p) => `${fmtDuration(p.duration_s)} · ${p.max_watts}W${p.degraded ? " (aprox.)" : ""}`,
  );
  const xsPuntos = visible.map((p) => xOf(p.duration_s) / WIDTH);

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_220px]">
      <div className="flex flex-col gap-3">
        <ChartReadout textos={textosPuntos} xs={xsPuntos} marcoClassName="[&>svg]:block">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full"
          role="img"
          aria-label="Curva de potencia con modelo Monod-Scherrer"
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

          <path
            d={modelPathD}
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="1.5"
            strokeDasharray="4 3"
            opacity="0.7"
          />

          {visible.map((p) => {
            const cx = xOf(p.duration_s);
            const cy = yOf(p.max_watts);
            const tooltip = `${fmtDuration(p.duration_s)} · ${p.max_watts}W${p.degraded ? " (aprox.)" : ""}`;
            return (
              <circle
                key={`pt-${p.duration_s}`}
                cx={cx}
                cy={cy}
                r="4"
                fill="hsl(var(--primary))"
                stroke="hsl(var(--background))"
                strokeWidth="1.5"
                opacity={p.degraded ? 0.45 : 1}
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
              className="inline-block size-2 rounded-full bg-primary"
              aria-hidden
            />
            MMP medida
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="border-primary inline-block h-0.5 w-4 border-t border-dashed"
              aria-hidden
            />
            Modelo CP + W&apos;/t
          </span>
        </div>
      </div>

      <aside className="bg-card border-border flex flex-col gap-3 rounded-lg border p-4">
        <div>
          <div className="text-muted-foreground text-[11px] uppercase tracking-wide">
            Potencia crítica
          </div>
          <div className="text-foreground text-2xl font-semibold tabular-nums">
            {model.cp}{" "}
            <span className="text-muted-foreground text-sm font-medium">W</span>
          </div>
        </div>
        <div>
          <div className="text-muted-foreground text-[11px] uppercase tracking-wide">
            W&apos; (anaeróbico)
          </div>
          <div className="text-foreground text-base font-semibold tabular-nums">
            {formatNumber(model.wPrime / 1000, 1)}{" "}
            <span className="text-muted-foreground text-xs font-medium">
              kJ
            </span>
          </div>
        </div>
        <div>
          <div className="text-muted-foreground text-[11px] uppercase tracking-wide">
            mFTP (CP × 0.95)
          </div>
          <div className="text-foreground text-base font-semibold tabular-nums">
            {model.mFtp}{" "}
            <span className="text-muted-foreground text-xs font-medium">W</span>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <span
            className={`${qualityBg[model.fitQuality]} inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white`}
          >
            {qualityLabel[model.fitQuality]}
          </span>
          <span className="text-muted-foreground text-[11px]">
            R² = {formatNumber(model.r2, 2)}
          </span>
        </div>
        {/* Todo el texto en una sola expresión: partir el plural en dos líneas
            de JSX metía un espacio entre medias y en pantalla se leía
            «8 punto s». */}
        <p className="text-muted-foreground text-[11px]">
          {`Calculado sobre ${model.pointsUsed} ${
            model.pointsUsed === 1 ? "punto" : "puntos"
          } (2–20 min, no degradados).`}
        </p>

        {showDrift && currentFtp != null && (
          <div className="mt-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            <div>
              <strong>Modelado: {model.mFtp}W</strong>{" "}
              <span className="text-amber-700/80 dark:text-amber-400/80">
                (actual: {currentFtp}W {driftPct! > 0 ? "+" : ""}
                {driftPct}%)
              </span>
            </div>
            <div className="mt-1 font-medium">
              Considera actualizar la fisiología del atleta.
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
