import * as React from "react";

import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import type { AssignmentRow, MesocycleRow } from "@/lib/periodization/queries";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";

interface WeeklyTotalsProps {
  mesocycles: MesocycleRow[];
}

interface Totals {
  natacion: { duration: number; volume: number; sessions: number };
  ciclismo: { duration: number; volume: number; sessions: number };
  carrera: { duration: number; volume: number; sessions: number };
}

function emptyTotals(): Totals {
  return {
    natacion: { duration: 0, volume: 0, sessions: 0 },
    ciclismo: { duration: 0, volume: 0, sessions: 0 },
    carrera: { duration: 0, volume: 0, sessions: 0 },
  };
}

/**
 * Carga de UNA asignación, atribuida a UNA disciplina.
 *
 * FIX (auditoría de diseño, P0 datos): antes el componente leía SOLO
 * `a.workout?.block?.disc_code`, así que toda asignación basada en `session`
 * (la sesión compuesta de N bloques — lo que hoy siembra el motor) caía por el
 * `continue` y no contaba ni como sesión ni como tiempo/volumen. Los "Totales
 * del plan" no cuadraban con lo que el coach veía en el calendario.
 *
 * - Sesión compuesta → la disciplina la manda el bloque del segmento `main`
 *   (con la de la sesión como red de seguridad, exactamente el mismo criterio
 *   que `SessionCardBody` en `assignment-card.tsx`), y el tiempo/volumen se
 *   suman SEGMENTO A SEGMENTO sobre los segmentos EFECTIVOS — con el
 *   calentamiento / la vuelta a la calma sustituidos por los del coach si hay
 *   override. Por eso NO se usa `session.total_duration_estimate_s`: es la
 *   estimación GUARDADA de la sesión de catálogo y no sabe de overrides.
 *   Misma precedencia (`segmento ?? bloque ?? 0`) que `loadOf`
 *   (lib/coaching/analysis-queries.ts), que es el canon de "carga" del
 *   proyecto — así los totales y los avisos cuentan lo mismo.
 * - Workout suelto → el bloque de catálogo, como siempre.
 *
 * Puro y exportado para el test colocado.
 */
export function assignmentLoad(a: AssignmentRow): {
  code: string | null;
  duration: number;
  volume: number;
} {
  if (a.session) {
    const segments = assignmentEffectiveSegments(a);
    const mainBlock =
      segments.find((s) => s.segment_kind === "main")?.workout?.block ?? null;
    let duration = 0;
    let volume = 0;
    for (const seg of segments) {
      const block = seg.workout?.block ?? null;
      duration += seg.duration_seconds ?? block?.target_duration_seconds ?? 0;
      volume += seg.volume_meters ?? block?.target_volume_meters ?? 0;
    }
    return {
      code: mainBlock?.disc_code || a.session.discipline.code || null,
      duration,
      volume,
    };
  }

  const block = a.workout?.block ?? null;
  return {
    code: block?.disc_code || null,
    duration: block?.target_duration_seconds ?? 0,
    volume: block?.target_volume_meters ?? 0,
  };
}

/**
 * Totales del plan entero, por disciplina. Puro y exportado para el test
 * colocado (el componente sólo lo pinta).
 */
export function computePlanTotals(mesocycles: MesocycleRow[]): {
  totals: Totals;
  totalSessions: number;
} {
  const totals = emptyTotals();
  let totalSessions = 0;

  for (const meso of mesocycles) {
    for (const mc of meso.microcycles) {
      for (const a of mc.assignments) {
        const { code, duration, volume } = assignmentLoad(a);
        if (!code || !(code in totals)) continue;
        const bucket = totals[code as DisciplineCode];
        bucket.sessions += 1;
        totalSessions += 1;
        bucket.duration += duration;
        bucket.volume += volume;
      }
    }
  }

  return { totals, totalSessions };
}

export function WeeklyTotals({ mesocycles }: WeeklyTotalsProps) {
  // Sum across the whole periodization for the bottom summary.
  const { totals, totalSessions } = computePlanTotals(mesocycles);

  const items: Array<{
    code: DisciplineCode;
    duration: number;
    volume: number;
    sessions: number;
  }> = [
    { code: "natacion", ...totals.natacion },
    { code: "ciclismo", ...totals.ciclismo },
    { code: "carrera", ...totals.carrera },
  ];

  return (
    <div className="rounded-md border border-border bg-card p-3">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Totales del plan
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {items.map((it) => (
          <div
            key={it.code}
            className="flex items-center justify-between rounded border border-border bg-background px-2 py-1.5"
          >
            <DisciplineBadge code={it.code} size="sm" />
            <div className="flex flex-col items-end">
              <span className="font-mono text-xs tabular-nums text-foreground">
                {formatDuration(it.duration)}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {it.volume > 0 ? formatVolume(it.volume) : `${it.sessions} ses`}
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Total{" "}
        <span className="font-mono tabular-nums text-foreground">
          {totalSessions}
        </span>{" "}
        sesiones planificadas.
      </p>
    </div>
  );
}
