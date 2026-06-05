"use client";

import * as React from "react";
import { Sparkles, X, Check } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RefineMesocyclesOutput } from "@/app/api/ai/refine-mesocycles/route";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface MesocycleRefineCardProps {
  result: RefineMesocyclesOutput;
  onApply: (refined: RefineMesocyclesOutput["refined"]) => void;
  onDiscard: () => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MesocycleRefineCard({
  result,
  onApply,
  onDiscard,
}: MesocycleRefineCardProps) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  return (
    <Card className="border-brand/40 ring-brand/20 bg-brand/5">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles
              className="size-4 text-brand shrink-0"
              aria-hidden="true"
            />
            <CardTitle className="text-sm">Refinamiento IA</CardTitle>
          </div>
          <Badge variant="secondary" className="shrink-0 text-[10px]">
            Sugerido por IA
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed mt-1">
          {result.rationale}
        </p>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {/* Mesocycle list */}
        <ol className="flex flex-col gap-1">
          {result.refined.map((m, idx) => (
            <li
              key={idx}
              className="relative flex items-start justify-between gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-xs cursor-default"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium tabular-nums text-muted-foreground w-5 shrink-0">
                  {idx + 1}.
                </span>
                <span className="font-medium text-foreground truncate">
                  {m.phase_code}
                </span>
                <span className="text-muted-foreground shrink-0">
                  {m.weeks} sem
                </span>
              </div>
              <span className="text-[10px] font-mono text-muted-foreground tabular-nums shrink-0">
                {m.start_date} — {m.end_date}
              </span>

              {/* Hover tooltip with rationale */}
              {hoveredIdx === idx && m.rationale && (
                <div className="absolute bottom-full left-3 z-10 mb-1 rounded-md border border-border bg-popover px-2 py-1 shadow-md text-[11px] text-popover-foreground max-w-[280px] leading-relaxed pointer-events-none">
                  {m.rationale}
                </div>
              )}
            </li>
          ))}
        </ol>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            onClick={() => onApply(result.refined)}
          >
            <Check className="size-3.5" aria-hidden="true" />
            Aplicar
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={onDiscard}
          >
            <X className="size-3.5" aria-hidden="true" />
            Descartar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
