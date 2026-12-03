"use client";

/**
 * LA VISTA PREVIA de una biblioteca de ideas de hidratos (PLAN-INTEGRACION-PABLO §4 A5): la
 * tabla «Tu carga de hidratos, comida a comida» de una carrera de muestra con ESTA biblioteca,
 * calculada con el motor y el informe (`vistaPrevia`, modelo-del-editor.ts): las mismas filas,
 * gramos y ejemplos que verá el atleta. Sin textos explicativos. La pinta `editor-de-biblioteca.tsx`.
 */
import * as React from "react";

import type { Biblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";

import { MUESTRAS_DE_CARRERA, vistaPrevia } from "./modelo-del-editor";

const th = "px-2 py-1.5 text-left font-medium whitespace-nowrap";
const td = "px-2 py-1.5 align-top";

export function VistaPrevia({ biblioteca }: { biblioteca: Biblioteca | null }) {
  const [clave, setClave] = React.useState(MUESTRAS_DE_CARRERA[0]!.clave);
  const muestra = MUESTRAS_DE_CARRERA.find((m) => m.clave === clave) ?? MUESTRAS_DE_CARRERA[0]!;
  const seccion = React.useMemo(() => (biblioteca ? vistaPrevia(biblioteca, muestra) : null), [biblioteca, muestra]);

  return (
    <section aria-labelledby="vista-previa-titulo" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="vista-previa-titulo" className="text-base font-semibold">
          Vista previa
        </h2>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Carrera</span>
          <select className="foco min-h-11 rounded-lg border border-border bg-background px-2 text-sm" value={clave} onChange={(e) => setClave(e.target.value)}>
            {MUESTRAS_DE_CARRERA.map((m) => (
              <option key={m.clave} value={m.clave}>
                {m.etiqueta}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!biblioteca ? (
        <p className="text-sm text-muted-foreground">Sin vista previa hasta corregir lo marcado.</p>
      ) : !seccion || seccion.filas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin carga en esta carrera.</p>
      ) : (
        <div className="relative overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[640px] text-xs" aria-label="Vista previa de la carga">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th scope="col" className={th}>Día</th>
                <th scope="col" className={th}>Hora</th>
                <th scope="col" className={th}>Comida</th>
                <th scope="col" className={`${th} text-right`}>Hidratos</th>
                <th scope="col" className={th}>Por ejemplo</th>
              </tr>
            </thead>
            <tbody>
              {seccion.filas.map((f) => (
                <tr key={`${f.dia}-${f.comida}`} className="border-t border-border">
                  <td className={`${td} whitespace-nowrap`}>{f.dia}</td>
                  <td className={`${td} tabular-nums`}>{f.hora}</td>
                  <td className={`${td} whitespace-nowrap`}>{f.comida}</td>
                  <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{f.g}</td>
                  <td className={td}>
                    {f.ejemplos.map((ej, i) => (
                      <span key={ej} className="block">
                        {i > 0 ? `o ${ej}` : ej}
                      </span>
                    ))}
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
