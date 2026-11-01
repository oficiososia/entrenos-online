"use server";

/**
 * messages-actions.ts — server actions FINAS del hilo coach<->atleta dentro de
 * un plan (F0 de docs/specs/comunicacion-coach-atleta/spec.md).
 *
 * Mismo reparto que el resto de actions de esta ruta (`actions.ts`,
 * `[id]/day-preferences-actions.ts`): aquí solo auth + zod + revalidación; la
 * lectura y la escritura reales viven en `lib/messages/` (queries.ts /
 * mutations.ts). El `athlete_id` no viaja en la firma A PROPÓSITO: se resuelve
 * en `lib/messages/mutations.ts` desde la asignación, así el canal y el ancla
 * no pueden divergir por un parámetro mal puesto en el cliente.
 *
 * La propiedad la garantizan tres capas encadenadas:
 *   1. `requireCoach()` — hay sesión.
 *   2. La RLS de `workout_assignments` — la asignación solo se resuelve si el
 *      plan es del coach autenticado.
 *   3. Las policies `cam_coach_insert` / `cam_coach_mark_read` — el INSERT
 *      exige `sender_role='coach' and sender_user_id = auth.uid()`, y el
 *      UPDATE solo alcanza filas del atleta.
 *
 * DEPLOY-GATED: con la migración sin aplicar, `fetchThreadForAssignment`
 * devuelve `null` y la sección "Conversación" del sheet no se monta.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchThread } from "@/lib/messages/queries";
import {
  insertMessageAsCoach,
  markThreadReadAsCoach as markReadCore,
  resolveAssignmentAnchor,
} from "@/lib/messages/mutations";
import { firstMessageIssue, messageBodySchema } from "@/lib/messages/schemas";
import type { CoachAthleteMessage } from "@/lib/messages/types";
import { scheduleChatPush } from "@/lib/push/chat-push";

const uuidSchema = z.string().uuid();

export type MessageActionResult = { ok: true } | { ok: false; error: string };

/**
 * Hilo de una asignación tal y como lo ve el coach.
 *
 * `null` = la feature no está disponible (migración sin aplicar) O la lectura
 * falló por un motivo real (57014, conexión…) → el sheet oculta la sección
 * entera en vez de pintar un hilo vacío que se leería como "aquí no habéis
 * hablado".
 *
 * REVISADO (audit/errores-tragados-como-vacio, engram proyecto
 * entrenos-online): las dos causas SÍ deberían distinguirse — un timeout no
 * es lo mismo que "la feature no está desplegada", y hoy el coach no lo nota,
 * ve la sección "Conversación" desaparecer sin más. `fetchThread`
 * (lib/messages/queries.ts) ya distingue INTERNAMENTE para el logging
 * (`isMissingRelationError` — un timeout SÍ hace `console.error`, un 42P01
 * no), pero el valor de retorno no puede llevar esa distinción sin cambiar
 * este contrato — y su único consumidor,
 * `components/periodization/assignment-detail-sheet.tsx`
 * (`ConversationSection`), queda DELIBERADAMENTE fuera de esta ronda de
 * cambios. Un test (`messages-actions.test.ts`, "DEPLOY-GATED... vs error
 * genuino") deja el comportamiento actual explícito y protegido. El
 * gemelo con visibilidad completa SÍ resuelto: `fetchInboxSummary` (misma
 * ronda) en la bandeja `/mensajes`, cuyas pages/componentes sí estaban en
 * alcance.
 */
export async function fetchThreadForAssignment(
  assignmentId: string,
): Promise<CoachAthleteMessage[] | null> {
  await requireCoach();
  if (!uuidSchema.safeParse(assignmentId).success) return null;

  const supabase = await createClient();
  // La RLS de workout_assignments ya acota la asignación al coach dueño: si no
  // se resuelve, no es suya y no hay hilo que enseñar.
  const anchor = await resolveAssignmentAnchor(supabase, assignmentId);
  if (!anchor) return null;

  return fetchThread(supabase, {
    athleteId: anchor.athleteId,
    assignmentId,
  });
}

/** El COACH responde en el hilo de una sesión. */
export async function postMessageAsCoach(input: {
  assignmentId: string;
  body: string;
}): Promise<MessageActionResult> {
  const user = await requireCoach();

  const idCheck = uuidSchema.safeParse(input.assignmentId);
  if (!idCheck.success) return { ok: false, error: "Sesión inválida." };
  const bodyCheck = messageBodySchema.safeParse(input.body);
  if (!bodyCheck.success) {
    return { ok: false, error: firstMessageIssue(bodyCheck.error) };
  }

  const supabase = await createClient();
  const result = await insertMessageAsCoach(supabase, {
    assignmentId: idCheck.data,
    senderUserId: user.id,
    body: bodyCheck.data,
  });

  if (!result.ok) return result;

  // El atleta recibe el aviso en el móvil (Web Push, tras responder; nunca falla
  // el mensaje).
  scheduleChatPush(supabase, {
    athleteIds: [result.athleteId],
    coachUserId: user.id,
    body: bodyCheck.data,
    attachmentKind: null,
  });

  // Misma revalidación best-effort que `updateAssignment`: el plan repinta los
  // puntos de no-leídos sin que el cliente tenga que recargar a mano.
  if (result.periodizationId) {
    revalidatePath(`/periodization/${result.periodizationId}`, "page");
  }
  return { ok: true };
}

/**
 * Marca leído el hilo al ABRIR el sheet (decisión abierta #4 de la spec:
 * automático, sin clic). El coste de un "leído" de más — abrir el sheet para
 * editar el calentamiento también marca — es menor que el de badges que nunca
 * se apagan.
 *
 * Idempotente y silenciosa: si no había nada sin leer, no escribe ni revalida.
 */
export async function markThreadReadAsCoach(
  assignmentId: string,
): Promise<MessageActionResult> {
  await requireCoach();

  const idCheck = uuidSchema.safeParse(assignmentId);
  if (!idCheck.success) return { ok: false, error: "Sesión inválida." };

  const supabase = await createClient();
  const result = await markReadCore(supabase, { assignmentId: idCheck.data });
  if (!result.ok) return result;

  // Solo se revalida si de verdad se apagó algún badge: marcar-leído corre al
  // abrir CUALQUIER sheet, y revalidar el plan entero en cada apertura sería
  // caro a cambio de nada.
  if (result.marked > 0 && result.periodizationId) {
    revalidatePath(`/periodization/${result.periodizationId}`, "page");
  }
  return { ok: true };
}
