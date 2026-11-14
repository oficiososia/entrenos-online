"use client";

/**
 * use-tabla-en-vivo.ts — LA suscripción en vivo de la app (Supabase Realtime,
 * `postgres_changes`), una para todas las tablas que se escuchan: el chat
 * 1-a-1 (`use-messages-realtime.ts`, `coach_athlete_messages`) y el chat del
 * grupo (`components/grupos/chat/`, `grupo_chat_mensajes`).
 *
 * QUÉ HACE: abre un canal sobre `tabla` (con un `filtro` de servidor opcional,
 * p. ej. `group_id=eq.<id>`) y llama a `alCambiar` con cada fila que entra o
 * cambia, ya leída con `leer`. Nunca sondea.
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
 *
 * EL CLIENTE, DIFERIDO (14-nov-2026): se importa al suscribir (`cargarCliente`),
 * no arriba del fichero, para que no viaje en el JS inicial de la pantalla. Es
 * el MISMO fichero en las dos apps (`entrenos-online/components/messages/` y
 * `entrenos-atleta/components/coach-chat/`, lo vigila `espejo-nexo.test.ts`).
 */

import * as React from "react";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * El cliente de Supabase del navegador (con Realtime, ~240 kB sin comprimir)
 * se carga DESPUÉS de pintar, al montar la suscripción: lo que se ve al abrir
 * el chat llega en el HTML (en Nexo, también las fotos, firmadas en el
 * servidor). Antes viajaba en el JS inicial de la pantalla del chat.
 */
const cargarCliente = () => import("@/lib/supabase/client").then((m) => m.createClient());

export type RealtimeStatus = "connecting" | "live" | "off";

export interface OpcionesDeTablaEnVivo<T> {
  tabla: string;
  /** Filtro de servidor de Realtime («columna=eq.valor»). Estrecha, no protege: protege la RLS. */
  filtro?: string;
  /** De la fila cruda al tipo; `null` = se ignora. */
  leer: (fila: unknown) => T | null;
  /** Se llama con cada fila nueva o modificada, ya leída. */
  alCambiar: (valor: T) => void;
  /** Permite apagarlo (p.ej. si la feature no está disponible o la pestaña está oculta). */
  enabled?: boolean;
}

export function useTablaEnVivo<T>({
  tabla,
  filtro,
  leer,
  alCambiar,
  enabled = true,
}: OpcionesDeTablaEnVivo<T>): RealtimeStatus {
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
  const topic = `${tabla}:${filtro ?? "todo"}:${React.useId()}`;

  // El callback se guarda en una ref para que cambiar de conversación (que
  // cambia la identidad de `onMessage`) NO derribe y reabra el websocket.
  const handlerRef = React.useRef(alCambiar);
  const leerRef = React.useRef(leer);
  React.useEffect(() => {
    handlerRef.current = alCambiar;
    leerRef.current = leer;
  }, [alCambiar, leer]);

  React.useEffect(() => {
    if (!enabled) return;

    let supabase: SupabaseClient | null = null;
    let channel: ReturnType<SupabaseClient["channel"]> | null = null;
    let cancelled = false;

    void (async () => {
      supabase = await cargarCliente();
      if (cancelled) return;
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
          { event: "*", schema: "public", table: tabla, ...(filtro ? { filter: filtro } : {}) },
          (payload) => {
            const valor = leerRef.current(payload.new);
            if (valor) handlerRef.current(valor);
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
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [enabled, topic, tabla, filtro]);

  if (!enabled) return "off";
  return connected ? "live" : "connecting";
}
