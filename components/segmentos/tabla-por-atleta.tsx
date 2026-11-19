"use client";

/**
 * «TIEMPOS» DE UN SEGMENTO, POR ATLETA (`/athletes/segmentos/[id]`): una fila
 * por paso de CUALQUIERA de tus atletas — atleta, fecha, tiempo, lo que le
 * saca SU mejor («Mejor» si lo es), vatios, W/kg, pulso y VAM. Las columnas
 * sin dato en ningún paso no se pintan.
 *
 * Encima, un filtro por atleta (sus fichas, 44 px). Tocar una cabecera ordena;
 * tocar una fila abre esa actividad en la ficha del atleta. La diferencia es
 * siempre contra el mejor del PROPIO atleta: no hay puestos entre atletas.
 *
 * Un paso con el GPS dudoso («~») o con una parada («⏸») se enseña, marcado,
 * y no cuenta como mejor. Solo pinta: las filas llegan hechas
 * (`lib/segmentos/por-atleta.ts`).
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";

import {
  alTocarLaCabeceraPorAtleta,
  atletasDelSegmento,
  columnasPorAtleta,
  ordenarPorAtleta,
  ORDEN_INICIAL_POR_ATLETA,
  wKgCorto,
  type ColumnaPorAtleta,
  type FilaPorAtleta,
} from "@/lib/segmentos/por-atleta";
import { entero, fechaDeTabla, marcaDelPaso, masQueElMejor, reloj, ritmoDe } from "@/lib/segmentos/resumen";
import type { DeporteDeSegmento } from "@/lib/segmentos/segmento";
import { cn } from "@/lib/utils";

const ROTULO: Record<ColumnaPorAtleta, string> = {
  atleta: "Atleta",
  fecha: "Fecha",
  tiempo: "Tiempo",
  delta: "Δ",
  ritmo: "/km",
  potencia: "W",
  wkg: "W/kg",
  fc: "FC",
  vam: "VAM",
};
/** Lo que dice cada cabecera a quien no la ve. */
const NOMBRE_LARGO: Partial<Record<ColumnaPorAtleta, string>> = {
  delta: "Diferencia con su mejor tiempo",
  ritmo: "Ritmo por kilómetro",
  potencia: "Vatios",
  wkg: "Vatios por kilo, con su peso de ese día",
  fc: "Pulso medio",
  vam: "Velocidad de ascensión, en metros por hora",
};

const FICHA = "foco inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm";
const TD = "px-2.5 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";

export function TablaPorAtleta({
  filas,
  deporte,
  anoActual,
  atletaInicial = null,
  sinAtleta = false,
}: {
  filas: readonly FilaPorAtleta[];
  deporte: DeporteDeSegmento;
  anoActual: number;
  /** El atleta con el que se abre filtrada (de `?atleta=`); si no tiene pasos, se ignora. */
  atletaInicial?: string | null;
  /** El segmento es de UN atleta: sobran su columna y el filtro. */
  sinAtleta?: boolean;
}) {
  const atletas = useMemo(() => atletasDelSegmento(filas), [filas]);
  const [solo, setSolo] = useState<string | null>(() => (atletaInicial && filas.some((f) => f.athleteId === atletaInicial) ? atletaInicial : null));
  const [orden, setOrden] = useState(ORDEN_INICIAL_POR_ATLETA);
  const conFiltro = !sinAtleta && atletas.length > 1;
  const visibles = useMemo(() => ordenarPorAtleta(solo && conFiltro ? filas.filter((f) => f.athleteId === solo) : filas, orden), [filas, solo, conFiltro, orden]);
  const columnas = useMemo(() => columnasPorAtleta(filas, deporte).filter((c) => !(sinAtleta && c === "atleta")), [filas, deporte, sinAtleta]);

  const celda = (c: ColumnaPorAtleta, f: FilaPorAtleta) => {
    switch (c) {
      case "atleta":
        return f.atleta;
      case "fecha":
        return fechaDeTabla(f.paso.inicioAt, anoActual);
      case "tiempo": {
        const marca = marcaDelPaso(f.paso);
        return (
          <>
            {reloj(f.paso.duracionS)}
            {marca && (
              <span className="ml-1 text-muted-foreground" title={marca.texto}>
                <span aria-hidden>{marca.signo}</span>
                <span className="sr-only"> ({marca.texto})</span>
              </span>
            )}
          </>
        );
      }
      case "delta":
        return f.esSuMejor ? "Mejor" : masQueElMejor(f.deltaS);
      case "ritmo":
        return ritmoDe(f.paso.velocidadMs);
      case "potencia":
        return entero(f.paso.potenciaW);
      case "wkg":
        return wKgCorto(f.wKg);
      case "fc":
        return entero(f.paso.fcMedia);
      case "vam":
        return entero(f.paso.vamMh);
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="tabla-por-atleta">
      {conFiltro && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por atleta">
          <button type="button" aria-pressed={solo === null} onClick={() => setSolo(null)} className={cn(FICHA, solo === null ? "border-foreground bg-foreground text-background" : "border-border bg-background")}>
            Todos
            <span className="font-mono text-xs tabular-nums opacity-70">{filas.length}</span>
          </button>
          {atletas.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={solo === a.id}
              onClick={() => setSolo(solo === a.id ? null : a.id)}
              className={cn(FICHA, solo === a.id ? "border-foreground bg-foreground text-background" : "border-border bg-background")}
            >
              {a.nombre}
              <span className="font-mono text-xs tabular-nums opacity-70">{a.veces}</span>
            </button>
          ))}
        </div>
      )}
      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full border-collapse" aria-label="Tiempos">
          <thead>
            <tr className="border-b border-border">
              {columnas.map((c) => {
                const manda = orden.por === c;
                return (
                  <th key={c} scope="col" aria-sort={manda ? (orden.ascendente ? "ascending" : "descending") : undefined} className={cn("p-0 text-[11px] font-medium text-muted-foreground", c === "atleta" || c === "fecha" ? "text-left" : "text-right")}>
                    <button
                      type="button"
                      onClick={() => setOrden(alTocarLaCabeceraPorAtleta(orden, c))}
                      title={NOMBRE_LARGO[c]}
                      className={cn("foco inline-flex min-h-9 w-full items-center gap-1 px-2.5 whitespace-nowrap pointer-coarse:min-h-11", c === "atleta" || c === "fecha" ? "justify-start" : "justify-end", manda && "text-foreground")}
                    >
                      {ROTULO[c]}
                      {NOMBRE_LARGO[c] && <span className="sr-only"> ({NOMBRE_LARGO[c]})</span>}
                      {manda && (orden.ascendente ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => (
              <tr key={f.paso.id} className="border-b border-border/60 last:border-0">
                {columnas.map((c, i) => (
                  <td
                    key={c}
                    className={cn(
                      TD,
                      c === "atleta" ? "font-sans text-sm font-medium" : "",
                      c === "atleta" || c === "fecha" ? "text-left" : "text-right",
                      c === "tiempo" && f.esSuMejor && "font-semibold text-foreground",
                      c === "delta" && !f.esSuMejor && "text-muted-foreground",
                      i === 0 && "p-0",
                    )}
                  >
                    {i === 0 ? (
                      // La primera celda es el enlace a esa actividad, a todo lo alto de la fila.
                      <Link href={`/athletes/${f.athleteId}/actividades/${f.paso.actividadId}`} className="foco flex min-h-9 items-center px-2.5 underline-offset-4 hover:underline pointer-coarse:min-h-11">
                        {celda(c, f)}
                      </Link>
                    ) : (
                      celda(c, f)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
