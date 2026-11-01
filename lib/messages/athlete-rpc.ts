import "server-only";

/**
 * athlete-rpc.ts — EL CONTRATO del lado ATLETA, y nada más.
 *
 * El atleta NO tiene policy de INSERT ni de UPDATE sobre
 * `coach_athlete_messages`: su única superficie de escritura son las dos RPCs
 * SECURITY DEFINER de la migración 20260803170000
 * (`athlete_post_message`, `athlete_mark_thread_read`). Es el mismo patrón que
 * `athlete_propose_threshold` y `athlete_log_assignment`, y por las mismas tres
 * razones (precedente, superficie más estrecha, no alimentar la cascada RLS).
 *
 * ESTE FICHERO ES DELIBERADAMENTE FINO. La app hermana (`entrenos-atleta`,
 * misma BD) llama a las MISMAS dos RPCs sin importar una sola línea de este
 * repo: el contrato es SQL, no TypeScript. Lo que hay aquí es el
 * consumidor-testigo del contrato para `/perfil` — si esta capa basta para que
 * el atleta lea y escriba desde este repo, basta también allí (spec §5.5).
 *
 * Por eso NO se reusa `mutations.ts`: aquello escribe por policy de coach. Si
 * un día alguien "unificara" ambos caminos, el atleta acabaría escribiendo por
 * una superficie que su rol no tiene — y `/perfil` dejaría de probar nada.
 */

import { isMissingRelationError } from "@/lib/periodization/validation-queue";
import type { MessageAttachment } from "@/lib/messages/attachments";
import { normalizeMessageBody } from "@/lib/messages/types";

export interface RpcSupabaseLike {
  // `PromiseLike` y no `Promise`: el builder de postgrest-js es THENABLE pero
  // no una Promise completa (no tiene `catch`/`finally`), así que exigir
  // `Promise` haría que el cliente real no encajara en este tipo.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<any>;
}

/** Mensaje al atleta cuando la BD todavía no tiene la feature aplicada. */
export const ATHLETE_MESSAGES_UNAVAILABLE =
  "Los mensajes con tu entrenador estarán disponibles tras la próxima actualización.";

export type AthletePostResult =
  | { ok: true; messageId: string }
  | { ok: false; error: string };

export type AthleteMarkReadResult =
  | { ok: true; marked: number }
  | { ok: false; error: string };

/** Una función SECURITY DEFINER que aún no existe responde 42883 (o PGRST202
 *  desde PostgREST); se trata igual que la tabla ausente: feature no
 *  desplegada, mensaje legible, cero excepciones. */
function isMissingFunctionError(error: { code: string; message: string }): boolean {
  if (error.code === "42883" || error.code === "PGRST202") return true;
  return /function .* does not exist|could not find the function/i.test(error.message);
}

function unavailable(
  error: { code?: string | null; message?: string | null } | null,
): boolean {
  if (!error) return false;
  const normalized = { code: error.code ?? "", message: error.message ?? "" };
  return isMissingFunctionError(normalized) || isMissingRelationError(normalized);
}

/**
 * El ATLETA escribe en su canal. `assignmentId` es obligatorio en F0 — lo
 * exige la propia RPC, no esta capa: cuando F2 relaje esa línea en SQL, este
 * wrapper ya lo soporta sin tocarse (por eso el parámetro es nullable).
 */
export async function athletePostMessage(
  supabase: RpcSupabaseLike,
  input: {
    athleteId: string;
    assignmentId: string | null;
    body: string;
    /** Foto o audio ya subido a `chat-adjuntos`; con él `body` puede ir vacío.
     *  Los `p_attachment_*` solo viajan si hay adjunto, así la llamada de
     *  siempre no cambia (migración 20261101120000: parámetros con default). */
    attachment?: MessageAttachment | null;
  },
): Promise<AthletePostResult> {
  const { data, error } = await supabase.rpc("athlete_post_message", {
    p_athlete_id: input.athleteId,
    p_body: normalizeMessageBody(input.body),
    p_assignment_id: input.assignmentId,
    ...(input.attachment
      ? {
          p_attachment_path: input.attachment.path,
          p_attachment_kind: input.attachment.kind,
          p_attachment_mime: input.attachment.mime,
          p_attachment_bytes: input.attachment.bytes,
          p_attachment_duration_s: input.attachment.durationS,
        }
      : {}),
  });

  if (error) {
    if (unavailable(error)) return { ok: false, error: ATHLETE_MESSAGES_UNAVAILABLE };
    console.error("[athletePostMessage]", error);
    return { ok: false, error: "No hemos podido enviar el mensaje." };
  }
  return { ok: true, messageId: String(data ?? "") };
}

/**
 * El ATLETA marca leído un hilo (`assignmentId: null` = el hilo suelto de F2,
 * NO "todo el canal": se lee hilo a hilo). Devuelve cuántas filas marcó.
 */
export async function athleteMarkThreadRead(
  supabase: RpcSupabaseLike,
  input: { athleteId: string; assignmentId: string | null },
): Promise<AthleteMarkReadResult> {
  const { data, error } = await supabase.rpc("athlete_mark_thread_read", {
    p_athlete_id: input.athleteId,
    p_assignment_id: input.assignmentId,
  });

  if (error) {
    if (unavailable(error)) return { ok: false, error: ATHLETE_MESSAGES_UNAVAILABLE };
    console.error("[athleteMarkThreadRead]", error);
    return { ok: false, error: "No hemos podido marcar la conversación como leída." };
  }
  return { ok: true, marked: Number(data ?? 0) };
}

/**
 * El ATLETA marca leído TODO su canal de una vez (`athlete_mark_channel_read`,
 * migración 20260808120000).
 *
 * Complementa —no sustituye— a `athleteMarkThreadRead`: aquella se lee hilo a
 * hilo y es contrato vivo con `entrenos-atleta`. Esta es para la vista
 * UNIFICADA, donde el atleta ve anclados y sueltos juntos y dejar el badge
 * encendido tras leerlo todo sería mentir.
 */
export async function athleteMarkChannelRead(
  supabase: RpcSupabaseLike,
  input: { athleteId: string },
): Promise<AthleteMarkReadResult> {
  const { data, error } = await supabase.rpc("athlete_mark_channel_read", {
    p_athlete_id: input.athleteId,
  });

  if (error) {
    if (unavailable(error)) return { ok: false, error: ATHLETE_MESSAGES_UNAVAILABLE };
    console.error("[athleteMarkChannelRead]", error);
    return { ok: false, error: "No hemos podido marcar la conversación como leída." };
  }
  return { ok: true, marked: Number(data ?? 0) };
}
