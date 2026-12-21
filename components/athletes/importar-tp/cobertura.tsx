/**
 * QUÉ FALTA POR IMPORTAR — una fila por atleta: su última sesión importada de
 * TrainingPeaks, las semanas con plan y nada hecho, y las fechas exactas que
 * hay que poner en TP («Export Data») para completarlo sin duplicar.
 *
 * Presentación pura (componente de servidor): lo decide
 * `lib/importacion-tp/cobertura.ts` y lo lee `cobertura-queries.ts`. La pinta
 * `app/(app)/athletes/importar/page.tsx` encima de los pasos. Sin textos que
 * expliquen la tabla.
 */

import * as React from "react";
import Link from "next/link";

import type { LecturaDeCobertura } from "@/lib/importacion-tp/cobertura-queries";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { diaYMes, fechaCorta } from "./formato";

/** Cuántas semanas con hueco se nombran en la celda antes de resumir con «+N». */
const SEMANAS_NOMBRADAS = 4;

export function Cobertura({ cobertura }: { cobertura: LecturaDeCobertura }) {
  if (cobertura.ok && cobertura.atletas.length === 0) return null;
  return (
    <Paso id="cobertura" numero={null} titulo="Qué falta por importar">
      {!cobertura.ok ? (
        <Cartel tono="error" titulo="No he podido leer qué tiene importado cada atleta" role="alert" testId="error-de-cobertura">
          {cobertura.error} Recarga la página para reintentar.
        </Cartel>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full min-w-[40rem] text-sm tabular-nums" data-testid="tabla-de-cobertura">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Atleta</th>
                <th scope="col" className="px-3 py-2 font-medium">Última de TP</th>
                <th scope="col" className="px-3 py-2 font-medium">Semanas sin hecho</th>
                <th scope="col" className="px-3 py-2 font-medium">Exporta en TP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {cobertura.atletas.map((a) => {
                const nombradas = a.semanasConHueco.slice(-SEMANAS_NOMBRADAS);
                const resto = a.semanasConHueco.length - nombradas.length;
                return (
                  <tr key={a.atletaId} className="h-11 align-middle" data-testid="cobertura-de-atleta">
                    <th scope="row" className="px-3 py-1 text-left font-medium">
                      <Link href={`/athletes/${a.atletaId}`} className="inline-flex min-h-11 items-center hover:underline">
                        {a.nombre}
                      </Link>
                    </th>
                    <td className="px-3 py-1" data-testid="celda-ultima-de-tp">
                      {a.ultimaDeTp ? fechaCorta(a.ultimaDeTp) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-1" data-testid="celda-semanas-sin-hecho">
                      {a.semanasConHueco.length === 0 ? (
                        <Etiqueta tono="ok">0</Etiqueta>
                      ) : (
                        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Etiqueta tono="aviso">{a.semanasConHueco.length}</Etiqueta>
                          <span className="text-muted-foreground">
                            {resto > 0 ? `+${resto} · ` : ""}
                            {nombradas.map(diaYMes).join(" · ")}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1" data-testid="celda-exporta">
                      <ul className="flex flex-col">
                        {a.descargas.map((d) => (
                          <li key={d.desde} className="whitespace-nowrap">
                            {fechaCorta(d.desde)} → {fechaCorta(d.hasta)}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Paso>
  );
}
