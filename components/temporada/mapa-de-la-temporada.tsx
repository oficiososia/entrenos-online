/**
 * mapa-de-la-temporada.tsx — EL MAPA de la pantalla de Temporada nueva: filas
 * de serie (Carreras, Bloque, Natación, Bici, Carrera, Horas) y capas que se
 * encienden (TSS, CTL / TSB, Zonas). Una columna por semana; tocarla abre esa
 * semana debajo. Todo va en la URL (`?semana=&capas=`), así que es de
 * servidor y funciona sin JavaScript. Los datos son `ColumnaDelMapa`
 * (lib/temporada/mapa.ts), que salen del motor de siempre.
 *
 * Lo usa `pantalla-de-temporada.tsx`.
 */

import type * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import {
  alternarCapa,
  CAPAS,
  DISCIPLINAS_DEL_MAPA,
  hrefDeTemporada,
  NOMBRE_DE_CAPA,
  textoDeHoras,
  textoDeTsb,
  type Capa,
  type ColumnaDelMapa,
} from "@/lib/temporada/mapa";
import type { TrainingPhaseCode } from "@/lib/periodization/phase-map";

/** El color de cada fase en la fila «Bloque» (el del mockup). */
const COLOR_DE_FASE: Record<TrainingPhaseCode, string> = {
  base: "bg-[#D9E6F5] text-[#1E3A5F]",
  especifico: "bg-[#F7D9B8] text-[#7C2D12]",
  pico: "bg-[#F3B7A8] text-[#7F1D1D]",
  descarga: "bg-[#CFE8D5] text-[#14532D]",
  transicion: "bg-[#E7E2D6] text-[#4B4536]",
  mantenimiento: "bg-[#E5E7EB] text-[#374151]",
};

const COLOR_DE_DISCIPLINA: Record<string, string> = {
  natacion: "bg-discipline-natacion/45",
  ciclismo: "bg-discipline-ciclismo/45",
  carrera: "bg-discipline-carrera/45",
};

const ETIQUETA = "w-24 shrink-0 text-xs text-muted-foreground";

