"use client";

/**
 * forma-prevista.tsx — LA GRÁFICA DE FORMA del mapa de temporada (CTL y ATL
 * en líneas, TSB en barras sobre su cero): una fila más de la tabla del mapa
 * (`tabla-del-mapa.tsx`), en una celda que abarca todas las semanas, así que
 * cada x cae en el centro de SU columna y se desplaza con el mismo scroll.
 *
 * Vuelve el 15-oct-2026 («¿y las gráficas que había antes?»): es la de
 * `rejilla-del-mapa.tsx` (retirada en d2b80a8) sin su leyenda; las tres
 * palabras CTL · ATL · TSB van en la etiqueta de la fila, en su color. En el
 * iPad no hay hover: tocar o arrastrar por ella escribe la semana entera
 * (`ChartReadout`), y los números de CTL y TSB siguen en sus filas.
 */

import { ChartReadout } from "@/components/ui/chart-readout";
import { formatNumber, formatNumberConSigno } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import type { SemanaMapa } from "@/lib/periodization/mapa-temporada/tipos";
import { esEstimada } from "@/lib/periodization/carga-del-plan";

/** Los colores de las tres series: la etiqueta de la fila usa los mismos. */
export const COLOR_CTL = "var(--primary)";
export const COLOR_ATL = "#ef4444";
export const COLOR_TSB_POSITIVO = "#10b981";

/** El TSB y la rampa con su signo: el mismo formato que la Foto (`formatNumberConSigno`). */
const signo = (n: number) => formatNumberConSigno(n, 0);

export function FormaPrevista({
  semanas,
  lunes,
  carreras,
  seleccionada,
}: {
  /** Una por columna de la tabla; `null` = semana sin datos (fuera del plan). */
  semanas: Array<SemanaMapa | null>;
  lunes: string[];
  /** Día de cada carrera: su semana (columna) y el día dentro de ella (0 = lunes). */
  carreras: Array<{ semana: number; dia: number; clave: string }>;
  /** Columna de la semana abierta (o null). */
  seleccionada: number | null;
}) {
  const n = semanas.length;
  const W = n * 100;
  const H = 150;
  const arriba = 92; // alto del panel CTL/ATL
  const baseTsb = 122; // cero del TSB
  const ctl = semanas.map((s) => s?.ctl ?? null);
  const atl = semanas.map((s) => s?.atl ?? null);
  const tsb = semanas.map((s) => s?.tsb ?? null);
  const max = Math.max(10, ...ctl.filter((v): v is number => v != null), ...atl.filter((v): v is number => v != null));
  const maxTsb = Math.max(10, ...tsb.filter((v): v is number => v != null).map((v) => Math.abs(v)));
  const x = (i: number) => (i + 0.5) * 100;
  const y = (v: number) => 6 + (arriba - 6) * (1 - v / max);
  const linea = (vals: Array<number | null>) =>
    vals
      .map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`))
      .filter(Boolean)
      .join(" ");
  const textos = semanas.map((s, i) =>
    s && s.ctl != null
      ? `${formatShortDate(lunes[i]!)} · CTL ${formatNumber(s.ctl, 0)} · ATL ${formatNumber(s.atl ?? 0, 0)} · TSB ${signo(s.tsb ?? 0)} · ${formatNumber(s.horas_total, 1)} h · ${esEstimada(s.fuente_carga) ? "≈" : ""}${s.tss_forma} TSS`
      : `${formatShortDate(lunes[i]!)} · —`,
  );
  return (
    <ChartReadout
      textos={textos}
      xs={semanas.map((_, i) => (i + 0.5) / n)}
      pista=""
      // El dedo en horizontal desplaza la tabla (como en el resto de filas); tocar lee la semana.
      marcoClassName="touch-auto! [&>svg]:block"
      // La línea de lectura se queda a la vista aunque la tabla se haya desplazado.
      className="[&>p]:sticky [&>p]:left-28 [&>p]:w-max [&>p]:px-1"
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block h-36 w-full text-foreground"
        role="img"
        aria-label="CTL, ATL y TSB por semana"
      >
        {seleccionada != null ? <rect x={seleccionada * 100} width={100} y={0} height={H} fill="var(--primary)" fillOpacity={0.08} /> : null}
        <line x1={0} x2={W} y1={baseTsb} y2={baseTsb} stroke="currentColor" strokeOpacity={0.25} vectorEffect="non-scaling-stroke" />
        {tsb.map((v, i) =>
          v == null ? null : (
            <rect
              key={`b${i}`}
              x={x(i) - 30}
              width={60}
              y={v >= 0 ? baseTsb - (v / maxTsb) * 26 : baseTsb}
              height={Math.max(0.5, (Math.abs(v) / maxTsb) * 26)}
              fill={v >= 0 ? COLOR_TSB_POSITIVO : COLOR_ATL}
              fillOpacity={0.55}
            >
              <title>{textos[i]}</title>
            </rect>
          ),
        )}
        {carreras.map((c) => (
          <line
            key={c.clave}
            x1={(c.semana + c.dia / 7) * 100}
            x2={(c.semana + c.dia / 7) * 100}
            y1={0}
            y2={H}
            stroke="var(--destructive)"
            strokeDasharray="3 4"
            strokeOpacity={0.7}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <polyline points={linea(atl)} fill="none" stroke={COLOR_ATL} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <polyline points={linea(ctl)} fill="none" stroke={COLOR_CTL} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
    </ChartReadout>
  );
}
