"use server"

/**
 * Server actions del constructor de sesiones: listar las periodizaciones de un
 * atleta (getPeriodizationsForAthlete), crear una sesión con sus segmentos
 * (createSession) y crearla y asignarla a una fecha (createAndAssignSession).
 *
 * Las llaman components/sessions/session-builder.tsx y lib/ai/library-write-tools.ts.
 */

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { requireCoach } from "@/lib/auth"
import { apuntarCambioAMano } from "@/lib/temporada/ultimos-cambios-queries"
import {
  createAndAssignSessionSchema,
  createSessionSchema,
  type CreateAndAssignSessionInput,
  type CreateSessionInput,
} from "@/lib/schemas/sessions"
import { totalDurationSeconds } from "@/lib/sessions/duration"
import type {
  SessionSegmentInsert,
} from "@/lib/sessions/types"
import {
  fetchPeriodizationsByAthleteId,
  type PeriodizationOption,
} from "@/lib/periodization/queries"
import { firstZodMessage } from "@/lib/schemas"
import { refrescarTemporada } from "@/lib/temporada/refrescar"

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string }

/* -------------------------------------------------------------------------- */
/* getPeriodizationsForAthlete — for the AssignSheet cascade selector         */
/* -------------------------------------------------------------------------- */

/**
 * Returns periodizations (with mesocycles and microcycles) for the given
 * athlete. Called from the client side when the coach selects an athlete in
 * the "Guardar y asignar" sheet.
 */
export async function getPeriodizationsForAthlete(
  athleteId: string,
): Promise<PeriodizationOption[]> {
  await requireCoach();
  if (!athleteId) return []
  try {
    return await fetchPeriodizationsByAthleteId(athleteId)
  } catch (err) {
    console.error("[getPeriodizationsForAthlete]", err)
    return []
  }
}

/* -------------------------------------------------------------------------- */
/* createSession                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Crea una sesión completa (`workout_sessions` + N `session_segments`).
 *
 * Atomicidad: no existe RPC todavía, por lo que se hace en dos pasos. Si el
 * segundo paso falla, se borra la sesión recién creada (best-effort rollback).
 * El borrado en cascada (`ON DELETE CASCADE`) limpia cualquier segmento que
 * sí se hubiese llegado a insertar.
 */
export async function createSession(
  input: CreateSessionInput,
): Promise<ActionResult<{ session_id: string }>> {
  const parsed = createSessionSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) }
  }
  const data = parsed.data

  const user = await requireCoach()
  const supabase = await createClient()

  const total = totalDurationSeconds(data.segments)

  const { data: created, error: insertErr } = await supabase
    .from("workout_sessions")
    .insert({
      name: data.name,
      discipline_id: data.discipline_id,
      level_id: data.level_id ?? null,
      kind: "session",
      owner_user_id: user.id,
      notes: data.notes ?? null,
      total_duration_estimate_s: total > 0 ? total : null,
    })
    .select("id")
    .single()

  if (insertErr || !created) {
    console.error("[createSession] insert workout_sessions", insertErr)
    return {
      ok: false,
      error: "No hemos podido crear la sesión.",
    }
  }

  const segmentRows: SessionSegmentInsert[] = data.segments.map((s) => ({
    session_id: created.id,
    position: s.position,
    segment_kind: s.segment_kind,
    workout_id: s.workout_id ?? null,
    custom_description: s.custom_description ?? null,
    duration_seconds: s.duration_seconds ?? null,
    volume_meters: s.volume_meters ?? null,
    notes: s.notes ?? null,
  }))

  const { error: segErr } = await supabase
    .from("session_segments")
    .insert(segmentRows)

  if (segErr) {
    console.error("[createSession] insert session_segments", segErr)
    // Best-effort rollback: borra la sesión recién creada (CASCADE limpia
    // los segmentos parciales).
    await supabase.from("workout_sessions").delete().eq("id", created.id)
    return {
      ok: false,
      error: "No hemos podido guardar las partes de la sesión.",
    }
  }

  revalidatePath("/library", "page")
  revalidatePath("/sessions", "page")
  return { ok: true, data: { session_id: created.id } }
}

/* -------------------------------------------------------------------------- */
/* createAndAssignSession                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Crea la sesión y, a continuación, una `workout_assignments` enlazada al
 * microciclo y la fecha indicados. Si la asignación falla, deja la sesión
 * creada (utilizable desde la biblioteca) y devuelve un error.
 */
export async function createAndAssignSession(
  input: CreateAndAssignSessionInput,
): Promise<ActionResult<{ session_id: string; assignment_id: string }>> {
  await requireCoach();
  const parsed = createAndAssignSessionSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) }
  }
  const data = parsed.data

  // Re-usamos `createSession` (validación + insert) para no duplicar lógica.
  const sessionResult = await createSession({
    name: data.name,
    discipline_id: data.discipline_id,
    level_id: data.level_id ?? null,
    notes: data.notes ?? null,
    segments: data.segments,
  })

  if (!sessionResult.ok) {
    return sessionResult
  }
  const sessionId = sessionResult.data?.session_id
  if (!sessionId) {
    return { ok: false, error: "Sesión creada sin ID — estado inconsistente." }
  }

  const supabase = await createClient()
  // «Últimos cambios» (M5): crear la sesión en el calendario es un cambio a mano.
  await apuntarCambioAMano(supabase, { microcycleId: data.microcycle_id })
  const { data: assignment, error: assignErr } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: data.microcycle_id,
      scheduled_date: data.scheduled_date,
      session_id: sessionId,
      status: "planned",
      // Autoría del entrenador: la semana pasa a ser suya y el motor se la
      // salta (semanas-del-entrenador.ts). Misma marca que assignSession.
      is_manual_override: true,
    })
    .select("id, microcycles ( mesocycles ( periodization_id ) )")
    .single()

  if (assignErr || !assignment) {
    console.error("[createAndAssignSession] insert assignment", assignErr)
    return {
      ok: false,
      error:
        "Hemos guardado la sesión, pero no hemos podido asignarla al calendario.",
    }
  }

  const nested = assignment as unknown as {
    id: string
    microcycles: {
      mesocycles: { periodization_id: string } | null
    } | null
  }
  const periodizationId = nested.microcycles?.mesocycles?.periodization_id
  if (periodizationId) refrescarTemporada()
  revalidatePath("/library", "page")
  revalidatePath("/sessions", "page")

  return {
    ok: true,
    data: { session_id: sessionId, assignment_id: nested.id },
  }
}
