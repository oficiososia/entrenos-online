"use client";

import * as React from "react";
import { Loader2, MessageCircle, Target } from "lucide-react";
import { toast } from "sonner";

import {
  addDays,
  formatDate,
  formatShortDate,
  hasAthleteFeedback,
  parseDate,
} from "@/lib/periodization/utils";
import { updateMicrocycleTargetTss } from "@/app/(app)/periodization/actions";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { DayCell } from "./day-cell";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";
import { PublishWeekButton } from "@/components/publish/publish-week-button";
import { GenerateWeekButton, FULL_WEEK_THRESHOLD } from "./generate-week-button";
import {
  DuplicateWeekDialog,
  type DuplicateWeekTargetOption,
} from "./duplicate-week-dialog";
import type { AssignmentRow, MicrocycleRow } from "@/lib/periodization/queries";
import type { Horizonte } from "@/lib/periodization/doctrina-horizonte";
import { isWeekLived, type EstadoDeSemana } from "@/lib/periodization/plan-temporal-state";
import { CompletarSemanaButton } from "./completar-semana-button";
import type { ResumenSemanaPrevista } from "@/lib/periodization/resumen-semana-prevista";
import {
  EstadoSemanaBadge,
  SemanaAnomaliaAviso,
  SemanaPrevistaPanel,
} from "./estado-semana";

interface MicrocycleGridProps {
  microcycle: MicrocycleRow;
  /** Date range of the mesocycle this microcycle belongs to (clamp visuals). */
  mesoStart: string;
  mesoEnd: string;
  /** Id de la periodización (para el botón de export de la semana). */
  periodizationId: string;
  /**
   * methodology_id from the parent periodization. When null/undefined the
   * "Generar semana" button is shown as disabled with a tooltip.
   */
  methodologyId?: string | null;
  /**
   * TODAS las semanas del plan (across mesociclos), pre-ordenadas por
   * `week_start` — Fase 1 autoría directa: alimenta el selector de destino
   * de `<DuplicateWeekDialog>`. Viene del padre (periodization-timeline.tsx,
   * que ya tiene el árbol completo de mesocycles/microcycles) porque este
   * componente solo conoce SU PROPIO microciclo.
   */
  allMicrocycles: DuplicateWeekTargetOption[];
  /**
   * Niveles del atleta por disciplina — Fase 2 autoría directa: reenviado a
   * cada `<DayCell>` para su `<QuickAddPopover>` (mismo prop que ya recibía
   * `<AddAssignmentSheet>` desde periodization-timeline.tsx, ahora también
   * necesario aquí porque el quick-add vive anclado a la celda del día).
   */
  athleteLevels: Record<string, number>;
  /**
   * EL HORIZONTE DE MATERIALIZACIÓN, resuelto por la página con su origen.
   *
   * **Es el interruptor de toda la capa de estado de semana**: cuando llega
   * `undefined`/`null` —que es lo que pasa con `MOTOR_HORIZONTE_MATERIALIZACION`
   * apagado, y también en cualquier llamante antiguo— este componente pinta
   * EXACTAMENTE lo que pintaba antes de esta pieza: cabecera, siete días, y
   * ni una palabra de semanas previstas. Sin horizonte el motor materializa el
   * plan entero, así que hablar de "Prevista" sería describir un mundo que no
   * existe.
   */
  horizonte?: Horizonte | null;
  /** `estadoDeSemana(...)` de ESTA semana. Se deriva siempre; solo se PINTA si hay horizonte. */
  estado?: EstadoDeSemana | null;
  /** Lo que la semana sí tiene (volumen, zonas, tipo) cuando aún no tiene entrenos. */
  resumenPrevisto?: ResumenSemanaPrevista | null;
}

