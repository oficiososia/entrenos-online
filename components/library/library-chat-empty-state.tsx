"use client";

import * as React from "react";
import { BookOpen, Layers, Sparkles, Timer } from "lucide-react";

import { AgentRoster } from "@/components/chat/agent-roster";

/**
 * Empty state del chat en la biblioteca. Presenta el reparto de agentes (aquí
 * es donde vive Swim Pro y donde el relevo entre agentes ocurre de verdad, así
 * que decirlo antes de escribir importa) y muestra starters orientados a crear
 * y revisar contenido de biblioteca (bloques, sesiones, escaleras), en lugar
 * de los starters genéricos de planificación de atletas.
 */

interface LibraryStarterPrompt {
  icon: React.ReactNode;
  label: string;
  prompt: string;
}

const LIBRARY_STARTER_PROMPTS: LibraryStarterPrompt[] = [
  {
    icon: <Layers className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />,
    label: "Crea un entreno de Z6 de carrera para todos los niveles",
    prompt: "Crea un entreno de Z6 de carrera para todos los niveles",
  },
  {
    icon: <Sparkles className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />,
    label: "Diséñame un bloque de natación de umbral (Z4) para todos los niveles",
    prompt: "Diséñame un bloque de natación de umbral (Z4) para todos los niveles",
  },
  {
    icon: <BookOpen className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />,
    label: "Estructura los entrenos que tengo sin parsear",
    prompt: "Estructura los entrenos que tengo sin parsear",
  },
  {
    icon: <Timer className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />,
    label: "Crea un calentamiento de ciclismo de 15'",
    prompt: "Crea un calentamiento de ciclismo de 15'",
  },
];

interface LibraryChatEmptyStateProps {
  onPick: (prompt: string) => void;
}

export function LibraryChatEmptyState({ onPick }: LibraryChatEmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-6 rounded-md border border-dashed border-border bg-card/40 px-6 py-10 text-center">
      <div className="flex flex-col items-center gap-2">
        <div className="rounded-full bg-muted p-3">
          <BookOpen className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <p className="text-base font-medium text-foreground">
          ¿Qué quieres crear o revisar?
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          Si pides natación responde Swim Pro; el resto lo lleva Biblioteca.
          Puedes fijar uno a mano en la barra de arriba.
        </p>
      </div>

      <AgentRoster className="grid w-full max-w-xl gap-2" />

      <ul className="flex w-full max-w-xl flex-col gap-2">
        {LIBRARY_STARTER_PROMPTS.map((item) => (
          <li key={item.prompt}>
            <button
              type="button"
              onClick={() => onPick(item.prompt)}
              className="touch-target group flex w-full items-start gap-2 rounded-md border border-border bg-background px-3 py-2 text-left text-sm text-foreground transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.icon}
              <span className="text-sm leading-snug">{item.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
