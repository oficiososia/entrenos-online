"use client";

/**
 * microcycle-grid.tsx — UNA SEMANA de la vista de semanas: una FILA con la
 * cabecera de la semana a la izquierda —y debajo de ella, el total de la
 * semana— y sus siete días (lunes…domingo). Filas = semanas, columnas = días:
 * la estructura del boceto aprobado por el dueño. La cabecera de días la pinta
 * `SemanasConCabecera`, una vez por bloque.
 *
 * `SemanasConCabecera` es el marco que comparten todos los sitios que pintan
 * semanas: el desplazamiento horizontal y la cabecera de días, una vez para
 * el MES abierto debajo del mapa de temporada (sus semanas apiladas, como el
 * calendario de TP). En el mes, cada fila apaga los días del mes de al lado
 * (`mes`), se resalta si es la semana tocada en el mapa (`resaltada`, y se
 * trae a la vista: `useFilaResaltada`), y una semana del mes que el plan no
 * tiene es `SemanaFueraDelPlan`.
 *
 * La cabecera de la semana lleva TODO a la vista (nada en menús ni al pasar el
 * ratón): número y fechas, tipo de semana (carga / descarga…), cuántas
 * sesiones son suyas y cuántas de la máquina, el objetivo de TSS, y sus
 * acciones — Duplicar (a una o varias semanas, con progresión), Completar /
 * Rellenar (la máquina pone solo en los días libres; deshacible), Publicar y
 * exportar. «Generar semana» con IA ya no vive aquí: esta vista es de reglas
 * (la puerta por bloque sigue en la cabecera del bloque). Debajo, el total de
 * la semana (`ResumenDeLaSemana`): por disciplina y en h:mm contra las horas
 * del mapa; en el calendario del atleta, como TrainingPeaks (su CTL · ATL ·
 * TSB y planificado / hecho por deporte, con su barra). Antes era una novena columna a la derecha, casi vacía y alta; el
 * dueño lo pidió aquí (16-oct) y los siete días se quedaron con su ancho.
 */

import * as React from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";

import {
  addDays,
  formatDate,
  formatShortDate,
  hasAthleteFeedback,
  parseDate,
  todayIso,
} from "@/lib/periodization/utils";
import { updateMicrocycleTargetTss } from "@/app/(app)/periodization/actions";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { DayCell, MarcoDelDia } from "./day-cell";
import { DesplazamientoHorizontal } from "@/components/ui/desplazamiento-horizontal";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";
import { PublishWeekButton } from "@/components/publish/publish-week-button";
import { BotonCopiar, textoDeAsignaciones } from "@/components/publish/copiar-para-tp";
import { EstadoIcuProvider, ResumenIcu, useEstadoIcu } from "@/components/publish/estado-icu";
import {
  DuplicateWeekDialog,
  type DuplicateWeekTargetOption,
} from "./duplicate-week-dialog";
import type { AssignmentRow, MicrocycleRow } from "@/lib/periodization/queries";
import type { Horizonte } from "@/lib/periodization/doctrina-horizonte";
import { isWeekLived, type EstadoDeSemana } from "@/lib/periodization/plan-temporal-state";
import { microcycleTypeLabel } from "@/lib/periodization/microcycle-type-label";
import { isDeloadMicrocycleType } from "@/lib/periodization/microcycle-type-factors";
import { CompletarSemanaButton } from "./completar-semana-button";
import { ResumenDeLaSemana } from "./resumen-de-la-semana";
import type { ResumenSemanaPrevista } from "@/lib/periodization/resumen-semana-prevista";
import type { FormaDeLaSemana, LoHechoDeLaSemana } from "@/lib/periodization/resumen-de-la-semana";
import {
  EstadoSemanaBadge,
  SemanaAnomaliaAviso,
  SemanaPrevistaPanel,
} from "./estado-semana";

