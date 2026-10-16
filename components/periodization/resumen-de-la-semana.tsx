"use client";

import * as React from "react";
import { Dumbbell, TimerOff } from "lucide-react";

import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatHorasMinutos, formatNumber } from "@/lib/format";
import type { AssignmentRow } from "@/lib/periodization/queries";
import {
  totalesDeAsignaciones,
  type DisciplinaDeResistencia,
  type EtiquetaDeSesion,
  type TotalDeDisciplina,
  type TotalesDeAsignaciones,
} from "@/lib/periodization/totales-por-disciplina";
import { parseDate } from "@/lib/periodization/utils";

/**
 * resumen-de-la-semana.tsx — EL TOTAL DE LA SEMANA, debajo de la cabecera de
 * la semana (la primera columna, a la izquierda de los siete días): lo que
 * suman las sesiones puestas, por disciplina, y el total de la semana. Solo
 * números: natación y carrera con km y h:mm, bici con h:mm (y km si el bloque
 * los fija), fuerza con su nº de sesiones, y el total en h:mm — con las horas
 * que el mapa prevé para esa semana detrás («9:45 / 10,5 h») cuando las
 * conoce. No lleva caja propia: la pone la cabecera (`CLASE_CABECERA_DE_SEMANA`).
 *
 * La cuenta es la de `lib/periodization/totales-por-disciplina.ts`, la misma
 * que los «Totales del plan» y la Foto. Una sesión sin duración guardada NO
 * suma un cero en silencio: se cuenta aparte, con el cronómetro tachado y su
 * número; al TOCARLO (44 px de área táctil en el iPad) se abre la lista de
 * cuáles son (nombre y día). Una semana con sesiones y ni un segundo medido
 * dice «—», no «0:00». Si las asignaciones no se pudieron leer
 * (`lecturaFallida`), todo dice «—»: nada de ceros que parezcan medidos.
 *
 * Lo pinta `MicrocycleGrid` dentro de la cabecera de la semana (la semana
 * abierta del mapa de temporada del atleta), con la cuenta de sus
 * asignaciones: tras poner, mover o quitar una sesión el `router.refresh()`
 * trae las nuevas y la cuenta se rehace. Y la cabecera de la semana del GRUPO
 * con la cuenta de sus huecos (`totales`, lib/grupos/semana-del-grupo.ts): la
 * del grupo, o la de lo que recibe un atleta con «ver como».
 */

/** Orden y forma de cada disciplina: km y horas, o horas y km (la bici manda en horas). */
const MEDIDAS: Record<DisciplinaDeResistencia, Array<"km" | "horas">> = {
  natacion: ["km", "horas"],
  ciclismo: ["horas", "km"],
  carrera: ["km", "horas"],
};

const DISCIPLINAS: DisciplinaDeResistencia[] = ["natacion", "ciclismo", "carrera"];

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;

function kilometros(metros: number): string {
  const km = metros / 1000;
  return `${formatNumber(km, km >= 100 || Number.isInteger(km) ? 0 : 1)} km`;
}

