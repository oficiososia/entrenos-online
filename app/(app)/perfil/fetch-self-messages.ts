import "server-only"

/**
 * fetch-self-messages.ts — la card "Mensajes con tu entrenador" de `/perfil`,
 * leída ÍNTEGRAMENTE por el contrato del atleta (spec §5.5).
 *
 * `/perfil` es superficie real del atleta autenticado en este repo, pero el
 * día a día del atleta vive en la app hermana (`entrenos-atleta`, misma BD).
 * Esta card tiene por eso doble función:
 *
 *   1. Honrar que `/perfil` YA es superficie del atleta aquí.
 *   2. Ser PRUEBA VIVA DEL CONTRATO: consume solo la policy `cam_athlete_read`
 *      y las dos RPCs — cero policies del coach, cero `lib/messages/mutations`.
 *      Si `/perfil` funciona con eso, la app hermana también podrá, y se
 *      comprueba en el mismo repo donde vive la migración sin esperar al otro.
 *
 * Colocado en la ruta (patrón `fetch-self-pmc.ts`), fino: la lectura vive en
 * `lib/messages/queries.ts`; aquí solo se agrupa por ancla y se resuelve el
 * rótulo de cada grupo.
 */

import { createClient } from "@/lib/supabase/server"
import { fetchChannelWindow } from "@/lib/messages/queries"
import { sortThread, type CoachAthleteMessage } from "@/lib/messages/types"

/** Ventana del historial que se pinta en la card. */
export const SELF_MESSAGES_LOOKBACK_DAYS = 30

/** Un hilo del canal, ya rotulado para pintarlo como grupo. */
export interface SelfMessageThread {
  /** `null` = grupo de mensajes SUELTOS (F2) o de una asignación borrada. */
  assignmentId: string | null
  /** Fecha de la sesión ancla (ISO `yyyy-mm-dd`), si se pudo resolver. */
  scheduledDate: string | null
  messages: CoachAthleteMessage[]
  /** Mensajes del COACH sin leer en ESTE hilo (badge por grupo). */
  unread: number
}

export interface SelfMessagesOutput {
  /** `false` = la feature no está desplegada o la lectura falló: la card no se
   *  monta (nunca un "no tienes mensajes" que sería mentira). */
  available: boolean
  threads: SelfMessageThread[]
  /** Total de mensajes del coach sin leer en la ventana (badge de la card). */
  unread: number
}

function unavailable(): SelfMessagesOutput {
  return { available: false, threads: [], unread: 0 }
}

/**
 * Fechas de las asignaciones ancla, para rotular cada grupo.
 *
 * Deliberadamente MÍNIMA (solo `id, scheduled_date`): la disciplina exigiría
 * bajar por `workouts -> workout_blocks -> disciplines` o por `sessions`, dos
 * cadenas de embed que dependen de policies del atleta que viven en el repo
 * hermano. Si esta lectura falla, los grupos se rotulan sin fecha y la card
 * sigue funcionando — el rótulo es adorno, la conversación es el dato.
 */
async function fetchAnchorDates(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: { from: (t: string) => any },
  assignmentIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (assignmentIds.length === 0) return out

  const { data, error } = await supabase
    .from("workout_assignments")
    .select("id, scheduled_date")
    .in("id", assignmentIds)

  if (error || !data) return out
  for (const r of data as Array<{ id?: unknown; scheduled_date?: unknown }>) {
    if (typeof r.id === "string" && typeof r.scheduled_date === "string") {
      out.set(r.id, r.scheduled_date)
    }
  }
  return out
}

/**
 * Últimos ~30 días del canal del atleta autenticado, agrupados por ancla y
 * ordenados por fecha de sesión descendente (lo más reciente arriba, que es
 * como se lee una conversación por sesiones).
 */
export async function fetchSelfMessages(
  athleteId: string,
  days: number = SELF_MESSAGES_LOOKBACK_DAYS,
): Promise<SelfMessagesOutput> {
  const supabase = await createClient()

  const messages = await fetchChannelWindow(supabase, athleteId, days)
  if (messages === null) return unavailable()

  const byAnchor = new Map<string, CoachAthleteMessage[]>()
  for (const m of messages) {
    const key = m.assignment_id ?? ""
    const bucket = byAnchor.get(key)
    if (bucket) bucket.push(m)
    else byAnchor.set(key, [m])
  }

  const anchorIds = [...byAnchor.keys()].filter((k) => k !== "")
  const dates = await fetchAnchorDates(supabase, anchorIds)

  const threads: SelfMessageThread[] = []
  let unread = 0
  for (const [key, group] of byAnchor) {
    const ordered = sortThread(group)
    const groupUnread = ordered.filter(
      (m) => m.sender_role === "coach" && m.read_at === null,
    ).length
    unread += groupUnread
    threads.push({
      assignmentId: key === "" ? null : key,
      scheduledDate: key === "" ? null : (dates.get(key) ?? null),
      messages: ordered,
      unread: groupUnread,
    })
  }

  // Orden: por fecha de la sesión (desc); los grupos sin fecha resuelta y los
  // sueltos caen al final, ordenados por su último mensaje.
  threads.sort((a, b) => {
    const ad = a.scheduledDate ?? ""
    const bd = b.scheduledDate ?? ""
    if (ad !== bd) return bd.localeCompare(ad)
    const al = a.messages[a.messages.length - 1]?.created_at ?? ""
    const bl = b.messages[b.messages.length - 1]?.created_at ?? ""
    return bl.localeCompare(al)
  })

  return { available: true, threads, unread }
}
