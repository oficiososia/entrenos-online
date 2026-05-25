import * as React from "react";
import Link from "next/link";
import { CalendarRange, Target } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  formatLongDate,
  parseDate,
  todayIso,
} from "@/lib/periodization/utils";
import type { PeriodizationListRow } from "@/lib/periodization/queries";
import { eventTypeLabel } from "@/lib/format";

interface PeriodizationListCardProps {
  row: PeriodizationListRow;
}

export function PeriodizationListCard({ row }: PeriodizationListCardProps) {
  const today = todayIso();
  const startMs = parseDate(row.start_date).getTime();
  const endMs = parseDate(row.end_date).getTime();
  const todayMs = parseDate(today).getTime();
  const total = Math.max(1, endMs - startMs);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((todayMs - startMs) / total) * 100)),
  );
  const isUpcoming = today < row.start_date;
  const isFinished = today > row.end_date;

  return (
    <Card className="transition-colors hover:bg-muted/30 hover:border-foreground/20">
      <CardContent className="p-4">
        <Link
          href={`/periodization/${row.id}`}
          className="flex flex-col gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-semibold text-foreground">
                  {row.name}
                </h3>
                {row.event_type ? (
                  <Badge variant="secondary" className="shrink-0 text-[10px]">
                    {eventTypeLabel(row.event_type)}
                  </Badge>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <CalendarRange className="size-3" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    {formatLongDate(row.start_date)} —{" "}
                    {formatLongDate(row.end_date)}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {row.total_days} días
                </span>
              </div>
              {row.target_event ? (
                <span className="inline-flex items-center gap-1 text-xs text-foreground">
                  <Target className="size-3" aria-hidden="true" />
                  {row.target_event}
                </span>
              ) : null}
            </div>
            {row.current_phase ? (
              <span
                className="shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: `${row.current_phase.color_hex}1a`,
                  color: row.current_phase.color_hex,
                }}
              >
                {row.current_phase.name}
              </span>
            ) : null}
          </div>

          {/* Progress */}
          <div className="flex flex-col gap-1">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="absolute inset-y-0 left-0 bg-foreground/70"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>
                {isUpcoming
                  ? "Por empezar"
                  : isFinished
                    ? "Finalizada"
                    : "En curso"}
              </span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
          </div>
        </Link>
      </CardContent>
    </Card>
  );
}
