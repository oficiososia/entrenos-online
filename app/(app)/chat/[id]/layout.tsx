import * as React from "react";

import { requireUser } from "@/lib/auth";
import {
  fetchChatConversationTitle,
  UNTITLED_CHAT_CONVERSATION_LABEL,
} from "@/lib/ai/chat-conversation";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

interface ChatIdLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

/**
 * Migaja de pan del segmento `[id]` — resuelta AQUÍ, en el layout (Server
 * Component), no en la page.
 *
 * Mismo patrón que `app/(app)/periodization/[id]/layout.tsx` (la plantilla
 * oficial — léela primero): antes el título solo llegaba a `Breadcrumbs` vía
 * `<SetBreadcrumbLabel>` incrustado al final del JSX de la page. Eso falla
 * estructuralmente: si la page falla o el cliente aún no ha hidratado, el
 * registro nunca ocurre y la migaja cae al fallback de `labelFor()` — el
 * uuid crudo en la cabecera. Un layout corre en el servidor antes que la
 * page, así que sobrevive a que esta última falle.
 *
 * Usa `fetchChatConversationTitle` (SELECT de `title`), no la query completa
 * de la page — esa trae todos los mensajes y el roster de atletas del coach.
 *
 * OJO título vacío: una conversación recién creada no tiene título hasta que
 * la IA lo genera tras el primer intercambio (`title: null`, columna
 * nullable). A diferencia del plan/atleta/bloque, aquí "existe pero sin
 * nombre" es un estado NORMAL y frecuente, no un caso raro — así que, a
 * diferencia del resto de layouts de este lote, SIEMPRE se registra una
 * etiqueta cuando la conversación existe, con `UNTITLED_CHAT_CONVERSATION_LABEL`
 * ("Conversación sin título", el mismo texto que ya usan `ChatSidebar` y
 * `ChatHeader`) como fallback. Nunca el uuid.
 *
 * Si la conversación no existe o no es visible (RLS), no se registra ninguna
 * etiqueta: la migaja cae al fallback `OPAQUE_ID` de
 * `components/layout/breadcrumbs.tsx` ("—").
 */
export default async function ChatIdLayout({
  children,
  params,
}: ChatIdLayoutProps) {
  await requireUser();
  const { id } = await params;
  const conversation = await fetchChatConversationTitle(id);

  return (
    <>
      {conversation ? (
        <SetBreadcrumbLabel
          label={conversation.title?.trim() || UNTITLED_CHAT_CONVERSATION_LABEL}
          href={`/chat/${id}`}
        />
      ) : null}
      {children}
    </>
  );
}
