import { formatNumber } from "@/lib/format";
import { GraficaDePicos } from "@/components/carga/grafica-de-picos";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CurvaDePotencia } from "@/lib/actividades/curva-de-potencia";
import { marcasDelEje } from "@/lib/carga/ejes-de-grafica";
import { VENTANAS_DE_PICOS_S } from "@/lib/actividades/mmp-guardada";

/**
 * LOS PICOS DE POTENCIA DE BICI — la «Peaks - Power: Bike» de TrainingPeaks:
 * los mejores vatios de 5 s a 3 h del periodo (por defecto el MEJOR HISTÓRICO,
 * `lib/carga/periodo-picos.ts`), como área, y otro periodo encima si se
 * compara. Debajo, la tabla exacta: vatios y día de cada mejor; con
 * comparación, los del otro periodo y la diferencia.
 *
 * Antes era «Curva de potencia» (`curva-de-potencia.tsx` + `mmp-curve-chart.tsx`,
 * retirados el 20-oct): seguía al periodo de la pestaña, comparaba siempre
 * con el anterior y acababa en 1 h.
 *
 * Lo pinta `components/carga/picos-de-la-carga.tsx` (en el cliente: cambiar de
 * periodo no vuelve al servidor). Sin estado ni efectos.
 */

const PRINCIPAL = "var(--carga-ctl)";
const COMPARADO = "var(--carga-carrera)";

const MARCAS_X = [
  { x: 5, etiqueta: "5 s" },
  { x: 30, etiqueta: "30 s" },
  { x: 60, etiqueta: "1 min" },
  { x: 300, etiqueta: "5 min" },
  { x: 1200, etiqueta: "20 min" },
  { x: 3600, etiqueta: "1 h" },
  { x: 10800, etiqueta: "3 h" },
];

/** «5 s», «2 min», «1,5 h». */
export function fmtDuracionDePico(s: number): string {
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${formatNumber(s / 3600, s % 3600 === 0 ? 0 : 1)} h`;
}

const FECHA_CORTA = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "numeric", year: "2-digit", timeZone: "UTC" });

/** `20/9/26`: corto para que las columnas quepan en el iPad. */
export function fmtDiaDePico(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : FECHA_CORTA.format(d);
}

/** `+4 %`, `−3 %`; `—` si no hay con qué comparar. */
export function fmtDeltaPct(actual: number | null | undefined, comparado: number | null | undefined): { texto: string; baja: boolean } {
  if (actual == null || comparado == null || comparado <= 0 || actual <= 0) return { texto: "—", baja: false };
  const pct = Math.round(((actual - comparado) / comparado) * 100);
  if (pct === 0) return { texto: "0 %", baja: false };
  return { texto: `${pct > 0 ? "+" : "−"}${Math.abs(pct)} %`, baja: pct < 0 };
}

const vatiosDe = (c: CurvaDePotencia | null) =>
  new Map((c?.puntos ?? []).filter((p) => p.max_watts > 0).map((p) => [p.duration_s, p]));

export function PicosDePotencia({
  principal,
  comparado,
  nombres,
  leyendas,
}: {
  principal: CurvaDePotencia;
  /** `null` = sin comparar. */
  comparado: CurvaDePotencia | null;
  /** Nombre corto de cada periodo («Histórico», «Año»). */
  nombres: { principal: string; comparado: string | null };
  /** Leyenda con sus fechas de cada periodo. */
  leyendas: { principal: string; comparado: string | null };
}) {
  if (principal.conPotencia === 0) {
    return <p className="text-muted-foreground text-sm">{principal.salidas === 0 ? "Sin salidas de ciclismo." : "Sin salidas con potencia."}</p>;
  }

  const a = vatiosDe(principal);
  const b = vatiosDe(comparado);
  const xs = VENTANAS_DE_PICOS_S;
  const series = [
    {
      nombre: nombres.principal,
      leyenda: leyendas.principal,
      color: PRINCIPAL,
      valores: xs.map((x) => a.get(x)?.max_watts ?? null),
      dias: xs.map((x) => a.get(x)?.achieved_at ?? null),
    },
  ];
  if (comparado && b.size > 0) {
    series.push({
      nombre: nombres.comparado ?? "Comparado",
      leyenda: leyendas.comparado ?? "",
      color: COMPARADO,
      valores: xs.map((x) => b.get(x)?.max_watts ?? null),
      dias: xs.map((x) => b.get(x)?.achieved_at ?? null),
    });
  }
  const max = Math.max(...series.flatMap((s) => s.valores.filter((v): v is number => v != null)));
  const eje = marcasDelEje(max, 4);
  const columnas = xs.filter((x) => a.has(x) || b.has(x));

  return (
    <div className="flex flex-col gap-3">
      <GraficaDePicos
        testId="picos-de-potencia"
        ariaLabel="Picos de potencia de bici"
        xs={xs}
        etiquetaX={fmtDuracionDePico}
        marcasX={MARCAS_X}
        series={series}
        eje={{ valores: eje.valores, min: 0, max: eje.tope, formato: (v) => `${formatNumber(v)} W` }}
        formatoValor={(v) => `${formatNumber(v)} W`}
        delta={(x, y) => fmtDeltaPct(x, y).texto}
      />

      <Table className="text-xs" aria-label="Picos de potencia de bici">
        <TableHeader>
          <TableRow>
            <TableHead className="h-8 w-20" />
            {columnas.map((x) => (
              <TableHead key={x} className="h-8 text-right font-mono">
                {fmtDuracionDePico(x).replace(" ", "")}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="font-mono tabular-nums">
          <TableRow>
            <TableCell className="font-sans font-medium">Vatios</TableCell>
            {columnas.map((x) => (
              <TableCell key={x} className="text-right font-semibold">
                {a.get(x)?.max_watts ?? "—"}
              </TableCell>
            ))}
          </TableRow>
          <TableRow>
            <TableCell className="font-sans text-muted-foreground">Día</TableCell>
            {columnas.map((x) => (
              <TableCell key={x} className="text-right text-muted-foreground">
                {fmtDiaDePico(a.get(x)?.achieved_at ?? null)}
              </TableCell>
            ))}
          </TableRow>
          {comparado ? (
            <>
              <TableRow>
                <TableCell className="font-sans text-muted-foreground">{nombres.comparado}</TableCell>
                {columnas.map((x) => (
                  <TableCell key={x} className="text-right text-muted-foreground">
                    {b.get(x)?.max_watts ?? "—"}
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-sans text-muted-foreground">Δ</TableCell>
                {columnas.map((x) => {
                  const d = fmtDeltaPct(a.get(x)?.max_watts, b.get(x)?.max_watts);
                  return (
                    <TableCell key={x} className={d.baja ? "text-right text-destructive" : "text-right"}>
                      {d.texto}
                    </TableCell>
                  );
                })}
              </TableRow>
            </>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}
