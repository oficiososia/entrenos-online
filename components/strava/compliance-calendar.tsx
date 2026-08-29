import { Footprints, Bike, Waves } from "lucide-react";

import type { AssignmentForCoach } from "@/lib/strava/coach-queries";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { VerdictBadge } from "./verdict-badge";

const DAY_LABELS = ["L", "M", "X", "J", "V", "S", "D"];

function isoToDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDaysIso(iso: string, days: number): string {
  const dt = isoToDate(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function startOfIsoWeek(iso: string): string {
  const dt = isoToDate(iso);
  const dow = dt.getUTCDay(); // 0 Sun .. 6 Sat
  const offset = dow === 0 ? -6 : 1 - dow; // back to Monday
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function formatHm(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs - h * 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

function formatKm(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return "—";
  return `${formatNumber(meters / 1000, 1)} km`;
}

function disciplineIcon(code: string | null) {
  if (code === "ciclismo")
    return <Bike className="size-3.5" aria-hidden="true" />;
  if (code === "natacion")
    return <Waves className="size-3.5" aria-hidden="true" />;
  if (code === "carrera")
    return <Footprints className="size-3.5" aria-hidden="true" />;
  return null;
}

export function ComplianceCalendar({
  assignments,
  fromIso,
  toIso,
}: {
  assignments: AssignmentForCoach[];
  fromIso: string;
  toIso: string;
}) {
  // Build week buckets covering [fromIso, toIso] week-aligned.
  const startWeek = startOfIsoWeek(fromIso);
  const endWeek = startOfIsoWeek(toIso);

  const weeks: string[] = [];
  for (let w = startWeek; w <= endWeek; w = addDaysIso(w, 7)) {
    weeks.push(w);
  }

  const byDate = new Map<string, AssignmentForCoach[]>();
  for (const a of assignments) {
    const list = byDate.get(a.scheduled_date) ?? [];
    list.push(a);
    byDate.set(a.scheduled_date, list);
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="grid grid-cols-[60px_repeat(7,minmax(0,1fr))] gap-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        <span />
        {DAY_LABELS.map((d) => (
          <span key={d} className="px-1 text-center">
            {d}
          </span>
        ))}
      </div>

      {weeks.map((wStart) => {
        const wEnd = addDaysIso(wStart, 6);
        return (
          <div
            key={wStart}
            className="grid grid-cols-[60px_repeat(7,minmax(0,1fr))] gap-1.5"
          >
            <div className="flex items-center px-1 text-[10px] font-mono tabular-nums text-muted-foreground">
              {wStart.slice(5)}–{wEnd.slice(5)}
            </div>
            {Array.from({ length: 7 }).map((_, i) => {
              const dayIso = addDaysIso(wStart, i);
              const items = byDate.get(dayIso) ?? [];
              const isToday = dayIso === todayIso;
              return (
                <div
                  key={dayIso}
                  className={cn(
                    "flex min-h-[68px] flex-col gap-1 rounded-md border p-1.5",
                    isToday
                      ? "border-primary/50 bg-primary/5"
                      : "border-border bg-card",
                  )}
                >
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {dayIso.slice(8, 10)}
                  </span>
                  {items.length === 0 && (
                    <span className="flex-1 text-[10px] text-muted-foreground/50">
                      —
                    </span>
                  )}
                  {items.map((a) => {
                    const primary = a.matches[0];
                    return (
                      <div
                        key={a.id}
                        className="flex flex-col gap-0.5 rounded border border-border/60 bg-muted/40 px-1 py-0.5 text-[10px]"
                      >
                        <span className="flex items-center gap-1 truncate font-medium text-foreground">
                          {disciplineIcon(a.discipline_code)}
                          <span className="truncate">{a.title}</span>
                        </span>
                        {primary ? (
                          <span className="flex items-center justify-between gap-1 tabular-nums text-muted-foreground">
                            <span className="truncate">
                              {formatKm(primary.activity.distance_m)} ·{" "}
                              {formatHm(primary.activity.moving_time_s)}
                            </span>
                            <VerdictBadge verdict={primary.verdict} />
                          </span>
                        ) : a.status === "skipped" ? (
                          <span className="text-red-700 dark:text-red-400">
                            saltado
                          </span>
                        ) : dayIso < todayIso ? (
                          <span className="text-muted-foreground">
                            sin actividad
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            planificado
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
