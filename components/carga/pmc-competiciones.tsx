"use client";

/**
 * Las carreras del atleta sobre su PMC y, al tocar una, su periodo: las
 * semanas antes y después con su TSS y su CTL, la subida, el taper y la forma
 * la víspera. Los números salen de `periodoDeCarrera`
 * (`lib/carreras/carga-alrededor.ts`); la curva es `PmcChart`, la de siempre,
 * con una línea por carrera.
 *
 * Táctil (iPad): las carreras son botones de 44 px en una fila con su propio
 * desplazamiento; nada depende del hover. Lo pinta la pestaña PMC del análisis
 * (`app/(app)/athletes/[id]/pmc/page.tsx`).
 */

import * as React from "react";

import { PmcChart } from "@/components/carga/pmc-chart";
import { formatNumber, formatNumberConSigno } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import type { PeriodoDeCarrera } from "@/lib/carreras/carga-alrededor";
import type { PmcPoint } from "@/lib/actividades/metrics";
import type { PeriodoDeLesion } from "@/lib/athletes/lesiones/para-el-atleta";

function etiquetaSemana(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export function PmcCompeticiones({
  puntos,
  periodos,
  lesiones,
}: {
  puntos: PmcPoint[];
  periodos: PeriodoDeCarrera[];
  lesiones?: readonly PeriodoDeLesion[];
}) {
  const [elegida, setElegida] = React.useState<string>(periodos.at(-1)?.carrera.id ?? "");
  const p = periodos.find((x) => x.carrera.id === elegida) ?? null;
  const marcas = React.useMemo(
    () => periodos.map((x) => ({ date: x.carrera.fecha, activa: x.carrera.id === elegida, nombre: x.carrera.nombre })),
    [periodos, elegida],
  );

  return (
    <div data-testid="pmc-competiciones" className="flex flex-col gap-3">
      <PmcChart points={puntos} variant="full" marcas={marcas} lesiones={lesiones} />

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Carreras">
        {periodos.map((x) => {
          const activa = x.carrera.id === elegida;
          return (
            <button
              key={x.carrera.id}
              type="button"
              role="tab"
              aria-selected={activa}
              onClick={() => setElegida(x.carrera.id)}
              className={
                "flex h-11 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-sm whitespace-nowrap " +
                (activa ? "border-amber-500 bg-amber-50 text-foreground dark:bg-amber-500/10" : "border-border text-muted-foreground")
              }
            >
              <span className="tabular-nums">{formatShortDate(x.carrera.fecha)} {x.carrera.fecha.slice(2, 4)}</span>
              <span className="max-w-[12rem] truncate text-foreground">{x.carrera.nombre}</span>
              {x.carrera.prioridad ? <span className="text-xs font-semibold">{x.carrera.prioridad}</span> : null}
            </button>
          );
        })}
      </div>

      {p ? (
        <div className="flex flex-col gap-2" role="tabpanel">
          <dl className="grid grid-cols-3 gap-x-4 gap-y-1 text-sm tabular-nums sm:grid-cols-6">
            <div>
              <dt className="text-xs text-muted-foreground">CTL víspera</dt>
              <dd className="font-medium">{p.vispera ? formatNumber(p.vispera.ctl, 1) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">ATL víspera</dt>
              <dd className="font-medium">{p.vispera ? formatNumber(p.vispera.atl, 1) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">TSB víspera</dt>
              <dd className={"font-medium " + (p.vispera && p.vispera.tsb >= 0 ? "text-emerald-600" : "text-red-600")}>
                {p.vispera ? formatNumberConSigno(p.vispera.tsb, 1) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Subida CTL</dt>
              <dd className="font-medium">{p.subidaCtl != null ? formatNumberConSigno(p.subidaCtl, 1) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Sem. −1</dt>
              <dd className="font-medium">{p.semanaPreviaPct != null ? `${formatNumberConSigno(p.semanaPreviaPct)} %` : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Taper</dt>
              <dd className="font-medium">{p.diasTaper} d</dd>
            </div>
          </dl>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] border-collapse text-sm tabular-nums">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="px-1.5 py-1 text-left font-medium">Sem.</th>
                  <th className="px-1.5 py-1 text-left font-medium">Días</th>
                  <th className="px-1.5 py-1 text-right font-medium">TSS</th>
                  <th className="px-1.5 py-1 text-right font-medium">Δ</th>
                  <th className="px-1.5 py-1 text-right font-medium">CTL</th>
                </tr>
              </thead>
              <tbody>
                {p.semanas.map((s, i) => {
                  const anterior = i > 0 ? p.semanas[i - 1].tss : null;
                  const delta = anterior && anterior > 0 ? Math.round((s.tss / anterior - 1) * 100) : null;
                  const esPico = p.pico?.n === s.n;
                  return (
                    <React.Fragment key={s.n}>
                      {s.n === 1 ? (
                        <tr className="border-t-2 border-amber-500">
                          <td className="px-1.5 py-1 font-medium">Día</td>
                          <td className="px-1.5 py-1">{formatShortDate(p.carrera.fecha)}</td>
                          <td className="px-1.5 py-1 text-right">{formatNumber(p.tssDelDia)}</td>
                          <td />
                          <td />
                        </tr>
                      ) : null}
                      <tr className={"border-t border-border " + (esPico ? "font-semibold" : "")}>
                        <td className="px-1.5 py-1">{etiquetaSemana(s.n)}</td>
                        <td className="px-1.5 py-1 whitespace-nowrap text-muted-foreground">
                          {formatShortDate(s.desde)} – {formatShortDate(s.hasta)}
                        </td>
                        <td className="px-1.5 py-1 text-right">{formatNumber(s.tss)}</td>
                        <td className="px-1.5 py-1 text-right text-muted-foreground">
                          {delta != null && s.n !== 1 ? `${formatNumberConSigno(delta)} %` : ""}
                        </td>
                        <td className="px-1.5 py-1 text-right">{formatNumber(s.ctl, 1)}</td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
