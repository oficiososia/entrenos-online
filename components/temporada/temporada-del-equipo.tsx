/**
 * temporada-del-equipo.tsx — LA TEMPORADA DEL EQUIPO (Atletas › Temporada), la
 * entrada a planificar (mockup «Temporada del equipo»): el año en meses, una
 * fila por grupo (sus atletas debajo, sangrados) y por atleta individual, con
 * las barras de sus bloques y las carreras A/B/C. Tocar una fila abre su
 * Temporada propia. De servidor: las posiciones ya vienen calculadas
 * (`filasDeLaTemporadaDelEquipo`, lib/temporada/equipo.ts).
 */

import type * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { posicionEnElAno, type FilaDeLaTemporadaDelEquipo, type VentanaDelAno } from "@/lib/temporada/equipo";
import type { TrainingPhaseCode } from "@/lib/periodization/phase-map";

const COLOR_DE_FASE: Record<TrainingPhaseCode, string> = {
  base: "bg-[#D9E6F5]",
  especifico: "bg-[#F7D9B8]",
  pico: "bg-[#F3B7A8]",
  descarga: "bg-[#CFE8D5]",
  transicion: "bg-[#E7E2D6]",
  mantenimiento: "bg-[#E5E7EB]",
};

const MARCA: Record<"A" | "B" | "C", string> = {
  A: "size-4 bg-[#B08A4A] border-2 border-card",
  B: "size-3 bg-foreground border-2 border-card",
  C: "size-2.5 bg-card border-2 border-muted-foreground",
};

export function TemporadaDelEquipo({
  filas,
  ventana,
  hoy,
  inicio = null,
  acciones = null,
  pie = null,
}: {
  filas: readonly FilaDeLaTemporadaDelEquipo[];
  ventana: VentanaDelAno;
  hoy: string;
  /** Lo que va al principio de la barra (el conmutador Lista · Temporada y el interruptor de prueba). */
  inicio?: React.ReactNode;
  /** Botones de la barra antes de «Añadir carrera a varios» («Nueva temporada»). */
  acciones?: React.ReactNode;
  /** Lo que va pegado debajo de la tabla, dentro de la misma tarjeta («Semana a semana»). */
  pie?: React.ReactNode;
}) {
  const hoyEn = posicionEnElAno(hoy, ventana);
  return (
    <div className="flex flex-col gap-3">
      {/* UNA barra (pulido 21-dic-2026): conmutador, interruptor, leyenda y
          acciones en la misma línea; en pantallas estrechas parte en dos. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {inicio}
        <ul aria-label="Leyenda" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <li className="inline-flex items-center gap-1.5">
            <span className={cn("inline-block rounded-full", MARCA.A)} aria-hidden="true" />A · objetivo
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className={cn("inline-block rounded-full", MARCA.B)} aria-hidden="true" />B
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className={cn("inline-block rounded-full", MARCA.C)} aria-hidden="true" />C
          </li>
          <li className="inline-flex items-center gap-1.5 tabular-nums">
            <span className="inline-block h-3 w-0.5 bg-[#C0392B]/70" aria-hidden="true" />
            Hoy {new Date(`${hoy}T00:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" })}
          </li>
        </ul>
        <div className="ml-auto flex flex-wrap gap-2">
          {acciones}
          {/* El calendario de carreras ya apunta a un grupo entero o a varios atletas a la vez («Apuntar»). */}
          <Link
            href="/competiciones/carreras"
            className="inline-flex min-h-11 items-center rounded-lg bg-card px-3 text-sm font-medium text-foreground shadow-tarjeta transition-colors hover:bg-muted foco"
          >
            Añadir carrera a varios
          </Link>
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl bg-card shadow-tarjeta">
      {/* La tabla desplaza DENTRO de sí (como la de Inicio): la fila de meses
          y la columna de nombres quedan fijas al bajar y al ir de lado. */}
      <section
        aria-label="Temporada del equipo"
        tabIndex={0}
        className="max-h-[calc(100dvh-13rem)] overflow-auto overscroll-contain foco"
      >
        <div className="min-w-[56rem]">
          <div className="sticky top-0 z-20 grid grid-cols-[15rem_minmax(0,1fr)] border-b border-border bg-card text-xs text-muted-foreground">
            <span className="sticky left-0 z-10 bg-card px-4 py-2.5 font-medium">Grupo / atleta</span>
            <ol className="grid" style={{ gridTemplateColumns: `repeat(${ventana.meses.length}, minmax(0, 1fr))` }}>
              {ventana.meses.map((m) => (
                <li key={m.clave} className="border-l border-border px-1.5 py-2.5 font-medium">
                  {m.etiqueta}
                </li>
              ))}
            </ol>
          </div>
          {filas.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">Sin grupos ni atletas activos.</p>
          ) : (
            <ul>
              {filas.map((f) => (
                <li key={`${f.tipo}:${f.id}`} className="border-b border-border last:border-b-0">
                  <Link
                    href={f.href}
                    className="group/fila grid min-h-12 grid-cols-[15rem_minmax(0,1fr)] transition-colors hover:bg-muted/40 foco"
                    aria-label={`Abrir la temporada de ${f.nombre}`}
                  >
                    <span
                      className={cn(
                        "sticky left-0 z-10 flex min-w-0 flex-col justify-center gap-0.5 bg-card py-1.5 pr-2 transition-colors group-hover/fila:bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))]",
                        f.dentroDeGrupo ? "pl-8" : "pl-4",
                      )}
                    >
                      <span className={cn("truncate text-sm", f.tipo === "grupo" ? "font-semibold" : "font-normal")}>{f.nombre}</span>
                      <span className="truncate text-xs text-muted-foreground">{f.detalle}</span>
                    </span>
                    <span className="relative" aria-hidden="true">
                      <span aria-hidden="true" className="absolute inset-y-0 z-[1] w-0.5 -translate-x-1/2 bg-[#C0392B]/70" style={{ left: `${hoyEn}%` }} />
                      {f.barras.map((b, i) => (
                        <span
                          key={i}
                          title={b.nombre}
                          className={cn("absolute top-1/2 h-3 -translate-y-1/2 rounded", b.fase ? COLOR_DE_FASE[b.fase] : "bg-muted")}
                          style={{ left: `${b.izquierda}%`, width: `max(${b.ancho}%, 3px)` }}
                        />
                      ))}
                      {f.carreras.map((c) => (
                        <span
                          key={`${c.fecha}|${c.nombre}`}
                          title={`${c.prioridad} · ${c.nombre} · ${c.fecha}`}
                          className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full", MARCA[c.prioridad])}
                          style={{ left: `${c.izquierda}%` }}
                        />
                      ))}
                    </span>
                  </Link>
                  {/* Las carreras, también en texto (lectores de pantalla y quien no quiera adivinar puntos). */}
                  {f.carreras.length > 0 ? (
                    <span className="sr-only">
                      Carreras: {f.carreras.map((c) => `${c.prioridad} ${c.nombre} el ${c.fecha}`).join(", ")}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {pie}
      </div>
    </div>
  );
}
