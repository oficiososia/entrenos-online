import { requireCoachPage } from "@/lib/auth";
import { leerGruposDeLaBandeja } from "@/lib/grupo-chat/bandeja-queries";
import { createClient } from "@/lib/supabase/server";
import { MessagesInbox } from "@/components/messages/messages-inbox";
import { InboxSummaryErrorBanner } from "@/components/messages/inbox-summary-error-banner";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";
import { totalInboxUnread } from "@/lib/messages/types";

import { fetchInbox } from "./fetch-inbox";
import { CabeceraDeMarca, IslaDeAcciones, clasePastillaMeta } from "@/components/layout/cabecera-de-marca";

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
export default async function MensajesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const coach = await requireCoachPage();
  const params = await searchParams;
  const [{ entries, summaryReadError, includeTest, testAthleteCount }, grupos] = await Promise.all([
    fetchInbox(params),
    createClient().then((s) => leerGruposDeLaBandeja(s, coach.id)),
  ]);
  const grupoInicial = typeof params.grupo === "string" ? params.grupo : null;
  const unread = totalInboxUnread(entries);

  return (
    // `flex-1 min-h-0`: la bandeja ocupa el alto que queda bajo el header y
    // deja que scrolleen las columnas de dentro, no la página. `min-h-0` es lo
    // que permite encoger a un hijo flex (sin él, el hilo empuja y desborda).
    <div className="flex min-h-0 flex-1 flex-col px-4 py-6 sm:px-6">
      <CabeceraDeMarca
        comoH1
        compacta
        titulo="Mensajes"
        className="mb-4"
        acciones={
          <>
            {unread > 0 ? <span className={`${clasePastillaMeta} tabular-nums`}>{unread} sin leer</span> : null}
            <IslaDeAcciones className="px-3">
              <TestAthletesToggle
                includeTest={includeTest}
                testAthleteCount={testAthleteCount}
                className="flex min-h-9 items-center gap-2"
              />
            </IslaDeAcciones>
          </>
        }
      />
      {summaryReadError ? <InboxSummaryErrorBanner /> : null}
      <MessagesInbox
        initialEntries={entries}
        grupos={grupos.estado === "ok" ? grupos.datos : []}
        grupoInicial={grupoInicial}
      />
    </div>
  );
}
