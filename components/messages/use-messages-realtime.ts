"use client";

/**
 * use-messages-realtime.ts — la PRIMERA suscripción en vivo de este producto.
 *
 * QUÉ HACE: abre un canal de Supabase Realtime sobre `coach_athlete_messages` y
 * llama a `onMessage` con cada fila que entra o cambia.
 *
 * SEGURIDAD — por qué no lleva filtro por atleta. Realtime evalúa las policies
 * de SELECT con el JWT de quien se suscribe antes de entregar nada: el coach
 * solo recibe eventos de SUS atletas y el atleta solo los de su canal. Añadir
 * un `filter` aquí sería un estrechamiento de comodidad, no de seguridad, y
 * obligaría a re-suscribirse cada vez que el coach cambia de conversación —
 * justo lo que hace que estas suscripciones se caigan en silencio.
 *
 * SE ESCUCHAN INSERT **Y** UPDATE. El INSERT es el mensaje nuevo; el UPDATE es
 * `read_at`, que es lo que apaga el badge cuando el atleta lee desde la app
 * hermana. Sin el segundo, el coach vería "1 sin leer" para siempre en una
 * conversación que el atleta ya abrió.
 *
 * DEGRADACIÓN: si la conexión no se establece (websocket bloqueado, tabla sin
 * publicar) el hook no lanza ni reintenta en bucle — informa por `status` y la
 * pantalla sigue funcionando exactamente como antes del tiempo real: los datos
 * se ven al cargar y al enviar. Un buzón que no parpadea es peor que uno que
 * revienta, pero mucho mejor que uno que se cuelga.
 */

import * as React from "react";

import { createClient } from "@/lib/supabase/client";
import { parseMessageRow, type CoachAthleteMessage } from "@/lib/messages/types";

export type RealtimeStatus = "connecting" | "live" | "off";

interface UseMessagesRealtimeOptions {
  /** Se llama con cada fila nueva o modificada, ya normalizada. */
  onMessage: (message: CoachAthleteMessage) => void;
  /** Permite apagarlo (p.ej. si la feature no está disponible). */
  enabled?: boolean;
}

export function useMessagesRealtime({
  onMessage,
  enabled = true,
}: UseMessagesRealtimeOptions): RealtimeStatus {
  // Solo se guarda si el websocket está conectado; el estado que se devuelve se
  // DERIVA de eso y de `enabled`. Así el único `setState` sale del callback de
  // `.subscribe()` —que es la notificación de un sistema externo, para lo que
  // sirven los efectos— y no del cuerpo del efecto, que provocaría renders en
  // cascada.
  const [connected, setConnected] = React.useState(false);

  /**
   * Nombre de canal ÚNICO por instancia del hook.
   *
   * `createBrowserClient` devuelve un cliente COMPARTIDO, así que todas las
   * suscripciones viajan por el mismo websocket, donde los canales se
   * identifican por su topic. Con un nombre fijo, dos suscripciones vivas a la
   * vez —lo que pasa en cada montaje doble de StrictMode en desarrollo, y
   * también si algún día hubiera dos superficies escuchando— colisionan en el
   * mismo topic y la segunda se queda colgada en "joining" para siempre.
   *
   * `useId` es estable entre renders y distinto por instancia, que es
   * exactamente lo que hace falta.
   */
  const topic = `coach-athlete-messages:${React.useId()}`;

  // El callback se guarda en una ref para que cambiar de conversación (que
  // cambia la identidad de `onMessage`) NO derribe y reabra el websocket.
  const handlerRef = React.useRef(onMessage);
  React.useEffect(() => {
    handlerRef.current = onMessage;
  }, [onMessage]);

  React.useEffect(() => {
    if (!enabled) return;

    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    void (async () => {
      /**
       * EL TOKEN, ANTES DE SUSCRIBIR. Este paso no es opcional y su ausencia
       * falla de la peor manera posible: en SILENCIO.
       *
       * Realtime evalúa la RLS con el JWT del SOCKET, no con el de las
       * peticiones HTTP. Si el socket sigue con la anon key, el canal se une
       * igual —`subscribe` responde `SUBSCRIBED`, el indicador se pone en
       * verde— pero la RLS no deja pasar NI UNA fila, así que no llega nunca
       * nada y todo parece funcionar. Verificado así en local: SUBSCRIBED y
       * cero eventos hasta añadir esta llamada.
       *
       * `getSession()` primero porque `createBrowserClient` restaura la sesión
       * desde cookies de forma asíncrona: sin esperarla, `setAuth()` puede
       * correr cuando todavía no hay token que coger.
       */
      await supabase.auth.getSession();
      if (cancelled) return;
      await supabase.realtime.setAuth();
      if (cancelled) return;

      channel = supabase
        .channel(topic)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "coach_athlete_messages",
          },
          (payload) => {
            const message = parseMessageRow(payload.new);
            if (message) handlerRef.current(message);
          },
        )
        .subscribe((state) => {
          // CHANNEL_ERROR / TIMED_OUT / CLOSED apagan el indicador: se deja de
          // prometer tiempo real. No se reintenta a mano — el cliente de
          // Supabase ya reconecta solo, y un bucle propio encima añade ruido.
          setConnected(state === "SUBSCRIBED");
        });
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled, topic]);

  if (!enabled) return "off";
  return connected ? "live" : "connecting";
}
