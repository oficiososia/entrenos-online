"use client";

import { Fragment, useState, type ReactNode } from "react";

/** Una fila ya pintada (su `<tr>`) y si se ve de entrada. */
export interface FilaPlegable {
  clave: string | number;
  aLaVista: boolean;
  fila: ReactNode;
}

/**
 * EL CUERPO DE UNA TABLA CON UNAS FILAS A LA VISTA y las demás plegadas tras
 * UN control: «Ver las N» (N = todas) y, abierta, «Ver menos». Sin plegadas no
 * hay control. Las filas llegan pintadas y en su orden; qué filas se ven lo
 * decide quien la usa (en «Subidas», las que más suben: `subidasALaVista` de
 * `lib/segmentos/en-la-actividad.ts`).
 *
 * `columnas` es cuántas tiene la tabla (el control ocupa la fila entera).
 *
 * La usa `segmentos-de-la-actividad.tsx`. Su gemela en Nexo es
 * `entrenos-atleta/components/segmentos/filas-plegadas.tsx` (la misma
 * conducta, con sus estilos).
 */
export function FilasPlegadas({ filas, columnas }: { filas: readonly FilaPlegable[]; columnas: number }) {
  const [todas, setTodas] = useState(false);
  const hayPlegadas = filas.some((f) => !f.aLaVista);
  return (
    <tbody>
      {filas.map((f) => (todas || f.aLaVista ? <Fragment key={f.clave}>{f.fila}</Fragment> : null))}
      {hayPlegadas && (
        <tr>
          <td colSpan={columnas} className="p-0">
            <button
              type="button"
              aria-expanded={todas}
              onClick={() => setTodas(!todas)}
              className="foco flex min-h-9 w-full items-center justify-center px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground pointer-coarse:min-h-11"
            >
              {todas ? "Ver menos" : `Ver las ${filas.length}`}
            </button>
          </td>
        </tr>
      )}
    </tbody>
  );
}
