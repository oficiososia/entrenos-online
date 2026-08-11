import { Shuffle, Clock, Layers } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/format";
import { EmptyState } from "@/components/empty-states/empty-state";
import { EmptySearch } from "@/components/empty-states/empty-search";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { SessionBlocksSummary } from "@/components/sessions/session-blocks-summary";

import type { TransitionCardData } from "@/lib/library/types";

/**
 * Grid de la pestaña "Transiciones" (bricks) — docs/specs/biblioteca-transiciones/design.md.
 *
 * A diferencia de `LibrarySessionsGrid`/`LibraryTemplatesGrid`, NO agrupa por
 * disciplina: una transición combina dos, así que es una lista plana. Sin
 * `"use client"` — no hay estado local (nada que expandir/colapsar), a
 * diferencia de las secciones colapsables de Sesiones.
 */

interface LibraryTransitionsGridProps {
  cards: TransitionCardData[];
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

// TODO(dead-end): implement open/delete actions — see docs/ui-review/02-biblioteca.md
// y docs/specs/biblioteca-transiciones/design.md. Misma familia de cards que
// LibraryTemplatesGrid/LibrarySessionsGrid: hoy no existe ninguna ruta ni
// sheet de detalle para un `workout_sessions.id` de tipo transición (solo
// /library/blocks/[blockId], que es otra tabla — workout_blocks — y
// /library/celda/[disc]/[zone]/[obj], indexada por coordenada, no por id).
// Adding a real destination requires: a detail page/sheet, a delete server
// action, and a confirmation dialog. Estimated: > 2h.
//
// Hasta entonces: sin Link/onClick y sin hover que sugiera lo contrario
// (verificado en vivo — engram `ux/arreglos-superficie-muerta`). Si se añade
// hover aquí, que sea a la vez que el destino real, no antes.
function TransitionCard({ card }: { card: TransitionCardData }) {
  const duration = formatDuration(card.total_duration_estimate_s);
  return (
    <div
      id={`transition-${card.session_id}`}
      className={cn(
        "flex h-full flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-all scroll-mt-4",
        "border-l-[3px] border-l-violet-500 dark:border-l-violet-400",
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-violet-600 dark:text-violet-400">
          <Shuffle aria-hidden="true" className="size-3" />
          Transición
        </span>
        {card.source === "system" ? (
          <span className="ml-auto inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            De tu histórico
          </span>
        ) : null}
      </div>

      <div>
        <p className="text-[15px] font-semibold leading-snug text-foreground">
          {card.name}
        </p>
        {isDisciplineCode(card.lead_disc_code) ? (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            Arranca en
            <DisciplineBadge
              code={card.lead_disc_code}
              size="sm"
              className="bg-transparent px-0 py-0"
            />
          </p>
        ) : null}
      </div>

      {card.notes ? (
        <p className="line-clamp-2 whitespace-pre-wrap text-[13px] leading-snug text-foreground/80">
          {card.notes}
        </p>
      ) : null}

      <SessionBlocksSummary segments={card.segments} maxVisible={6} />

      <div className="mt-auto flex items-center gap-3 border-t border-border/60 pt-2 text-xs">
        {duration !== "—" ? (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
            <Clock aria-hidden="true" className="size-3 text-muted-foreground" />
            {duration}
          </span>
        ) : (
          <span className="font-mono text-muted-foreground">Sin duración</span>
        )}
        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-muted-foreground">
          <Layers aria-hidden="true" className="size-3" />
          {card.segment_count}{" "}
          {card.segment_count === 1 ? "segmento" : "segmentos"}
        </span>
      </div>
    </div>
  );
}

export function LibraryTransitionsGrid({
  cards,
  total,
  hasActiveFilters,
  clearHref,
}: LibraryTransitionsGridProps) {
  if (total === 0) {
    if (hasActiveFilters) {
      return (
        <EmptySearch
          description="Ninguna transición coincide con los filtros."
          clearHref={clearHref}
        />
      );
    }
    return (
      <EmptyState
        icon={
          <Shuffle
            className="size-8 text-muted-foreground"
            aria-hidden="true"
          />
        }
        title="Aún no hay transiciones"
        description="Bricks: dos disciplinas encadenadas en una sesión (bici→carrera, nado→carrera…) con su fase de cambio en medio."
      />
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {cards.map((c) => (
        <TransitionCard key={c.session_id} card={c} />
      ))}
    </div>
  );
}
