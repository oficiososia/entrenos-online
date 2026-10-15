"use client";

/**
 * tabla-del-equipo.tsx — LA FOTO DEL EQUIPO (la vista «Temporada» de
 * `/athletes`): una fila por atleta, una columna por semana (el lunes) y, en
 * cada celda, la letra del tipo de semana y sus horas (`C 10,5`). Arriba, los
 * meses y los bloques; a la izquierda, fija, el atleta (agrupados por su grupo)
 * con su «Planificar». Solo se mira: tocar al atleta abre su Foto (solo
 * lectura, `/athletes/[id]/temporada?vista=foto`) y «Planificar» lleva a su
 * mapa de temporada (`/athletes/[id]/temporada`), que es donde se edita.
 *
 * Misma familia que la Foto del plan y el mapa de temporada: las clases salen
 * de `../estilo-tabla-de-semanas.ts` y el desplazamiento (◀ mes ▶, «Hoy»,
 * centrar al abrir) de `../desplazamiento-por-semanas.tsx`, el mismo código que
 * usa `../mapa-temporada/tabla-del-mapa.tsx`. Lo que cada celda dice lo calcula
 * `lib/periodization/equipo/semanas-del-equipo.ts` con el motor del mapa.
 *
 * Para el iPad grande, sin hover: filas de 48 px, todo lo tocable de 44 px o
 * más, y sin un texto que explique la pantalla.
 */

import * as React from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { microcycleTypeLabel } from "@/lib/periodization/microcycle-type-label";
import {
  cabeceraDeBloques,
  columnasDelEquipo,
  seccionesPorGrupo,
  type CeldaDelEquipo,
  type FilaDelEquipo,
} from "@/lib/periodization/equipo/semanas-del-equipo";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { SEMANA_PX, SaltosDeSemanas, etiquetaDeMes, useDesplazamientoPorSemanas } from "../desplazamiento-por-semanas";
import {
  BLOCK_START_CLS,
  CELL_CLS,
  CLASE_TIPO_DE_SEMANA,
  EMPTY_CELL_CLS,
  LETRA_TIPO_DE_SEMANA,
  ROW_LABEL_CLS,
  ZEBRA_ROW_CLS,
} from "../estilo-tabla-de-semanas";

/** Ancho de la columna del atleta (fija al desplazar): su nombre y «Planificar». */
export const ETIQUETA_PX = 248;

/** Alto de una fila: 48 px, por encima de los 44 del dedo. */
const FILA = "h-12";

function Celda({ c }: { c: CeldaDelEquipo }) {
  const palabra = c.tipo ? (microcycleTypeLabel(c.tipo) ?? c.tipo) : null;
  const horas = formatNumber(c.horas, 1);
  return (
    <span title={[c.bloque, palabra, `${horas} h`].filter(Boolean).join(" · ")} className={cn("flex items-center justify-center gap-1 font-mono text-xs tabular-nums", FILA)}>
      {c.tipo ? (
        <span className={cn("inline-flex size-5 items-center justify-center rounded text-xs", CLASE_TIPO_DE_SEMANA[c.tipo])}>{LETRA_TIPO_DE_SEMANA[c.tipo]}</span>
      ) : null}
      <span>{horas}</span>
    </span>
  );
}

