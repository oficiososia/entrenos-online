import * as React from "react";

import { ChartReadout } from "@/components/ui/chart-readout";

export interface UsageDailyPoint {
  day: string; // ISO date YYYY-MM-DD
  real_cost: number;
  sonnet_cost: number;
}

interface UsageDailyChartProps {
  points: UsageDailyPoint[];
  formatUsd: (value: number) => string;
  /** Nombre legible del modelo de comparación hipotético (ej. "Claude Sonnet 4.7"). */
  comparisonModelLabel?: string;
}

/**
 * Chart inline sin librerías externas. Dos barras por día apiladas en columna:
 * - barra inferior (mono, opacidad alta) = coste real GPT-5.
 * - marcador horizontal punteado opaco = coste hipotético Sonnet (referencia).
 *
 * Diseño minimalista, ancho fluido vía CSS grid. Sin SVG: usamos divs con
 * altura proporcional para que sea responsive sin viewBox calculado.
 *
 * P2(chart-a11y): el chart usa divs con aria-hidden y title en el contenedor
 * padre — los lectores de pantalla no pueden navegar por los valores día a día.
 * Mejora pendiente: añadir un <table> oculto visualmente (sr-only) con los
 * mismos datos que sirva de alternativa textual accesible.
 */
export function UsageDailyChart({
  points,
  formatUsd,
  comparisonModelLabel = "Sonnet",
}: UsageDailyChartProps) {
  if (points.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No hay actividad diaria en este rango.
      </p>
    );
  }

  const maxValue = Math.max(
    0.000001, // evita división por cero
    ...points.map((p) => Math.max(p.real_cost, p.sonnet_cost)),
  );

  // El texto de cada día: el `title` de la barra con ratón y, con el dedo
  // (iPad, donde no hay hover), la línea de lectura de `ChartReadout`.
  const textos = points.map((p) =>
    [
      new Date(p.day + "T00:00:00").toLocaleDateString("es-ES", {
        day: "2-digit",
        month: "short",
      }),
      `Real: ${formatUsd(p.real_cost)}`,
      `Sonnet: ${formatUsd(p.sonnet_cost)}`,
    ].join(" · "),
  );

  return (
    <div className="flex flex-col gap-3">
      <ChartReadout textos={textos}>
      <div className="flex h-40 items-end gap-px overflow-x-auto pb-2">
        {points.map((p, i) => {
          const realPct = (p.real_cost / maxValue) * 100;
          const sonnetPct = (p.sonnet_cost / maxValue) * 100;
          const tooltip = textos[i];
          return (
            <div
              key={p.day}
              className="group relative flex h-full min-w-[10px] flex-1 flex-col justify-end"
              title={tooltip}
              data-chart-stop={i}
            >
              {/* Marcador hipotético Sonnet: línea punteada superior */}
              {p.sonnet_cost > 0 ? (
                <div
                  className="absolute left-0 right-0 border-t border-dashed border-muted-foreground/60"
                  style={{ bottom: `${sonnetPct}%` }}
                  aria-hidden
                />
              ) : null}
              {/* Barra real */}
              <div
                className="w-full rounded-t-sm bg-accent/70 transition-colors group-hover:bg-accent"
                style={{ height: `${realPct}%` }}
                aria-hidden
              />
            </div>
          );
        })}
      </div>
      </ChartReadout>

      {/* Eje X — primer y último día */}
      <div className="flex justify-between text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">
          {new Date(points[0].day + "T00:00:00").toLocaleDateString("es-ES", {
            day: "2-digit",
            month: "short",
          })}
        </span>
        <span className="font-mono tabular-nums">
          {new Date(
            points[points.length - 1].day + "T00:00:00",
          ).toLocaleDateString("es-ES", {
            day: "2-digit",
            month: "short",
          })}
        </span>
      </div>

      {/* Leyenda */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-sm bg-accent/70" />
          Real GPT-5
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-0 w-4 border-t border-dashed border-muted-foreground/60" />
          Hipotético {comparisonModelLabel}
        </span>
      </div>
    </div>
  );
}
