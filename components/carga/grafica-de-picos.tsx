import { ChartReadout, type LecturaDePunto } from "@/components/ui/chart-readout";

/**
 * LA GRÁFICA DE PICOS — la de «Peaks» de TrainingPeaks: el mejor valor por
 * duración o distancia sobre un eje X LOGARÍTMICO, como ÁREA rellena, y otro
 * periodo encima si se compara. SVG propio con el mismo sistema que el PMC y
 * la curva de potencia de antes: alto fijo, ancho estirado
 * (`preserveAspectRatio="none"` con `vector-effect`), ejes y puntos en HTML
 * (nada sale deformado), y `ChartReadout` para la lectura EXACTA al pasar el
 * ratón o al tocar y arrastrar el dedo (iPad).
 *
 * No sabe de vatios ni de ritmos: recibe las series ya alineadas con `xs`, el
 * eje Y y cómo escribir cada valor. Un eje `invertido` pone el valor MENOR
 * arriba (el ritmo: más rápido, más alto) y el área baja hasta el ritmo más
 * lento.
 *
 * Lo pintan `picos-de-potencia.tsx` y `picos-de-ritmo.tsx`. Sin estado propio: va en el cliente con `picos-de-la-carga.tsx`.
 */

const ALTO = 280;
const ARRIBA = 10;
const ABAJO = 270;
const ANCHO = 1000;

export interface SerieDePicos {
  /** Nombre corto para la lectura («Histórico», «Año»). */
  nombre: string;
  /** La leyenda con sus fechas («Mejor histórico · 1 nov 2024 – 20 oct 2026»). */
  leyenda: string;
  color: string;
  /** Un valor por cada `xs` (`null` = sin dato a esa duración o distancia). */
  valores: ReadonlyArray<number | null>;
  /** El día (`start_date_local`) de cada valor. */
  dias: ReadonlyArray<string | null>;
}

export interface EjeDePicos {
  valores: readonly number[];
  min: number;
  max: number;
  /** El valor menor arriba (ritmo). */
  invertido?: boolean;
  formato: (v: number) => string;
}

function fmtDia(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
}

