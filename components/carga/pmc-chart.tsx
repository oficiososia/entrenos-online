import { formatNumber, formatNumberConSigno } from "@/lib/format";
import { ChartReadout, type LecturaDePunto } from "@/components/ui/chart-readout";
import { fechaLarga, marcasDeFechas, marcasDelEje } from "@/lib/carga/ejes-de-grafica";
import type { PmcPoint } from "@/lib/actividades/metrics";
import { periodoDelDia, type PeriodoDeLesion } from "@/lib/athletes/lesiones/para-el-atleta";

/**
 * LA CURVA DE CARGA (PMC) — SVG propio, sin librería de gráficas (no hay
 * ninguna en el repo y esta no la justifica).
 *
 * Dos paneles con el mismo eje de fechas: arriba la carga (TSS del día en
 * barras, CTL y ATL en líneas, eje izquierdo «TSS/d»); abajo la forma (TSB en
 * área, verde por encima de 0 y roja por debajo, eje derecho). Cada serie con
 * SU color fijo de toda la app (`--carga-*`, `app/globals.css`, claro y
 * oscuro). La previsión, discontinua sobre fondo sombreado desde «hoy». Las
 * carreras (`marcas`), una línea vertical; la activa, más gruesa. Las
 * lesiones (`lesiones`, `periodosDeLesion`), una banda por etapa (más intensa
 * cuanto más aguda) con una tira arriba; al tocar un día, su lesión y etapa.
 *
 * Con el ratón encima o con el dedo (arrastrable), `ChartReadout` pinta la
 * guía, un punto en cada serie y la etiqueta con la fecha y los valores
 * EXACTOS del día: CTL · ATL · TSB · TSS.
 *
 * El SVG se estira a lo ancho (`preserveAspectRatio="none"`) con el alto fijo
 * en píxeles: las líneas no se deforman (`vector-effect`) y los textos de los
 * ejes son HTML, así que nunca salen estirados.
 */

const ALTO = 300;
const CARGA = { arriba: 8, abajo: 196 };
const FORMA = { arriba: 214, abajo: 292 };
const ANCHO = 1000;
/** Intensidad de la banda de lesión por etapa: más aguda, más marcada. */
const OPACIDAD_DE_ETAPA: Record<string, number> = { aguda: 0.16, controlada: 0.11, vuelta: 0.07 };

