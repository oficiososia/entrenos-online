"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { formatHorasMinutos, formatNumber } from "@/lib/format";
import { ChartReadout, type LecturaDePunto } from "@/components/ui/chart-readout";
import { fechaLarga, marcasDelEje } from "@/lib/carga/ejes-de-grafica";
import {
  DEPORTES_DE_BARRAS,
  METRICAS_DE_BARRAS,
  type BarrasSemanales as Datos,
  type DeporteDeBarras,
  type MetricaDeBarras,
} from "@/lib/carga/barras-semanales";

/**
 * LAS BARRAS POR SEMANA — la «Distance by Week» de TrainingPeaks: una barra
 * por semana del último año de un deporte, en distancia, tiempo o TSS (los dos
 * selectores, sin recargar: las nueve series llegan ya hechas de
 * `lib/carga/barras-semanales.ts`), la MEDIA de las semanas acabadas como
 * línea discontinua y en el título, y en la semana en curso y las que vienen
 * lo planificado que falta, apilado encima en otro tono.
 *
 * Mismo sistema que el PMC y los picos: SVG estirado a lo ancho con el alto
 * fijo, ejes en HTML y `ChartReadout` para la lectura exacta al pasar el ratón
 * o al tocar y arrastrar el dedo (iPad).
 *
 * Lo pinta `app/(app)/athletes/[id]/carga/page.tsx`.
 */

const ALTO = 240;
const ARRIBA = 8;
const ABAJO = 232;
const ANCHO = 1000;

const HECHO = "var(--carga-ctl)";
const MEDIA = "var(--foreground)";

const NOMBRE_DEPORTE: Record<DeporteDeBarras, string> = { carrera: "Carrera", ciclismo: "Bici", natacion: "Natación" };
const NOMBRE_METRICA: Record<MetricaDeBarras, string> = { distancia: "Distancia", tiempo: "Tiempo", tss: "TSS" };
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** El valor (en su unidad base: m, s o TSS) escrito con su unidad. */
export function fmtValorDeBarra(v: number, deporte: DeporteDeBarras, metrica: MetricaDeBarras, conUnidad = true): string {
  if (metrica === "tiempo") return `${formatHorasMinutos(v)}${conUnidad ? " h" : ""}`;
  if (metrica === "tss") return formatNumber(v);
  if (deporte === "natacion") return `${formatNumber(v)}${conUnidad ? " m" : ""}`;
  return `${formatNumber(v / 1000, 1)}${conUnidad ? " km" : ""}`;
}

function Segmentos<T extends string>({
  etiqueta,
  opciones,
  valor,
  nombre,
  onChange,
}: {
  etiqueta: string;
  opciones: readonly T[];
  valor: T;
  nombre: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex overflow-hidden rounded-lg border border-border">
      {opciones.map((o, i) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === valor}
          onClick={() => onChange(o)}
          className={cn(
            "touch-target inline-flex h-8 items-center justify-center pointer-coarse:h-11 pointer-coarse:min-w-11 px-2.5 text-xs font-medium whitespace-nowrap outline-none transition-colors foco focus-visible:ring-inset ",
            i > 0 && "border-l border-border",
            o === valor ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {nombre[o]}
        </button>
      ))}
    </div>
  );
}

