"use client";

import * as React from "react";

import type { PeriodizationFoto } from "@/lib/periodization/fetch-foto-core";
import { buildWeekSchedule, type ZoneCount } from "@/lib/periodization/build-week-schedule";
import { planPhaseFromTrainingPhaseCode } from "@/lib/periodization/discipline-volume";
import { cn } from "@/lib/utils";

/**
 * Calendario por DÍA del plan: coloca cada sesión de la foto en su día con su
 * objetivo exacto (motor `buildWeekSchedule`, puro). Recuperación repartida,
 * calidad espaciada (≥48h, nunca dos duras Z4+ el mismo día), largas en finde.
 * Se computa en cliente a partir de la foto ya cargada (sin fetch nuevo).
 */

const DAY_LABELS = ["", "L", "M", "X", "J", "V", "S", "D"];
const DISC_ABBR: Record<string, string> = { natacion: "N", ciclismo: "B", carrera: "C" };

/** Color de la tarjeta según la zona (banda de intensidad). */
function zoneClasses(zone: string): string {
  const n = Number(zone.replace(/\D/g, ""));
  if (n <= 1) return "bg-teal-100 text-teal-900 dark:bg-teal-900/30 dark:text-teal-200";
  if (n === 2) return "bg-blue-100 text-blue-900 dark:bg-blue-900/30 dark:text-blue-200";
  if (n <= 4) return "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200";
  return "bg-orange-100 text-orange-900 dark:bg-orange-900/30 dark:text-orange-200";
}

function phaseAccent(phase: string): string {
  switch (phase) {
    case "base":
      return "border-b-teal-400";
    case "build":
      return "border-b-amber-400";
    case "peak":
      return "border-b-orange-400";
    case "taper":
      return "border-b-blue-400";
    default:
      return "border-b-border";
  }
}

interface PlanDayCalendarProps {
  foto: PeriodizationFoto;
  /** Días entrenables del atleta (1=lun..7=dom). Por defecto los 7. */
  availableDays?: number[];
  /** Nivel del atleta para la coordenada del objetivo. */
  levelN?: number;
}

export function PlanDayCalendar({ foto, availableDays, levelN = 6 }: PlanDayCalendarProps) {
  const [sel, setSel] = React.useState(0);

  // Precompute los horarios de todas las semanas (barato, puro).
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
        No hay semanas todavía. Genera y rellena la foto primero.
      </p>
    );
  }

  const week = weeks[sel]!;
  const sched = schedules[sel]!;
  const phase = planPhaseFromTrainingPhaseCode(week.phase_code ?? undefined);
  const total = sched.days.reduce((a, d) => a + d.sessions.length, 0);
  const hard = sched.days.reduce(
    (a, d) => a + d.sessions.filter((s) => Number(s.zone.replace(/\D/g, "")) >= 4).length,
    0,
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Selector de semana */}
      <div className="flex flex-wrap gap-1">
        {weeks.map((w, i) => (
          <button
            key={w.microcycle_id}
            type="button"
            onClick={() => setSel(i)}
            className={cn(
              "min-w-[30px] rounded-md border border-border border-b-[3px] px-1.5 py-1 text-[11px] tabular-nums transition-colors",
              phaseAccent(planPhaseFromTrainingPhaseCode(w.phase_code ?? undefined)),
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
        <span className="text-sm font-medium">
          Semana {sel + 1} · {phase} · {week.week_start.slice(5)}
        </span>
        {week.microcycle_type ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            {week.microcycle_type}
          </span>
        ) : null}
        <span className="ml-auto text-[11px] text-muted-foreground">
          {total} sesiones · {hard} duras (Z4+)
        </span>
      </div>

      {/* Rejilla de 7 días */}
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
        {Array.from({ length: 7 }, (_, k) => k + 1).map((day) => {
          const d = sched.days.find((x) => x.day === day);
          return (
            <div key={day} className="min-h-[80px] rounded-xl border border-border bg-card p-1.5">
              <div className="mb-1 text-center text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {DAY_LABELS[day]}
              </div>
              {!d || d.sessions.length === 0 ? (
                <div className="pt-3 text-center text-[11px] text-muted-foreground/50">·</div>
              ) : (
                d.sessions.map((s, idx) => (
                  <div
                    key={idx}
                    className={cn("mb-1 rounded-md px-1.5 py-1 text-[11px] leading-tight", zoneClasses(s.zone))}
                  >
                    <div className="font-semibold">
                      {DISC_ABBR[s.discipline] ?? s.discipline} {s.zone}
                      {s.isLong ? " ✦" : ""}
                    </div>
                    <div className="text-[10px] opacity-85">{s.label}</div>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </div>

      {/* Leyenda + avisos */}
      <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        <span>Z1 recuperación · Z2 base · Z3-Z4 tempo/umbral · Z5+ calidad · ✦ salida larga</span>
      </div>
      {sched.warnings.length > 0 ? (
        <ul className="list-disc pl-5 text-[11px] text-amber-700 dark:text-amber-400">
          {sched.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
