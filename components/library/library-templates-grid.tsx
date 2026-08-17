"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronDown,
  Clock,
  Flame,
  Inbox,
  Layers,
  Ruler,
  Snowflake,
  Sparkles,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import { EmptySearch } from "@/components/empty-states/empty-search";
import { EmptyState } from "@/components/empty-states/empty-state";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";

import type { TemplatesByDiscipline, TemplateCardData } from "@/lib/library/types";

interface LibraryTemplatesGridProps {
  kind: "warmup" | "cooldown";
  byDiscipline: TemplatesByDiscipline[];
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

// EL DESTINO YA EXISTE (2026-08-14): `/library/piezas/[sessionId]` enseña la
// pieza con sus N series en orden, su procedencia y —si es suya— el editor.
// Durante meses esta card fue deliberadamente NO interactiva porque no había
// adónde ir (engram `ux/arreglos-superficie-muerta`: se quitó incluso el hover
// para no prometer lo que no cumplía). Ahora la promesa se cumple, así que
// vuelven a la vez el `Link` y el hover — nunca uno sin el otro.
function TemplateCard({
  card,
  kind,
}: {
  card: TemplateCardData;
  kind: "warmup" | "cooldown";
}) {
  const Icon = kind === "warmup" ? Flame : Snowflake;
  const label = kind === "warmup" ? "Calentamiento" : "Suave";
  const duration = formatDuration(
    card.total_duration_estimate_s ?? null,
  );
  const volume = formatVolume(card.volume_meters);

  return (
    <Link
      href={`/library/piezas/${card.session_id}`}
      className={cn(
        "relative flex h-full flex-col gap-3 rounded-lg border border-border bg-card p-4",
        "border-l-[3px]",
        disciplineAccentClass(card.disc_code),
        "transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-md",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {isDisciplineCode(card.disc_code) ? (
          <DisciplineBadge code={card.disc_code} size="sm" showLabel={false} />
        ) : null}
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
            kind === "warmup"
              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
              : "bg-sky-500/10 text-sky-600 dark:text-sky-400",
          )}
        >
          <Icon aria-hidden="true" className="size-3" />
          {label}
        </span>
        {card.source === "system" ? (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-accent-foreground"
            title="Plantilla del sistema"
          >
            <Sparkles aria-hidden="true" className="size-3" />
            Plantilla
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground"
            title="Creado por ti"
          >
            Personalizado
          </span>
        )}
        {/* Una pieza puede tener N series (de 2 a 5 en sus 46 recompuestas).
            Decirlo en la card evita que la vista previa —que las une con " · "—
            se lea como una sola serie muy larga. */}
        {card.segment_count > 1 ? (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground"
            title="Series de la pieza"
          >
            <Layers aria-hidden="true" className="size-3" />
            {card.segment_count} series
          </span>
        ) : null}
      </div>

      <p className="text-sm font-semibold text-foreground">{card.name}</p>

      {card.custom_description ? (
        <p className="line-clamp-3 whitespace-pre-wrap font-mono text-sm leading-snug text-foreground/80">
          {card.custom_description}
        </p>
      ) : null}

      <div className="mt-auto flex items-center gap-3 border-t border-border/60 pt-2 text-xs">
        {duration !== "—" ? (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
            <Clock aria-hidden="true" className="size-3 text-muted-foreground" />
            {duration}
          </span>
        ) : null}
        {volume !== "—" ? (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-foreground">
            <Ruler aria-hidden="true" className="size-3 text-muted-foreground" />
            {volume}
          </span>
        ) : null}
        {duration === "—" && volume === "—" ? (
          <span className="font-mono text-muted-foreground">Sin objetivo</span>
        ) : null}
      </div>
    </Link>
  );
}

function DisciplineSection({
  bucket,
  kind,
}: {
  bucket: TemplatesByDiscipline;
  kind: "warmup" | "cooldown";
}) {
  const [expanded, setExpanded] = React.useState(true);
  const discCode = bucket.discipline.code;
  const hasBadge = isDisciplineCode(discCode);
  const sectionId = `library-tpl-${kind}-${discCode}`;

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
          {bucket.total === 1 ? "plantilla" : "plantillas"}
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
            <TemplateCard key={c.session_id} card={c} kind={kind} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function LibraryTemplatesGrid({
  kind,
  byDiscipline,
  total,
  hasActiveFilters,
  clearHref,
}: LibraryTemplatesGridProps) {
  if (total === 0) {
    if (hasActiveFilters) {
      return (
        <EmptySearch
          description="Ninguna plantilla coincide con los filtros."
          clearHref={clearHref}
        />
      );
    }
    const label =
      kind === "warmup" ? "calentamientos" : "vueltas a la calma";
    return (
      <EmptyState
        icon={<Inbox className="size-8 text-muted-foreground" aria-hidden="true" />}
        title={`No hay ${label}`}
        description="Aún no hay plantillas disponibles."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* EL CAMINO DE LA BIBLIOTECA A LOS BLOQUES (2026-08-17).
          Aquí es donde el entrenador mira sus piezas escritas, y hasta hoy
          desde aquí no se podía llegar a ponerlas en ningún sitio: había que
          entrar bloque a bloque. Medido: 52 calentamientos de natación en la
          biblioteca, 4 enganchados a un bloque. */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2">
        <p className="min-w-0 text-sm text-muted-foreground">
          ¿Están puestas en tus bloques?
        </p>
        <Link
          href={`/library/reparto?tipo=${kind === "warmup" ? "calentamiento" : "vuelta"}`}
          className="text-sm font-medium text-primary underline-offset-2 hover:underline"
        >
          Repartirlas a los bloques
        </Link>
      </div>
      {byDiscipline.map((bucket) => (
        <DisciplineSection
          key={bucket.discipline.code}
          bucket={bucket}
          kind={kind}
        />
      ))}
    </div>
  );
}
