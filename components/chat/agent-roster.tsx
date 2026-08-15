import * as React from "react";

import { AgentAvatar } from "@/components/domain/agent-avatar";
import { allAgentIdentities } from "@/lib/ai/agent-identity";

/**
 * PRESENTACIÓN DEL EQUIPO — el estado vacío del chat dice quién hay dentro
 * antes de que el coach escriba nada.
 *
 * El copiloto no es "una IA": son varios especialistas que se turnan según lo
 * que pidas. Si eso solo se descubre leyendo la firma de una respuesta ya
 * escrita, el reparto parece un capricho. Aquí se enseña el reparto entero,
 * con la misma cara y el mismo color con los que luego firman.
 *
 * Se deriva de `allAgentIdentities()`: un agente nuevo aparece aquí solo.
 */
export function AgentRoster({ className }: { className?: string }) {
  const agents = allAgentIdentities();

  return (
    <ul className={className}>
      {agents.map((agent) => (
        <li
          key={agent.id}
          className="flex items-start gap-2.5 rounded-md border border-border bg-background px-3 py-2 text-left"
        >
          <AgentAvatar identity={agent} size="sm" className="mt-0.5" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs font-semibold text-foreground">
              {agent.shortName}
            </span>
            <span className="text-[11px] leading-snug text-muted-foreground">
              {agent.tagline}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