export function TablaDelEquipo({ filas, hoy }: { filas: FilaDelEquipo[]; hoy: string }) {
  const lunes = React.useMemo(() => columnasDelEquipo(filas, hoy), [filas, hoy]);
  const n = lunes.length;
  const bloques = React.useMemo(() => cabeceraDeBloques(filas, lunes), [filas, lunes]);
  const secciones = React.useMemo(() => seccionesPorGrupo(filas), [filas]);
  const hayGrupos = filas.some((f) => f.grupo != null);
  const lunesHoy = lunesDe(hoy);

  // Al abrir, la tabla se centra en la semana de hoy (o, si no hay, en la primera con plan).
  const desplazamiento = useDesplazamientoPorSemanas({ lunes, etiquetaPx: ETIQUETA_PX, hoy, candidatosIniciales: [lunesHoy, lunes[0]] });
  const { scroller, leerMes, meses } = desplazamiento;

  const columna = (l: string) => cn(CELL_CLS, l === lunesHoy && "bg-primary/[0.06]");

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <SaltosDeSemanas d={desplazamiento} />
      </div>

      <div
        ref={scroller}
        onScroll={leerMes}
        className="max-h-[72vh] snap-x snap-mandatory overflow-auto overscroll-x-contain rounded-md border border-border"
        style={{ scrollPaddingLeft: ETIQUETA_PX }}
      >
        <table className="table-fixed border-collapse text-xs" style={{ width: ETIQUETA_PX + n * SEMANA_PX }}>
          <colgroup>
            <col style={{ width: ETIQUETA_PX }} />
            {lunes.map((l) => (
              <col key={l} style={{ width: SEMANA_PX }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-30 bg-background">
            <tr>
              <th className={cn(ROW_LABEL_CLS, "z-40")}>Mes</th>
              {meses.map((m, k) => (
                <th key={m.mes} colSpan={m.semanas} className={cn(CELL_CLS, BLOCK_START_CLS, "truncate text-left text-xs font-semibold uppercase")}>
                  <span className="sticky px-1" style={{ left: ETIQUETA_PX }}>
                    {etiquetaDeMes(m.mes, k)}
                  </span>
                </th>
              ))}
            </tr>
            <tr>
              <th className={cn(ROW_LABEL_CLS, "z-40")}>Bloque</th>
              {bloques.map((t) =>
                t.nombre == null ? (
                  <th key={`v${t.desde}`} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, EMPTY_CELL_CLS)} />
                ) : (
                  <th key={`${t.desde}|${t.nombre}`} colSpan={t.span} title={t.nombre} className={cn(CELL_CLS, BLOCK_START_CLS, "truncate bg-muted/40 text-left text-xs font-medium")}>
                    <span className="sticky px-1" style={{ left: ETIQUETA_PX }}>
                      {t.nombre}
                    </span>
                  </th>
                ),
              )}
            </tr>
            <tr>
              <th className={cn(ROW_LABEL_CLS, "z-40")}>Lunes</th>
              {lunes.map((l) => (
                <th key={l} data-lunes={l} className={cn(columna(l), "snap-start px-0 text-center font-normal tabular-nums", l === lunesHoy ? "font-semibold text-primary" : "text-muted-foreground")}>
                  {Number(l.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {secciones.map((s) => (
              <React.Fragment key={s.grupo?.id ?? "sin-grupo"}>
                {hayGrupos ? (
                  <tr>
                    <td className={cn(ROW_LABEL_CLS, "h-12 bg-muted")}>{s.grupo?.nombre ?? "Sin grupo"}</td>
                    <td colSpan={n} className="border-b border-border bg-muted/40" />
                  </tr>
                ) : null}
                {s.filas.map((f) => (
                  <tr key={f.atleta.id} className={ZEBRA_ROW_CLS}>
                    <th scope="row" className={cn(ROW_LABEL_CLS, "p-0 font-normal normal-case tracking-normal")}>
                      <div className={cn("flex items-center gap-1 pl-2 pr-1", FILA)}>
                        {f.planAbierto ? (
                          <Link
                            href={`/athletes/${f.atleta.id}/temporada?vista=foto&plan=${f.planAbierto.id}`}
                            title={f.atleta.nombre}
                            className="flex h-11 min-w-0 flex-1 items-center text-sm font-medium text-foreground hover:underline"
                          >
                            <span className="truncate">{f.atleta.nombre}</span>
                          </Link>
                        ) : (
                          <span title={f.atleta.nombre} className="flex h-11 min-w-0 flex-1 items-center text-sm text-muted-foreground">
                            <span className="truncate">{f.atleta.nombre}</span>
                          </span>
                        )}
                        <Button variant="outline" className="h-11 shrink-0 px-3" render={<Link href={`/athletes/${f.atleta.id}/temporada`} />}>
                          Planificar
                        </Button>
                      </div>
                    </th>
                    {lunes.map((l) => {
                      const c = f.celdas[l];
                      return (
                        <td key={l} className={cn(columna(l), "p-0 text-center", c?.inicioDeBloque && BLOCK_START_CLS)}>
                          {c ? (
                            <Celda c={c} />
                          ) : (
                            <span className={cn("flex items-center justify-center", FILA, EMPTY_CELL_CLS)}>·</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
