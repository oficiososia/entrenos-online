"use client";

import * as React from "react";
import { Activity, CalendarRange, Sparkles, Waves } from "lucide-react";

/**
 * Empty state del copiloto de planificación (`/periodization/{id}`).
 *
 * A diferencia del `<ChatEmptyState>` genérico (components/chat/empty-state.tsx,
 * usado en `/chat/[id]`), este panel SIEMPRE está atado a UN atleta y UN plan
 * concretos — así que los starters citan al atleta REAL del plan (no "Miguel",
 * que es el nombre del coach hardcodeado) y el rango de fechas del microciclo
 * ACTIVO (no una fecha fija stale como "1 al 7 de junio").
 *
 * Ver F3, docs/specs/review-interactiva-entrenador.md.
 */

interface PlanningChatEmptyStateProps {
  /** `first_name` del ATLETA del plan (no el coach). */
  athleteFirstName: string;
  /** "21 jul al 27 jul" del microciclo activo. Si no hay microciclo (plan sin
   *  semanas aún), cae a "esta semana" en vez de mostrar una fecha inventada. */
  weekRangeLabel?: string;
  onPick: (prompt: string) => void;
}

export function PlanningChatEmptyState({
  athleteFirstName,
  weekRangeLabel,
  onPick,
}: PlanningChatEmptyStateProps) {
  const weekPhrase = weekRangeLabel
    ? `del ${weekRangeLabel} del microciclo activo`
    : "de esta semana (microciclo activo)";

  const prompts = React.useMemo(
    () => [
      {
        icon: (
          <CalendarRange
            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
            aria-hidden
          />
        ),
        text: `Genera la semana de ${athleteFirstName} ${weekPhrase} cumpliendo el target de horas`,
      },
      {
        icon: (
          <Waves
            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
            aria-hidden
          />
        ),
        text: "Sugiéreme una sesión de natación Z6 que no haya hecho en los últimos 14 días",
      },
      {
        icon: (
          <Activity
            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
            aria-hidden
          />
        ),
        text: `Para ${athleteFirstName} este lunes mete un Z4 de carrera de 1 hora`,
      },
      {
        icon: (
          <Sparkles
            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
            aria-hidden
          />
        ),
        text: `¿Cómo va la semana de ${athleteFirstName}?`,
      },
    ],
    [athleteFirstName, weekPhrase],
  );

  return (
    <div className="flex flex-col items-center gap-6 rounded-md border border-dashed border-border bg-card/40 px-6 py-10 text-center">
      <div className="flex flex-col items-center gap-2">
        <div className="rounded-full bg-muted p-3">
          <Sparkles className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <p className="text-base font-medium text-foreground">
          ¿Qué quieres planificar hoy?
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          Pídeme propuestas, búsquedas o resúmenes sobre {athleteFirstName}.
          Aquí tienes algunas ideas para empezar:
        </p>
      </div>
      <ul className="flex w-full max-w-xl flex-col gap-2">
        {prompts.map((item) => (
          <li key={item.text}>
            <button
              type="button"
              onClick={() => onPick(item.text)}
              className="group flex w-full items-start gap-2 rounded-md border border-border bg-background px-3 py-2 text-left text-sm text-foreground transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.icon}
              <span className="text-sm leading-snug">{item.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
