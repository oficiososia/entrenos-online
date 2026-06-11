import * as React from "react";
import Link from "next/link";
import { extractDisplayName } from "@/lib/library/display-name";
import { Badge } from "@/components/ui/badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { Clock, Ruler, ChevronRight, Eye } from "lucide-react";
import { DisciplineBadge, type DisciplineCode } from "@/components/domain/discipline-badge";

interface VariationRow {
  id: number;
  description: string;
  variation_index: number;
}

interface WorkoutBlockCardProps {
  block: {
    id: number;
    notes: string | null;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    workouts: VariationRow[];
  };
  discipline?: { code: string; name: string } | null;
}

export function WorkoutBlockCard({ block, discipline }: WorkoutBlockCardProps) {
  const title = extractDisplayName(block.notes, `Bloque #${block.id}`);
  const variations = block.workouts ?? [];
  const hasMultipleVariations = variations.length >= 2;

  // Extract non-title notes (lines after the first line)
  const allNotesLines = block.notes ? block.notes.split("\n") : [];
  const descriptionLines = allNotesLines.slice(1).map(l => l.trim()).filter(Boolean);
  const descriptionText = descriptionLines.join(" ");

  const disciplineCode = discipline?.code as DisciplineCode | undefined;

  const cardContent = (
    <div className="border rounded-lg p-4 bg-card text-card-foreground shadow-sm hover:border-accent transition-colors flex flex-col gap-3 h-full">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5 min-w-0">
          {disciplineCode && (
            <DisciplineBadge code={disciplineCode} size="sm" />
          )}
          <h3 className="font-semibold text-base leading-snug tracking-tight line-clamp-2">{title}</h3>
        </div>
        {hasMultipleVariations && (
          <Badge variant="secondary" className="shrink-0">
            {variations.length} variaciones
          </Badge>
        )}
      </div>
      {descriptionText ? (
        <p className="line-clamp-2 text-xs text-muted-foreground font-mono leading-relaxed">
          {descriptionText}
        </p>
      ) : (
        <p className="text-xs italic text-muted-foreground font-mono">Sin descripción</p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground mt-auto">
        {block.target_duration_seconds && (
          <span className="flex items-center gap-1 font-mono">
            <Clock className="h-3 w-3" />
            {formatDuration(block.target_duration_seconds)}
          </span>
        )}
        {block.target_volume_meters && (
          <span className="flex items-center gap-1 font-mono">
            <Ruler className="h-3 w-3" />
            {formatVolume(block.target_volume_meters)}
          </span>
        )}
      </div>
      <div className="flex justify-end pt-2 border-t text-xs">
        <Link
          href={`/library/blocks/${block.id}`}
          className="flex items-center gap-1 text-primary hover:underline font-medium"
        >
          <Eye className="h-3.5 w-3.5" />
          Ver detalle
        </Link>
      </div>
    </div>
  );

  if (!hasMultipleVariations) {
    return cardContent;
  }

  return (
    <details className="group [&_summary::-webkit-details-marker]:hidden border rounded-lg overflow-hidden bg-card shadow-sm h-full flex flex-col">
      <summary className="flex items-center justify-between cursor-pointer list-none focus:outline-none w-full">
        <div className="flex-1">
          {/* Card header acts as summary but without borders */}
          <div className="p-4 flex flex-col gap-3 hover:bg-muted/40 transition-colors">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5 min-w-0">
                {disciplineCode && (
                  <DisciplineBadge code={disciplineCode} size="sm" />
                )}
                <h3 className="font-semibold text-base leading-snug tracking-tight flex items-center gap-2">
                  <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90 text-muted-foreground shrink-0" />
                  <span className="line-clamp-2">{title}</span>
                </h3>
              </div>
              <Badge variant="secondary" className="shrink-0">
                {variations.length} variaciones
              </Badge>
            </div>
            {descriptionText && (
              <p className="line-clamp-2 text-xs text-muted-foreground font-mono leading-relaxed pl-6">
                {descriptionText}
              </p>
            )}
            <div className="flex items-center gap-4 text-xs text-muted-foreground pl-6 font-mono">
              {block.target_duration_seconds && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDuration(block.target_duration_seconds)}
                </span>
              )}
              {block.target_volume_meters && (
                <span className="flex items-center gap-1">
                  <Ruler className="h-3 w-3" />
                  {formatVolume(block.target_volume_meters)}
                </span>
              )}
            </div>
          </div>
        </div>
      </summary>
      <div className="border-t bg-muted/20 px-4 py-3 space-y-2 text-sm mt-auto w-full group-open:block hidden">
        <div className="text-xs font-semibold text-muted-foreground mb-1">VARIACIONES</div>
        {variations.map((v) => (
          <div key={v.id} className="flex justify-between items-start gap-4 py-1.5 border-b last:border-b-0 border-border/40">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-[10px] bg-muted px-1.5 py-0.5 rounded w-max text-muted-foreground">
                Var {v.variation_index}
              </span>
              <p className="text-xs text-foreground/80">{v.description || "Sin descripción"}</p>
            </div>
          </div>
        ))}
        <div className="flex justify-end pt-2 text-xs">
          <Link
            href={`/library/blocks/${block.id}`}
            className="flex items-center gap-1 text-primary hover:underline font-medium"
          >
            <Eye className="h-3.5 w-3.5" />
            Gestionar variaciones
          </Link>
        </div>
      </div>
    </details>
  );
}
