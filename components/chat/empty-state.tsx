"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";

import { AgentRoster } from "@/components/chat/agent-roster";

/**
 * Empty state del chat: presenta QUIÉN hay dentro (el reparto de agentes) y
 * muestra cuatro starter prompts clickables. Al pulsar uno, se invoca `onPick`
 * con el texto del prompt para que el thread lo cargue en el composer.
 */

export const STARTER_PROMPTS: readonly string[] = [
  "Genera la semana de Miguel del 1 al 7 de junio del microciclo activo cumpliendo el target de horas",
  "Sugiéreme una sesión de natación Z6 que no haya hecho en los últimos 14 días",
  "Para Miguel este lunes mete un Z4 de carrera de 1 hora",
  "¿Cómo va la semana de Miguel?",
] as const;

interface EmptyStateProps {
  onPick: (prompt: string) => void;
}

export function ChatEmptyState({ onPick }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-6 rounded-md border border-dashed border-border bg-card/40 px-6 py-10 text-center">
      <div className="flex flex-col items-center gap-2">
        <div className="rounded-full bg-muted p-3">
          <Sparkles
            className="size-5 text-muted-foreground"
            aria-hidden
          />
        </div>
        <p className="text-base font-medium text-foreground">
          ¿Qué quieres planificar hoy?
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          Responde el especialista que toque según lo que pidas. Puedes fijar
          uno a mano arriba, en la barra del hilo.
        </p>
      </div>

      <AgentRoster className="grid w-full max-w-xl gap-2 sm:grid-cols-3" />

      <div className="flex w-full max-w-xl flex-col gap-2">
        <p className="text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Para empezar
        </p>
        <ul className="flex w-full flex-col gap-2">
        {STARTER_PROMPTS.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              onClick={() => onPick(prompt)}
              className="group flex w-full items-start gap-2 rounded-md border border-border bg-background px-3 py-2 text-left text-sm text-foreground transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Sparkles
                className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
                aria-hidden
              />
              <span className="text-sm leading-snug">{prompt}</span>
            </button>
          </li>
        ))}
        </ul>
      </div>
    </div>
  );
}
