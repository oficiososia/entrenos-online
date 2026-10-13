import { formatNumber } from "@/lib/format";
import { ChartReadout } from "@/components/ui/chart-readout";
import type { PmcPoint } from "@/lib/strava/metrics";

/**
 * Performance Management Chart (PMC) — inline SVG, no chart lib.
 *
 * Copied from `entrenos-atleta/components/strava/pmc-chart.tsx` and adapted to
 * shadcn / Tailwind v4 design tokens (--primary, --foreground, --border…).
 * See `lib/strava/discipline.ts` re: cross-repo code duplication.
 *
 * Forecast (A3): si se pasa `forecast`, se concatena al histórico y se
 * representan las líneas futuras con stroke-dasharray, un sombreado de
 * fondo y una línea vertical "hoy".
 */
export function PmcChart({
  points,
  forecast,
  variant = "full",
  className,
}: {
  points: PmcPoint[];
  forecast?: PmcPoint[];
  variant?: "full" | "mini";
  className?: string;
}) {
  if (points.length === 0) {
    return (
      <div
        className={
          "rounded-md border border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground " +
          (className ?? "")
        }
      >
        Sin datos de carga todavía. El atleta necesita umbrales fisiológicos
        configurados y actividades sincronizadas.
      </div>
    );
  }

  const histN = points.length;
  const futN = forecast?.length ?? 0;
  const all: PmcPoint[] = futN > 0 ? [...points, ...forecast!] : points;

  const W = 720;
  const H = variant === "mini" ? 140 : 220;
  const padL = variant === "mini" ? 24 : 36;
  const padR = variant === "mini" ? 24 : 36;
  const padT = 12;
  const padB = variant === "mini" ? 18 : 32;

  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const n = all.length;
  const xStep = innerW / Math.max(1, n - 1);
  const xFor = (i: number) => padL + i * xStep;
  const barW = Math.max(1.5, (innerW / n) * 0.6);

  const maxLoad = Math.max(
    100,
    ...all.map((p) => Math.max(p.tss, p.ctl, p.atl)),
  );
  const yLoadFor = (v: number) => padT + innerH - (v / maxLoad) * innerH;

  const maxAbsTsb = Math.max(25, ...all.map((p) => Math.abs(p.tsb)));
  const yTsbFor = (v: number) =>
    padT + innerH / 2 - (v / maxAbsTsb) * (innerH / 2);

  // X del separador "hoy": último punto histórico.
  const todayX = xFor(histN - 1);

  // Paths separados para histórico (sólido) y forecast (dashed).
  // El forecast empieza en el último histórico para que la línea no se rompa.
  const histPoints = all.slice(0, histN);
  const forecastBridge = futN > 0 ? all.slice(histN - 1) : []; // incluye el último histórico

  const ctlHistPath = histPoints
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yLoadFor(p.ctl).toFixed(1)}`,
    )
    .join(" ");
  const atlHistPath = histPoints
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yLoadFor(p.atl).toFixed(1)}`,
    )
    .join(" ");

  const ctlFutPath = forecastBridge
    .map((p, i) => {
      const absIdx = histN - 1 + i;
      return `${i === 0 ? "M" : "L"}${xFor(absIdx).toFixed(1)},${yLoadFor(p.ctl).toFixed(1)}`;
    })
    .join(" ");
  const atlFutPath = forecastBridge
    .map((p, i) => {
      const absIdx = histN - 1 + i;
      return `${i === 0 ? "M" : "L"}${xFor(absIdx).toFixed(1)},${yLoadFor(p.atl).toFixed(1)}`;
    })
    .join(" ");

  // Aliases para los bloques originales que aún referencian ctlPath/atlPath.
  const ctlPath = ctlHistPath;
  const atlPath = atlHistPath;

  const tsbZero = yTsbFor(0);
  const tsbAreaPath = (() => {
    const top = all
      .map(
        (p, i) =>
          `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yTsbFor(p.tsb).toFixed(1)}`,
      )
      .join(" ");
    return `${top} L${xFor(n - 1).toFixed(1)},${tsbZero.toFixed(1)} L${xFor(0).toFixed(1)},${tsbZero.toFixed(1)} Z`;
  })();

  const tickEvery = Math.max(1, Math.floor(n / 8));
  const xTicks = all
    .map((p, i) => ({ i, p }))
    .filter(({ i }) => i % tickEvery === 0 || i === n - 1);

  const yTickValues = (() => {
    const step = maxLoad <= 100 ? 25 : maxLoad <= 200 ? 50 : 100;
    const ticks: number[] = [];
    for (let v = 0; v <= maxLoad; v += step) ticks.push(v);
    return ticks;
  })();

  // "last" para la leyenda numérica = último histórico (CTL/ATL/TSB de HOY).
  const last = points[histN - 1];

  // Lectura con el dedo (iPad): una línea por día, la misma que el <title> de
  // las barras pero también para los días sin carga.
  const textosDia =
    variant === "full"
      ? all.map(
          (p, i) =>
            `${p.date}${i >= histN ? " (plan)" : ""} — TSS ${p.tss} · CTL ${p.ctl} · ATL ${p.atl} · TSB ${p.tsb}`,
        )
      : [];
  const xsDia = all.map((_, i) => xFor(i) / W);

  return (
    <div className={className}>
      <ChartReadout textos={textosDia} xs={xsDia}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="w-full text-foreground"
        style={{ height: variant === "mini" ? 140 : 220 }}
        role="img"
        aria-label={`Curva de carga (PMC). CTL actual ${last.ctl}, ATL ${last.atl}, TSB ${last.tsb}.`}
      >
        <defs>
          <clipPath id="pmc-clip-pos">
            <rect
              x={padL}
              y={padT}
              width={innerW}
              height={tsbZero - padT}
            />
          </clipPath>
          <clipPath id="pmc-clip-neg">
            <rect
              x={padL}
              y={tsbZero}
              width={innerW}
              height={padT + innerH - tsbZero}
            />
          </clipPath>
        </defs>
        <g opacity={0.18}>
          <path d={tsbAreaPath} fill="#10b981" clipPath="url(#pmc-clip-pos)" />
          <path d={tsbAreaPath} fill="#ef4444" clipPath="url(#pmc-clip-neg)" />
        </g>

        {variant === "full" &&
          yTickValues.map((v) => (
            <g key={`yl-${v}`}>
              <line
                x1={padL}
                x2={W - padR}
                y1={yLoadFor(v)}
                y2={yLoadFor(v)}
                stroke="currentColor"
                strokeOpacity={v === 0 ? 0.35 : 0.1}
                strokeDasharray={v === 0 ? undefined : "2 3"}
              />
              <text
                x={padL - 6}
                y={yLoadFor(v) + 3}
                fontSize="9"
                textAnchor="end"
                fill="currentColor"
                opacity={0.55}
              >
                {v}
              </text>
            </g>
          ))}

        {variant === "full" && (
          <>
            <line
              x1={padL}
              x2={W - padR}
              y1={tsbZero}
              y2={tsbZero}
              stroke="currentColor"
              strokeOpacity={0.25}
              strokeDasharray="2 4"
            />
            <text
              x={W - padR + 4}
              y={tsbZero + 3}
              fontSize="9"
              textAnchor="start"
              fill="currentColor"
              opacity={0.55}
            >
              TSB 0
            </text>
          </>
        )}

        {/* Sombreado de la zona futura (forecast). */}
        {futN > 0 && (
          <rect
            x={todayX}
            y={padT}
            width={Math.max(0, W - padR - todayX)}
            height={innerH}
            fill="currentColor"
            opacity={0.04}
          />
        )}

        {all.map((p, i) => {
          if (p.tss <= 0) return null;
          const isFuture = i >= histN;
          const y = yLoadFor(p.tss);
          const h = padT + innerH - y;
          return (
            <rect
              key={`b-${p.date}-${i}`}
              x={xFor(i) - barW / 2}
              y={y}
              width={barW}
              height={Math.max(1, h)}
              fill="currentColor"
              opacity={isFuture ? 0.10 : 0.22}
            >
              {/* UN SOLO string, no varios hijos. React 19 vacía en silencio
                  cualquier <title> cuyos `children` sean un array: escrito
                  como `{p.date}{cond}— TSS {p.tss}…` esto renderizaba
                  `<title></title>`, sin texto. El tooltip del PMC llevaba
                  tiempo sin decir nada a NADIE — ni con ratón ni con lector de
                  pantalla — y el aviso de React se perdía entre el ruido de la
                  consola. Reproducido con react-dom/server antes de tocarlo. */}
              <title>{`${p.date}${isFuture ? " (plan)" : ""} — TSS ${p.tss} · CTL ${p.ctl} · ATL ${p.atl} · TSB ${p.tsb}`}</title>
            </rect>
          );
        })}

        {/* Histórico sólido */}
        <path
          d={ctlPath}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={atlPath}
          fill="none"
          stroke="#ef4444"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray="3 2"
        />

        {/* Forecast (dashed) */}
        {futN > 0 && (
          <>
            <path
              d={ctlFutPath}
              fill="none"
              stroke="var(--primary)"
              strokeWidth={2}
              strokeOpacity={0.85}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray="4 3"
            />
            <path
              d={atlFutPath}
              fill="none"
              stroke="#ef4444"
              strokeWidth={1.5}
              strokeOpacity={0.85}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray="4 3"
            />
            {/* Separador "hoy" */}
            <line
              x1={todayX}
              x2={todayX}
              y1={padT}
              y2={padT + innerH}
              stroke="currentColor"
              strokeOpacity={0.45}
              strokeDasharray="2 2"
            />
            {variant === "full" && (
              <text
                x={todayX + 4}
                y={padT + 10}
                fontSize="9"
                fill="currentColor"
                opacity={0.6}
              >
                hoy
              </text>
            )}
          </>
        )}

        {variant === "full" &&
          xTicks.map(({ i, p }) => (
            <text
              key={`xt-${p.date}`}
              x={xFor(i)}
              y={H - padB + 14}
              fontSize="9"
              textAnchor="middle"
              fill="currentColor"
              opacity={0.55}
            >
              {p.date.slice(5)}
            </text>
          ))}

        {variant === "full" && (
          <g transform={`translate(${W - padR - 200}, ${padT + 4})`}>
            <rect
              width={200}
              height={20}
              fill="var(--card)"
              opacity={0.7}
              rx={4}
            />
            <g transform="translate(8, 13)" fontSize="10" fill="currentColor">
              <line
                x1={0}
                x2={14}
                y1={-3}
                y2={-3}
                stroke="var(--primary)"
                strokeWidth={2}
              />
              <text x={18} y={0}>
                CTL
              </text>
              <line
                x1={50}
                x2={64}
                y1={-3}
                y2={-3}
                stroke="#ef4444"
                strokeWidth={1.5}
                strokeDasharray="3 2"
              />
              <text x={68} y={0}>
                ATL
              </text>
              <rect
                x={102}
                y={-7}
                width={10}
                height={8}
                fill="currentColor"
                opacity={0.22}
              />
              <text x={116} y={0}>
                TSS
              </text>
              <rect
                x={144}
                y={-7}
                width={10}
                height={8}
                fill="#10b981"
                opacity={0.4}
              />
              <text x={158} y={0}>
                TSB
              </text>
            </g>
          </g>
        )}
      </svg>
      </ChartReadout>

      {variant === "full" && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
          <span>
            CTL <b className="text-foreground">{formatNumber(last.ctl, 1)}</b>
          </span>
          <span>
            ATL <b className="text-foreground">{formatNumber(last.atl, 1)}</b>
          </span>
          <span>
            TSB{" "}
            <b className={last.tsb >= 0 ? "text-emerald-600" : "text-red-600"}>
              {last.tsb >= 0 ? "+" : ""}
              {formatNumber(last.tsb, 1)}
            </b>
          </span>
        </div>
      )}
    </div>
  );
}
