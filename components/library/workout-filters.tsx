"use client";

import * as React from "react";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface WorkoutTag {
  id: number;
  code: string;
  label: string;
  dimension: string;
}

interface WorkoutFiltersProps {
  selectedTags: string[];
  onChange: (tags: string[]) => void;
  availableTags: WorkoutTag[];
}

const DIMENSION_LABELS: Record<string, string> = {
  fisiologico: "Fisiológico",
  estructura: "Estructura",
  contexto: "Contexto",
  enfoque: "Enfoque",
};

const DIMENSION_ORDER = ["fisiologico", "estructura", "contexto", "enfoque"];

function groupByDimension(tags: WorkoutTag[]): Map<string, WorkoutTag[]> {
  const map = new Map<string, WorkoutTag[]>();
  for (const dim of DIMENSION_ORDER) {
    map.set(dim, []);
  }
  for (const tag of tags) {
    const bucket = map.get(tag.dimension);
    if (bucket) {
      bucket.push(tag);
    } else {
      // unknown dimension — add bucket
      map.set(tag.dimension, [tag]);
    }
  }
  // Remove empty buckets
  for (const [key, val] of map.entries()) {
    if (val.length === 0) map.delete(key);
  }
  return map;
}

function DimensionAccordion({
  dimension,
  tags,
  selectedTags,
  onToggle,
}: {
  dimension: string;
  tags: WorkoutTag[];
  selectedTags: string[];
  onToggle: (code: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const hasActive = tags.some((t) => selectedTags.includes(t.code));

  return (
    <div className="rounded-md border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center justify-between px-2.5 py-2 text-left text-xs font-medium transition-colors pointer-coarse:min-h-11 hover:bg-muted/40",
          hasActive && "text-primary",
        )}
        aria-expanded={open}
      >
        <span className="flex items-center gap-1.5">
          {DIMENSION_LABELS[dimension] ?? dimension}
          {hasActive ? (
            <span className="font-mono tabular-nums text-xs text-primary">
              ({tags.filter((t) => selectedTags.includes(t.code)).length})
            </span>
          ) : null}
        </span>
        {open ? (
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
        )}
      </button>
      {open ? (
        <div className="flex flex-wrap gap-1 px-2.5 pb-2.5 pt-0 pointer-coarse:gap-1.5">
          {tags.map((tag) => {
            const active = selectedTags.includes(tag.code);
            return (
              <button
                key={tag.code}
                type="button"
                onClick={() => onToggle(tag.code)}
                aria-pressed={active}
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium transition-colors pointer-coarse:min-h-11 pointer-coarse:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  active
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted-foreground hover:border-accent/50 hover:text-foreground",
                )}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Multi-select tag filter panel, grouped by dimension in accordion sections.
 *
 * Usage:
 *   <WorkoutFilters
 *     availableTags={tags}
 *     selectedTags={selectedTagCodes}
 *     onChange={setSelectedTagCodes}
 *   />
 */
export function WorkoutFilters({
  selectedTags,
  onChange,
  availableTags,
}: WorkoutFiltersProps) {
  const grouped = React.useMemo(
    () => groupByDimension(availableTags),
    [availableTags],
  );

  const handleToggle = React.useCallback(
    (code: string) => {
      if (selectedTags.includes(code)) {
        onChange(selectedTags.filter((t) => t !== code));
      } else {
        onChange([...selectedTags, code]);
      }
    },
    [selectedTags, onChange],
  );

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Filtrar por tags
        </span>
        {selectedTags.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange([])}
            className="h-6 gap-1 px-1.5 text-xs pointer-coarse:h-11"
            aria-label="Limpiar filtros de tags"
          >
            <X className="size-3" aria-hidden="true" />
            Limpiar
          </Button>
        ) : null}
      </div>
      {Array.from(grouped.entries()).map(([dimension, tags]) => (
        <DimensionAccordion
          key={dimension}
          dimension={dimension}
          tags={tags}
          selectedTags={selectedTags}
          onToggle={handleToggle}
        />
      ))}
    </div>
  );
}
