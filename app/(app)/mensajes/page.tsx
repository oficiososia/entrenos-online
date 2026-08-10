import { PageHeader } from "@/components/layout/page-header";
import { MessagesInbox } from "@/components/messages/messages-inbox";
import { InboxSummaryErrorBanner } from "@/components/messages/inbox-summary-error-banner";
import { totalInboxUnread } from "@/lib/messages/types";

import { fetchInbox } from "./fetch-inbox";

/**
 * `/mensajes` — la BANDEJA del coach.
 *
 * EL HUECO QUE CIERRA: hasta ahora los mensajes existían pero no tenían casa.
 * Para leer uno había que entrar al plan del atleta, encontrar la sesión y abrir
 * su sheet; el pill del dashboard decía "3 atletas con mensajes sin leer" y no
 * llevaba a ninguna parte. Aquí está todo lo que te han escrito, ordenado por
 * lo que reclama respuesta.
 *
 * Server component fino: compone la bandeja y delega el resto en el cliente,
 * que es donde vive el tiempo real.
 */
export default async function MensajesPage() {
  const { entries, summaryReadError } = await fetchInbox();
  const unread = totalInboxUnread(entries);

  return (
    // `flex-1 min-h-0`: la bandeja ocupa el alto que queda bajo el header y
    // deja que scrolleen las columnas de dentro, no la página. `min-h-0` es lo
    // que permite encoger a un hijo flex (sin él, el hilo empuja y desborda).
    <div className="flex min-h-0 flex-1 flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Mensajes"
        description={
          unread > 0
            ? `${unread} sin leer · ${entries.length} ${entries.length === 1 ? "atleta" : "atletas"}`
            : `Conversaciones con tus ${entries.length} ${entries.length === 1 ? "atleta" : "atletas"}`
        }
      />
      {summaryReadError ? <InboxSummaryErrorBanner /> : null}
      <MessagesInbox initialEntries={entries} />
    </div>
  );
}