/**
 * Rejilla de la fila: cabecera de semana (con el total debajo) + 7 días. La
 * comparten la cabecera de días y la fila de la semana del GRUPO
 * (`components/grupos/plan-del-grupo/semanas-del-grupo.tsx`).
 *
 * Sus mínimos suman `ANCHO_MINIMO_SEMANAS` (8,5 + 7×6 + 7 huecos de 0,25 =
 * 52,25 rem = 836 px), y eso tiene que caber en el iPad horizontal (1366) con
 * el lateral abierto (allí la semana del mapa tiene 1052 px) y en el iPad
 * VERTICAL (1024, lateral plegado: 862 px; con 900 px el domingo se cortaba
 * sin pista de desplazamiento, QA 9-nov ENT-04). Lo que sobra va a
 * los días (`1fr`), una vez la cabecera llega a sus 11 rem.
 */
export const COLUMNAS_SEMANA = "grid grid-cols-[minmax(8.5rem,11rem)_repeat(7,minmax(6rem,1fr))] gap-1";

/** La suma de los mínimos de `COLUMNAS_SEMANA`: por debajo, la semana se desplaza. */
export const ANCHO_MINIMO_SEMANAS = "min-w-[52.25rem]";

/**
 * La caja de la cabecera de una semana (la primera columna de la fila), con el
 * total de la semana (`ResumenDeLaSemana`) al final. En
 * iPad los botones de dentro ganan un área táctil de 44 px (`touch-target`):
 * con 6 px de hueco entre filas el de abajo se comería el pie del de arriba.
 * 12 px lo evita (con botones de 36 px, como los de `ACCIONES_DE_SEMANA`,
 * quedan 4 px libres entre áreas).
 */
export const CLASE_CABECERA_DE_SEMANA =
  "flex min-w-0 flex-col gap-1.5 rounded-[10px] border border-border bg-card p-2.5 text-xs pointer-coarse:gap-3";

/** El tipo de la semana (Carga, Descarga…), con la descarga en verde. */
export function EtiquetaDeTipoDeSemana({ etiqueta, descarga }: { etiqueta: string; descarga: boolean }) {
  return (
    <span
      className={cn(
        "rounded-[4px] px-1.5 py-0.5 text-xs font-medium",
        descarga ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-foreground/80",
      )}
    >
      {etiqueta}
    </span>
  );
}

/**
 * Una fila de acciones de la cabecera de la semana. En iPad cada botón se ve
 * de 36 px de alto (su área táctil, `touch-target`, llega a 44 sin pisar la
 * de la fila de al lado: 12 px de hueco) y con 8 px entre vecinos. El
 * selector `[&_button]` alcanza también el disparador de «Duplicar semana»,
 * que trae su tamaño de `duplicate-week-dialog.tsx`.
 */
const ACCIONES_DE_SEMANA =
  "flex flex-wrap gap-1 pointer-coarse:gap-x-2 pointer-coarse:gap-y-3 pointer-coarse:[&_button]:h-9";

/**
 * La fila de la semana tocada en el mapa: con su anillo y, cuando cambia el
 * `salto` (un toque en la tabla o «Hoy»), traída a la vista sin mover la
 * página si ya se ve. Con `salto` 0 (al entrar) no se desplaza nada. La
 * comparten la fila del atleta y la del grupo.
 */
export function useFilaResaltada(resaltada: boolean, salto: number) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!resaltada || salto === 0) return;
    ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [resaltada, salto]);
  return ref;
}

/** La clase de una fila resaltable (`data-resaltada`). */
export const CLASE_FILA_DE_SEMANA =
  "flex flex-col gap-1 rounded-md transition-shadow data-[resaltada=true]:ring-2 data-[resaltada=true]:ring-primary/60 data-[resaltada=true]:ring-offset-2 data-[resaltada=true]:ring-offset-card";

/** ¿Es ese día de otro mes que el que se ve? Sin mes (una semana suelta), nunca. */
export function fueraDelMes(dia: string, mes: string | null | undefined): boolean {
  return mes != null && dia.slice(0, 7) !== mes;
}

/**
 * Una semana del mes que el calendario aún NO tiene (antes de su inicio o tras
 * su fin): su fecha y sus siete días. Con `onCrear` (la temporada continua,
 * 23-oct-2026) cada día lleva su «＋» y no se apaga: tocarlo crea la semana
 * (`useCrearSemana`) — no se nota que no existía. Sin él, apagada y sin «＋».
 */
