"use server";

/**
 * Server actions del selector de hilos del copiloto de biblioteca: listar, crear y
 * cargar hilos (superficie `library`). Delegan en lib/ai/library-conversation.ts;
 * renombrar y borrar un hilo se hace con las actions del chat general.
 *
 * Las llama components/library/library-workspace.tsx.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";

import {
  createLibraryThread,
  loadLibraryThread,
  listLibraryThreads,
  type LibraryConversation,
  type LibraryThreadSummary,
} from "@/lib/ai/library-conversation";
import type { ActionResult } from "@/app/(app)/periodization/copilot-card-actions";

/**
 * Actions del selector de hilos del copiloto de biblioteca. Comparten la lógica
 * de scope con lib/ai/library-conversation.ts (superficie `library`) y reutilizan
 * el contrato ActionResult del chat general. La gestión de renombrar/borrar de un
 * hilo concreto se delega a las actions del chat general (renameConversation /
 * deleteConversation), que ya operan por id sin distinguir superficie.
 */

const idSchema = z.object({ id: z.string().uuid() });

/** Lista los hilos de biblioteca del usuario (más reciente primero). */
export async function listLibraryThreadsAction(): Promise<
  ActionResult<{ threads: LibraryThreadSummary[] }>
> {
  await requireCoach();
  try {
    const threads = await listLibraryThreads();
    return { ok: true, threads };
  } catch (err) {
    console.error("[listLibraryThreadsAction]", err);
    return { ok: false, error: "No hemos podido cargar los hilos." };
  }
}

/**
 * Crea un nuevo hilo de biblioteca vacío y devuelve su id + la lista refrescada
 * de hilos para que el cliente lo active sin recargar.
 */
export async function createLibraryThreadAction(): Promise<
  ActionResult<{ conversationId: string; threads: LibraryThreadSummary[] }>
> {
  await requireCoach();
  try {
    const conversationId = await createLibraryThread();
    const threads = await listLibraryThreads();
    return { ok: true, conversationId, threads };
  } catch (err) {
    console.error("[createLibraryThreadAction]", err);
    return { ok: false, error: "No hemos podido crear la conversación." };
  }
}

/**
 * Carga los mensajes de un hilo de biblioteca concreto (al cambiar de hilo en el
 * selector). Valida pertenencia y superficie en el server.
 */
export async function loadLibraryThreadAction(
  id: string,
): Promise<ActionResult<{ conversation: LibraryConversation }>> {
  await requireCoach();
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) {
    return { ok: false, error: "ID no válido." };
  }
  try {
    const conversation = await loadLibraryThread(parsed.data.id);
    if (!conversation) {
      return { ok: false, error: "Hilo no encontrado." };
    }
    return { ok: true, conversation };
  } catch (err) {
    console.error("[loadLibraryThreadAction]", err);
    return { ok: false, error: "No hemos podido cargar el hilo." };
  }
}
