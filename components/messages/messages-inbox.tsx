"use client";

/**
 * messages-inbox.tsx — la bandeja completa: lista + conversación + tiempo real.
 *
 * Es el único componente con ESTADO de esta pantalla; la lista, el hilo y el
 * compositor son presentacionales. Aquí viven las cuatro decisiones que hacen
 * que se comporte como un buzón:
 *
 *  1. Al ABRIR una conversación se marca leída (misma decisión que el sheet del
 *     plan: automático, sin clic). Aquí es más defendible todavía — en la
 *     bandeja se abre algo para leerlo.
 *  2. El tiempo real actualiza LOS DOS sitios: el hilo abierto y los contadores
 *     de la lista. Un mensaje que entra en otra conversación tiene que encender
 *     su badge sin robarle el foco al coach.
 *  3. Enviar refresca desde el servidor en vez de pintar optimista. El canal es
 *     append-only y el `id` lo pone la BD: inventar una burbuja local obligaría
 *     a reconciliarla después con la que llega por realtime.
 *  4. Si la feature no está disponible (tabla sin aplicar), se dice — no se
 *     pinta un hilo vacío que se leería como "no os habéis hablado nunca".
 *
 * LOS CHATS DE GRUPO (11-nov-2026, `docs/specs/grupo-chat/DISENO.md`) van
 * arriba en la misma lista (`GruposDeLaBandeja`); al elegir uno, la columna
 * de la conversación es `ChatDelGrupo` (con su propio tiempo real y lo
 * fijado). Un atleta y un grupo no se eligen a la vez.
 */

import * as React from "react";
import { ArrowLeft, Megaphone, MessagesSquare, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MessageAttachment } from "@/lib/messages/attachments";
import {
  totalInboxUnread,
  upsertMessage,
  type CoachAthleteMessage,
  type InboxEntry,
} from "@/lib/messages/types";
import {
  draftReply,
  fetchChannel,
  markChannelRead,
  postToChannel,
  refreshInbox,
  type ChannelPayload,
} from "@/app/(app)/mensajes/actions";

import { BroadcastDialog } from "./broadcast-dialog";
import { ChannelComposer } from "./channel-composer";
import { ChannelThread } from "./channel-thread";
import { InboxList } from "./inbox-list";
import { useMessagesRealtime } from "./use-messages-realtime";
import { useTablaEnVivo } from "./use-tabla-en-vivo";
import { ChatDelGrupo } from "@/components/grupos/chat/chat-del-grupo";
import { GruposDeLaBandeja } from "@/components/grupos/chat/grupos-de-la-bandeja";
import { noLeidosDeGruposAction } from "@/app/(app)/mensajes/grupo-chat-actions";
import type { GrupoDeLaBandeja } from "@/lib/grupo-chat/bandeja-queries";

interface MessagesInboxProps {
  initialEntries: InboxEntry[];
  /** Los chats de grupo del entrenador (vacío si no tiene grupos o falta la migración). */
  grupos?: GrupoDeLaBandeja[];
  /** `?grupo=<id>`: abrir ese chat de grupo al entrar (desde la pestaña Comunidad). */
  grupoInicial?: string | null;
  /** Lo que abre la barra de la lista (el interruptor de atletas de prueba). */
  inicioDeLaBarra?: React.ReactNode;
}