export function MapaDeLaTemporada({
  ruta,
  columnas,
  abierta,
  capas,
}: {
  /** La ruta de la pantalla (`/temporada/atleta/<id>`). */
  ruta: string;
  columnas: readonly ColumnaDelMapa[];
  /** El lunes de la semana abierta debajo. */
  abierta: string | null;
  capas: readonly Capa[];
}) {
  const maximo = Object.fromEntries(
    DISCIPLINAS_DEL_MAPA.map(({ codigo }) => [codigo, Math.max(0.5, ...columnas.map((c) => c.horas[codigo]))]),
  ) as Record<string, number>;
  const con = (c: Capa) => capas.includes(c);
  // Cuántas semanas seguidas ocupa el bloque que empieza en cada columna.
  const anchoDelBloque = columnas.map((c, i) => {
    if (!c.bloque?.primeraSemana) return 0;
    let n = 1;
    while (columnas[i + n]?.bloque && !columnas[i + n]!.bloque!.primeraSemana) n++;
    return n;
  });
  const filas: Array<{ clave: string; nombre: string }> = [
    { clave: "carreras", nombre: "Carreras" },
    { clave: "bloque", nombre: "Bloque" },
    ...DISCIPLINAS_DEL_MAPA.map((d) => ({ clave: d.codigo, nombre: d.nombre })),
    { clave: "horas", nombre: "Horas" },
    ...(con("tss") ? [{ clave: "tss", nombre: "TSS" }] : []),
    ...(con("ctl") ? [{ clave: "ctl", nombre: "CTL / TSB" }] : []),
    ...(con("zonas") ? [{ clave: "zonas", nombre: "Zonas" }] : []),
  ];

  return (
    <section aria-label="Mapa de la temporada" className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-semibold">Mapa</span>
        <span className="ml-2 text-xs text-muted-foreground">Capas:</span>
        {CAPAS.map((c) => (
          <Link
            key={c}
            href={hrefDeTemporada(ruta, { semana: abierta, capas: alternarCapa(capas, c) })}
            aria-pressed={con(c)}
            scroll={false}
            className={cn(
              "inline-flex h-8 items-center rounded-full border px-3 text-xs pointer-coarse:min-h-11 foco",
              con(c) ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            {NOMBRE_DE_CAPA[c]}
          </Link>
        ))}
      </div>
      {columnas.length === 0 ? (
        <p className="text-sm text-muted-foreground">La temporada no tiene semanas.</p>
      ) : (
        <div className="flex min-w-0 gap-2 overflow-x-auto pb-1">
          <div className="flex flex-col gap-0.5" aria-hidden="true">
            {filas.map((f) => (
              <span key={f.clave} className={cn(ETIQUETA, "flex h-6 items-center")}>
                {f.nombre}
              </span>
            ))}
          </div>
          <ol className="flex min-w-0 flex-1 gap-0.5">
            {columnas.map((c, i) => {
              const esAbierta = c.lunes === abierta;
              return (
                <li key={c.lunes} className="min-w-[26px] flex-1">
                  <Link
                    href={hrefDeTemporada(ruta, { semana: c.lunes, capas })}
                    scroll={false}
                    aria-current={esAbierta ? "true" : undefined}
                    aria-label={`Abrir la semana del ${c.lunes}`}
                    data-lunes={c.lunes}
                    className={cn(
                      "flex flex-col gap-0.5 rounded-md p-px foco",
                      esAbierta ? "ring-2 ring-foreground" : "hover:bg-muted",
                      c.esLaDeHoy && !esAbierta && "ring-1 ring-foreground/30",
                    )}
                  >
                    <Celda>
                      {c.carreras.map((r) => (
                        <span
                          key={`${r.fecha}-${r.nombre}`}
                          title={`${r.prioridad} · ${r.nombre}`}
                          className={cn(
                            "flex size-5 items-center justify-center rounded-full text-[10px] font-semibold",
                            r.prioridad === "A" && "bg-[#B08A4A] text-white",
                            r.prioridad === "B" && "bg-foreground text-background",
                            r.prioridad === "C" && "border-2 border-muted-foreground text-muted-foreground",
                          )}
                        >
                          {r.prioridad}
                        </span>
                      ))}
                    </Celda>
                    {/* Una sola barra por bloque, con su nombre (sin hover en el iPad: se lee, no se adivina); tapa los huecos entre semanas. */}
                    <span
                      className={cn(
                        "relative flex h-6 min-w-0 items-center rounded-sm text-[10px] leading-none",
                        c.bloque?.fase ? COLOR_DE_FASE[c.bloque.fase] : c.bloque ? "bg-muted" : undefined,
                      )}
                    >
                      {c.bloque?.primeraSemana ? (
                        <span
                          className={cn(
                            "pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center truncate rounded-sm px-1 font-medium",
                            c.bloque.fase ? COLOR_DE_FASE[c.bloque.fase] : "bg-muted",
                          )}
                          style={{ width: `calc(${anchoDelBloque[i]} * 100% + ${(anchoDelBloque[i] - 1) * 4}px)` }}
                        >
                          {c.bloque.nombre}
                        </span>
                      ) : null}
                    </span>
                    {DISCIPLINAS_DEL_MAPA.map(({ codigo, nombre }) => {
                      const h = c.horas[codigo];
                      return (
                        <span key={codigo} className="flex h-6 items-end" title={`${nombre}: ${textoDeHoras(h) || "0"} h`}>
                          {h > 0 ? (
                            <span
                              className={cn("w-full rounded-sm", COLOR_DE_DISCIPLINA[codigo])}
                              style={{ height: `${Math.round(4 + (h / maximo[codigo]) * 18)}px` }}
                            />
                          ) : null}
                        </span>
                      );
                    })}
                    <Celda className="bg-muted font-mono tabular-nums">{textoDeHoras(c.horasTotal)}</Celda>
                    {con("tss") ? <Celda className="bg-amber-500/10 font-mono tabular-nums">{c.tss > 0 ? Math.round(c.tss) : ""}</Celda> : null}
                    {con("ctl") ? (
                      <Celda className="bg-indigo-500/10 font-mono tabular-nums" title={c.ctl == null ? "Sin histórico" : undefined}>
                        {c.ctl != null ? `${Math.round(c.ctl)}/${textoDeTsb(c.tsb)}` : ""}
                      </Celda>
                    ) : null}
                    {con("zonas") ? <Celda className="bg-muted/60">{c.zonas ?? ""}</Celda> : null}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

function Celda({ children, className, title }: { children?: React.ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn("flex h-6 min-w-0 items-center justify-center overflow-hidden rounded-sm text-[10px] leading-none", className)}
    >
      {children}
    </span>
  );
}
