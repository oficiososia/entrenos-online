import { formatNumber } from "@/lib/format";
import { ChartReadout, type LecturaDePunto } from "@/components/ui/chart-readout";
import { marcasDelEje } from "@/lib/strava/ejes-de-grafica";
import type { MmpPoint } from "@/lib/strava/mmp";

/**
 * LA CURVA DE POTENCIA (MMP) — SVG propio, eje X logarítmico (5 s → 1 h).
 *
 * Dos series con su trazo: el periodo elegido (línea continua del color
 * primario, con sus puntos) y el anterior (discontinua gris), si trae datos.
 * Hasta el 20-oct los colores se escribían `hsl(var(--primary))` sobre tokens
 * que son `oklch(…)`: un color inválido, así que el trazo no se pintaba y los
 * puntos salían negros (el relleno por defecto de SVG).
 *
 * Alto fijo y ancho estirado (`preserveAspectRatio="none"`, líneas con
 * `vector-effect`), ejes y puntos en HTML: nada sale deformado. Con el ratón
 * o el dedo, la guía y la etiqueta con los vatios EXACTOS de las dos series
 * en esa duración, su día y la diferencia.
 *
 * Lo pinta `curva-de-potencia.tsx` (análisis del atleta).
 */

const ALTO = 260;
const ARRIBA = 10;
const ABAJO = 250;
const ANCHO = 1000;

const MARCAS_X: Array<{ s: number; etiqueta: string }> = [
  { s: 5, etiqueta: "5 s" },
  { s: 10, etiqueta: "10 s" },
  { s: 30, etiqueta: "30 s" },
  { s: 60, etiqueta: "1 min" },
  { s: 300, etiqueta: "5 min" },
  { s: 600, etiqueta: "10 min" },
  { s: 1200, etiqueta: "20 min" },
  { s: 3600, etiqueta: "1 h" },
];

const ACTUAL = "var(--primary)";
const ANTERIOR = "var(--muted-foreground)";

function fmtDuracion(s: number): string {
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${formatNumber(s / 3600, s % 3600 === 0 ? 0 : 1)} h`;
}

function fmtDia(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
}

export function MmpCurveChart({ current, previous }: { current: MmpPoint[]; previous?: MmpPoint[] }) {
  const actual = current.filter((p) => p.max_watts > 0);
  if (actual.length === 0) return <p className="text-muted-foreground text-sm">Sin salidas con potencia.</p>;
  const anterior = (previous ?? []).filter((p) => p.max_watts > 0);
  const degraded = current.some((p) => p.degraded);

  const todos = [...actual, ...anterior];
  const dMin = Math.min(...todos.map((p) => p.duration_s));
  const dMax = Math.max(...todos.map((p) => p.duration_s));
  const eje = marcasDelEje(Math.max(...todos.map((p) => p.max_watts)), 4);
  const lMin = Math.log10(dMin);
  const lMax = Math.log10(dMax);
  const xDe = (s: number) => (lMax === lMin ? ANCHO / 2 : ((Math.log10(s) - lMin) / (lMax - lMin)) * ANCHO);
  const yDe = (w: number) => ABAJO - (w / eje.tope) * (ABAJO - ARRIBA);
  const linea = (pts: MmpPoint[]) => pts.map((p, i) => `${i === 0 ? "M" : "L"}${xDe(p.duration_s).toFixed(2)},${yDe(p.max_watts).toFixed(2)}`).join(" ");

  const delAnterior = new Map(anterior.map((p) => [p.duration_s, p]));
  const lecturas: LecturaDePunto[] = actual.map((p) => {
    const a = delAnterior.get(p.duration_s);
    const valores = [{ nombre: `Actual${p.achieved_at ? ` · ${fmtDia(p.achieved_at)}` : ""}`, valor: `${p.max_watts} W`, color: ACTUAL }];
    if (a) {
      const pct = Math.round(((p.max_watts - a.max_watts) / a.max_watts) * 100);
      valores.push({ nombre: `Anterior${a.achieved_at ? ` · ${fmtDia(a.achieved_at)}` : ""}`, valor: `${a.max_watts} W`, color: ANTERIOR });
      valores.push({ nombre: "Δ", valor: `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)} %`, color: "" });
    }
    const ys = [{ y: yDe(p.max_watts) / ALTO, color: ACTUAL }];
    if (a) ys.push({ y: yDe(a.max_watts) / ALTO, color: ANTERIOR });
    return { titulo: fmtDuracion(p.duration_s), valores: valores.map((v) => (v.color ? v : { nombre: v.nombre, valor: v.valor })), ys };
  });
  const xs = actual.map((p) => xDe(p.duration_s) / ANCHO);
  const NS = { vectorEffect: "non-scaling-stroke" as const };

  return (
    <div className="flex flex-col gap-2" data-testid="mmp-curve-chart">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full" style={{ backgroundColor: ACTUAL }} />
          <span className="text-muted-foreground">Actual</span>
        </span>
        {anterior.length > 0 ? (
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: ANTERIOR }} />
            <span className="text-muted-foreground">Periodo anterior</span>
          </span>
        ) : null}
        {degraded ? <span className="text-amber-700 dark:text-amber-400">≤30 s aproximado</span> : null}
      </div>

      <div className="flex">
        <div className="relative w-12 shrink-0 text-[10px] tabular-nums text-muted-foreground" style={{ height: ALTO }}>
          {eje.valores.map((w) => (
            <span key={w} className="absolute right-1.5 -translate-y-1/2" style={{ top: yDe(w) }}>
              {formatNumber(w)} W
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <ChartReadout lecturas={lecturas} xs={xs} marcoClassName="[&>svg]:block">
            <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" className="w-full" style={{ height: ALTO }} role="img" aria-label="Curva de potencia">
              {eje.valores.map((w) => (
                <line key={`y${w}`} x1={0} x2={ANCHO} y1={yDe(w)} y2={yDe(w)} stroke="var(--border)" strokeWidth={w === 0 ? 1 : 0.75} {...NS} />
              ))}
              {MARCAS_X.filter((m) => m.s >= dMin && m.s <= dMax).map((m) => (
                <line key={`x${m.s}`} x1={xDe(m.s)} x2={xDe(m.s)} y1={ARRIBA} y2={ABAJO} stroke="var(--border)" strokeWidth={0.75} strokeDasharray="2 4" {...NS} />
              ))}
              {anterior.length > 0 ? (
                <path data-serie="anterior" d={linea(anterior)} fill="none" stroke={ANTERIOR} strokeWidth={1.75} strokeDasharray="6 4" {...NS} />
              ) : null}
              <path data-serie="actual" d={linea(actual)} fill="none" stroke={ACTUAL} strokeWidth={2.5} {...NS} />
            </svg>
            {actual.map((p) => (
              <span
                key={p.duration_s}
                aria-hidden="true"
                className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background"
                style={{ left: `${(xDe(p.duration_s) / ANCHO) * 100}%`, top: yDe(p.max_watts), backgroundColor: ACTUAL }}
              />
            ))}
          </ChartReadout>
          <div className="relative h-5 text-[10px] tabular-nums text-muted-foreground">
            {MARCAS_X.filter((m) => m.s >= dMin && m.s <= dMax).map((m) => (
              <span key={m.s} className="absolute top-1 -translate-x-1/2 whitespace-nowrap" style={{ left: `${(xDe(m.s) / ANCHO) * 100}%` }}>
                {m.etiqueta}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
