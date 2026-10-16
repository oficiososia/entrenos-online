"use client";

/**
 * tabla-del-equipo.tsx — LA FOTO DEL EQUIPO (la vista «Temporada» de
 * `/athletes`): una fila por atleta, una columna por semana (el lunes) y, en
 * cada celda, la letra del tipo de semana y sus horas (`C 10,5`). Arriba, los
 * meses; los bloques son de cada atleta, así que van en SU fila: la regla
 * gruesa donde empieza cada uno y su nombre, pequeño, en su primera semana. A
 * la izquierda, fija, el atleta (agrupados por su grupo)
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
import {
  columnasDelEquipo,
  seccionesPorGrupo,
  type CeldaDelEquipo,
  type FilaDelEquipo,
} from "@/lib/periodization/equipo/semanas-del-equipo";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { hrefDeVistaDelAtleta } from "@/lib/periodization/mapa-temporada/vista-del-atleta";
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

/**
 * El nombre, ENTERO a la vista: hasta dos líneas en los 48 px de la fila
 * («Javi Campeonato» / «(prueba)»), y solo un nombre de más de dos líneas
 * lleva «…». Sin `title`: en el iPad no hay hover.
 */
const NOMBRE_CLS = "line-clamp-2 whitespace-normal break-words leading-tight";

/**
 * Una semana de un atleta: la letra del tipo y las horas (y el nombre del
 * bloque en su primera semana). Sin `title`: en el iPad no hay hover, y lo que
 * decía (bloque · tipo · horas) ya está en la celda y en su fila.
 */
function Celda({ c }: { c: CeldaDelEquipo }) {
  const horas = formatNumber(c.horas, 1);
  return (
    <span className={cn("flex min-w-0 flex-col items-stretch justify-center", FILA)}>
      {c.inicioDeBloque ? (
        <span data-nombre-de-bloque className="truncate px-1 text-left text-[10px] leading-tight text-muted-foreground">
          {c.bloque}
        </span>
      ) : null}
      <span className="flex items-center justify-center gap-1 font-mono text-xs tabular-nums">
        {c.tipo ? (
          <span className={cn("inline-flex size-5 items-center justify-center rounded text-xs", CLASE_TIPO_DE_SEMANA[c.tipo])}>{LETRA_TIPO_DE_SEMANA[c.tipo]}</span>
        ) : null}
        <span>{horas}</span>
      </span>
    </span>
  );
}

export function TablaDelEquipo({ filas, hoy }: { filas: FilaDelEquipo[]; hoy: string }) {
  const lunes = React.useMemo(() => columnasDelEquipo(filas, hoy), [filas, hoy]);
  const n = lunes.length;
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
                            href={hrefDeVistaDelAtleta(f.atleta.id, f.planAbierto.id, "foto")}
                            className="flex h-11 min-w-0 flex-1 items-center text-sm font-medium text-foreground hover:underline"
                          >
                            <span className={NOMBRE_CLS}>{f.atleta.nombre}</span>
                          </Link>
                        ) : (
                          <span className="flex h-11 min-w-0 flex-1 items-center text-sm text-muted-foreground">
                            <span className={NOMBRE_CLS}>{f.atleta.nombre}</span>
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
