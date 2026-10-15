"use client";

import * as React from "react";

import type { PeriodizationFoto } from "@/lib/periodization/fetch-foto-core";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { buildWeekSchedule, type ZoneCount } from "@/lib/periodization/build-week-schedule";
import { planPhaseFromTrainingPhaseCode } from "@/lib/periodization/discipline-volume";
import { isStrengthDoseTitle } from "@/lib/periodization/strength-volume";
import { totalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import { microcycleTypeLabel } from "@/lib/periodization/microcycle-type-label";
import { addDays, formatDate, parseDate } from "@/lib/periodization/utils";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { formatAssignmentTarget } from "@/lib/workouts/assignment-duration";
import {
  PHASE_TOKENS,
  ZONE_SESSION_TINT,
  zoneCodeFromString,
} from "@/components/domain/zone-tokens";
import { cn } from "@/lib/utils";

/**
 * Calendario por DÍA del plan: por semana, pinta las asignaciones REALES
 * (`workout_assignments`, agrupadas por `scheduled_date`) cuando ya existen —
 * la MISMA fuente que la pestaña "Calendario" (`microcycle-grid.tsx` /
 * `day-cell.tsx`), así ambas vistas leen lo mismo y no divergen tras editar
 * la foto, mover una asignación o cambiar los días entrenables (P0-2,
 * auditoría interfaz entrenador). Si una semana AÚN no tiene ninguna
 * asignación, cae a una previsualización simulada (motor `buildWeekSchedule`,
 * puro) con el objetivo exacto de cada sesión: recuperación repartida, calidad
 * espaciada (≥48h, nunca dos duras Z4+ el mismo día), largas en finde. Se
 * computa en cliente a partir de props ya cargadas (sin fetch nuevo).
 */

const DAY_LABELS = ["", "L", "M", "X", "J", "V", "S", "D"];
const DISC_ABBR: Record<string, string> = { natacion: "N", ciclismo: "B", carrera: "C", gimnasio: "GYM" };

/**
 * Color de la tarjeta según la ZONA REAL de la sesión, con los tokens de la
 * casa (`--zone-*`). Antes esto agrupaba las zonas en cuatro bandas con una
 * paleta inventada (teal/azul/ámbar/naranja) que contradecía a la Foto: una
 * sesión Z4 salía ÁMBAR aquí y VERDE allí. Ahora Z1..Z8 se pintan una a una y
 * las dos vistas dicen lo mismo. Sin zona (fuerza) → superficie neutra.
 */
function zoneClasses(zone: string): string {
  const code = zoneCodeFromString(zone);
  return code ? ZONE_SESSION_TINT[code] : "bg-muted text-muted-foreground";
}

/** Sesión ya colocada en un día — forma unificada, real o simulada, para pintar la celda. */
interface DaySessionView {
  discipline: string;
  zone: string;
  label: string;
  isLong?: boolean;
  status?: AssignmentRow["status"];
}

/**
 * Traduce una asignación real (`workout_assignments`) a la forma que pinta la
 * celda del día. Misma lógica que `AssignmentCard`: disciplina/zona del
 * segmento "main" para sesiones multi-bloque, o del bloque único. Los
 * segmentos son los EFECTIVOS (`assignmentEffectiveSegments`): el override de
 * calentamiento / vuelta a la calma no toca el "main", pero sí manda en el
 * fallback `segments[0]` de las sesiones que no tienen principal.
 */
function assignmentToDayView(a: AssignmentRow): DaySessionView {
  if (a.session) {
    const segments = assignmentEffectiveSegments(a);
    const main = segments.find((s) => s.segment_kind === "main") ?? segments[0] ?? null;
    const mainBlock = main?.workout?.block ?? null;
    return {
      discipline: mainBlock?.disc_code || a.session.discipline.code,
      zone: mainBlock?.zone_code ?? "",
      label: a.session.name,
      status: a.status,
    };
  }
  const block = a.workout?.block ?? null;
  // Fase 2b: la FUERZA no tiene entreno de catálogo ni zona (su dosis va en el
  // texto: `3 x 8 (20) ~65% 1RM. R:1m30`). Sin esto se pintaría como "? —" en
  // vez de "GYM" — la disciplina se reconoce por el título de dosis, no por un
  // `disc_code` que estas filas no tienen.
  if (!block && isStrengthDoseTitle(a.custom_description)) {
    return {
      discipline: "gimnasio",
      zone: "",
      label: a.custom_description ?? "",
      status: a.status,
    };
  }
  // La cabecera de la celda ya dice QUÉ y a QUÉ intensidad ("C Z3"), así que el
  // cuerpo tiene que decir CUÁNTO. Aquí se pintaba el `description` CRUDO del
  // catálogo, cuya notación pega la medida a la zona sin espacio y en metros
  // (`lib/workouts/stringify.ts`): "400Z3" se lee perfecto al borde de la
  // piscina, pero en carrera/ciclismo salía "19000Z3" — sin unidad y repitiendo
  // la zona de la cabecera. Ahora se usa el MISMO criterio que `AssignmentCard`
  // (`formatAssignmentTarget`, lib/workouts/assignment-duration.ts): distancia
  // si el bloque la fija, si no la duración QUE MANDA —la del PLAN sobre la del
  // catálogo—. Sin bloque —o con un bloque que no fija objetivo— se cae al
  // texto libre, que en ese caso SÍ es la única información que existe.
  return {
    discipline: block?.disc_code ?? "",
    zone: block?.zone_code ?? "",
    label:
      formatAssignmentTarget(a) ??
      a.workout?.description ??
      a.custom_description ??
      "—",
    status: a.status,
  };
}

/** Agrupa las asignaciones reales de una semana por día (1=lun..7=dom) — mismo criterio que `MicrocycleGrid` (`week_start` + i días). */
function groupRealAssignmentsByDay(
  weekStart: string,
  assignments: AssignmentRow[],
): Array<{ day: number; sessions: DaySessionView[] }> {
  const start = parseDate(weekStart);
  return Array.from({ length: 7 }, (_, i) => {
    const iso = formatDate(addDays(start, i));
    return {
      day: i + 1,
      sessions: assignments.filter((a) => a.scheduled_date === iso).map(assignmentToDayView),
    };
  });
}

interface PlanDayCalendarProps {
  foto: PeriodizationFoto;
  /** Días entrenables del atleta (1=lun..7=dom). Por defecto los 7. */
  availableDays?: number[];
  /** Nivel del atleta para la coordenada del objetivo. */
  levelN?: number;
  /**
   * Asignaciones reales (`workout_assignments`) agrupadas por `microcycle_id`
   * — la MISMA fuente que pinta la pestaña "Calendario"
   * (`lib/periodization/queries.ts#fetchPeriodizationById`). Cuando una
   * semana tiene asignaciones aquí se pintan ELLAS (reflejan ediciones,
   * movimientos y días entrenables reales); si no, se cae a la
   * previsualización simulada con `buildWeekSchedule`.
   */
  assignmentsByMicrocycle?: Record<string, AssignmentRow[]>;
}

export function PlanDayCalendar({
  foto,
  availableDays,
  levelN = 6,
  assignmentsByMicrocycle = {},
}: PlanDayCalendarProps) {
  const [sel, setSel] = React.useState(0);

  // Precompute los horarios SIMULADOS de todas las semanas (barato, puro) —
  // solo se usan de fallback en semanas sin ninguna asignación real todavía.
  const schedules = React.useMemo(
    () =>
      (foto.weeks ?? []).map((w) => {
        const zoneCounts: ZoneCount[] = [];
        for (const zd of w.zone_distribution ?? []) {
          for (const [discipline, count] of Object.entries(zd.sessions_by_discipline ?? {})) {
            if (count > 0) zoneCounts.push({ discipline, zone: zd.zone_code, count });
          }
        }
        const phase = planPhaseFromTrainingPhaseCode(w.phase_code ?? undefined);
        return buildWeekSchedule({
          zoneCounts,
          phase,
          microcycleType: w.microcycle_type,
          levelN,
          availableDays: availableDays && availableDays.length > 0 ? availableDays : [1, 2, 3, 4, 5, 6, 7],
        });
      }),
    [foto.weeks, availableDays, levelN],
  );

  const weeks = foto.weeks ?? [];
  if (weeks.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Sin semanas
      </p>
    );
  }

  const week = weeks[sel]!;
  const sched = schedules[sel]!;
  const phase = planPhaseFromTrainingPhaseCode(week.phase_code ?? undefined);

  // Asignaciones reales de ESTA semana (mismo dato que la pestaña Calendario).
  // Si existen, mandan sobre la simulación — reflejan ediciones/movimientos.
  const realAssignments = assignmentsByMicrocycle[week.microcycle_id] ?? [];
  const isReal = realAssignments.length > 0;

  const displayDays: Array<{ day: number; sessions: DaySessionView[] }> = isReal
    ? groupRealAssignmentsByDay(week.week_start, realAssignments)
    : sched.days.map((d) => ({
        day: d.day,
        sessions: d.sessions.map((s) => ({
          discipline: s.discipline,
          zone: s.zone,
          label: s.label ?? "",
          isLong: s.isLong,
        })),
      }));

  // Con asignaciones reales, «N sesiones» es la cuenta única
  // (totales-por-disciplina.ts): la misma «Real N» que la fila Sesiones
  // totales de la Foto, sin propuestas sin aceptar ni texto libre.
  const total = isReal
    ? totalesDeAsignaciones(realAssignments).sesionesTotales
    : displayDays.reduce((a, d) => a + d.sessions.length, 0);
  const hard = displayDays.reduce(
    (a, d) => a + d.sessions.filter((s) => Number(s.zone.replace(/\D/g, "")) >= 4).length,
    0,
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Selector de semana */}
      <div className="flex flex-wrap gap-1 pointer-coarse:gap-1.5">
        {weeks.map((w, i) => (
          <button
            key={w.microcycle_id}
            type="button"
            onClick={() => setSel(i)}
            className={cn(
              "min-w-[30px] rounded-md border border-border border-b-[3px] px-1.5 py-1 text-xs tabular-nums transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11",
              PHASE_TOKENS[planPhaseFromTrainingPhaseCode(w.phase_code ?? undefined)]
                .accentBorder,
              i === sel
                ? "bg-primary text-primary-foreground"
                : "bg-background text-muted-foreground hover:bg-muted",
            )}
          >
            {i + 1}
          </button>
        ))}
      </div>

      {/* Cabecera de la semana */}
      <div className="flex flex-wrap items-baseline gap-3">
        {/* La fase se pinta con su nombre en castellano, no con la meta-fase
            del motor: aquí salía literalmente «Semana 3 · build» porque se
            imprimía el `PlanPhase` (base/build/peak/taper/…), que es
            vocabulario interno. `PHASE_TOKENS[...].label` es la etiqueta que
            ya usan la Foto y la timeline — no hay diccionario nuevo. */}
        <span className="text-sm font-medium">
          Semana {sel + 1} · {PHASE_TOKENS[phase].label} · {week.week_start.slice(5)}
        </span>
        {/* Y el tipo de semana con la palabra del entrenador: este chip
            pintaba el código crudo (`REC`/`RECU`) mientras la Foto llamaba a
            esa misma semana `DESCARGA`/`RECUPERA`. Traductor único en
            `lib/periodization/microcycle-type-label.ts`; el código queda en el
            tooltip, igual que en la Foto. */}
        {microcycleTypeLabel(week.microcycle_type) ? (
          <span
            className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
            title={`Tipo de semana en el plan (código del motor: ${week.microcycle_type})`}
          >
            {microcycleTypeLabel(week.microcycle_type)}
          </span>
        ) : null}
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs font-medium",
            isReal
              ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200"
              : "bg-muted text-muted-foreground",
          )}
          title={
            isReal
              ? "Asignaciones reales guardadas — igual que la pestaña Calendario. Refleja ediciones y movimientos."
              : "Previsualización: esta semana aún no tiene asignaciones reales guardadas; se simula con el motor de colocación."
          }
        >
          {isReal ? "Real" : "≈ previsualización"}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">
          {total} sesiones · {hard} duras (Z4+)
        </span>
      </div>

      {/* Rejilla de 7 días */}
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
        {Array.from({ length: 7 }, (_, k) => k + 1).map((day) => {
          const d = displayDays.find((x) => x.day === day);
          return (
            <div key={day} className="min-h-[80px] rounded-xl border border-border bg-card p-1.5">
              <div className="mb-1 text-center text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {DAY_LABELS[day]}
              </div>
              {!d || d.sessions.length === 0 ? (
                <div className="pt-3 text-center text-xs text-muted-foreground">·</div>
              ) : (
                d.sessions.map((s, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "mb-1 rounded-md px-1.5 py-1 text-xs leading-tight",
                      zoneClasses(s.zone),
                      s.status === "skipped" && "opacity-50",
                    )}
                  >
                    <div className="font-semibold">
                      {DISC_ABBR[s.discipline] ?? (s.discipline || "?")}
                      {s.zone ? ` ${s.zone}` : ""}
                      {s.isLong ? " ✦" : ""}
                    </div>
                    <div className="text-xs opacity-85">{s.label}</div>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </div>

      {/* Avisos de la simulación */}
      {!isReal && sched.warnings.length > 0 ? (
        <ul className="list-disc pl-5 text-xs text-amber-700 dark:text-amber-400">
          {sched.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