export function GraficaDePicos({
  xs,
  etiquetaX,
  marcasX,
  series,
  eje,
  formatoValor,
  delta,
  ariaLabel,
  testId,
}: {
  /** Las duraciones o distancias, de menor a mayor. */
  xs: readonly number[];
  etiquetaX: (x: number) => string;
  marcasX: ReadonlyArray<{ x: number; etiqueta: string }>;
  /** La primera es la del periodo principal; la segunda, la comparada. */
  series: readonly SerieDePicos[];
  eje: EjeDePicos;
  formatoValor: (v: number) => string;
  /** La diferencia de la principal frente a la comparada, ya escrita. */
  delta?: (principal: number, comparado: number) => string;
  ariaLabel: string;
  testId: string;
}) {
  const lMin = Math.log10(xs[0]);
  const lMax = Math.log10(xs[xs.length - 1]);
  const xDe = (x: number) => (lMax === lMin ? ANCHO / 2 : ((Math.log10(x) - lMin) / (lMax - lMin)) * ANCHO);
  const rango = eje.max - eje.min || 1;
  const yDe = (v: number) => {
    const f = Math.min(1, Math.max(0, (v - eje.min) / rango));
    return eje.invertido ? ARRIBA + f * (ABAJO - ARRIBA) : ABAJO - f * (ABAJO - ARRIBA);
  };
  const NS = { vectorEffect: "non-scaling-stroke" as const };

  const conDato = (s: SerieDePicos) => xs.flatMap((x, i) => (s.valores[i] != null ? [{ x, v: s.valores[i]!, i }] : []));
  const trazo = (pts: Array<{ x: number; v: number }>) =>
    pts.map((p, k) => `${k === 0 ? "M" : "L"}${xDe(p.x).toFixed(2)},${yDe(p.v).toFixed(2)}`).join(" ");
  const area = (pts: Array<{ x: number; v: number }>) =>
    pts.length === 0 ? "" : `${trazo(pts)} L${xDe(pts.at(-1)!.x).toFixed(2)},${ABAJO} L${xDe(pts[0].x).toFixed(2)},${ABAJO} Z`;

  // Una lectura por cada x con algún dato.
  const indices = xs.map((_, i) => i).filter((i) => series.some((s) => s.valores[i] != null));
  const [principal, comparado] = series;
  const lecturas: LecturaDePunto[] = indices.map((i) => {
    const valores: Array<{ nombre: string; valor: string; color?: string }> = [];
    const ys: Array<{ y: number; color: string }> = [];
    for (const s of series) {
      const v = s.valores[i];
      if (v == null) continue;
      const dia = fmtDia(s.dias[i]);
      valores.push({ nombre: `${s.nombre}${dia ? ` · ${dia}` : ""}`, valor: formatoValor(v), color: s.color });
      ys.push({ y: yDe(v) / ALTO, color: s.color });
    }
    const a = principal?.valores[i];
    const b = comparado?.valores[i];
    if (delta && a != null && b != null) valores.push({ nombre: "Δ", valor: delta(a, b) });
    return { titulo: etiquetaX(xs[i]), valores, ys };
  });
  const xsLectura = indices.map((i) => xDe(xs[i]) / ANCHO);

  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {series.map((s) => (
          <span key={s.leyenda} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: s.color, opacity: 0.75 }} />
            <span className="text-muted-foreground">{s.leyenda}</span>
          </span>
        ))}
      </div>

      <div className="flex">
        <div className="relative w-14 shrink-0 text-[10px] tabular-nums text-muted-foreground" style={{ height: ALTO }}>
          {eje.valores.map((v) => (
            <span key={v} className="absolute right-1.5 -translate-y-1/2 whitespace-nowrap" style={{ top: yDe(v) }}>
              {eje.formato(v)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <ChartReadout lecturas={lecturas} xs={xsLectura} marcoClassName="[&>svg]:block">
            <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" className="w-full" style={{ height: ALTO }} role="img" aria-label={ariaLabel}>
              {eje.valores.map((v) => (
                <line key={`y${v}`} x1={0} x2={ANCHO} y1={yDe(v)} y2={yDe(v)} stroke="var(--border)" strokeWidth={0.75} {...NS} />
              ))}
              <line x1={0} x2={ANCHO} y1={ABAJO} y2={ABAJO} stroke="var(--border)" strokeWidth={1} {...NS} />
              {marcasX.map((m) => (
                <line key={`x${m.x}`} x1={xDe(m.x)} x2={xDe(m.x)} y1={ARRIBA} y2={ABAJO} stroke="var(--border)" strokeWidth={0.75} strokeDasharray="2 4" {...NS} />
              ))}
              {series.map((s, k) => {
                const pts = conDato(s);
                if (pts.length === 0) return null;
                return (
                  <g key={s.leyenda} data-serie={k === 0 ? "principal" : "comparado"}>
                    <path d={area(pts)} fill={s.color} opacity={k === 0 ? 0.28 : 0.22} />
                    <path d={trazo(pts)} fill="none" stroke={s.color} strokeWidth={k === 0 ? 2.25 : 1.75} {...NS} />
                  </g>
                );
              })}
            </svg>
          </ChartReadout>
          <div className="relative h-5 text-[10px] tabular-nums text-muted-foreground">
            {marcasX.map((m) => (
              <span
                key={m.x}
                className={`absolute top-1 whitespace-nowrap ${xDe(m.x) <= 0 ? "" : xDe(m.x) >= ANCHO ? "-translate-x-full" : "-translate-x-1/2"}`}
                style={{ left: `${(xDe(m.x) / ANCHO) * 100}%` }}
              >
                {m.etiqueta}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