function diaCorto(fecha: string | null): string {
  if (!fecha) return "";
  try {
    const d = parseDate(fecha);
    return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`;
  } catch {
    return "";
  }
}

/**
 * El cronómetro tachado con el nº de sesiones que no aportan horas; al tocarlo,
 * cuáles son. Nada si no hay ninguna.
 */
function SinDuracion({ sesiones }: { sesiones: ReadonlyArray<EtiquetaDeSesion | null> }) {
  const n = sesiones.length;
  if (n <= 0) return null;
  // Sin nombres que listar (la cuenta de unos huecos del grupo), solo el número.
  if (sesiones.every((e) => e == null)) {
    return (
      <span
        role="img"
        aria-label={`${n} sin duración`}
        className="inline-flex items-center gap-0.5 font-mono tabular-nums text-amber-700 dark:text-amber-300"
      >
        <TimerOff className="size-3" aria-hidden="true" />
        {n}
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`${n} sin duración`}
            className="touch-target inline-flex items-center gap-0.5 rounded font-mono tabular-nums text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
          >
            <TimerOff className="size-3" aria-hidden="true" />
            {n}
          </button>
        }
      />
      <PopoverContent side="right" align="start" className="w-60 gap-0 p-1 text-xs" aria-label="Sin duración">
        <ul className="flex flex-col" data-sin-duracion-lista>
          {sesiones.map((e, i) => (
            <li key={i} className="flex min-w-0 items-baseline gap-2 px-2 py-1">
              <span className="w-12 shrink-0 font-mono tabular-nums text-muted-foreground">{diaCorto(e?.fecha ?? null)}</span>
              <span className="min-w-0 truncate">{e?.nombre ?? "—"}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function FilaDeDisciplina({
  code,
  total,
  sinDuracion,
  fallida,
}: {
  code: DisciplinaDeResistencia;
  total: TotalDeDisciplina;
  sinDuracion: ReadonlyArray<EtiquetaDeSesion | null>;
  fallida: boolean;
}) {
  const medidas = MEDIDAS[code].flatMap((m) => {
    if (m === "km") return total.volume > 0 ? [kilometros(total.volume)] : [];
    return total.duration > 0 ? [formatHorasMinutos(total.duration)] : [];
  });
  return (
    <div data-resumen-disciplina={code} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <DisciplineBadge code={code} size="sm" showLabel={false} className="px-1.5" />
      <span className="font-mono tabular-nums text-foreground">{!fallida && medidas.length > 0 ? medidas.join(" · ") : "—"}</span>
      {fallida ? null : (
        <>
          <span className="font-mono tabular-nums text-muted-foreground">{total.sessions} ses</span>
          <SinDuracion sesiones={sinDuracion} />
        </>
      )}
    </div>
  );
}

export function ResumenDeLaSemana({
  asignaciones,
  totales,
  horasObjetivo = null,
  lecturaFallida = false,
}: (
  | {
      /** Las asignaciones de ESTA semana. */
      asignaciones: readonly AssignmentRow[];
      totales?: never;
    }
  | {
      /** La cuenta ya hecha (la semana del grupo: sus huecos por `totalesDeCargas`). */
      totales: TotalesDeAsignaciones;
      asignaciones?: never;
    }
) & {
  /** Las horas que el mapa de temporada prevé para la semana, si las conoce. */
  horasObjetivo?: number | null;
  /** Las asignaciones no se pudieron leer: el total dice «—», no ceros. */
  lecturaFallida?: boolean;
}) {
  const t = React.useMemo(() => totales ?? totalesDeAsignaciones(asignaciones ?? []), [totales, asignaciones]);
  const sinDuracionDe = (code: DisciplinaDeResistencia) =>
    t.sinDuracionDetalle.filter((s) => s.code === code).map((s) => s.etiqueta);
  const sesionesDeResistencia = t.natacion.sessions + t.ciclismo.sessions + t.carrera.sessions;
  // Con sesiones y ni un segundo medido, las horas no se pueden decir: «—», no «0:00».
  const horas =
    lecturaFallida || (sesionesDeResistencia > 0 && t.duracionTotal <= 0) ? "—" : formatHorasMinutos(t.duracionTotal);

  return (
    <div
      data-resumen-semana
      data-lectura-fallida={lecturaFallida || undefined}
      className="flex min-w-0 flex-col gap-1.5 border-t border-border pt-1.5 text-xs pointer-coarse:gap-3"
    >
      {DISCIPLINAS.map((code) => (
        <FilaDeDisciplina key={code} code={code} total={t[code]} sinDuracion={sinDuracionDe(code)} fallida={lecturaFallida} />
      ))}
      <div data-resumen-disciplina="fuerza" className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span
          className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground"
          role="img"
          aria-label="Fuerza"
        >
          <Dumbbell className="size-3" aria-hidden="true" />
        </span>
        <span className="font-mono tabular-nums text-muted-foreground">{lecturaFallida ? "—" : `${t.fuerza.sessions} ses`}</span>
      </div>
      <div
        data-resumen-total
        className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 border-t border-border pt-1.5 font-mono tabular-nums"
      >
        <span className="text-sm font-semibold text-foreground">{horas}</span>
        {horasObjetivo != null ? (
          <span className="text-muted-foreground">
            / {formatNumber(horasObjetivo, Number.isInteger(horasObjetivo) ? 0 : 1)} h
          </span>
        ) : null}
        {lecturaFallida ? null : <SinDuracion sesiones={t.sinDuracionDetalle.map((s) => s.etiqueta)} />}
      </div>
    </div>
  );
}