export function SemanaFueraDelPlan({
  lunes,
  mes,
  onCrear,
}: {
  lunes: string;
  mes?: string | null;
  /** Crea la semana desde el «＋» de ese día (`AAAA-MM-DD`). */
  onCrear?: (dia: string) => void;
}) {
  return (
    <div data-semana-fuera-del-plan={lunes} className={COLUMNAS_SEMANA}>
      <div className={cn(CLASE_CABECERA_DE_SEMANA, "bg-transparent")}>
        <span className="font-mono tabular-nums text-muted-foreground">
          {formatShortDate(lunes)}–{formatShortDate(formatDate(addDays(parseDate(lunes), 6)))}
        </span>
      </div>
      {Array.from({ length: 7 }, (_, d) => {
        const dia = formatDate(addDays(parseDate(lunes), d));
        return (
          <MarcoDelDia
            key={dia}
            date={dia}
            fueraDelPlan={!onCrear}
            fueraDelMes={fueraDelMes(dia, mes)}
            abierto={false}
            onAnadir={onCrear ? () => onCrear(dia) : undefined}
          >
            {null}
          </MarcoDelDia>
        );
      })}
    </div>
  );
}

/** Una semana del mes que aún se está leyendo: su hueco, sin cifras que parezcan medidas. */
export function SemanaCargando({ lunes }: { lunes: string }) {
  return <div data-semana-cargando={lunes} aria-busy="true" className="h-24 animate-pulse rounded-[10px] bg-muted/40" />;
}

/** Los botones pequeños de la cabecera (publicar y exportar): 24 px con ratón. */
const BOTON_DE_SEMANA = "h-6 px-1.5 text-xs";

const DIAS_CABECERA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

/**
 * El marco de unas semanas: FILAS = SEMANAS, COLUMNAS = DÍAS. La cabecera de
 * días va una vez; en pantallas estrechas el marco se desplaza en horizontal
 * con la semana intacta (lunes → domingo).
 *
 * `relative`: lo que va `absolute` dentro (los `sr-only` de cada día) tiene que
 * quedarse DENTRO del desplazamiento; sin un ancestro posicionado aquí, en
 * móvil ensanchaban la página entera a 900 px.
 *
 * En táctil el margen sube a 16 px: el área de 44 px (`touch-target`) de los
 * botones del domingo sobresalía ~13 px y dejaba 3 px de scroll lateral en el
 * iPad vertical, sin nada que ver.
 *
 * El carril es `DesplazamientoHorizontal` con flechas: a 375 la semana no cabe
 * y, cortada a ras de borde, nada decía que hubiera más días (QA 14-dic #3).
 */
export function SemanasConCabecera({ children }: { children: React.ReactNode }) {
  return (
    <DesplazamientoHorizontal
      flechas
      etiquetaFlechas="días"
      className="-mx-1 pointer-coarse:-mx-4"
      claseDelCarril="relative px-1 pb-1 pointer-coarse:px-4"
    >
      <div className={cn("flex flex-col gap-2", ANCHO_MINIMO_SEMANAS)}>
        <div className={cn(COLUMNAS_SEMANA, "sticky top-0 z-[1]")} aria-hidden="true">
          <span className="px-2 text-xs font-semibold text-muted-foreground">
            Semana
          </span>
          {DIAS_CABECERA.map((d) => (
            <span
              key={d}
              className="px-1.5 text-xs font-semibold text-muted-foreground"
            >
              {d}
            </span>
          ))}
        </div>
        {children}
      </div>
    </DesplazamientoHorizontal>
  );
}

