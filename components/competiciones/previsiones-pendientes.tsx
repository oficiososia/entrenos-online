import "server-only";

/**
 * «PREVISIÓN ACTUALIZADA» en la bandeja (servidor): los informes con una
 * previsión de D-2 por enviar, en una tabla corta encima de las pestañas, con
 * el enlace al informe (donde está la tarjeta). Sin ninguna, o sin la
 * migración 47, no pinta nada. La monta `app/(app)/competiciones/page.tsx`.
 */
import Link from "next/link";

import type { ClienteDelCatalogo } from "@/lib/preparacion-carrera/catalogo-queries";
import type { FilaDeLaBandeja } from "@/lib/preparacion-carrera/motor/queries";
import { leerPrevisionesPendientes } from "@/lib/preparacion-carrera/prevision/servidor";
import { diasEntre } from "@/lib/preparacion-carrera/reglas";
import { createClient } from "@/lib/supabase/server";

import { DESTINATARIO, fmtDiaCorto } from "./etiquetas";
import { fmtDias, TIPO_DE_PREVISION } from "./prevision-textos";

export async function PrevisionesPendientes({ filas, hoy }: { filas: readonly FilaDeLaBandeja[]; hoy: string }) {
  const r = await leerPrevisionesPendientes((await createClient()) as unknown as ClienteDelCatalogo, hoy);
  const lista = (r.ok ? r.datos : []).map((p) => ({ p, f: filas.find((x) => x.id === p.informe_id) })).filter((x) => x.f);
  if (lista.length === 0) return null;
  return (
    <section aria-labelledby="t-previsiones" data-bloque="previsiones-pendientes" className="rounded-lg border border-sky-500/50 bg-sky-50/60 px-3 py-2 dark:bg-sky-950/20">
      <h2 id="t-previsiones" className="py-1 text-sm font-semibold">
        Previsión actualizada · {lista.length}
      </h2>
      <table className="w-full text-sm">
        <tbody>
          {lista.map(({ p, f }) => (
            <tr key={p.id} className="border-t border-border">
              <td className="py-1.5 pr-2">
                <Link href={`/competiciones/${p.informe_id}`} className="font-medium underline-offset-2 hover:underline">
                  {f!.destinatario.nombre}
                </Link>
                <span className="block text-xs text-muted-foreground sm:inline sm:pl-2">
                  {DESTINATARIO[f!.destinatario.tipo]} · {f!.carrera.nombre}
                </span>
              </td>
              <td className="hidden py-1.5 pr-2 text-muted-foreground tabular-nums sm:table-cell">{fmtDiaCorto(p.fecha_carrera, hoy)}</td>
              <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums">{fmtDias(diasEntre(hoy, p.fecha_carrera))}</td>
              <td className={p.tipo === "solo_tiempo" ? "py-1.5 text-right text-muted-foreground" : "py-1.5 text-right font-semibold"}>{TIPO_DE_PREVISION[p.tipo]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