export function MicrocycleGrid({
  microcycle,
  mesoStart,
  mesoEnd,
  periodizationId,
  methodologyId,
  allMicrocycles,
  athleteLevels,
  horizonte,
  estado,
  resumenPrevisto,
}: MicrocycleGridProps) {
  const start = parseDate(microcycle.week_start);
  const days: Array<{ iso: string; assignments: AssignmentRow[]; within: boolean }> =
    [];

  // 7 days, Monday → Sunday
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(start, i);
    const iso = formatDate(d);
    const within = iso >= mesoStart && iso <= mesoEnd;
    const assignments = microcycle.assignments.filter(
      (a) => a.scheduled_date === iso,
    );
    days.push({ iso, assignments, within });
  }

  // Barato: `microcycle.assignments` ya está en memoria (viene del fetch de
  // toda la periodización, sin query adicional) — ver nota en el brief de
  // esta tarea sobre por qué el contador vive aquí (panel de la semana) y no
  // en el roster (ese sí exigiría una query agregada nueva por atleta,
  // lib/athletes/roster-queries.ts, fuera de alcance de este cambio). No dice
  // "nuevo": no hay columna de "visto/no visto" por el coach, así que sería
  // deshonesto reclamar novedad — solo cuenta feedback presente.
  const feedbackCount = microcycle.assignments.filter(hasAthleteFeedback).length;

  /**
   * La capa de estado solo existe con el horizonte encendido — ver el jsdoc de
   * la prop `horizonte`. Con él apagado todo lo de abajo es `false`/`null` y el
   * render vuelve, línea por línea, al de hoy.
   */
  const muestraEstado = horizonte != null && estado != null;
  const esPrevista = muestraEstado && estado.estado === "sembrada";
  const anomalia =
    muestraEstado && estado.esAnomalia
      ? (estado.estado as "hueco_en_curso" | "hueco_vivido")
      : null;
  /**
   * La semana Prevista cambia lo que se pinta EN LUGAR de los siete días: el
   * resumen de lo que sí tiene. Los días siguen ahí, plegados, porque el coach
   * puede querer poner algo a mano por delante del horizonte (el horizonte es
   * un suelo, no un techo) — y una semana futura sin resumen que enseñar no
   * gana nada plegándose, así que se queda como estaba.
   */
  const plegarDias = esPrevista && resumenPrevisto != null && resumenPrevisto.tieneContenido;

  const rejillaDeDias = (
    // En móvil no caben 7 columnas legibles: scroll horizontal manteniendo
    // la semana intacta (lun→dom). `min-w-[560px]` da a cada día ~80px, y a
    // partir de `sm` la rejilla vuelve a repartirse a lo ancho sin scroll.
    // El `-mx`/`px` sangra el scroll hasta el borde para que no se corte.
    <div className="-mx-1 overflow-x-auto px-1 sm:mx-0 sm:overflow-x-visible sm:px-0">
      <div className="grid min-w-[560px] grid-cols-7 gap-1 sm:min-w-0">
        {days.map((day) => (
          <DayCell
            key={day.iso}
            microcycleId={microcycle.id}
            date={day.iso}
            assignments={day.assignments}
            withinPeriodization={day.within}
            periodizationId={periodizationId}
            athleteLevels={athleteLevels}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div className="group flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">
          Sem {formatShortDate(microcycle.week_start)}
        </span>
        {muestraEstado ? <EstadoSemanaBadge estado={estado.estado} /> : null}
        {microcycle.intensity_target ? (
          <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium uppercase tracking-wider">
            {microcycle.intensity_target}
          </span>
        ) : null}
        <TargetTssInput
          microcycleId={microcycle.id}
          initialValue={microcycle.target_tss}
        />
        <span className="ml-auto font-mono tabular-nums">
          {microcycle.assignments.length} sesiones
        </span>
        {feedbackCount > 0 ? (
          <span
            className="inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
            title={`${feedbackCount} ${feedbackCount === 1 ? "sesión" : "sesiones"} con feedback del atleta`}
          >
            <MessageCircle className="size-3" aria-hidden="true" />
            {feedbackCount}
          </span>
        ) : null}
        {/* ÚNICA puerta "Generar semana" por semana. La de la cabecera de la
            página (AiPlanTrigger) era este mismo componente apuntando siempre
            a la semana en curso, y quedó retirada: duplicaba ésta y, encima,
            se pulsaba desde pestañas donde el resultado no se ve. La otra
            puerta que sobrevive es la de LOTE, en la cabecera de cada bloque
            (generate-meso-weeks-button.tsx), que sí añade algo: elegir varias
            semanas de una vez. Las dos escriben propuestas PENDIENTES, que se
            revisan en el panel "Propuestas de IA pendientes" de esta misma
            pestaña, más arriba. */}
        <GenerateWeekButton
          microcycleId={microcycle.id}
          noMethodology={!methodologyId}
          alreadyFull={microcycle.assignments.length >= FULL_WEEK_THRESHOLD}
        />
        {/* «Completar semana»: solo en una semana que ya tiene algo y no ha
            pasado — la vacía la rellena «Rellenar» y la vivida no se toca. */}
        {microcycle.assignments.length > 0 && !isWeekLived(microcycle.week_start) ? (
          <CompletarSemanaButton periodizationId={periodizationId} microcycleId={microcycle.id} />
        ) : null}
        <DuplicateWeekDialog
          sourceMicrocycleId={microcycle.id}
          sourceWeekStart={microcycle.week_start}
          sourceAssignmentsCount={microcycle.assignments.length}
          allMicrocycles={allMicrocycles}
        />
        {microcycle.assignments.length > 0 ? (
          <>
            <PublishWeekButton
              periodizationId={periodizationId}
              microcycleId={microcycle.id}
              className="h-6 px-1.5 text-xs opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            />
            <ZwoExportButton
              type="microcycle"
              periodizationId={periodizationId}
              microcycleId={microcycle.id}
              label=".zwo semana"
              icon="download"
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-xs opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            />
            <CsvExportButton
              type="microcycle"
              periodizationId={periodizationId}
              microcycleId={microcycle.id}
              label="CSV semana"
              icon="download"
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-xs opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            />
          </>
        ) : null}
      </div>

      {/* Las dos anomalías van ARRIBA de los días: son un problema, y el coach
          tiene que leerlo antes de mirar las casillas que lo causan. */}
      {anomalia ? <SemanaAnomaliaAviso estado={anomalia} /> : null}

      {plegarDias && resumenPrevisto ? (
        <>
          <SemanaPrevistaPanel
            resumen={resumenPrevisto}
            offset={estado.offset}
            horizonte={horizonte}
          />
          {/* Mismo recurso que la banda de avisos del plan (plan-warnings.tsx):
              un <details> nativo, sin estado de cliente. Cerrado, la semana
              Prevista se lee como lo que es; abierto, el coach sigue pudiendo
              poner un entreno a mano por delante del horizonte. */}
          <details className="group/dias">
            <summary className="w-fit cursor-pointer list-none text-xs text-muted-foreground underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
              Ver los días de la semana
            </summary>
            <div className="mt-1">{rejillaDeDias}</div>
          </details>
        </>
      ) : (
        rejillaDeDias
      )}
    </div>
  );
}

/**
 * Input numérico inline para target TSS de la semana. Vacío → null (no fijado).
 * Persiste con `useTransition` + Sonner toast. Sólo escribe en blur si cambió.
 */
function TargetTssInput({
  microcycleId,
  initialValue,
}: {
  microcycleId: string;
  initialValue: number | null;
}) {
  const [value, setValue] = React.useState<string>(
    initialValue == null ? "" : String(Math.round(initialValue)),
  );
  const [pending, startTransition] = React.useTransition();
  const lastSavedRef = React.useRef<string>(
    initialValue == null ? "" : String(Math.round(initialValue)),
  );

  // Sync from server (en revalidación) si la prop cambió.
  React.useEffect(() => {
    const next = initialValue == null ? "" : String(Math.round(initialValue));
    setValue(next);
    lastSavedRef.current = next;
  }, [initialValue]);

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
    <span
      className="inline-flex items-center gap-1 rounded bg-muted/40 px-1 py-0.5"
      title="Objetivo de TSS de la semana"
    >
      <Target className="size-3 text-muted-foreground" aria-hidden />
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        max={2000}
        step={10}
        disabled={pending}
        value={value}
        placeholder="TSS"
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
          "h-5 w-14 border-none bg-transparent px-1 text-xs tabular-nums shadow-none focus-visible:bg-background focus-visible:ring-1",
          pending && "opacity-50",
        )}
      />
      {pending ? (
        <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden />
      ) : null}
    </span>
  );
}
