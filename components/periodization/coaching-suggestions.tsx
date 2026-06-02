import * as React from "react";
import {
  CircleAlert,
  Info,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type {
  CoachingSuggestion,
  SuggestionSeverity,
} from "@/lib/coaching/principles";
import type { MicrocycleSuggestions } from "@/lib/coaching/analysis-queries";

interface CoachingSuggestionsPanelProps {
  microcycles: MicrocycleSuggestions[];
}

/**
 * Panel de sugerencias del motor de fundamentos científicos (E7). Server
 * component: recibe la lista ya analizada y la pinta agrupada por microciclo.
 *
 * - Icono por severidad (Lucide): Info / TriangleAlert / CircleAlert.
 * - Color por severidad vía tokens del tema (muted-foreground / accent /
 *   destructive), nunca colores hardcodeados.
 * - Cada sugerencia muestra título, detalle y la fuente científica en pequeño.
 *
 * Si no hay sugerencias se muestra un estado vacío positivo (plan coherente).
 */
export function CoachingSuggestionsPanel({
  microcycles,
}: CoachingSuggestionsPanelProps) {
  const total = microcycles.reduce(
    (acc, m) => acc + m.suggestions.length,
    0,
  );

  return (
    <section
      aria-labelledby="coaching-suggestions-heading"
      className="rounded-md border border-border bg-card p-3"
    >
      <div className="mb-3 flex items-center gap-2">
        <Sparkles className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2
          id="coaching-suggestions-heading"
          className="text-sm font-semibold text-foreground"
        >
          Sugerencias de entrenamiento
        </h2>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {total > 0 ? `${total} avisos` : "sin avisos"}
        </span>
      </div>

      {total === 0 ? (
        <p className="text-xs text-muted-foreground">
          El plan es coherente con los fundamentos de polarización 80/20,
          sobrecarga progresiva, especificidad y recuperación. No se detectan
          desviaciones reseñables.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {microcycles.map((mc) => (
            <li key={mc.microcycleId} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Semana del {formatShortDate(mc.weekStart)}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                  {mc.phaseName}
                </span>
              </div>
              <ul className="flex flex-col gap-1.5">
                {mc.suggestions.map((s) => (
                  <SuggestionRow key={s.id} suggestion={s} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Fila de sugerencia                                                         */
/* -------------------------------------------------------------------------- */

interface SeverityStyle {
  icon: LucideIcon;
  /** Clase de color del icono (token del tema). */
  iconClass: string;
  /** Texto accesible del nivel de severidad. */
  label: string;
}

const SEVERITY: Record<SuggestionSeverity, SeverityStyle> = {
  info: {
    icon: Info,
    iconClass: "text-muted-foreground",
    label: "Información",
  },
  warn: {
    icon: TriangleAlert,
    iconClass: "text-accent",
    label: "Advertencia",
  },
  alert: {
    icon: CircleAlert,
    iconClass: "text-destructive",
    label: "Alerta",
  },
};

function SuggestionRow({ suggestion }: { suggestion: CoachingSuggestion }) {
  const style = SEVERITY[suggestion.severity];
  const Icon = style.icon;

  return (
    <li className="flex gap-2 rounded border border-border bg-background p-2">
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", style.iconClass)}
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-xs font-medium text-foreground">
          <span className="sr-only">{style.label}: </span>
          {suggestion.title}
        </p>
        <p className="text-xs text-muted-foreground">{suggestion.detail}</p>
        <p className="text-[10px] italic text-muted-foreground/80">
          Fuente: {suggestion.source}
        </p>
      </div>
    </li>
  );
}
