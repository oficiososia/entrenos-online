import * as React from "react";
import { Dumbbell, TimerOff } from "lucide-react";

import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { formatHorasMinutos, formatNumber } from "@/lib/format";
import type { AssignmentRow } from "@/lib/periodization/queries";
import {
  totalesDeAsignaciones,
  type DisciplinaDeResistencia,
  type TotalDeDisciplina,
  type TotalesDeAsignaciones,
} from "@/lib/periodization/totales-por-disciplina";

/**
 * resumen-de-la-semana.tsx — LA COLUMNA DE RESUMEN a la derecha de los siete
 * días de una semana (como el resumen semanal de TrainingPeaks): lo que
 * suman las sesiones puestas, por disciplina, y el total de la semana. Solo
 * números: natación y carrera con km y h:mm, bici con h:mm (y km si el bloque
 * los fija), fuerza con su nº de sesiones, y el total en h:mm — con las horas
 * que el mapa prevé para esa semana detrás («9:45 / 10,5 h») cuando las
 * conoce.
 *
 * La cuenta es la de `lib/periodization/totales-por-disciplina.ts`, la misma
 * que los «Totales del plan». Una sesión sin duración guardada NO suma un cero
 * en silencio: se cuenta aparte, con el icono del cronómetro tachado y su
 * número (la natación se mide en metros, así que casi toda la natación cae
 * aquí). Se recalcula con cada render: tras poner, mover o quitar una sesión,
 * la página vuelve a leer y la columna cambia.
 *
 * Lo pinta `MicrocycleGrid` (la fila de la semana), en la vista de semanas del
 * plan y en la semana abierta del mapa de temporada; y la fila de la semana del
 * GRUPO con la cuenta de sus huecos (`totales`, lib/grupos/semana-del-grupo.ts).
 */

/** Orden y forma de cada disciplina: km y horas, o horas y km (la bici manda en horas). */
const MEDIDAS: Record<DisciplinaDeResistencia, Array<"km" | "horas">> = {
  natacion: ["km", "horas"],
  ciclismo: ["horas", "km"],
  carrera: ["km", "horas"],
};

const DISCIPLINAS: DisciplinaDeResistencia[] = ["natacion", "ciclismo", "carrera"];

function kilometros(metros: number): string {
  const km = metros / 1000;
  return `${formatNumber(km, km >= 100 || Number.isInteger(km) ? 0 : 1)} km`;
}

/** El cronómetro tachado con el nº de sesiones que no aportan horas. Nada si no hay ninguna. */
function SinDuracion({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span
      role="img"
      aria-label={`${n} sin duración`}
      title={`${n} sin duración`}
      className="inline-flex items-center gap-0.5 font-mono tabular-nums text-amber-700 dark:text-amber-300"
    >
      <TimerOff className="size-3" aria-hidden="true" />
      {n}
    </span>
  );
}

function FilaDeDisciplina({ code, total }: { code: DisciplinaDeResistencia; total: TotalDeDisciplina }) {
  const medidas = MEDIDAS[code].flatMap((m) => {
    if (m === "km") return total.volume > 0 ? [kilometros(total.volume)] : [];
    return total.duration > 0 ? [formatHorasMinutos(total.duration)] : [];
  });
  return (
    <div data-resumen-disciplina={code} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <DisciplineBadge code={code} size="sm" showLabel={false} className="px-1.5" />
      <span className="font-mono tabular-nums text-foreground">{medidas.length > 0 ? medidas.join(" · ") : "—"}</span>
      <span className="font-mono tabular-nums text-muted-foreground">{total.sessions} ses</span>
      <SinDuracion n={total.sinDuracion} />
    </div>
  );
}

export function ResumenDeLaSemana({
  asignaciones,
  totales,
  horasObjetivo = null,
}: (
  | {
      /** Las asignaciones de ESTA semana. */
      asignaciones: readonly AssignmentRow[];
      totales?: never;
    }
  | {
      /** La cuenta ya hecha (la semana del grupo: sus huecos por `totalesDeHuecos`). */
      totales: TotalesDeAsignaciones;
      asignaciones?: never;
    }
) & {
  /** Las horas que el mapa de temporada prevé para la semana, si las conoce. */
  horasObjetivo?: number | null;
}) {
  const t = React.useMemo(() => totales ?? totalesDeAsignaciones(asignaciones ?? []), [totales, asignaciones]);

  return (
    <div
      data-resumen-semana
      className="flex min-w-0 flex-col gap-1.5 rounded-md border border-border bg-muted/30 p-2 text-xs"
    >
      {DISCIPLINAS.map((code) => (
        <FilaDeDisciplina key={code} code={code} total={t[code]} />
      ))}
      <div data-resumen-disciplina="fuerza" className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span
          className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground"
          role="img"
          aria-label="Fuerza"
        >
          <Dumbbell className="size-3" aria-hidden="true" />
        </span>
        <span className="font-mono tabular-nums text-muted-foreground">{t.fuerza.sessions} ses</span>
      </div>
      <div
        data-resumen-total
        className="mt-auto flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 border-t border-border pt-1.5 font-mono tabular-nums"
      >
        <span className="text-sm font-semibold text-foreground">{formatHorasMinutos(t.duracionTotal)}</span>
        {horasObjetivo != null ? (
          <span className="text-muted-foreground">
            / {formatNumber(horasObjetivo, Number.isInteger(horasObjetivo) ? 0 : 1)} h
          </span>
        ) : null}
        <SinDuracion n={t.sinDuracionTotal} />
      </div>
    </div>
  );
}
