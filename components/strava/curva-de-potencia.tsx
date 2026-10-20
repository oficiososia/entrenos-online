import { formatNumber } from "@/lib/format";
import { MmpCurveChart } from "@/components/strava/mmp-curve-chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CurvaDePotencia, LecturaCurvaDePotencia } from "@/lib/strava/curva-de-potencia";
import type { MmpPoint } from "@/lib/strava/mmp";
import { textoDelRango, type RangoDeDias } from "@/lib/strava/periodo-curva";

/**
 * La curva de potencia de un periodo — server component. Separa los tres
 * casos que antes salían todos como «aún no hay datos»: la lectura falló, no
 * hubo salidas de ciclismo, o las hubo pero sin potencia. Con datos: la curva
 * (`MmpCurveChart`, rehecho el 20-oct: ya no es la réplica de la app del atleta), la tabla de
 * vatios por duración contra el periodo anterior y de cuántas salidas sale.
 *
 * Lo pinta `app/(app)/athletes/[id]/analysis/page.tsx`; el periodo lo elige
 * `selector-periodo-curva.tsx`.
 */

/** `20/9/26`: corto para que las ocho columnas quepan a 1024 px con el lateral abierto. */
const FECHA_DEL_MEJOR = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "numeric",
  year: "2-digit",
  timeZone: "UTC",
});

function fmtDuracion(s: number): string {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}min`;
  return `${formatNumber(s / 3600, s % 3600 === 0 ? 0 : 1)}h`;
}

function fmtDiaDelMejor(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : FECHA_DEL_MEJOR.format(d);
}

/** `+4 %`, `−3 %`; `—` si no hay con qué comparar. */
function fmtDelta(actual: number, anterior: number | undefined): { texto: string; baja: boolean } {
  if (!anterior || anterior <= 0 || actual <= 0) return { texto: "—", baja: false };
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  if (pct === 0) return { texto: "0 %", baja: false };
  return { texto: `${pct > 0 ? "+" : "−"}${Math.abs(pct)} %`, baja: pct < 0 };
}

function salidasTexto(c: CurvaDePotencia): string {
  const s = `${c.salidas} ${c.salidas === 1 ? "salida" : "salidas"} de ciclismo`;
  return `${s}, ${c.conPotencia} con potencia`;
}

export function CurvaDePotenciaDelPeriodo({
  lectura,
  rangoAnterior,
}: {
  lectura: LecturaCurvaDePotencia;
  /** El rango con el que se compara (`null` = sin comparación). */
  rangoAnterior: RangoDeDias | null;
}) {
  if (!lectura.ok) {
    return (
      <p role="alert" className="text-sm text-destructive">
        No se pudieron leer las salidas: {lectura.error}
      </p>
    );
  }

  const { actual } = lectura;
  if (actual.conPotencia === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        {actual.salidas === 0
          ? "Sin salidas de ciclismo en este periodo."
          : `${actual.salidas} ${actual.salidas === 1 ? "salida" : "salidas"} de ciclismo en este periodo, ninguna con potencia.`}
      </p>
    );
  }

  const anterior = rangoAnterior ? lectura.anterior : null;
  const conAnterior = anterior != null && anterior.conPotencia > 0;
  const puntos = actual.puntos.filter((p) => p.max_watts > 0);
  const delAnterior = new Map<number, MmpPoint>(
    (anterior?.puntos ?? []).map((p) => [p.duration_s, p]),
  );

  return (
    <div className="flex flex-col gap-3">
      <MmpCurveChart current={actual.puntos} previous={conAnterior ? anterior.puntos : undefined} />

      <Table className="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead className="h-8 w-20" />
            {puntos.map((p) => (
              <TableHead key={p.duration_s} className="h-8 text-right font-mono">
                {fmtDuracion(p.duration_s)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="font-mono tabular-nums">
          <TableRow>
            <TableCell className="font-sans font-medium">Vatios</TableCell>
            {puntos.map((p) => (
              <TableCell key={p.duration_s} className="text-right font-semibold">
                {p.max_watts}
              </TableCell>
            ))}
          </TableRow>
          <TableRow>
            <TableCell className="font-sans text-muted-foreground">Día</TableCell>
            {puntos.map((p) => (
              <TableCell key={p.duration_s} className="text-right text-muted-foreground">
                {fmtDiaDelMejor(p.achieved_at)}
              </TableCell>
            ))}
          </TableRow>
          {rangoAnterior ? (
            <>
              <TableRow>
                <TableCell className="font-sans text-muted-foreground">Anterior</TableCell>
                {puntos.map((p) => {
                  const w = delAnterior.get(p.duration_s)?.max_watts ?? 0;
                  return (
                    <TableCell key={p.duration_s} className="text-right text-muted-foreground">
                      {w > 0 ? w : "—"}
                    </TableCell>
                  );
                })}
              </TableRow>
              <TableRow>
                <TableCell className="font-sans text-muted-foreground">Δ</TableCell>
                {puntos.map((p) => {
                  const d = fmtDelta(p.max_watts, delAnterior.get(p.duration_s)?.max_watts);
                  return (
                    <TableCell
                      key={p.duration_s}
                      className={d.baja ? "text-right text-destructive" : "text-right"}
                    >
                      {d.texto}
                    </TableCell>
                  );
                })}
              </TableRow>
            </>
          ) : null}
        </TableBody>
      </Table>

      <p className="text-muted-foreground text-xs">
        {salidasTexto(actual)}.
        {rangoAnterior && anterior ? (
          <>
            {" "}
            Anterior ({textoDelRango(rangoAnterior)}): {salidasTexto(anterior)}.
          </>
        ) : null}
      </p>
    </div>
  );
}