interface MicrocycleGridProps {
  microcycle: MicrocycleRow;
  /** Nº de la semana en el plan (1-based), para «Sem 3». */
  numero: number;
  /** Date range of the mesocycle this microcycle belongs to (clamp visuals). */
  mesoStart: string;
  mesoEnd: string;
  /** Id de la periodización (export, completar). */
  periodizationId: string;
  /**
   * Tipo de semana tal como lo resuelve la Foto (el persistido o, si es NULL,
   * el derivado — `fetch-foto-core.ts`). `undefined` = cae al persistido.
   */
  tipoSemana?: string | null;
  /**
   * TODAS las semanas del plan (across mesociclos), pre-ordenadas por
   * `week_start` — alimenta el selector de destino de `<DuplicateWeekDialog>`.
   */
  allMicrocycles: DuplicateWeekTargetOption[];
  /**
   * EL HORIZONTE DE MATERIALIZACIÓN, resuelto por la página con su origen. Es
   * el interruptor de la capa de estado de semana: sin él no se habla de
   * semanas previstas (el motor materializa el plan entero).
   */
  horizonte?: Horizonte | null;
  /** `estadoDeSemana(...)` de ESTA semana. Se deriva siempre; solo se PINTA si hay horizonte. */
  estado?: EstadoDeSemana | null;
  /** Lo que la semana sí tiene (volumen, zonas, tipo) cuando aún no tiene entrenos. */
  resumenPrevisto?: ResumenSemanaPrevista | null;
  /**
   * ¿Puede la máquina completar esta semana? «Completar» / «Rellenar» reparten
   * con los objetivos de zona de la metodología del plan
   * (`microcycle_zone_targets`): sin ellos la pasada se niega, y el botón no se
   * pinta. Por defecto sí (la vista de semanas del plan); el mapa de
   * temporada lo pasa, porque un plan creado desde el mapa no tiene metodología.
   */
  puedeCompletar?: boolean;
  /**
   * Las horas que el mapa de temporada prevé para esta semana, si las conoce
   * (el total de la cabecera las pone detrás: «9:45 / 10,5 h»). Sin ellas, solo el total.
   */
  horasObjetivo?: number | null;
  /**
   * Las asignaciones del plan no se pudieron leer enteras (`data_issues`): el
   * total de la semana dice «—» en vez de ceros que parecen medidos.
   */
  lecturaFallida?: boolean;
  /** El mes que se ve (`YYYY-MM`): los días de los meses de al lado, apagados. Sin él, ninguno. */
  mes?: string | null;
  /** La semana tocada en el mapa: con su anillo. */
  resaltada?: boolean;
  /** Ver `useFilaResaltada`. */
  salto?: number;
  /**
   * Lo HECHO de la semana (el calendario del atleta): con él, el total es la
   * columna de TrainingPeaks —planificado / hecho con su barra— en vez de
   * solo lo puesto. `null`/ausente = solo lo puesto.
   */
  hecho?: LoHechoDeLaSemana | null;
  /** Su CTL · ATL · TSB (del mapa), encima del total. */
  forma?: FormaDeLaSemana | null;
}

