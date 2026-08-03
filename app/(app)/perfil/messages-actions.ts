"use server"

/**
 * messages-actions.ts (`/perfil`) — el ATLETA escribe y marca leído, SOLO por
 * el contrato SQL.
 *
 * Estas dos actions son el consumidor-testigo del contrato con la app hermana
 * (spec §5.4/§5.5): llaman a las MISMAS dos RPCs SECURITY DEFINER
 * (`athlete_post_message`, `athlete_mark_thread_read`) que llamará
 * `entrenos-atleta`, y a nada más. No tocan `lib/messages/mutations.ts` (esa
 * es la superficie del COACH, por policy) ni ninguna tabla directamente.
 *
 * La identidad NO viaja desde el cliente: `fetchCurrentAthlete()` resuelve el
 * atleta del usuario autenticado (`athletes.user_id = auth.uid()`) y ese es el
 * `p_athlete_id` que se manda — la propia RPC lo vuelve a verificar antes de
 * escribir. Dos cinturones, ninguno dependiente del navegador.
 */

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { createClient } from "@/lib/supabase/server"
import { fetchCurrentAthlete } from "@/lib/athletes/current-athlete"
import {
  athleteMarkThreadRead,
  athletePostMessage,
} from "@/lib/messages/athlete-rpc"
import { firstMessageIssue, messageBodySchema } from "@/lib/messages/schemas"

const assignmentIdSchema = z.string().uuid().nullable()

export type SelfMessageActionResult = { ok: true } | { ok: false; error: string }

const NO_ATHLETE = "No tienes perfil de atleta asociado a tu cuenta."

/** El atleta responde en el hilo de una de sus sesiones. */
export async function postSelfMessage(input: {
  assignmentId: string | null
  body: string
}): Promise<SelfMessageActionResult> {
  const athlete = await fetchCurrentAthlete()
  if (!athlete) return { ok: false, error: NO_ATHLETE }

  const idCheck = assignmentIdSchema.safeParse(input.assignmentId)
  if (!idCheck.success) return { ok: false, error: "Sesión inválida." }
  const bodyCheck = messageBodySchema.safeParse(input.body)
  if (!bodyCheck.success) {
    return { ok: false, error: firstMessageIssue(bodyCheck.error) }
  }

  const supabase = await createClient()
  const result = await athletePostMessage(supabase, {
    athleteId: athlete.id,
    assignmentId: idCheck.data,
    body: bodyCheck.data,
  })
  if (!result.ok) return result

  revalidatePath("/perfil", "page")
  return { ok: true }
}

/**
 * Marca leído un hilo al ABRIRLO (mismo criterio que el sheet del coach: sin
 * clic explícito). `assignmentId: null` = el hilo suelto de F2, no todo el
 * canal.
 */
export async function markSelfThreadRead(
  assignmentId: string | null,
): Promise<SelfMessageActionResult> {
  const athlete = await fetchCurrentAthlete()
  if (!athlete) return { ok: false, error: NO_ATHLETE }

  const idCheck = assignmentIdSchema.safeParse(assignmentId)
  if (!idCheck.success) return { ok: false, error: "Sesión inválida." }

  const supabase = await createClient()
  const result = await athleteMarkThreadRead(supabase, {
    athleteId: athlete.id,
    assignmentId: idCheck.data,
  })
  if (!result.ok) return result

  // Solo se revalida si se apagó algo: abrir un hilo ya leído no debe
  // recalcular la página.
  if (result.marked > 0) revalidatePath("/perfil", "page")
  return { ok: true }
}
