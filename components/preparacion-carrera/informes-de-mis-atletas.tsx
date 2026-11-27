import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { fmtFecha } from "@/lib/preparacion-carrera/informe";
import type { InformeDeCarrera } from "@/lib/preparacion-carrera/modelo";

/**
 * «Preparar carrera» en /carreras: los informes de sus atletas, SOLO LECTURA
 * (los pide cada atleta en Nexo; el entrenador los ve). Una tabla densa:
 * atleta, carrera, fecha, estado, versión y tiempo. Cada fila abre el
 * informe (`/carreras/informes/[id]`).
 */
export function InformesDeMisAtletas({ informes, nombres }: { informes: InformeDeCarrera[]; nombres: ReadonlyMap<string, string> }) {
  return (
    <section aria-labelledby="informes-atletas" className="mt-10 flex flex-col gap-3">
      <h2 id="informes-atletas" className="text-lg font-semibold text-foreground">
        Informes de carrera de tus atletas
      </h2>
      {informes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ninguno todavía. Cada atleta lo pide en Nexo, en Objetivos › Preparar una carrera.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Atleta</th>
                <th scope="col" className="px-3 py-2 font-medium">Carrera</th>
                <th scope="col" className="px-3 py-2 font-medium">Fecha</th>
                <th scope="col" className="px-3 py-2 font-medium">Estado</th>
                <th scope="col" className="px-3 py-2 font-medium">Tiempo</th>
              </tr>
            </thead>
            <tbody>
              {informes.map((i) => (
                <tr key={i.id} className="border-t border-border">
                  <td className="px-3 py-2">{nombres.get(i.athlete_id ?? "") ?? "Atleta"}</td>
                  <td className="px-3 py-2">
                    <Link href={`/carreras/informes/${i.id}`} className="font-medium text-foreground underline-offset-4 hover:underline foco">
                      {i.entradas.carrera?.nombre ?? "Carrera"}
                    </Link>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs tabular-nums">{i.fecha_carrera ?? "—"}</td>
                  <td className="px-3 py-2">
                    <Badge variant={i.estado === "listo" ? "secondary" : i.estado === "error" ? "destructive" : "outline"}>
                      {i.estado === "listo" ? `Listo · v${i.version}` : i.estado === "error" ? "No salió" : "Pendiente"}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {i.clima_origen === "prevision" ? "Previsión" : i.regenerar_at ? `Típico; previsión el ${fmtFecha(i.regenerar_at.slice(0, 10), false, false)}` : "Típico"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