export function MicrocycleGrid({
  microcycle,
  numero,
  mesoStart,
  mesoEnd,
  periodizationId,
  tipoSemana,
  allMicrocycles,
  horizonte,
  estado,
  resumenPrevisto,
  puedeCompletar = true,
  horasObjetivo = null,
  lecturaFallida = false,
  mes = null,
  resaltada = false,
  salto = 0,
  hecho = null,
  forma = null,
}: MicrocycleGridProps) {
  const fila = useFilaResaltada(resaltada, salto);
  const start = parseDate(microcycle.week_start);
  const days: Array<{ iso: string; assignments: AssignmentRow[]; within: boolean }> = [];
  for (let i = 0; i < 7; i += 1) {
    const iso = formatDate(addDays(start, i));
    days.push({
      iso,
      assignments: microcycle.assignments.filter((a) => a.scheduled_date === iso),
      within: iso >= mesoStart && iso <= mesoEnd,
    });
  }
  const domingo = formatDate(addDays(start, 6));

  // Barato: todo está en memoria (viene del fetch de la periodización entera).
  const feedbackCount = microcycle.assignments.filter(hasAthleteFeedback).length;
  const deMaquina = microcycle.assignments.filter((a) => a.autoria === "maquina").length;
  const total = microcycle.assignments.length;
  const vivida = isWeekLived(microcycle.week_start);
  // El estado en intervals.icu se lee solo de las semanas que se publican de
  // verdad: la que está en curso y la siguiente (una lectura allí por semana).
  const hoy = todayIso();
  const enCursoOSiguiente = total > 0 && domingo >= hoy && microcycle.week_start <= formatDate(addDays(parseDate(hoy), 7));
  const estadoIcu = useEstadoIcu(periodizationId, microcycle.id, enCursoOSiguiente);

  const tipo = tipoSemana !== undefined ? tipoSemana : microcycle.microcycle_type;
  const etiquetaTipo = microcycleTypeLabel(tipo);
  const descarga = isDeloadMicrocycleType(tipo);

  // La capa de estado solo existe con el horizonte encendido.
  const muestraEstado = horizonte != null && estado != null;
  const esPrevista = muestraEstado && estado.estado === "sembrada";
  const anomalia =
    muestraEstado && estado.esAnomalia
      ? (estado.estado as "hueco_en_curso" | "hueco_vivido")
      : null;
  // Una semana Prevista enseña su resumen ENCIMA de los días — y los días
  // siguen a la vista: nada plegado (el horizonte es un suelo, no un techo).
  const muestraPrevista = esPrevista && resumenPrevisto != null && resumenPrevisto.tieneContenido;

  return (
    <EstadoIcuProvider valor={estadoIcu}>
    <div ref={fila} data-semana-fila={microcycle.id} data-lunes={microcycle.week_start} data-resaltada={resaltada} className={CLASE_FILA_DE_SEMANA}>
      {anomalia || muestraPrevista ? (
        <div className="flex flex-col gap-1 pl-1">
          {anomalia ? <SemanaAnomaliaAviso estado={anomalia} /> : null}
          {muestraPrevista && resumenPrevisto ? (
            <SemanaPrevistaPanel resumen={resumenPrevisto} offset={estado!.offset} horizonte={horizonte!} />
          ) : null}
        </div>
      ) : null}
      <div className={COLUMNAS_SEMANA}>
        <div className={cn(CLASE_CABECERA_DE_SEMANA, descarga && "border-dashed")}>
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-sm font-semibold text-foreground">Sem {numero}</span>
            <span className="font-mono tabular-nums text-muted-foreground">
              {formatShortDate(microcycle.week_start)}–{formatShortDate(domingo)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {etiquetaTipo ? <EtiquetaDeTipoDeSemana etiqueta={etiquetaTipo} descarga={descarga} /> : null}
            {muestraEstado ? <EstadoSemanaBadge estado={estado.estado} /> : null}
          </div>
          <p className="text-muted-foreground">
            <span className="font-mono tabular-nums text-foreground">{total}</span>{" "}
            {total === 1 ? "sesión" : "sesiones"}
            {deMaquina > 0 ? <> · {deMaquina} de la máquina</> : null}
          </p>
          {feedbackCount > 0 ? (
            <span className="inline-flex w-fit items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
              <MessageCircle className="size-3" aria-hidden="true" />
              {feedbackCount} con feedback
            </span>
          ) : null}
          <TargetTssInput microcycleId={microcycle.id} initialValue={microcycle.target_tss} />
          <div className={ACCIONES_DE_SEMANA}>
            <DuplicateWeekDialog
              sourceMicrocycleId={microcycle.id}
              sourceWeekStart={microcycle.week_start}
              sourceAssignmentsCount={total}
              allMicrocycles={allMicrocycles}
            />
            {/* «Completar» en una semana empezada; «Rellenar» en una vacía. Las
                dos son la misma pasada (la máquina pone SOLO en días libres,
                sin tocar lo tuyo) y se deshacen desde el toast. La vivida no
                se toca. */}
            {!vivida && puedeCompletar ? (
              <CompletarSemanaButton
                periodizationId={periodizationId}
                microcycleId={microcycle.id}
                etiqueta={total > 0 ? "Completar" : "Rellenar"}
              />
            ) : null}
          </div>
          {total > 0 ? (
            <div className={ACCIONES_DE_SEMANA}>
              <BotonCopiar
                etiqueta="Copiar texto"
                texto={() => textoDeAsignaciones(microcycle.assignments, { modo: "lista", delDia: microcycle.assignments })}
                className={BOTON_DE_SEMANA}
              />
              <PublishWeekButton
                periodizationId={periodizationId}
                microcycleId={microcycle.id}
                className={cn(BOTON_DE_SEMANA, "pointer-coarse:min-h-11")}
                ayuda="semana-al-reloj"
              />
              <ZwoExportButton
                type="microcycle"
                periodizationId={periodizationId}
                microcycleId={microcycle.id}
                label=".zwo"
                icon="download"
                variant="ghost"
                size="sm"
                className={BOTON_DE_SEMANA}
              />
              <CsvExportButton
                type="microcycle"
                periodizationId={periodizationId}
                microcycleId={microcycle.id}
                label="CSV"
                icon="download"
                variant="ghost"
                size="sm"
                className={BOTON_DE_SEMANA}
              />
            </div>
          ) : null}
          <ResumenIcu />
          <ResumenDeLaSemana
            asignaciones={microcycle.assignments}
            horasObjetivo={horasObjetivo}
            lecturaFallida={lecturaFallida}
            hecho={hecho}
            forma={forma}
          />
        </div>
        {days.map((day) => (
          <DayCell
            key={day.iso}
            microcycleId={microcycle.id}
            date={day.iso}
            assignments={day.assignments}
            withinPeriodization={day.within}
            fueraDelMes={fueraDelMes(day.iso, mes)}
          />
        ))}
      </div>
    </div>
    </EstadoIcuProvider>
  );
}


/**
 * Input numérico inline para target TSS de la semana. Vacío → null (no fijado).
 * Persiste con `useTransition` + Sonner toast. Sólo escribe en blur si cambió.
 * Su etiqueta, «TSS obj.», a la vista (antes era un icono con `title`, que en
 * el iPad no se ve).
 */
function TargetTssInput({
  microcycleId,
  initialValue,
}: {
  microcycleId: string;
  initialValue: number | null;
}) {
  const initialStr = initialValue == null ? "" : String(Math.round(initialValue));
  const [value, setValue] = React.useState<string>(initialStr);
  const [syncedFrom, setSyncedFrom] = React.useState<string>(initialStr);
  const [pending, startTransition] = React.useTransition();
  const lastSavedRef = React.useRef<string>(initialStr);

  // Sync from server (en revalidación) si la prop cambió: se ajusta durante el
  // render (patrón de React) en vez de con un setState dentro de un efecto.
  if (syncedFrom !== initialStr) {
    setSyncedFrom(initialStr);
    setValue(initialStr);
  }
  React.useEffect(() => {
    lastSavedRef.current = initialStr;
  }, [initialStr]);

  const commit = () => {
    const trimmed = value.trim();
    if (trimmed === lastSavedRef.current) return;

    const parsed: number | null = trimmed === "" ? null : Number(trimmed);
    if (parsed !== null && !Number.isFinite(parsed)) {
      toast.error("Valor TSS no válido.");
      setValue(lastSavedRef.current);
      return;
    }

    startTransition(async () => {
      const res = await updateMicrocycleTargetTss(microcycleId, parsed);
      if (!res.ok) {
        toast.error(res.error);
        setValue(lastSavedRef.current);
        return;
      }
      lastSavedRef.current = trimmed;
      toast.success(
        parsed === null ? "Objetivo de TSS borrado." : `Objetivo de ${parsed} TSS guardado.`,
      );
    });
  };

  return (
    <label className="touch-target inline-flex w-fit items-center gap-1 rounded-[6px] border border-border px-1.5 py-0.5">
      <span className="text-muted-foreground">TSS objetivo</span>
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        max={2000}
        step={10}
        disabled={pending}
        value={value}
        placeholder="—"
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setValue(lastSavedRef.current);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className={cn(
          "h-5 w-14 border-none bg-transparent px-1 text-xs tabular-nums shadow-none focus-visible:bg-background pointer-coarse:h-11 pointer-coarse:w-16",
          pending && "opacity-50",
        )}
      />
      {pending ? (
        <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden />
      ) : null}
    </label>
  );
}
