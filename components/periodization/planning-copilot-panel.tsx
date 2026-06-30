"use client";

import * as React from "react";
import { PanelRightClose, Sparkles } from "lucide-react";

import { ChatThread, type ChatThreadApi } from "@/components/chat/chat-thread";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { PlanningChatContext } from "@/lib/ai/planning-context";

interface PlanningCopilotPanelProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  /** UUID del atleta — viene del Server Component padre. */
  athleteId: string;
  /** Nombre legible del atleta (evita tool call adicional). */
  athleteName: string;
  /** UUID de la periodización. */
  periodizationId: string;
  /** Microciclo activo al momento de cargar la página. */
  initialMicrocycleId?: string;
  /** Código de la fase del mesociclo activo (p.ej. "base"). */
  currentPhase?: string;
  /**
   * Llamado cuando el coach hace clic en el botón de colapso. Lo inyecta
   * PlanningPageShell vía cloneElement (no se pasa desde el Server Component,
   * porque una función no puede serializarse server -> client).
   */
  onCollapse?: () => void;
}

export function PlanningCopilotPanel({
  conversationId,
  initialMessages,
  athleteId,
  athleteName,
  periodizationId,
  initialMicrocycleId,
  currentPhase,
  onCollapse,
}: PlanningCopilotPanelProps) {
  const apiRef = React.useRef<ChatThreadApi | null>(null);

  // El contexto es fijo al cargar la página (microcycleId no cambia al scrollear).
  // En V2 se puede añadir un selector de microciclo en el panel.
  const context: PlanningChatContext = React.useMemo(
    () => ({
      athleteId,
      athleteName,
      periodizationId,
      microcycleId: initialMicrocycleId,
      currentPhase,
    }),
    [athleteId, athleteName, periodizationId, initialMicrocycleId, currentPhase],
  );

  const getExtraBody = React.useCallback(
    () => ({ planningContext: context }),
    [context],
  );

  const handleApiReady = React.useCallback((api: ChatThreadApi) => {
    apiRef.current = api;
  }, []);

  const quickActions = React.useMemo(
    () => [
      {
        label: "Planifícame esta semana",
        prompt: `Planifica los entrenamientos de esta semana para ${athleteName}. Usa el microciclo activo y la metodología del atleta.`,
      },
      {
        label: "Analiza el microciclo",
        prompt: `Analiza el microciclo activo de ${athleteName}: carga, distribución de zonas, y coherencia con la fase actual.`,
      },
      {
        label: "¿Qué falta esta fase?",
        prompt: `Dime qué tipo de entrenamientos faltan o están infrarrepresentados en la fase actual de ${athleteName}.`,
      },
      {
        label: "Ajustar volumen",
        prompt: `Quiero ajustar el volumen de una o varias semanas para ${athleteName}. Explícame el impacto y propón el cambio.`,
      },
      {
        label: "Cambiar tipo de semana",
        prompt: `Quiero cambiar el tipo de una semana (recuperación, carga, impacto, ajuste) para ${athleteName}. Dime cómo afecta a horas y TSS.`,
      },
    ],
    [athleteName],
  );

  return (
    <div className="flex h-full flex-col border-l bg-card/30">
      {/* Cabecera */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <span className="shrink-0">Copiloto</span>
          <Badge variant="secondary" className="truncate font-normal">
            {athleteName}
            {currentPhase ? ` · ${currentPhase}` : ""}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          onClick={onCollapse}
          aria-label="Ocultar copiloto"
          title="Ocultar copiloto"
        >
          <PanelRightClose className="size-4" />
        </Button>
      </div>

      {/* Quick actions */}
      <div className="flex shrink-0 flex-wrap gap-1.5 border-b px-3 py-2">
        {quickActions.map((action) => (
          <Button
            key={action.label}
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => apiRef.current?.send(action.prompt)}
          >
            {action.label}
          </Button>
        ))}
      </div>

      {/* Chat */}
      <div className="flex min-h-0 flex-1 flex-col">
        <ChatThread
          conversationId={conversationId}
          initialMessages={initialMessages}
          getExtraBody={getExtraBody}
          onApiReady={handleApiReady}
        />
      </div>
    </div>
  );
}
