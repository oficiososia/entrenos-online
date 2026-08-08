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
}

export function MicrocycleGrid({
  microcycle,
  mesoStart,
  mesoEnd,
  periodizationId,
  methodologyId,
  allMicrocycles,
  athleteLevels,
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

  return (
    <div className="group flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
        <span className="font-mono tabular-nums">
          Sem {formatShortDate(microcycle.week_start)}
        </span>
        {microcycle.intensity_target ? (
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider">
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
            className="inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
            title={`${feedbackCount} ${feedbackCount === 1 ? "sesión" : "sesiones"} con feedback del atleta`}
          >
            <MessageCircle className="size-3" aria-hidden="true" />
            {feedbackCount}
          </span>
        ) : null}
        <GenerateWeekButton
          microcycleId={microcycle.id}
          noMethodology={!methodologyId}
          alreadyFull={microcycle.assignments.length >= FULL_WEEK_THRESHOLD}
        />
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
              className="h-6 px-1.5 text-[10px] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            />
            <ZwoExportButton
              type="microcycle"
              periodizationId={periodizationId}
              microcycleId={microcycle.id}
              label=".zwo semana"
              icon="download"
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-[10px] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            />
            <CsvExportButton
              type="microcycle"
              periodizationId={periodizationId}
              microcycleId={microcycle.id}
              label="CSV semana"
              icon="download"
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-[10px] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            />
          </>
        ) : null}
      </div>
      {/* En móvil no caben 7 columnas legibles: scroll horizontal manteniendo
          la semana intacta (lun→dom). `min-w-[560px]` da a cada día ~80px, y a
          partir de `sm` la rejilla vuelve a repartirse a lo ancho sin scroll.
          El `-mx`/`px` sangra el scroll hasta el borde para que no se corte. */}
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
        parsed === null ? "Target TSS borrado." : `Target ${parsed} TSS guardado.`,
      );
    });
  };

  return (
    <span
      className="inline-flex items-center gap-1 rounded bg-muted/40 px-1 py-0.5"
      title="Target TSS de la semana (vacío = no fijado)"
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
          "h-5 w-14 border-none bg-transparent px-1 text-[10px] tabular-nums shadow-none focus-visible:bg-background focus-visible:ring-1",
          pending && "opacity-50",
        )}
      />
      {pending ? (
        <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden />
      ) : null}
    </span>
  );
}