export function BarrasSemanales({ datos }: { datos: Datos }) {
  const [deporte, setDeporte] = React.useState<DeporteDeBarras>("carrera");
  const [metrica, setMetrica] = React.useState<MetricaDeBarras>("distancia");
  const serie = datos[deporte][metrica];
  const semanas = serie.semanas;
  const n = semanas.length;

  const resto = (s: (typeof semanas)[number]) => (s.estado !== "pasada" && s.plan != null ? Math.max(0, s.plan - s.hecho) : 0);
  const max = Math.max(1, ...semanas.map((s) => s.hecho + resto(s)), serie.media ?? 0);
  const eje = marcasDelEje(metrica === "distancia" ? max / (deporte === "natacion" ? 1 : 1000) : metrica === "tiempo" ? max / 3600 : max, 4);
  const escala = metrica === "distancia" ? (deporte === "natacion" ? 1 : 1000) : metrica === "tiempo" ? 3600 : 1;
  const tope = eje.tope * escala;
  const yDe = (v: number) => ABAJO - (Math.max(0, v) / tope) * (ABAJO - ARRIBA);
  const paso = ANCHO / Math.max(1, n);
  const ancho = paso * 0.68;
  const xDe = (i: number) => paso * i + paso / 2;
  const unidadEje = metrica === "distancia" ? (deporte === "natacion" ? "m" : "km") : metrica === "tiempo" ? "h" : "TSS";

  const lecturas: LecturaDePunto[] = semanas.map((s) => {
    const valores: Array<{ nombre: string; valor: string; color?: string }> = [
      { nombre: "Hecho", valor: fmtValorDeBarra(s.hecho, deporte, metrica), color: HECHO },
    ];
    if (s.plan != null) valores.push({ nombre: "Plan", valor: fmtValorDeBarra(s.plan, deporte, metrica) });
    return {
      titulo: `Semana del ${fechaLarga(s.inicio)}${s.estado === "en_curso" ? " · en curso" : s.estado === "futura" ? " · plan" : ""}`,
      valores,
    };
  });
  const xs = semanas.map((_, i) => xDe(i) / ANCHO);

  // Una marca por mes: la primera semana que empieza en él; con el año en enero y en la primera.
  // La primera semana, si su mes asoma solo una o dos semanas, no lleva marca (se pisaría con la del mes siguiente).
  const marcas = semanas
    .flatMap((s, i) => {
      const mes = Number(s.inicio.slice(5, 7)) - 1;
      const anterior = i > 0 ? Number(semanas[i - 1].inicio.slice(5, 7)) - 1 : -1;
      return mes === anterior ? [] : [{ i, mes, anio: s.inicio.slice(2, 4) }];
    })
    .filter((m, k, todas) => !(k === 0 && todas[1] != null && todas[1].i - m.i < 3))
    .map((m, k) => ({ i: m.i, etiqueta: `${MESES[m.mes]}${k === 0 || m.mes === 0 ? ` ${m.anio}` : ""}` }));
  const hayPlan = semanas.some((s) => resto(s) > 0);
  const NS = { vectorEffect: "non-scaling-stroke" as const };

  return (
    <div className="flex flex-col gap-3" data-testid="barras-semanales">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold leading-none">
          {NOMBRE_METRICA[metrica]} por semana · {NOMBRE_DEPORTE[deporte]}
          <span className="ml-2 font-normal text-muted-foreground tabular-nums">
            Media: {serie.media != null ? fmtValorDeBarra(serie.media, deporte, metrica) : "—"}
          </span>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <Segmentos etiqueta="Deporte" opciones={DEPORTES_DE_BARRAS} valor={deporte} nombre={NOMBRE_DEPORTE} onChange={setDeporte} />
          <Segmentos etiqueta="Métrica" opciones={METRICAS_DE_BARRAS} valor={metrica} nombre={NOMBRE_METRICA} onChange={setMetrica} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: HECHO }} />
          <span className="text-muted-foreground">Hecho</span>
        </span>
        {hayPlan ? (
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm border border-dashed" style={{ backgroundColor: HECHO, opacity: 0.35, borderColor: HECHO }} />
            <span className="text-muted-foreground">Planificado</span>
          </span>
        ) : null}
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: MEDIA, opacity: 0.6 }} />
          <span className="text-muted-foreground">Media</span>
        </span>
      </div>

      <div className="flex">
        <div className="relative w-12 shrink-0 text-[10px] tabular-nums text-muted-foreground" style={{ height: ALTO }}>
          {eje.valores.map((v) => (
            <span key={v} className="absolute right-1.5 -translate-y-1/2 whitespace-nowrap" style={{ top: yDe(v * escala) }}>
              {metrica === "tiempo" ? `${formatNumber(v, "auto")} h` : `${formatNumber(v, "auto")}${unidadEje === "TSS" ? "" : ` ${unidadEje}`}`}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <ChartReadout lecturas={lecturas} xs={xs} marcoClassName="[&>svg]:block">
            <svg
              viewBox={`0 0 ${ANCHO} ${ALTO}`}
              preserveAspectRatio="none"
              className="w-full"
              style={{ height: ALTO }}
              role="img"
              aria-label={`${NOMBRE_METRICA[metrica]} por semana de ${NOMBRE_DEPORTE[deporte].toLowerCase()}. Media: ${serie.media != null ? fmtValorDeBarra(serie.media, deporte, metrica) : "sin datos"}.`}
            >
              {eje.valores.map((v) => (
                <line key={`g${v}`} x1={0} x2={ANCHO} y1={yDe(v * escala)} y2={yDe(v * escala)} stroke="var(--border)" strokeWidth={v === 0 ? 1 : 0.75} {...NS} />
              ))}
              {semanas.map((s, i) => {
                const r = resto(s);
                const x = xDe(i) - ancho / 2;
                return (
                  <g key={s.inicio} data-semana={s.inicio} data-estado={s.estado}>
                    {s.hecho > 0 ? (
                      <rect x={x} y={yDe(s.hecho)} width={ancho} height={Math.max(0.5, ABAJO - yDe(s.hecho))} fill={HECHO} opacity={0.85} />
                    ) : null}
                    {r > 0 ? (
                      <rect
                        data-plan="resto"
                        x={x}
                        y={yDe(s.hecho + r)}
                        width={ancho}
                        height={Math.max(0.5, yDe(s.hecho) - yDe(s.hecho + r))}
                        fill={HECHO}
                        fillOpacity={0.25}
                        stroke={HECHO}
                        strokeOpacity={0.7}
                        strokeDasharray="3 2"
                        {...NS}
                      />
                    ) : null}
                  </g>
                );
              })}
              {serie.media != null && serie.media > 0 ? (
                <line data-media x1={0} x2={ANCHO} y1={yDe(serie.media)} y2={yDe(serie.media)} stroke={MEDIA} strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="6 4" {...NS} />
              ) : null}
            </svg>
          </ChartReadout>
          <div className="relative h-5 text-[10px] tabular-nums text-muted-foreground">
            {marcas.map((m) => (
              <span key={m.i} className="absolute top-1 whitespace-nowrap" style={{ left: `${((xDe(m.i) - ancho / 2) / ANCHO) * 100}%` }}>
                {m.etiqueta}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