export function PmcChart({
  points,
  forecast,
  variant = "full",
  className,
  marcas,
  lesiones,
}: {
  points: PmcPoint[];
  forecast?: PmcPoint[];
  variant?: "full" | "mini";
  className?: string;
  /** Días marcados con una línea vertical (las carreras); la `activa`, más fuerte. */
  marcas?: ReadonlyArray<{ date: string; activa: boolean; nombre?: string }>;
  /** Los tramos de sus lesiones por etapa (`periodosDeLesion`). */
  lesiones?: readonly PeriodoDeLesion[];
}) {
  if (points.length === 0) {
    return (
      <div className={"rounded-md border border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground " + (className ?? "")}>
        Sin carga todavía.
      </div>
    );
  }

  const histN = points.length;
  const todos: PmcPoint[] = forecast && forecast.length > 0 ? [...points, ...forecast] : points;
  const n = todos.length;
  const xDe = (i: number) => (n === 1 ? ANCHO / 2 : (i / (n - 1)) * ANCHO);
  const anchoBarra = Math.max(1, (ANCHO / n) * 0.7);

  const ejeCarga = marcasDelEje(Math.max(50, ...todos.map((p) => Math.max(p.tss, p.ctl, p.atl))), 4);
  const yCarga = (v: number) => CARGA.abajo - (Math.max(0, v) / ejeCarga.tope) * (CARGA.abajo - CARGA.arriba);
  const ejeForma = marcasDelEje(Math.max(10, ...todos.map((p) => Math.abs(p.tsb))), 2);
  const ceroForma = (FORMA.arriba + FORMA.abajo) / 2;
  const yForma = (v: number) => ceroForma - (v / ejeForma.tope) * ((FORMA.abajo - FORMA.arriba) / 2);

  const linea = (desde: number, hasta: number, y: (p: PmcPoint) => number) =>
    todos
      .slice(desde, hasta)
      .map((p, k) => `${k === 0 ? "M" : "L"}${xDe(desde + k).toFixed(2)},${y(p).toFixed(2)}`)
      .join(" ");
  const finHist = histN; // [0, histN) real; [histN-1, n) previsión (enlazada).
  const area = (() => {
    const top = todos.map((p, i) => `${i === 0 ? "M" : "L"}${xDe(i).toFixed(2)},${yForma(p.tsb).toFixed(2)}`).join(" ");
    return `${top} L${xDe(n - 1).toFixed(2)},${ceroForma} L${xDe(0).toFixed(2)},${ceroForma} Z`;
  })();
  const xHoy = xDe(histN - 1);
  const hayPrevision = n > histN;

  const fechas = todos.map((p) => p.date);
  const marcasX = marcasDeFechas(fechas, variant === "mini" ? 4 : 8);
  const hoy = points[histN - 1];
  const nombreDe = new Map((marcas ?? []).map((m) => [m.date, m.nombre]));
  // Cada tramo de lesión, en índices de la serie (recortado a lo que se pinta).
  const bandas = (lesiones ?? []).flatMap((l) => {
    const i0 = fechas.findIndex((f) => f >= l.desde);
    if (i0 < 0) return [];
    let i1 = n - 1;
    if (l.hasta != null) {
      const fuera = fechas.findIndex((f) => f > l.hasta!);
      i1 = fuera < 0 ? n - 1 : fuera - 1;
    }
    return i1 >= i0 ? [{ l, i0, i1 }] : [];
  });
  const medioDia = n > 1 ? ANCHO / (n - 1) / 2 : 0;

  const lecturas: LecturaDePunto[] = todos.map((p, i) => {
    const carrera = nombreDe.get(p.date);
    const lesion = lesiones ? periodoDelDia(lesiones, p.date) : null;
    return {
      titulo: `${fechaLarga(p.date)}${i >= histN ? " · plan" : ""}${carrera ? ` · ${carrera}` : ""}${lesion ? ` · ${lesion.zona} · ${lesion.etapaEnPalabras}` : ""}`,
      valores: [
        { nombre: "CTL", valor: formatNumber(p.ctl, 1), color: "var(--carga-ctl)" },
        { nombre: "ATL", valor: formatNumber(p.atl, 1), color: "var(--carga-atl)" },
        { nombre: "TSB", valor: formatNumberConSigno(p.tsb, 1), color: p.tsb >= 0 ? "var(--carga-tsb)" : "var(--carga-tsb-neg)" },
        { nombre: "TSS", valor: formatNumber(p.tss), color: "var(--carga-tss)" },
      ],
      ys: [
        { y: yCarga(p.ctl) / ALTO, color: "var(--carga-ctl)" },
        { y: yCarga(p.atl) / ALTO, color: "var(--carga-atl)" },
        { y: yForma(p.tsb) / ALTO, color: p.tsb >= 0 ? "var(--carga-tsb)" : "var(--carga-tsb-neg)" },
      ],
    };
  });
  const xs = todos.map((_, i) => xDe(i) / ANCHO);
  const NS = { vectorEffect: "non-scaling-stroke" as const };

  return (
    <div className={className} data-testid="pmc-chart">
      {variant === "full" ? (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
          <Leyenda color="var(--carga-ctl)" forma="linea" nombre="CTL" valor={formatNumber(hoy.ctl, 1)} />
          <Leyenda color="var(--carga-atl)" forma="linea" nombre="ATL" valor={formatNumber(hoy.atl, 1)} />
          <Leyenda
            color={hoy.tsb >= 0 ? "var(--carga-tsb)" : "var(--carga-tsb-neg)"}
            forma="area"
            nombre="TSB"
            valor={formatNumberConSigno(hoy.tsb, 1)}
          />
          <Leyenda color="var(--carga-tss)" forma="barra" nombre="TSS" valor={formatNumber(hoy.tss)} />
          {marcas && marcas.length > 0 ? <Leyenda color="var(--carga-carrera)" forma="marca" nombre="Carrera" /> : null}
          {bandas.length > 0 ? <Leyenda color="var(--carga-lesion)" forma="area" nombre="Lesión" /> : null}
          {hayPrevision ? <Leyenda color="var(--muted-foreground)" forma="discontinua" nombre="Plan" /> : null}
        </div>
      ) : null}

      <div className="flex">
        {variant === "full" ? (
          <div className="relative w-9 shrink-0 text-[10px] tabular-nums text-muted-foreground" style={{ height: ALTO + 20 }}>
            {ejeCarga.valores.map((v) => (
              <span key={v} className="absolute right-1.5 -translate-y-1/2" style={{ top: yCarga(v) }}>
                {formatNumber(v)}
              </span>
            ))}
            <span className="absolute right-1.5" style={{ top: ALTO + 5 }}>
              TSS/d
            </span>
          </div>
        ) : null}

        <div className="relative min-w-0 flex-1">
          <ChartReadout lecturas={lecturas} xs={xs} marcoClassName="[&>svg]:block">
            <svg
              viewBox={`0 0 ${ANCHO} ${ALTO}`}
              preserveAspectRatio="none"
              className="w-full"
              style={{ height: ALTO }}
              role="img"
              aria-label={`Curva de carga. Hoy: CTL ${formatNumber(hoy.ctl, 1)}, ATL ${formatNumber(hoy.atl, 1)}, TSB ${formatNumberConSigno(hoy.tsb, 1)}.`}
            >
              {/* Rejilla discreta. */}
              {ejeCarga.valores.map((v) => (
                <line key={`g${v}`} x1={0} x2={ANCHO} y1={yCarga(v)} y2={yCarga(v)} stroke="var(--border)" strokeWidth={v === 0 ? 1 : 0.75} {...NS} />
              ))}
              {[-ejeForma.tope, 0, ejeForma.tope].map((v) => (
                <line key={`f${v}`} x1={0} x2={ANCHO} y1={yForma(v)} y2={yForma(v)} stroke="var(--border)" strokeWidth={v === 0 ? 1 : 0.75} {...NS} />
              ))}
              {marcasX.map((m) => (
                <line key={`x${m.i}`} x1={xDe(m.i)} x2={xDe(m.i)} y1={CARGA.arriba} y2={FORMA.abajo} stroke="var(--border)" strokeWidth={0.75} strokeDasharray="2 4" {...NS} />
              ))}

              {hayPrevision ? (
                <rect x={xHoy} y={0} width={Math.max(0, ANCHO - xHoy)} height={ALTO} fill="var(--muted-foreground)" opacity={0.07} />
              ) : null}

              {/* Las lesiones: una banda por etapa y su tira arriba. */}
              {bandas.map(({ l, i0, i1 }) => {
                const x = Math.max(0, xDe(i0) - medioDia);
                const w = Math.max(1, Math.min(ANCHO, xDe(i1) + medioDia) - x);
                return (
                  <g key={`l-${l.injuryId}-${l.desde}`} data-lesion-banda={l.etapa}>
                    <rect x={x} y={0} width={w} height={ALTO} fill="var(--carga-lesion)" opacity={OPACIDAD_DE_ETAPA[l.etapa] ?? 0.07} />
                    <rect x={x} y={0} width={w} height={5} fill="var(--carga-lesion)" opacity={0.85} />
                  </g>
                );
              })}

              {/* TSS del día. */}
              {todos.map((p, i) =>
                p.tss > 0 ? (
                  <rect
                    key={`b${i}`}
                    x={xDe(i) - anchoBarra / 2}
                    y={yCarga(p.tss)}
                    width={anchoBarra}
                    height={Math.max(0.5, CARGA.abajo - yCarga(p.tss))}
                    fill="var(--carga-tss)"
                    opacity={i >= histN ? 0.25 : 0.45}
                  />
                ) : null,
              )}

              {/* TSB: área verde arriba de 0, roja abajo. */}
              <defs>
                <clipPath id="pmc-forma-pos">
                  <rect x={0} y={FORMA.arriba - 4} width={ANCHO} height={ceroForma - FORMA.arriba + 4} />
                </clipPath>
                <clipPath id="pmc-forma-neg">
                  <rect x={0} y={ceroForma} width={ANCHO} height={FORMA.abajo - ceroForma + 4} />
                </clipPath>
              </defs>
              <path d={area} fill="var(--carga-tsb)" opacity={0.35} clipPath="url(#pmc-forma-pos)" />
              <path d={area} fill="var(--carga-tsb-neg)" opacity={0.35} clipPath="url(#pmc-forma-neg)" />

              {/* CTL y ATL: lo real sólido, la previsión discontinua. */}
              <path d={linea(0, finHist, (p) => yCarga(p.atl))} fill="none" stroke="var(--carga-atl)" strokeWidth={1.5} {...NS} />
              <path d={linea(0, finHist, (p) => yCarga(p.ctl))} fill="none" stroke="var(--carga-ctl)" strokeWidth={2.25} {...NS} />
              {hayPrevision ? (
                <>
                  <path d={linea(histN - 1, n, (p) => yCarga(p.atl))} fill="none" stroke="var(--carga-atl)" strokeWidth={1.5} strokeDasharray="5 4" {...NS} />
                  <path d={linea(histN - 1, n, (p) => yCarga(p.ctl))} fill="none" stroke="var(--carga-ctl)" strokeWidth={2.25} strokeDasharray="5 4" {...NS} />
                  <line x1={xHoy} x2={xHoy} y1={0} y2={ALTO} stroke="var(--foreground)" strokeOpacity={0.45} strokeDasharray="3 3" {...NS} />
                </>
              ) : null}

              {/* Las carreras. */}
              {marcas?.map((m) => {
                const i = fechas.indexOf(m.date);
                if (i < 0) return null;
                return (
                  <line
                    key={`m-${m.date}`}
                    data-marca={m.date}
                    x1={xDe(i)}
                    x2={xDe(i)}
                    y1={0}
                    y2={ALTO}
                    stroke="var(--carga-carrera)"
                    strokeWidth={m.activa ? 2.5 : 1.25}
                    strokeOpacity={m.activa ? 1 : 0.7}
                    {...NS}
                  />
                );
              })}
            </svg>
          </ChartReadout>

          {variant === "full" ? (
            <div className="relative h-5 text-[10px] tabular-nums text-muted-foreground">
              {marcasX.map((m) => (
                <span key={m.i} className="absolute top-1 -translate-x-1/2 whitespace-nowrap" style={{ left: `${(xDe(m.i) / ANCHO) * 100}%` }}>
                  {m.etiqueta}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {variant === "full" ? (
          <div className="relative w-9 shrink-0 text-[10px] tabular-nums text-muted-foreground" style={{ height: ALTO }}>
            {[ejeForma.tope, 0, -ejeForma.tope].map((v) => (
              <span key={v} className="absolute left-1.5 -translate-y-1/2" style={{ top: yForma(v) }}>
                {v === 0 ? "0" : formatNumberConSigno(v)}
              </span>
            ))}
            <span className="absolute left-1.5 -translate-y-full" style={{ top: FORMA.arriba - 6 }}>
              TSB
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Leyenda({
  color,
  forma,
  nombre,
  valor,
}: {
  color: string;
  forma: "linea" | "area" | "barra" | "marca" | "discontinua";
  nombre: string;
  valor?: string;
}) {
  const muestra =
    forma === "linea" ? (
      <span className="inline-block h-0.5 w-4 rounded-full" style={{ backgroundColor: color }} />
    ) : forma === "discontinua" ? (
      <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: color }} />
    ) : forma === "marca" ? (
      <span className="inline-block h-3 w-0.5" style={{ backgroundColor: color }} />
    ) : (
      <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: color, opacity: forma === "area" ? 0.6 : 0.7 }} />
    );
  return (
    <span className="flex items-center gap-1.5">
      {muestra}
      <span className="text-muted-foreground">{nombre}</span>
      {valor != null ? <b className="font-semibold text-foreground">{valor}</b> : null}
    </span>
  );
}
