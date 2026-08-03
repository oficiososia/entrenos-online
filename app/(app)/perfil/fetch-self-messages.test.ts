/**
 * Tests de `fetch-self-messages.ts` — la lectura del canal en `/perfil`.
 *
 * Se mockea SOLO el cliente de Supabase: `fetchChannelWindow` corre de verdad,
 * así que esto ejercita la cadena completa del CONTRATO del atleta (SELECT
 * bajo `cam_athlete_read` → agrupación por ancla → rótulos). Lo que se fija:
 *
 *  - Agrupa por ancla y cuenta como "sin leer" SOLO los mensajes del COACH.
 *  - Los mensajes sin ancla forman su propio grupo (mensajes sueltos de F2 /
 *    asignaciones borradas por ON DELETE SET NULL) y caen al final.
 *  - FAIL-SOFT: con la tabla sin aplicar devuelve `available:false` — la card
 *    no se monta y `/perfil` sigue renderizando el resto.
 *  - Si la lectura de fechas de las asignaciones falla, los grupos se quedan
 *    sin rótulo pero la conversación se sigue viendo (el rótulo es adorno).
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

const createClientMock = vi.fn()
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => createClientMock(),
}))

import { fetchSelfMessages } from "./fetch-self-messages"

const ATHLETE = "athlete-1"

interface Fx {
  messageRows: unknown[]
  messageError: { code?: string; message: string } | null
  assignmentRows: unknown[]
  assignmentError: { code?: string; message: string } | null
}

function makeFixture(over: Partial<Fx> = {}): Fx {
  return {
    messageRows: [],
    messageError: null,
    assignmentRows: [],
    assignmentError: null,
    ...over,
  }
}

/** Supabase falso: `coach_athlete_messages` sirve el canal,
 *  `workout_assignments` las fechas ancla. Encadenable y thenable. */
function makeSupabase(fx: Fx) {
  return {
    from(table: string) {
      const api = {
        select: () => api,
        eq: () => api,
        is: () => api,
        in: () => api,
        gte: () => api,
        order: () => api,
        limit: () => api,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        then(resolve: (v: any) => unknown) {
          const isMessages = table === "coach_athlete_messages"
          const error = isMessages ? fx.messageError : fx.assignmentError
          const rows = isMessages ? fx.messageRows : fx.assignmentRows
          return Promise.resolve({
            data: error ? null : rows,
            error,
          }).then(resolve)
        },
      }
      return api
    },
  }
}

function msg(over: Record<string, unknown> = {}) {
  return {
    id: "m1",
    athlete_id: ATHLETE,
    assignment_id: "asg-1",
    sender_user_id: "u1",
    sender_role: "athlete",
    body: "el 3x800 se me hizo eterno",
    created_at: "2026-08-01T19:02:00.000Z",
    read_at: null,
    ...over,
  }
}

beforeEach(() => {
  createClientMock.mockReset()
})

describe("fetchSelfMessages", () => {
  it("agrupa por ancla, rotula con la fecha de la sesión y cuenta solo lo del COACH como sin leer", async () => {
    const fx = makeFixture({
      messageRows: [
        msg({ id: "m1", assignment_id: "asg-1", sender_role: "athlete" }),
        msg({
          id: "m2",
          assignment_id: "asg-1",
          sender_role: "coach",
          created_at: "2026-08-02T08:15:00.000Z",
          read_at: null,
        }),
        msg({
          id: "m3",
          assignment_id: "asg-2",
          sender_role: "coach",
          created_at: "2026-08-03T08:15:00.000Z",
          read_at: "2026-08-03T09:00:00.000Z",
        }),
      ],
      assignmentRows: [
        { id: "asg-1", scheduled_date: "2026-08-01" },
        { id: "asg-2", scheduled_date: "2026-08-03" },
      ],
    })
    createClientMock.mockResolvedValue(makeSupabase(fx))

    const out = await fetchSelfMessages(ATHLETE)

    expect(out.available).toBe(true)
    expect(out.threads).toHaveLength(2)
    // Orden: sesión más reciente primero.
    expect(out.threads[0].assignmentId).toBe("asg-2")
    expect(out.threads[0].scheduledDate).toBe("2026-08-03")
    expect(out.threads[0].unread).toBe(0) // ya leída
    expect(out.threads[1].assignmentId).toBe("asg-1")
    expect(out.threads[1].messages.map((m) => m.id)).toEqual(["m1", "m2"])
    expect(out.threads[1].unread).toBe(1) // solo la del coach sin leer
    expect(out.unread).toBe(1)
  })

  it("los mensajes SIN ancla forman su propio grupo y caen al final", async () => {
    const fx = makeFixture({
      messageRows: [
        msg({ id: "m1", assignment_id: null, sender_role: "coach" }),
        msg({ id: "m2", assignment_id: "asg-1" }),
      ],
      assignmentRows: [{ id: "asg-1", scheduled_date: "2026-08-05" }],
    })
    createClientMock.mockResolvedValue(makeSupabase(fx))

    const out = await fetchSelfMessages(ATHLETE)
    expect(out.threads.map((t) => t.assignmentId)).toEqual(["asg-1", null])
  })

  it("FAIL-SOFT: tabla sin aplicar → available:false y cero hilos", async () => {
    const fx = makeFixture({
      messageError: {
        code: "42P01",
        message: 'relation "public.coach_athlete_messages" does not exist',
      },
    })
    createClientMock.mockResolvedValue(makeSupabase(fx))

    const out = await fetchSelfMessages(ATHLETE)
    expect(out).toEqual({ available: false, threads: [], unread: 0 })
  })

  it("si la lectura de fechas ancla falla, la conversación se sigue viendo sin rótulo", async () => {
    const fx = makeFixture({
      messageRows: [msg()],
      assignmentError: { code: "42501", message: "permission denied" },
    })
    createClientMock.mockResolvedValue(makeSupabase(fx))

    const out = await fetchSelfMessages(ATHLETE)
    expect(out.available).toBe(true)
    expect(out.threads).toHaveLength(1)
    expect(out.threads[0].scheduledDate).toBeNull()
    expect(out.threads[0].messages).toHaveLength(1)
  })

  it("canal vacío = disponible pero sin hilos (distinto de 'no desplegado')", async () => {
    createClientMock.mockResolvedValue(makeSupabase(makeFixture()))
    const out = await fetchSelfMessages(ATHLETE)
    expect(out).toEqual({ available: true, threads: [], unread: 0 })
  })
})
