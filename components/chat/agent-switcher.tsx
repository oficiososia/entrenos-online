"use client";

import * as React from "react";
import { Check, ChevronDown, Wand2 } from "lucide-react";

import {
  AGENT_ICONS,
  AGENT_ICON_FALLBACK,
  AgentAvatar,
} from "@/components/domain/agent-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  allAgentIdentities,
  resolveAgentIdentity,
  type AgentId,
} from "@/lib/ai/agent-identity";
import { cn } from "@/lib/utils";

/**
 * BARRA DE AGENTE — responde a "¿quién me está contestando?" ANTES de
 * escribir, no después de leer la respuesta.
 *
 * Dos estados que se leen en la misma línea:
 *  - AUTOMÁTICO (por defecto): el orquestador enruta cada turno. La barra
 *    enseña quién respondió el ÚLTIMO turno, que es la mejor pista de quién
 *    va a responder el siguiente.
 *  - FIJADO: el coach eligió agente a mano. El router se salta y responde ese
 *    hasta que lo suelte. Es la respuesta a "cómo cambio de agente": antes no
 *    había forma — el enrutado era 100 % automático y mudo.
 */

interface AgentSwitcherProps {
  /** Agente que respondió el último turno (o el que está respondiendo ahora). */
  activeAgentId: string | null;
  /** Agente fijado a mano. `null` = automático. */
  pinnedAgentId: AgentId | null;
  onPinnedChange: (id: AgentId | null) => void;
  /** Hay un turno en curso: la barra lo dice con el nombre correcto. */
  streaming?: boolean;
  className?: string;
}

export function AgentSwitcher({
  activeAgentId,
  pinnedAgentId,
  onPinnedChange,
  streaming = false,
  className,
}: AgentSwitcherProps) {
  const agents = React.useMemo(() => allAgentIdentities(), []);
  // El fijado manda sobre el último que respondió: es lo que va a pasar ahora.
  const shownId = pinnedAgentId ?? activeAgentId;
  const shown = resolveAgentIdentity(shownId);

  const status = streaming
    ? "respondiendo ahora"
    : pinnedAgentId
      ? "fijado por ti"
      : shown
        ? "respondió el último turno"
        : "elige el agente o deja que enrute solo";

  return (
    <div
      data-testid="agent-switcher"
      className={cn(
        "flex shrink-0 items-center gap-2 border-b border-border bg-card/40 px-3 py-1.5",
        className,
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="h-8 min-w-0 gap-2 px-1.5"
              aria-label={
                shown
                  ? `Agente: ${shown.name}. Cambiar de agente`
                  : "Elegir agente"
              }
            >
              {shown ? (
                <AgentAvatar identity={shown} size="sm" pulsing={streaming} />
              ) : (
                <Wand2 className="size-4 text-muted-foreground" aria-hidden />
              )}
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span className="truncate text-xs font-semibold text-foreground">
                  {shown ? shown.shortName : "Automático"}
                </span>
                <span className="truncate text-[10px] font-normal text-muted-foreground">
                  {status}
                </span>
              </span>
              <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
            </Button>
          }
        />
        <DropdownMenuContent align="start" className="w-80">
          {/* OJO: `DropdownMenuLabel` es `Menu.GroupLabel` de Base UI y PETA si
              no cuelga de un `Menu.Group` ("MenuGroupContext is missing" →
              error boundary y pantalla de «Algo fue mal»). Cazado en vivo con
              Playwright: ni tsc ni los tests lo veían. Toda etiqueta va dentro
              de su `DropdownMenuGroup`. */}
          <DropdownMenuGroup>
            <DropdownMenuLabel>Quién responde</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => onPinnedChange(null)}>
              <Wand2 className="size-4 shrink-0 opacity-70" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium">Automático</span>
                <span className="text-xs text-muted-foreground">
                  El orquestador elige el agente en cada turno.
                </span>
              </span>
              {pinnedAgentId === null && (
                <Check className="size-4 shrink-0 text-primary" aria-hidden />
              )}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Fijar un agente</DropdownMenuLabel>
            {agents.map((agent) => {
              const Icon = agent.icon
                ? AGENT_ICONS[agent.icon]
                : AGENT_ICON_FALLBACK;
              const pinned = pinnedAgentId === agent.id;
              return (
                <DropdownMenuItem
                  key={agent.id}
                  onClick={() => onPinnedChange(pinned ? null : (agent.id as AgentId))}
                  className={cn(pinned && "bg-muted")}
                >
                  <Icon
                    className={cn("size-4 shrink-0", agent.accent.ink)}
                    aria-hidden
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium">{agent.shortName}</span>
                    <span className="text-xs text-muted-foreground">
                      {agent.tagline}
                    </span>
                  </span>
                  {pinned && (
                    <Check className="size-4 shrink-0 text-primary" aria-hidden />
                  )}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {pinnedAgentId ? (
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto h-7 shrink-0 text-xs"
          onClick={() => onPinnedChange(null)}
        >
          Soltar
        </Button>
      ) : null}
    </div>
  );
}
