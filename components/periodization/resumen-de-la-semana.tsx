"use client";

import * as React from "react";
import { Bike, Dumbbell, TimerOff } from "lucide-react";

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
import {
  resumenDeLaSemana,
  type DeporteDelResumen,
  type FilaDelResumen,
  type FormaDeLaSemana,
  type LoHechoDeLaSemana,
} from "@/lib/periodization/resumen-de-la-semana";
import { volumenesDelPlan } from "@/lib/carga/volumenes";
import { cn } from "@/lib/utils";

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
 *
 * CON LO HECHO (`hecho`, el calendario del atleta) es la columna de
 * TrainingPeaks (23-oct): arriba su CTL · ATL · TSB (`forma`, el del mapa en
 * el domingo; «≈» si es previsto), y por filas PLANIFICADO / HECHO (en
 * negrita) con la barra de lo cumplido en el color del deporte —duración
 * total, TSS, y de cada deporte su duración y su distancia, la fuerza en
 * sesiones—; al pie, lo hecho de bici (km · D+ · kJ). Qué filas y qué textos
 * lo decide `lib/periodization/resumen-de-la-semana.ts`; lo planificado es
 * `volumenesDelPlan` (la misma cuenta única) y lo hecho, lo de la tabla de
 * volúmenes de «Carga». Lo que no se pudo leer dice «—».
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
  hecho = null,
  forma = null,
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
  /** Lo hecho de la semana (solo con `asignaciones`): con él, la columna de TrainingPeaks. */
  hecho?: LoHechoDeLaSemana | null;
  /** El CTL · ATL · TSB de la semana, encima (con `hecho`). */
  forma?: FormaDeLaSemana | null;
}) {
  const t = React.useMemo(() => totales ?? totalesDeAsignaciones(asignaciones ?? []), [totales, asignaciones]);
  if (hecho && asignaciones) {
    return (
      <ResumenComoTrainingPeaks
        asignaciones={asignaciones}
        totales={t}
        hecho={hecho}
        forma={forma}
        horasObjetivo={horasObjetivo}
        lecturaFallida={lecturaFallida}
      />
    );
  }
  const sinDuracionDe = (code: DisciplinaDeResistencia) =>
    t.sinDuracionDetalle.filter((s) => s.code === code).map((s) => s.etiqueta);
  const sesionesDeResistencia = t.natacion.sessions + t.ciclismo.sessions + t.carrera.sessions;
  // Con sesiones y ni un segundo medido, las horas no se pueden decir: «—», no «0:00».
  const horas =
    lecturaFallida || (sesionesDeResistencia > 0 && t.duracionTotal <= 0) ? "—" : formatHorasMinutos(t.duracionTotal);

  return (
    <div
      data-resumen-semana
      data-ayuda="semana-reparto"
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

/* -------------------------------------------------------------------------- */
/* La columna de TrainingPeaks                                                */
/* -------------------------------------------------------------------------- */

/** El color de la barra de cada deporte (los de la casa). */
const BARRA: Record<DeporteDelResumen, string> = {
  total: "bg-foreground/70",
  natacion: "bg-discipline-natacion",
  ciclismo: "bg-discipline-ciclismo",
  carrera: "bg-discipline-carrera",
  fuerza: "bg-muted-foreground",
};

const UNIDAD: Partial<Record<string, string>> = {
  "natacion-distancia": "m",
  "carrera-distancia": "km",
  "fuerza-sesiones": "ses",
};

function conSigno(v: number): string {
  const r = Math.round(v);
  return r > 0 ? `+${r}` : r < 0 ? `−${Math.abs(r)}` : "0";
}

function LaForma({ forma }: { forma: FormaDeLaSemana | null }) {
  const valores: Array<[string, string]> = forma
    ? [
        ["CTL", String(Math.round(forma.ctl))],
        ["ATL", String(Math.round(forma.atl))],
        ["TSB", conSigno(forma.tsb)],
      ]
    : [
        ["CTL", "—"],
        ["ATL", "—"],
        ["TSB", "—"],
      ];
  return (
    <div data-resumen-forma data-prevista={forma?.prevista || undefined} className="grid grid-cols-3 gap-1 text-center">
      {valores.map(([nombre, valor]) => (
        <div key={nombre} className="flex min-w-0 flex-col">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{nombre}</span>
          <span
            data-forma={nombre}
            className={cn("font-mono text-sm font-semibold tabular-nums", forma?.prevista ? "text-muted-foreground" : "text-foreground")}
          >
            {forma?.prevista && valor !== "—" ? `≈${valor}` : valor}
          </span>
        </div>
      ))}
    </div>
  );
}

function Etiqueta({ fila }: { fila: FilaDelResumen }) {
  if (fila.deporte === "total") {
    return (
      <span className="w-9 shrink-0 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {fila.medida === "tss" ? "TSS" : "Total"}
      </span>
    );
  }
  if (fila.deporte === "fuerza") {
    return (
      <span className="inline-flex w-9 shrink-0" role="img" aria-label="Fuerza">
        <span className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground">
          <Dumbbell className="size-3" aria-hidden="true" />
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex w-9 shrink-0">
      <DisciplineBadge code={fila.deporte} size="sm" showLabel={false} className="px-1.5" />
    </span>
  );
}

function FilaTp({
  fila,
  fallida,
  sinDuracion,
}: {
  fila: FilaDelResumen;
  fallida: boolean;
  sinDuracion: ReadonlyArray<EtiquetaDeSesion | null>;
}) {
  const unidad = UNIDAD[fila.clave];
  const plan = fallida ? "—" : (fila.plan ?? "—");
  const fraccion = fallida ? null : fila.fraccion;
  return (
    <div data-resumen-fila={fila.clave} className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-1">
        <Etiqueta fila={fila} />
        <span className="ml-auto flex min-w-0 flex-wrap items-baseline justify-end gap-x-1 font-mono tabular-nums">
          <span data-plan className="text-muted-foreground">
            {plan}
          </span>
          {fila.hecho != null ? (
            <>
              <span className="text-muted-foreground/60">/</span>
              <span
                data-hecho
                data-segun-plan={fila.segunPlan || undefined}
                title={fila.segunPlan ? "Incluye lo planificado de sesiones marcadas sin datos" : undefined}
                className="font-semibold text-foreground"
              >
                {fila.segunPlan ? <span className="font-normal text-muted-foreground">≈</span> : null}
                {fila.hecho}
              </span>
            </>
          ) : null}
          {unidad ? <span className="text-muted-foreground">{unidad}</span> : null}
        </span>
        {fila.medida === "duracion" && !fallida ? <SinDuracion sesiones={sinDuracion} /> : null}
      </div>
      {fraccion != null ? (
        <div
          role="meter"
          aria-label={`${Math.round(fraccion * 100)} % de lo planificado`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(Math.min(fraccion, 1) * 100)}
          className="h-1 w-full overflow-hidden rounded-full bg-muted"
        >
          <div className={cn("h-full rounded-full", BARRA[fila.deporte])} style={{ width: `${Math.min(fraccion, 1) * 100}%` }} />
        </div>
      ) : null}
    </div>
  );
}

function ResumenComoTrainingPeaks({
  asignaciones,
  totales,
  hecho,
  forma,
  horasObjetivo,
  lecturaFallida,
}: {
  asignaciones: readonly AssignmentRow[];
  totales: TotalesDeAsignaciones;
  hecho: LoHechoDeLaSemana;
  forma: FormaDeLaSemana | null | undefined;
  horasObjetivo: number | null;
  lecturaFallida: boolean;
}) {
  const resumen = React.useMemo(
    () => resumenDeLaSemana(lecturaFallida ? null : volumenesDelPlan(asignaciones), hecho),
    [asignaciones, hecho, lecturaFallida],
  );
  const sinDuracionDe = (fila: FilaDelResumen) =>
    fila.deporte === "total"
      ? totales.sinDuracionDetalle.map((s) => s.etiqueta)
      : totales.sinDuracionDetalle.filter((s) => s.code === fila.deporte).map((s) => s.etiqueta);

  return (
    <div
      data-resumen-semana
      data-ayuda="semana-reparto"
      data-resumen-tp
      data-lectura-fallida={lecturaFallida || undefined}
      data-hecho-fallido={hecho.estado === "error" || undefined}
      className="flex min-w-0 flex-col gap-1.5 border-t border-border pt-1.5 text-xs pointer-coarse:gap-2.5"
    >
      <LaForma forma={forma ?? null} />
      <div className="flex min-w-0 flex-col gap-1.5 border-t border-border pt-1.5 pointer-coarse:gap-2.5">
        {resumen.filas.map((f) => (
          <FilaTp
            key={f.clave}
            fila={f}
            fallida={lecturaFallida}
            sinDuracion={f.clave === "total-tss" ? [] : sinDuracionDe(f)}
          />
        ))}
        {horasObjetivo != null ? (
          <div data-resumen-mapa className="flex min-w-0 items-baseline gap-1 font-mono tabular-nums text-muted-foreground">
            <span className="w-9 shrink-0 text-[10px] font-medium uppercase tracking-wider">Mapa</span>
            <span className="ml-auto">{formatNumber(horasObjetivo, Number.isInteger(horasObjetivo) ? 0 : 1)} h</span>
          </div>
        ) : null}
      </div>
      {resumen.bici ? (
        <div
          data-resumen-bici
          className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 border-t border-border pt-1.5 font-mono tabular-nums"
        >
          <span
            className="inline-flex items-center rounded-full bg-discipline-ciclismo/10 px-1.5 py-0.5 text-discipline-ciclismo"
            role="img"
            aria-label="Bici hecha"
          >
            <Bike className="size-3" aria-hidden="true" />
          </span>
          {[
            resumen.bici.km ? `${resumen.bici.km} km` : null,
            resumen.bici.desnivel ? `D+ ${resumen.bici.desnivel} m` : null,
            resumen.bici.kj ? `${resumen.bici.kj} kJ` : null,
          ]
            .filter((x): x is string => x != null)
            .map((x) => (
              <span key={x} className="font-semibold text-foreground">
                {x}
              </span>
            ))}
        </div>
      ) : null}
    </div>
  );
}
