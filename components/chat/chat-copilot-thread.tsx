"use client";

import * as React from "react";

import { ChatThread } from "@/components/chat/chat-thread";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { PlanningChatContext } from "@/lib/ai/planning-context";

interface ChatCopilotThreadProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  /** Contexto que la pantalla SÍ conoce (ver `/chat/[id]/page.tsx`). */
  planningContext: PlanningChatContext;
}

/**
 * Envoltorio de cliente del hilo de `/chat` cuyo único trabajo es mandar el
 * CONTEXTO en cada POST a `/api/chat`.
 *
 * Existe porque `getExtraBody` es una función y una página de servidor no puede
 * pasársela a un componente de cliente. Mismo patrón que
 * `components/library/library-copilot-panel.tsx` y
 * `components/periodization/planning-copilot-panel.tsx`, las dos superficies
 * que sí arrancaban con contexto.
 *
 * Sin esto, `/api/chat` caía en la rama por defecto (agente de planificación
 * SIN atleta y SIN metodología) y el copiloto razonaba a ciegas: ahora sabe que
 * no hay atleta fijado y pregunta a cuál se refiere.
 */
export function ChatCopilotThread({
  conversationId,
  initialMessages,
  planningContext,
}: ChatCopilotThreadProps) {
  const getExtraBody = React.useCallback(
    () => ({ planningContext }),
    [planningContext],
  );

  return (
    <ChatThread
      // key fuerza REMONTAR al cambiar de conversación: sin esto, el estado
      // interno del hilo (historial) persiste y se envía como contexto del
      // modelo en el 1er turno de la conversación "nueva" (F8). Mismo patrón
      // que library-copilot-panel.
      key={conversationId}
      conversationId={conversationId}
      initialMessages={initialMessages}
      getExtraBody={getExtraBody}
    />
  );
}
