import Link from "next/link";

import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { classifyDeviation, type CompareTableResult, type DeviationLevel } from "@/lib/periodization/compare-core";

/**
 * Vista de varianza multi-atleta (Fase 7, cierre: `diseno.md` §4.4,
 * `plan-implementacion.md` Fase 7). Fila = atleta, columnas = metricas de
 * enfasis clave. Color diverging por desviacion del grupo (P0.4 no aplica
 * aqui: esto compara PLANES entre atletas, no cumplimiento).
 *
 * El "rationale" de por que un atleta lleva un enfasis distinto es
 * necesariamente heuristico (limitador declarado, target_ctl del evento,
 * fase del plan): se expone en el tooltip de cada celda con desviacion
 * marcada, en vez de fingir una explicacion causal precisa.
 */

const DEVIATION_CLS: Record<DeviationLevel, string> = {
  low: "text-foreground",
  mid: "bg-amber-50 text-amber-900 dark:bg-amber-900/20 dark:text-amber-200",
  high: "bg-orange-100 text-orange-900 dark:bg-orange-900/30 dark:text-orange-200 font-semibold",
};

function DeviationCell({
  value,
  groupAverage,
  format,
  rationale,
}: {
  value: number | null;
  groupAverage: number | null;
  format: (v: number) => string;
  rationale: (v: number, avg: number | null) => string;
}) {
  const level = classifyDeviation(value, groupAverage);
  const cls = level ? DEVIATION_CLS[level] : "text-muted-foreground";

  if (value == null) {
    return (
      <td className="border-r border-b border-border px-2 py-1.5 text-center font-mono text-xs tabular-nums text-muted-foreground">
        ·
      </td>
    );
  }

  return (
    <td className={cn("border-r border-b border-border px-2 py-1.5 text-center", cls)}>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className="w-full rounded font-mono text-xs tabular-nums hover:underline"
            >
              {format(value)}
            </button>
          }
        />
        <TooltipContent side="top">{rationale(value, groupAverage)}</TooltipContent>
      </Tooltip>
    </td>
  );
}

const HEADER_CLS =
  "border-r border-b border-border bg-muted/40 px-2 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground";

export function PeriodizationCompareTable({ data }: { data: CompareTableResult }) {
  if (data.rows.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        No se han encontrado esos planes.
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-max min-w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className={cn(HEADER_CLS, "sticky left-0 z-10 bg-background")}>Atleta</th>
              <th className={HEADER_CLS}>Limitador</th>
              <th className={HEADER_CLS}>CTL objetivo</th>
              <th
                className={HEADER_CLS}
                title="% medio de tiempo en Z2 durante las semanas de fase build (PREPARATORIO)"
              >
                % Z2 build
              </th>
              <th className={HEADER_CLS}>Horas nat/sem</th>
              <th className={HEADER_CLS}>Horas bici/sem</th>
              <th className={HEADER_CLS}>Horas carr/sem</th>
              <th
                className={HEADER_CLS}
                title="Ramp rate medio (ΔCTL/semana) de todo el plan"
              >
                Ramp medio
              </th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.periodization_id}>
                <td className="sticky left-0 z-10 whitespace-nowrap border-r border-b border-border bg-background px-2 py-1.5 text-left">
                  <Link
                    href={`/periodization/${row.periodization_id}`}
                    className="font-medium text-foreground hover:underline"
                  >
                    {row.athlete_name}
                  </Link>
                </td>
                <td className="border-r border-b border-border px-2 py-1.5 text-center text-xs text-muted-foreground">
                  {row.limiter ?? "—"}
                </td>
                <DeviationCell
                  value={row.target_ctl}
                  groupAverage={data.group_averages.target_ctl}
                  format={(v) => formatNumber(v, 0)}
                  rationale={(v, avg) =>
                    `CTL objetivo ${formatNumber(v, 0)} · media del grupo ${formatNumber(avg, 0)}.`
                  }
                />
                <DeviationCell
                  value={row.emphasis_z2_build_pct}
                  groupAverage={data.group_averages.emphasis_z2_build_pct}
                  format={(v) => `${formatNumber(v, 0)}%`}
                  rationale={(v, avg) =>
                    `${formatNumber(v, 0)}% del tiempo en Z2 durante build (media del grupo ${avg != null ? `${formatNumber(avg, 0)}%` : "—"}).`
                  }
                />
                <DeviationCell
                  value={row.horas_swim_avg}
                  groupAverage={data.group_averages.horas_swim_avg}
                  format={(v) => formatNumber(v, 1)}
                  rationale={(v, avg) =>
                    `${formatNumber(v, 1)}h/sem natación (media ${formatNumber(avg, 1)}h).`
                  }
                />
                <DeviationCell
                  value={row.horas_bike_avg}
                  groupAverage={data.group_averages.horas_bike_avg}
                  format={(v) => formatNumber(v, 1)}
                  rationale={(v, avg) =>
                    `${formatNumber(v, 1)}h/sem ciclismo (media ${formatNumber(avg, 1)}h).`
                  }
                />
                <DeviationCell
                  value={row.horas_run_avg}
                  groupAverage={data.group_averages.horas_run_avg}
                  format={(v) => formatNumber(v, 1)}
                  rationale={(v, avg) =>
                    `${formatNumber(v, 1)}h/sem carrera (media ${formatNumber(avg, 1)}h).${row.limiter?.startsWith("carrera") ? " Carrera es el limitador, así que se le da más volumen." : ""}`
                  }
                />
                <DeviationCell
                  value={row.ramp_rate_avg}
                  groupAverage={data.group_averages.ramp_rate_avg}
                  format={(v) =>
                    v > 0 ? `+${formatNumber(v, 1)}` : formatNumber(v, 1)
                  }
                  /* El `0.30` del final NO se localiza: es FÓRMULA, no medida.
                     Con coma, `min(0,30×CTL, 8)` se lee como min de TRES
                     argumentos (0 · 30×CTL · 8); la coma decimal obligaría a
                     pasar el separador a `;` e inventar una notación que no
                     usa nadie. Es además la constante de una decisión LOCKED
                     del entrenador, y se cita igual que está escrita en la
                     doctrina. Las dos medidas de la misma frase SÍ llevan coma. */
                  rationale={(v, avg) =>
                    `Ramp medio ${formatNumber(v, 1)} CTL/sem (media ${formatNumber(avg, 1)}). Gobernado por el cap híbrido D-B: min(0.30×CTL, 8).`
                  }
                />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </TooltipProvider>
  );
}
