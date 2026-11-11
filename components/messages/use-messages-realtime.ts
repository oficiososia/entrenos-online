"use client";

/**
 * use-messages-realtime.ts — el chat 1-a-1 en vivo: `coach_athlete_messages`
 * con `useTablaEnVivo` (el porqué de cada decisión —token antes de suscribir,
 * topic único, INSERT y UPDATE, degradación— vive allí).
 *
 * SIN filtro por atleta: la RLS ya entrega al coach solo los de SUS atletas, y
 * un filtro obligaría a re-suscribirse al cambiar de conversación.
 */

import { parseMessageRow, type CoachAthleteMessage } from "@/lib/messages/types";

import { useTablaEnVivo, type RealtimeStatus } from "./use-tabla-en-vivo";

export type { RealtimeStatus } from "./use-tabla-en-vivo";

interface UseMessagesRealtimeOptions {
  /** Se llama con cada fila nueva o modificada, ya normalizada. */
  onMessage: (message: CoachAthleteMessage) => void;
  /** Permite apagarlo (p.ej. si la feature no está disponible). */
  enabled?: boolean;
}

export function useMessagesRealtime({ onMessage, enabled = true }: UseMessagesRealtimeOptions): RealtimeStatus {
  return useTablaEnVivo({ tabla: "coach_athlete_messages", leer: parseMessageRow, alCambiar: onMessage, enabled });
}
