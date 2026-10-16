"use client";

/**
 * «Temporadas pasadas» en la ficha del atleta: una fila por temporada del
 * corpus —temporada · días planificados · resumen · coste · veredicto— con
 * «Generar resumen» (y lo que costará, antes de gastar); por debajo de
 * `DIAS_MINIMOS_PARA_RESUMIR` días, en vez del botón, «< 28 días»
 * (`lib/corpus/minimo-para-resumir.ts`). Al abrir una
 * temporada con resumen, sus tablas (`ResumenDeTemporada`) y el veredicto
 * (`VeredictoDeTemporada`).
 *
 * Generar va por fetch a `POST /api/corpus/resumen-temporada` (hasta 4
 * minutos: no cabe en una server action con su revalidación) y después
 * `router.refresh()`. Regenerar una temporada que ya tiene veredicto lo
 * devuelve a pendiente, así que pide un segundo toque que lo dice.
 *
 * Tablas densas sin textos que expliquen la pantalla (lo pide el dueño); tutea
 * al entrenador; iPad: todo lo tocable ≥44 px y nada depende del hover.
 *
 * Lo pinta `app/(app)/athletes/[id]/temporadas-pasadas.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DIAS_MINIMOS_PARA_RESUMIR, sePuedeResumir } from "@/lib/corpus/minimo-para-resumir";
import type { FilaDeTemporadaPasada } from "@/lib/corpus/temporadas-pasadas";
import { ResumenDeTemporada } from "./resumen-de-temporada";
import { VeredictoDeTemporada } from "./veredicto-de-temporada";
import { ETIQUETA_ESTADO, ETIQUETA_VEREDICTO, dolares, dolaresAprox } from "./formato";

const TH = "px-2 py-2 text-left text-xs font-medium text-muted-foreground";
const TD = "px-2 py-1.5 align-middle text-sm";
const BOTON = "gap-1 text-xs pointer-coarse:h-11 pointer-coarse:px-3";

const RUTA = "/api/corpus/resumen-temporada";

export function TablaTemporadasPasadas({
  athleteId,
  filas,
}: {
  athleteId: string;
  filas: readonly FilaDeTemporadaPasada[];
}) {
  const router = useRouter();
  const [abierta, setAbierta] = React.useState<string | null>(null);
  const [generando, setGenerando] = React.useState<string | null>(null);
  const [porConfirmar, setPorConfirmar] = React.useState<string | null>(null);

  async function generar(fila: FilaDeTemporadaPasada) {
    setPorConfirmar(null);
    setGenerando(fila.id);
    try {
      const res = await fetch(RUTA, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ temporadaId: fila.id }),
      });
      const json = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        toast.error(json?.message ?? "No he podido resumir esta temporada. Vuelve a probar en un rato.");
      } else {
        setAbierta(fila.id);
      }
    } catch {
      toast.error("No he podido hablar con el servidor. Comprueba la conexión y vuelve a probar.");
    } finally {
      setGenerando(null);
      router.refresh();
    }
  }

  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full">
        <thead>
          <tr className="bg-muted/30">
            <th className={TH}>Temporada</th>
            <th className={cn(TH, "text-right")}>Días</th>
            <th className={TH}>Resumen</th>
            <th className={cn(TH, "text-right")}>Coste</th>
            <th className={TH}>Veredicto</th>
            <th className={TH}>
              <span className="sr-only">Acción</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const conResumen = f.estado === "generado" && f.resumen !== null;
            const estaAbierta = abierta === f.id && conResumen;
            const Chevron = estaAbierta ? ChevronDown : ChevronRight;
            const ocupada = generando === f.id;
            const accion = conResumen ? "Regenerar" : "Generar resumen";
            return (
              <React.Fragment key={f.id}>
                <tr className={cn("border-t", estaAbierta && "bg-muted/40")}>
                  <td className={TD}>
                    <button
                      type="button"
                      disabled={!conResumen}
                      aria-expanded={conResumen ? estaAbierta : undefined}
                      onClick={() => setAbierta((a) => (a === f.id ? null : f.id))}
                      className="inline-flex h-8 items-center gap-1 rounded-md pr-2 font-mono text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default pointer-coarse:h-11"
                    >
                      <Chevron
                        className={cn("size-4", conResumen ? "text-muted-foreground" : "text-transparent")}
                        aria-hidden="true"
                      />
                      {f.etiqueta}
                    </button>
                  </td>
                  <td className={cn(TD, "text-right font-mono tabular-nums")}>{f.dias}</td>
                  <td className={TD}>
                    <Badge variant={f.estado === "error" ? "destructive" : f.estado === "generado" ? "secondary" : "outline"}>
                      {ETIQUETA_ESTADO[f.estado]}
                    </Badge>
                    {f.estado === "error" && f.errorMensaje ? (
                      <p className="mt-1 line-clamp-2 max-w-xs text-xs text-red-700 dark:text-red-300">
                        {f.errorMensaje}
                      </p>
                    ) : null}
                  </td>
                  <td className={cn(TD, "text-right font-mono tabular-nums")}>{dolares(f.costeUsd)}</td>
                  <td className={TD}>{ETIQUETA_VEREDICTO[f.veredicto]}</td>
                  <td className={cn(TD, "text-right")}>
                    {!sePuedeResumir(f.dias) ? (
                      <span className="whitespace-nowrap text-xs text-muted-foreground" data-testid="pocos-dias">
                        &lt; {DIAS_MINIMOS_PARA_RESUMIR} días
                      </span>
                    ) : porConfirmar === f.id ? (
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button variant="outline" size="sm" className={BOTON} onClick={() => setPorConfirmar(null)}>
                          Cancelar
                        </Button>
                        <Button variant="destructive" size="sm" className={BOTON} onClick={() => generar(f)}>
                          Regenerar y quitar veredicto
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant={conResumen ? "outline" : "secondary"}
                        size="sm"
                        className={BOTON}
                        disabled={generando !== null}
                        onClick={() => (conResumen && f.veredicto !== "pendiente" ? setPorConfirmar(f.id) : generar(f))}
                      >
                        {ocupada ? (
                          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <FileText className="size-3" aria-hidden="true" />
                        )}
                        {ocupada ? "Generando…" : `${accion} (${dolaresAprox(f.estimacion.probableUsd)})`}
                      </Button>
                    )}
                  </td>
                </tr>
                {estaAbierta && f.resumen ? (
                  <tr className="bg-muted/40">
                    <td colSpan={6} className="px-2 pb-3">
                      <div className="flex flex-col gap-3 pt-1">
                        <ResumenDeTemporada resumen={f.resumen} citadas={f.citadas} />
                        <VeredictoDeTemporada
                          athleteId={athleteId}
                          temporadaId={f.id}
                          veredicto={f.veredicto}
                          veredictoTexto={f.veredictoTexto}
                        />
                      </div>
                    </td>
                  </tr>
                ) : null}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
