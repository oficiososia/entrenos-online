import * as React from "react";

import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { formatDuration, formatVolume } from "@/lib/format";

interface WorkoutCardProps extends React.HTMLAttributes<HTMLDivElement> {
  description: string;
  durationSeconds?: number | null;
  volumeMeters?: number | null;
  variationIndex?: number;
  interactive?: boolean;
}

export function WorkoutCard({
  description,
  durationSeconds,
  volumeMeters,
  variationIndex,
  interactive = false,
  className,
  ...props
}: WorkoutCardProps) {
  const target = volumeMeters
    ? formatVolume(volumeMeters)
    : formatDuration(durationSeconds);

  return (
    <Card
      className={cn(
        "gap-2 p-3",
        interactive &&
          "cursor-pointer transition-colors hover:bg-muted/30 hover:border-foreground/20",
        className,
      )}
      {...props}
    >
      <CardContent className="flex flex-col gap-2 p-0">
        <p className="font-mono text-[13px] leading-snug text-foreground whitespace-pre-wrap break-words">
          {description}
        </p>
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="font-mono tabular-nums">{target}</span>
          {variationIndex != null ? (
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
              v{variationIndex}
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
