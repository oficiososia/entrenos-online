import { formatPaceValue } from "@/lib/format";
import { GraficaDePicos } from "@/components/carga/grafica-de-picos";
import { fmtDiaDePico } from "@/components/carga/picos-de-potencia";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { marcasDeRitmo } from "@/lib/carga/ejes-de-grafica";
import { type CurvaDeRitmo } from "@/lib/carga/picos-de-carrera";
import { DISTANCIAS_DE_PICOS_M } from "@/lib/actividades/mejores-marcas";

/**
 * LOS PICOS DE CARRERA — la «Peaks - Pace: Run» de TrainingPeaks por
 * DISTANCIA: el mejor tiempo de 400 m a maratón del periodo (por defecto el
 * mejor histórico), pintado como RITMO (min/km, más rápido más arriba) en
 * área, y otro periodo encima si se compara. Debajo, la tabla exacta: tiempo,
 * ritmo y día de cada mejor; con comparación, el tiempo del otro periodo y la
 * diferencia.
 *
 * Sustituye a «Mejores marcas — Carrera (90 días)» (`pace-curve-chart.tsx`,
 * retirado el 20-oct), que solo veía los best efforts de Strava. La cuenta
 * vive en `lib/carga/picos-de-carrera.ts`.
 *
 * Lo pinta `components/carga/picos-de-la-carga.tsx` (en el cliente: cambiar de
 * periodo no vuelve al servidor). Sin estado ni efectos.
 */

const PRINCIPAL = "var(--carga-ctl)";
const COMPARADO = "var(--carga-carrera)";

/** «400 m», «1 km», «21,1 km» (media), «42,2 km» (maratón). */
export function fmtDistanciaDePico(m: number): string {
  if (m === 21097) return "21,1 km";
  if (m === 42195) return "42,2 km";
  return m < 1000 ? `${m} m` : `${m / 1000} km`;
}

/** «3:42», «1:21:05». */
export function fmtTiempoDePico(s: number): string {
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** El ritmo de un tiempo en una distancia, en s/km. */
const ritmo = (segundos: number, metros: number) => segundos / (metros / 1000);

/** La diferencia de ritmo: «−5 s/km» (más rápido), «+3 s/km». */
function fmtDeltaRitmo(a: number, b: number): string {
  const d = Math.round(a - b);
  return d === 0 ? "0 s/km" : `${d > 0 ? "+" : "−"}${Math.abs(d)} s/km`;
}

const porDistancia = (c: CurvaDeRitmo | null) =>
  new Map((c?.puntos ?? []).filter((p) => p.segundos != null).map((p) => [p.distancia_m, p]));

export function PicosDeRitmo({
  principal,
  comparado,
  nombres,
  leyendas,
}: {
  principal: CurvaDeRitmo;
  comparado: CurvaDeRitmo | null;
  nombres: { principal: string; comparado: string | null };
  leyendas: { principal: string; comparado: string | null };
}) {
  if (principal.conRitmo === 0) {
    return <p className="text-muted-foreground text-sm">{principal.carreras === 0 ? "Sin carreras." : "Sin carreras con ritmo registrado."}</p>;
  }

  const a = porDistancia(principal);
  const b = porDistancia(comparado);
  const xs = DISTANCIAS_DE_PICOS_M;
  const serie = (m: typeof a) => ({
    valores: xs.map((x) => (m.get(x)?.segundos != null ? ritmo(m.get(x)!.segundos!, x) : null)),
    dias: xs.map((x) => m.get(x)?.dia ?? null),
  });
  const series = [{ nombre: nombres.principal, leyenda: leyendas.principal, color: PRINCIPAL, ...serie(a) }];
  if (comparado && b.size > 0) {
    series.push({ nombre: nombres.comparado ?? "Comparado", leyenda: leyendas.comparado ?? "", color: COMPARADO, ...serie(b) });
  }
  const todos = series.flatMap((s) => s.valores.filter((v): v is number => v != null));
  const eje = marcasDeRitmo(Math.min(...todos), Math.max(...todos));
  const columnas = xs.filter((x) => a.has(x) || b.has(x));
  const tiempoDe = (m: typeof a, x: number) => m.get(x)?.segundos ?? null;

  return (
    <div className="flex flex-col gap-3">
      <GraficaDePicos
        testId="picos-de-ritmo"
        ariaLabel="Picos de ritmo de carrera"
        xs={xs}
        etiquetaX={fmtDistanciaDePico}
        marcasX={xs.map((x) => ({ x, etiqueta: fmtDistanciaDePico(x) }))}
        series={series}
        eje={{ valores: eje.valores, min: eje.desde, max: eje.hasta, invertido: true, formato: (v) => `${formatPaceValue(v)} /km` }}
        formatoValor={(v) => `${formatPaceValue(v)} /km`}
        delta={fmtDeltaRitmo}
      />

      <Table className="text-xs" aria-label="Picos de ritmo de carrera">
        <TableHeader>
          <TableRow>
            <TableHead className="h-8 w-20" />
            {columnas.map((x) => (
              <TableHead key={x} className="h-8 text-right font-mono">
                {fmtDistanciaDePico(x)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="font-mono tabular-nums">
          <TableRow>
            <TableCell className="font-sans font-medium">Tiempo</TableCell>
            {columnas.map((x) => {
              const t = tiempoDe(a, x);
              return (
                <TableCell key={x} className="text-right font-semibold">
                  {t != null ? fmtTiempoDePico(t) : "—"}
                </TableCell>
              );
            })}
          </TableRow>
          <TableRow>
            <TableCell className="font-sans text-muted-foreground">Ritmo</TableCell>
            {columnas.map((x) => {
              const t = tiempoDe(a, x);
              return (
                <TableCell key={x} className="text-right text-muted-foreground">
                  {t != null ? formatPaceValue(ritmo(t, x)) : "—"}
                </TableCell>
              );
            })}
          </TableRow>
          <TableRow>
            <TableCell className="font-sans text-muted-foreground">Día</TableCell>
            {columnas.map((x) => (
              <TableCell key={x} className="text-right text-muted-foreground">
                {fmtDiaDePico(a.get(x)?.dia ?? null)}
              </TableCell>
            ))}
          </TableRow>
          {comparado ? (
            <>
              <TableRow>
                <TableCell className="font-sans text-muted-foreground">{nombres.comparado}</TableCell>
                {columnas.map((x) => {
                  const t = tiempoDe(b, x);
                  return (
                    <TableCell key={x} className="text-right text-muted-foreground">
                      {t != null ? fmtTiempoDePico(t) : "—"}
                    </TableCell>
                  );
                })}
              </TableRow>
              <TableRow>
                <TableCell className="font-sans text-muted-foreground">Δ</TableCell>
                {columnas.map((x) => {
                  const ta = tiempoDe(a, x);
                  const tb = tiempoDe(b, x);
                  const d = ta != null && tb != null ? Math.round(ta - tb) : null;
                  return (
                    <TableCell key={x} className={d != null && d > 0 ? "text-right text-destructive" : "text-right"}>
                      {d == null ? "—" : d === 0 ? "0" : `${d > 0 ? "+" : "−"}${fmtTiempoDePico(Math.abs(d))}`}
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
