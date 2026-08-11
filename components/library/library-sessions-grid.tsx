"use client";

import * as React from "react";
import { ChevronDown, Clock, Layers } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/format";
import { EmptyState } from "@/components/empty-states/empty-state";
import { EmptySearch } from "@/components/empty-states/empty-search";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { SessionBlocksSummary } from "@/components/sessions/session-blocks-summary";

import type { SessionsByDiscipline, SessionCardData } from "@/lib/library/types";

interface LibrarySessionsGridProps {
  byDiscipline: SessionsByDiscipline[];
  total: number;
  hasActiveFilters: boolean;
  clearHref: string;
}

const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}
function disciplineAccentClass(code: string): string {
  switch (code) {
    case "natacion":
      return "border-l-discipline-natacion";
    case "ciclismo":
      return "border-l-discipline-ciclismo";
    case "carrera":
      return "border-l-discipline-carrera";
    default:
      return "border-l-border";
  }
}

// TODO(dead-end): implement open/delete actions — see docs/ui-review/02-biblioteca.md
// Adding these requires: a detail page at /library/sessions/[sessionId], a
// deleteSession server action in app/(app)/library/actions.ts, and a
// confirmation dialog. The card component itself would need to become interactive
// (clickable link + action menu). Estimated: > 2h.
//
// Hasta entonces: sin Link/onClick y sin hover que sugiera lo contrario
// (verificado en vivo — engram `ux/arreglos-superficie-muerta`). Si se añade
// hover aquí, que sea a la vez que el destino real, no antes.
function SessionCard({ card }: { card: SessionCardData }) {
  const duration = formatDuration(card.total_duration_estimate_s);
  return (
    // `id` = destino del ancla `#session-<id>` con el que las confirmaciones de
    // guardado enlazan a ESTA tarjeta (no existe ficha por sesión todavía):
    // ver `savedSessionHref` en components/chat/swim-session-card.tsx.
    <div
      id={`session-${card.session_id}`}
      className={cn(
        "flex h-full flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-all scroll-mt-4",
        "border-l-[3px]",
        disciplineAccentClass(card.disc_code),
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {isDisciplineCode(card.disc_code) ? (
          <DisciplineBadge code={card.disc_code} size="sm" showLabel={false} />
        ) : null}
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          <Layers aria-hidden="true" className="size-3" />
          {card.segment_count}{" "}
          {card.segment_count === 1 ? "segmento" : "segmentos"}
        </span>
      </div>
      <p className="text-sm font-semibold text-foreground">{card.name}</p>
      {card.notes ? (
        <p className="line-clamp-3 whitespace-pre-wrap font-mono text-[13px] leading-snug text-foreground/80">
          {card.notes}
        </p>
      ) : null}
      <SessionBlocksSummary segments={card.segments} maxVisible={4} />
      <div className="mt-auto flex items-center gap-3 border-t border-border/60 pt-2 text-xs">
        {duration !== "—" ? (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
            <Clock aria-hidden="true" className="size-3 text-muted-foreground" />
            {duration}
          </span>
        ) : (
          <span className="font-mono text-muted-foreground">Sin duración</span>
        )}
      </div>
    </div>
  );
}

function DisciplineSection({
  bucket,
}: {
  bucket: SessionsByDiscipline;
}) {
  const [expanded, setExpanded] = React.useState(true);
  const discCode = bucket.discipline.code;
  const hasBadge = isDisciplineCode(discCode);
  const sectionId = `library-sess-${discCode}`;
  return (
    <section
      aria-label={bucket.discipline.name}
      className="flex flex-col gap-3 rounded-lg border border-border bg-card/30"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={sectionId}
        className={cn(
          "flex w-full items-center gap-3 rounded-t-lg px-4 py-3",
          "transition-colors hover:bg-card/70",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        {hasBadge ? (
          <DisciplineBadge code={discCode as DisciplineCode} size="md" />
        ) : (
          <span className="text-sm font-semibold text-foreground">
            {bucket.discipline.name}
          </span>
        )}
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {bucket.total.toLocaleString("es-ES")}{" "}
          {bucket.total === 1 ? "sesión" : "sesiones"}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "ml-auto size-4 text-muted-foreground transition-transform",
            expanded ? "rotate-0" : "-rotate-90",
          )}
        />
      </button>
      {expanded ? (
        <div
          id={sectionId}
          className="grid grid-cols-1 gap-4 px-4 pb-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
        >
          {bucket.cards.map((c) => (
            <SessionCard key={c.session_id} card={c} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function LibrarySessionsGrid({
  byDiscipline,
  total,
  hasActiveFilters,
  clearHref,
}: LibrarySessionsGridProps) {
  if (total === 0) {
    if (hasActiveFilters) {
      return (
        <EmptySearch
          description="Ninguna sesión coincide con los filtros."
          clearHref={clearHref}
        />
      );
    }
    return (
      <EmptyState
        icon={<Layers className="size-8 text-muted-foreground" aria-hidden="true" />}
        title="Aún no has creado sesiones compuestas"
        description="Combina calentamiento, bloque principal y vuelta a la calma en una sola sesión reutilizable."
        action={{ label: "Crear sesión", href: "/sessions/new" }}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {byDiscipline.map((bucket) => (
        <DisciplineSection key={bucket.discipline.code} bucket={bucket} />
      ))}
    </div>
  );
}
