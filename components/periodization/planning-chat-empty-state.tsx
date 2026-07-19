"use client";

import * as React from "react";
import {
  Activity,
  CalendarRange,
  ClipboardCheck,
  Flag,
  GitCompare,
  History,
  ListChecks,
  Rocket,
  Sparkles,
  Waves,
} from "lucide-react";

import type { PlanTemporalStatus } from "@/lib/periodization/plan-temporal-state";

/**
 * Empty state del copiloto de planificación (`/periodization/{id}`).
 *
 * A diferencia del `<ChatEmptyState>` genérico (components/chat/empty-state.tsx,
 * usado en `/chat/[id]`), este panel SIEMPRE está atado a UN atleta y UN plan
 * concretos — así que los starters citan al atleta REAL del plan (no "Miguel",
 * que es el nombre del coach hardcodeado) y el rango de fechas del microciclo
 * ACTIVO (no una fecha fija stale como "1 al 7 de junio").
 *
 * Hallazgo #6 (Review 2.0): los starters además son CONSCIENTES DEL ESTADO
 * TEMPORAL del plan (lib/periodization/plan-temporal-state.ts). En un plan
 * TERMINADO, ofrecer "¿Cómo va la semana de X?" es una pregunta condenada a
 * fallar (no hay semana activa); en uno AÚN NO EMPEZADO, "genera la semana
 * del microciclo activo" tampoco tiene sentido. Cada estado ofrece prompts
 * que SÍ pueden responderse:
 *   - finished    → resumen del plan completo, lecciones, plan vs. real.
 *   - not_started → repasar la primera semana, checklist de arranque.
 *   - active      → los starters operativos de siempre.
 *
 * Ver F3 + Hallazgo #6, docs/specs/review-interactiva-entrenador.md.
 */

interface PlanningChatEmptyStateProps {
  /** `first_name` del ATLETA del plan (no el coach). */
  athleteFirstName: string;
  /** "21 jul al 27 jul" del microciclo activo. Si no hay microciclo (plan sin
   *  semanas aún), cae a "esta semana" en vez de mostrar una fecha inventada. */
  weekRangeLabel?: string;
  /**
   * Estado temporal del plan respecto a hoy (Hallazgo #6). Lo calcula el
   * Server Component padre con `planTemporalState()`. Default 'active' para
   * no romper call-sites que aún no lo pasen.
   */
  planStatus?: PlanTemporalStatus;
  /** Fecha de inicio del plan legible ("2 feb 2026") — starters de plan no empezado. */
  planStartLabel?: string;
  /** Fecha de fin del plan legible ("12 abr 2026") — starters/subtítulo de plan terminado. */
  planEndLabel?: string;
  onPick: (prompt: string) => void;
}

interface StarterPrompt {
  icon: React.ReactNode;
  text: string;
}

const ICON_CLASS =
  "mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground";

export function PlanningChatEmptyState({
  athleteFirstName,
  weekRangeLabel,
  planStatus = "active",
  planStartLabel,
  planEndLabel,
  onPick,
}: PlanningChatEmptyStateProps) {
  const weekPhrase = weekRangeLabel
    ? `del ${weekRangeLabel} del microciclo activo`
    : "de esta semana (microciclo activo)";

  const prompts = React.useMemo<StarterPrompt[]>(() => {
    if (planStatus === "finished") {
      // Plan TERMINADO: nada de "esta semana" — mirada retrospectiva.
      return [
        {
          icon: <History className={ICON_CLASS} aria-hidden />,
          text: `Resume cómo fue el plan completo de ${athleteFirstName}`,
        },
        {
          icon: <GitCompare className={ICON_CLASS} aria-hidden />,
          text: `Compara lo planificado vs lo completado por ${athleteFirstName}`,
        },
        {
          icon: <Sparkles className={ICON_CLASS} aria-hidden />,
          text: `¿Qué mejorarías para el próximo bloque de ${athleteFirstName}?`,
        },
        {
          icon: <CalendarRange className={ICON_CLASS} aria-hidden />,
          text: `Resume la última semana del plan de ${athleteFirstName}`,
        },
      ];
    }

    if (planStatus === "not_started") {
      // Plan AÚN NO EMPEZADO: preparar el arranque, no operar la semana.
      return [
        {
          icon: <ListChecks className={ICON_CLASS} aria-hidden />,
          text: `Repasa la primera semana del plan de ${athleteFirstName}`,
        },
        {
          icon: <Rocket className={ICON_CLASS} aria-hidden />,
          text: planStartLabel
            ? `¿Está todo listo para empezar el ${planStartLabel}?`
            : "¿Está todo listo para empezar el plan?",
        },
        {
          icon: <ClipboardCheck className={ICON_CLASS} aria-hidden />,
          text: `Revisa la progresión de carga prevista para ${athleteFirstName}`,
        },
        {
          icon: <Flag className={ICON_CLASS} aria-hidden />,
          text: `¿Qué objetivos tiene cada fase del plan de ${athleteFirstName}?`,
        },
      ];
    }

    // Plan ACTIVO: los starters operativos de siempre (F3).
    return [
      {
        icon: <CalendarRange className={ICON_CLASS} aria-hidden />,
        text: `Genera la semana de ${athleteFirstName} ${weekPhrase} cumpliendo el target de horas`,
      },
      {
        icon: <Waves className={ICON_CLASS} aria-hidden />,
        text: "Sugiéreme una sesión de natación Z6 que no haya hecho en los últimos 14 días",
      },
      {
        icon: <Activity className={ICON_CLASS} aria-hidden />,
        text: `Para ${athleteFirstName} este lunes mete un Z4 de carrera de 1 hora`,
      },
      {
        icon: <Sparkles className={ICON_CLASS} aria-hidden />,
        text: `¿Cómo va la semana de ${athleteFirstName}?`,
      },
    ];
  }, [athleteFirstName, weekPhrase, planStatus, planStartLabel]);

  const heading =
    planStatus === "finished"
      ? "Este plan ya terminó"
      : planStatus === "not_started"
        ? "Este plan aún no ha empezado"
        : "¿Qué quieres planificar hoy?";

  const subtitle =
    planStatus === "finished"
      ? `Terminó${planEndLabel ? ` el ${planEndLabel}` : ""}. Pídeme resúmenes, comparativas o lecciones sobre ${athleteFirstName}. Algunas ideas:`
      : planStatus === "not_started"
        ? `Empieza${planStartLabel ? ` el ${planStartLabel}` : " pronto"}. Pídeme repasos o ajustes previos sobre ${athleteFirstName}. Algunas ideas:`
        : `Pídeme propuestas, búsquedas o resúmenes sobre ${athleteFirstName}. Aquí tienes algunas ideas para empezar:`;

  return (
    <div className="flex flex-col items-center gap-6 rounded-md border border-dashed border-border bg-card/40 px-6 py-10 text-center">
      <div className="flex flex-col items-center gap-2">
        <div className="rounded-full bg-muted p-3">
          <Sparkles className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <p className="text-base font-medium text-foreground">{heading}</p>
        <p className="max-w-md text-sm text-muted-foreground">{subtitle}</p>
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