export function MessagesInbox({ initialEntries, grupos: gruposIniciales = [], grupoInicial = null, inicioDeLaBarra = null }: MessagesInboxProps) {
  const [entries, setEntries] = React.useState<InboxEntry[]>(initialEntries);
  const [selectedId, setSelectedIdRaw] = React.useState<string | null>(null);
  const [grupos, setGrupos] = React.useState<GrupoDeLaBandeja[]>(gruposIniciales);
  const [grupoId, setGrupoIdRaw] = React.useState<string | null>(
    grupoInicial && gruposIniciales.some((g) => g.groupId === grupoInicial) ? grupoInicial : null,
  );
  // Un atleta y un grupo no se eligen a la vez.
  const setSelectedId = React.useCallback((id: string | null) => {
    setSelectedIdRaw(id);
    if (id) setGrupoIdRaw(null);
  }, []);
  const setGrupoId = React.useCallback((id: string | null) => {
    setGrupoIdRaw(id);
    if (id) setSelectedIdRaw(null);
  }, []);
  const refrescarGrupos = React.useCallback(async () => {
    try {
      const nl = await noLeidosDeGruposAction();
      setGrupos((gs) => gs.map((g) => ({ ...g, noLeidos: nl[g.groupId] ?? 0 })));
    } catch (error) {
      console.error("[MessagesInbox] noLeidosDeGrupos", error);
    }
  }, []);
  const [channel, setChannel] = React.useState<ChannelPayload | null>(null);
  const [loadingChannel, setLoadingChannel] = React.useState(false);
  const [unavailable, setUnavailable] = React.useState(false);
  const [broadcastOpen, setBroadcastOpen] = React.useState(false);

  const selected = entries.find((e) => e.athleteId === selectedId) ?? null;
  const unreadTotal = totalInboxUnread(entries);

  // La selección viva en una ref: el handler de realtime se registra una vez y
  // no debe capturar un `selectedId` viejo.
  const selectedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  const reloadInbox = React.useCallback(async () => {
    try {
      setEntries(await refreshInbox());
    } catch (error) {
      // Un refresco fallido no debe vaciar la bandeja que el coach ya ve.
      console.error("[MessagesInbox] refreshInbox", error);
    }
  }, []);

  /** Abre una conversación: carga el canal y lo marca leído. */
  const openChannel = React.useCallback(
    async (athleteId: string) => {
      setSelectedId(athleteId);
      setLoadingChannel(true);
      setChannel(null);
      try {
        const payload = await fetchChannel(athleteId);
        if (payload === null) {
          setUnavailable(true);
          return;
        }
        setUnavailable(false);
        setChannel(payload);

        // Marcar leído solo si había algo que apagar: evita un UPDATE por cada
        // clic en la lista.
        const entry = entries.find((e) => e.athleteId === athleteId);
        if (entry && entry.unreadCount > 0) {
          await markChannelRead(athleteId);
          await reloadInbox();
        }
      } finally {
        setLoadingChannel(false);
      }
    },
    [entries, reloadInbox, setSelectedId],
  );

  /* ---------------------------------------------------------------------- */
  /* Tiempo real                                                             */
  /* ---------------------------------------------------------------------- */

  const handleRealtime = React.useCallback(
    (message: CoachAthleteMessage) => {
      // ¿Es de la conversación abierta? Entra en el hilo sin recargar.
      if (message.athlete_id === selectedRef.current) {
        setChannel((prev) =>
          prev
            ? { ...prev, messages: upsertMessage(prev.messages, message) }
            : prev,
        );
        // Lo que llega mientras el coach mira la conversación se da por leído:
        // si no, el badge se encendería justo delante de sus ojos.
        if (message.sender_role === "athlete") {
          void markChannelRead(message.athlete_id).then(reloadInbox);
          return;
        }
      }
      // Cualquier otro caso solo mueve contadores: los recalcula el servidor,
      // que es quien sabe de no-leídos (aquí no llega el estado de lectura de
      // los mensajes viejos).
      void reloadInbox();
    },
    [reloadInbox],
  );

  // Los no leídos de los grupos, en vivo (la RLS solo entrega los de SUS grupos).
  const leerSenal = React.useCallback((fila: unknown) => (fila && typeof fila === "object" ? true : null), []);
  const alCambiarGrupo = React.useCallback(() => void refrescarGrupos(), [refrescarGrupos]);
  useTablaEnVivo({ tabla: "grupo_chat_mensajes", leer: leerSenal, alCambiar: alCambiarGrupo, enabled: grupos.length > 0 });

  const realtimeStatus = useMessagesRealtime({
    onMessage: handleRealtime,
    enabled: !unavailable,
  });

  /* ---------------------------------------------------------------------- */
  /* Escritura                                                               */
  /* ---------------------------------------------------------------------- */

  async function handleSend(
    body: string,
    assignmentId: string | null,
    attachment: MessageAttachment | null,
  ): Promise<string | null> {
    if (!selectedId) return "Elige una conversación.";

    const result = await postToChannel({
      athleteId: selectedId,
      assignmentId,
      body,
      attachment,
    });
    if (!result.ok) return result.error;

    // Relectura desde el servidor: el `id` y el `created_at` los pone la BD.
    const fresh = await fetchChannel(selectedId);
    if (fresh) setChannel(fresh);
    void reloadInbox();
    return null;
  }

  async function handleDraft(assignmentId: string | null): Promise<string | null> {
    if (!selectedId) return null;
    return draftReply({ athleteId: selectedId, assignmentId });
  }

  /* ---------------------------------------------------------------------- */
  /* Render                                                                  */
  /* ---------------------------------------------------------------------- */

  if (unavailable) {
    return (
      <p className="py-8 text-sm text-muted-foreground">
        La mensajería estará disponible tras la próxima actualización.
      </p>
    );
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 gap-4">
        {/* Lista. En móvil desaparece cuando hay conversación abierta: a 390px
            no caben las dos columnas, y partir la pantalla deja ambas inservibles. */}
        <aside
          className={cn(
            "flex min-h-0 w-full flex-col gap-2 sm:w-80 sm:shrink-0",
            selectedId || grupoId ? "hidden sm:flex" : "flex",
          )}
        >
          {/* La barra de la lista, pegada a ella: el interruptor de prueba a
              la izquierda y recargar y «Aviso» a la derecha (antes flotaban
              solos encima de «Grupos» y el interruptor ocupaba la cabecera). */}
          <div className="flex min-h-11 items-center justify-between gap-2 px-1">
            <div className="min-w-0">{inicioDeLaBarra}</div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="pointer-coarse:size-11"
                onClick={() => void reloadInbox()}
                aria-label="Recargar la bandeja"
              >
                <RefreshCw aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="pointer-coarse:min-h-11"
                onClick={() => setBroadcastOpen(true)}
              >
                <Megaphone aria-hidden="true" />
                Aviso
              </Button>
            </div>
          </div>
          {/* «En vivo» es lo normal y no se dice; «conectando» y «caído» no
              son lo mismo, y colapsarlos hace imposible saber si hay que
              recargar. */}
          <span role="status" className={realtimeStatus === "live" ? "sr-only" : "px-1 text-xs text-muted-foreground"}>
            {realtimeStatus === "live"
              ? ""
              : realtimeStatus === "connecting"
                ? "Conectando…"
                : "Sin conexión en vivo: recarga para ver mensajes nuevos"}
          </span>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <GruposDeLaBandeja grupos={grupos} seleccionado={grupoId} onSelect={setGrupoId} />
          {grupos.length > 0 ? <h2 className="mx-4 mb-1.5 text-[13px] text-muted-foreground">Atletas</h2> : null}
          <InboxList
            entries={entries}
            selectedAthleteId={selectedId}
            onSelect={(id) => void openChannel(id)}
          />
          </div>
        </aside>

        {/* Conversación */}
        <section
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-card shadow-tarjeta",
            selectedId || grupoId ? "flex" : "hidden sm:flex",
          )}
        >
          {grupoId ? (
            <ChatDelGrupo key={grupoId} groupId={grupoId} onVolver={() => setGrupoId(null)} onLeido={() => void refrescarGrupos()} />
          ) : !selected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary" aria-hidden="true">
                <MessagesSquare className="size-7" strokeWidth={1.5} />
              </span>
              <div className="flex max-w-xs flex-col gap-1">
                <p className="text-[17px] font-semibold text-foreground">Elige un grupo o un atleta</p>
                <p className="text-sm text-pretty text-muted-foreground">
                  Su conversación se abre aquí. Para escribir a varios a la vez, usa «Aviso».
                </p>
              </div>
            </div>
          ) : (
            <>
              <header className="flex min-h-12 items-center gap-2 border-b px-3 py-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-11 min-w-11 sm:hidden"
                  onClick={() => setSelectedId(null)}
                  aria-label="Volver a la lista"
                >
                  <ArrowLeft aria-hidden="true" />
                </Button>
                <div className="flex min-w-0 flex-col">
                  <h2 className="truncate text-base font-semibold">
                    {selected.athleteName}
                  </h2>
                  {!selected.hasAccount ? (
                    <span className="text-xs text-amber-700 dark:text-amber-400">
                      Sin cuenta vinculada: lo leerá cuando la tenga
                    </span>
                  ) : null}
                </div>
              </header>

              {loadingChannel ? (
                <p className="flex-1 p-4 text-xs text-muted-foreground">
                  Cargando conversación…
                </p>
              ) : (
                <ChannelThread
                  messages={channel?.messages ?? []}
                  cited={channel?.cited ?? {}}
                  viewerRole="coach"
                  className="min-h-0 flex-1"
                />
              )}

              <ChannelComposer
                // Una conversación, un compositor: cambiar de atleta no arrastra
                // el texto ni el adjunto pendiente al canal de otro.
                key={selected.athleteId}
                athleteId={selected.athleteId}
                onSubmit={handleSend}
                citable={channel?.citable ?? []}
                onDraft={handleDraft}
                canBeRead={selected.hasAccount}
                disabled={loadingChannel}
              />
            </>
          )}
        </section>
      </div>

      <BroadcastDialog
        open={broadcastOpen}
        onOpenChange={setBroadcastOpen}
        entries={entries}
        onSent={() => void reloadInbox()}
      />

      <span className="sr-only" aria-live="polite">
        {unreadTotal > 0 ? `${unreadTotal} mensajes sin leer` : "Sin mensajes nuevos"}
      </span>
    </>
  );
}
