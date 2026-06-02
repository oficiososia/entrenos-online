"use client";

import * as React from "react";
import { AlertTriangle, WifiOff, CalendarX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";

interface RiskRibbonProps {
  rows: AthleteRosterRow[];
  onFilter?: (condition: RiskCondition) => void;
}

export type RiskCondition = "fatigue" | "no-sync" | "missed";

const FATIGUE_THRESHOLD = -25;
const NO_SYNC_DAYS = 7;

export function RiskRibbon({ rows, onFilter }: RiskRibbonProps) {
  const fatigued = rows.filter(
    (r) => r.tsbNow !== null && r.tsbNow < FATIGUE_THRESHOLD,
  ).length;
  const noSync = rows.filter(
    (r) => r.daysSinceSync !== null && r.daysSinceSync > NO_SYNC_DAYS,
  ).length;
  const missed = rows.filter((r) => r.missedThisWeek > 0).length;

  if (fatigued === 0 && noSync === 0 && missed === 0) return null;

  return (
    <div
      role="alert"
      aria-label="Alertas del equipo"
      className="flex flex-wrap gap-2"
    >
      {fatigued > 0 && (
        <button
          type="button"
          onClick={() => onFilter?.("fatigue")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30"
        >
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          {fatigued === 1
            ? "1 atleta con fatiga elevada"
            : `${fatigued} atletas con fatiga elevada`}{" "}
          <Badge variant="destructive" className="ml-0.5 text-[10px]">
            TSB&lt;{FATIGUE_THRESHOLD}
          </Badge>
        </button>
      )}
      {noSync > 0 && (
        <button
          type="button"
          onClick={() => onFilter?.("no-sync")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
        >
          <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
          {noSync === 1
            ? "1 atleta sin sync Strava"
            : `${noSync} atletas sin sync Strava`}{" "}
          <span className="opacity-70">+{NO_SYNC_DAYS}d</span>
        </button>
      )}
      {missed > 0 && (
        <button
          type="button"
          onClick={() => onFilter?.("missed")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-orange-500/10 px-3 py-1 text-xs font-medium text-orange-700 transition-colors hover:bg-orange-500/20 dark:text-orange-400"
        >
          <CalendarX className="size-3.5 shrink-0" aria-hidden="true" />
          {missed === 1
            ? "1 atleta con sesiones perdidas"
            : `${missed} atletas con sesiones perdidas`}
        </button>
      )}
    </div>
  );
}
