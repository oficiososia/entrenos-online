/**
 * Tests para /perfil (page.tsx).
 *
 * El page es un Server Component async — no lo renderizamos con Testing Library
 * (jsdom no soporta server components reales). En su lugar verificamos el
 * contrato de orquestación:
 *   - Si `fetchCurrentAthlete()` devuelve null → no llama a los fetchers de
 *     origins ni PMC y el contenido devuelto contiene el mensaje de "sin
 *     perfil".
 *   - Si devuelve un athlete → llama a `fetchAthleteWithFieldOrigins` y a
 *     `fetchSelfPmcCurrent` con el athleteId correcto, con un rango de 90
 *     días terminando hoy.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const fetchCurrentAthleteMock = vi.fn()
vi.mock("@/lib/athletes/current-athlete", () => ({
  fetchCurrentAthlete: () => fetchCurrentAthleteMock(),
}))

// Sin athlete vinculado, la pantalla decide QUÉ decir según quién entra: a un
// entrenador ya no se le manda a hablar con su entrenador.
const getCurrentProfileMock = vi.fn()
vi.mock("@/lib/auth", () => ({
  getCurrentProfile: () => getCurrentProfileMock(),
}))

const fetchOriginsMock = vi.fn()
vi.mock("@/lib/athletes/field-actions", () => ({
  fetchAthleteWithFieldOrigins: (...args: unknown[]) =>
    fetchOriginsMock(...args),
}))

const fetchSelfPmcMock = vi.fn()
vi.mock("./fetch-self-pmc", () => ({
  fetchSelfPmcCurrent: (...args: unknown[]) => fetchSelfPmcMock(...args),
}))

const fetchSelfMessagesMock = vi.fn()
vi.mock("./fetch-self-messages", () => ({
  fetchSelfMessages: (...args: unknown[]) => fetchSelfMessagesMock(...args),
}))

// Los componentes React reales arrastran "use client", base-ui, etc. Los
// mockeamos como stubs server-friendly que devuelven un identificador que
// podamos buscar en el árbol renderizado.
vi.mock("@/components/profile/profile-form", () => ({
  ProfileForm: (props: { athleteId: string }) => ({
    type: "ProfileForm",
    props,
  }),
}))
vi.mock("@/components/profile/profile-pmc-card", () => ({
  ProfilePmcCard: (props: { pmc: unknown }) => ({
    type: "ProfilePmcCard",
    props,
  }),
}))
vi.mock("@/components/messages/self-messages-card", () => ({
  SelfMessagesCard: (props: { threads: unknown; unread: number }) => ({
    type: "SelfMessagesCard",
    props,
  }),
}))

/* -------------------------------------------------------------------------- */
/* Imports under test                                                          */
/* -------------------------------------------------------------------------- */

import PerfilPage from "./page"

beforeEach(() => {
  fetchCurrentAthleteMock.mockReset()
  getCurrentProfileMock.mockReset()
  // Por defecto, cuenta de ATLETA: sin fila en `profiles` (el modelo real —
  // ver el comentario largo de app/(app)/layout.tsx).
  getCurrentProfileMock.mockResolvedValue(null)
  fetchOriginsMock.mockReset()
  fetchSelfPmcMock.mockReset()
  fetchSelfMessagesMock.mockReset()
  // Default para los tests que no van de mensajes: feature disponible y canal
  // vacío (el caso normal antes de que nadie escriba nada).
  fetchSelfMessagesMock.mockResolvedValue({
    available: true,
    threads: [],
    unread: 0,
  })
})

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Recolecta recursivamente el texto plano de un árbol React-like (objetos con
 * `props.children`). Suficiente para nuestros stubs. También lee las props de
 * texto de la cabecera de marca y de la lista agrupada (`titulo`, `detalle`,
 * `etiqueta`, `valor`), que no se pintan como hijos.
 */
const PROPS_DE_TEXTO = ["titulo", "detalle", "etiqueta", "valor"] as const
function collectText(node: unknown): string {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(collectText).join(" ")
  if (typeof node === "object") {
    const props = (node as { props?: Record<string, unknown> }).props ?? {}
    return [...PROPS_DE_TEXTO.map((k) => collectText(props[k])), collectText(props.children)].join(" ")
  }
  return ""
}

/**
 * Busca recursivamente un nodo cuyas props contengan la clave indicada — sirve
 * para encontrar el React.element creado para `ProfileForm` (cuyo `type` será
 * la referencia a la función mockeada, no un string).
 */
function findByPropKey(
  node: unknown,
  propKey: string,
): { props: Record<string, unknown> } | null {
  if (!node || typeof node !== "object") return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByPropKey(child, propKey)
      if (found) return found
    }
    return null
  }
  const obj = node as {
    type?: unknown
    props?: Record<string, unknown>
  }
  if (
    obj.props &&
    Object.prototype.hasOwnProperty.call(obj.props, propKey)
  ) {
    return { props: obj.props }
  }
  const children = obj.props?.children
  if (children !== undefined) {
    if (Array.isArray(children)) {
      for (const c of children) {
        const found = findByPropKey(c, propKey)
        if (found) return found
      }
    } else {
      return findByPropKey(children, propKey)
    }
  }
  return null
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("PerfilPage", () => {
  it("muestra mensaje sin perfil cuando el user no tiene athlete asociado", async () => {
    fetchCurrentAthleteMock.mockResolvedValue(null)

    const rendered = await PerfilPage()
    const text = collectText(rendered)

    expect(text).toContain("No tienes perfil de atleta")
    expect(fetchOriginsMock).not.toHaveBeenCalled()
    expect(fetchSelfPmcMock).not.toHaveBeenCalled()
  })

  it("a un ENTRENADOR sin atleta vinculado no le dice que contacte con su entrenador", async () => {
    fetchCurrentAthleteMock.mockResolvedValue(null)
    getCurrentProfileMock.mockResolvedValue({ role: "coach" })

    const text = collectText(await PerfilPage())

    // Lo que ya NO debe leerse: la app mandando al coach a hablar con un coach.
    expect(text).not.toContain("Contacta con tu entrenador")
    expect(text).not.toContain("No tienes perfil de atleta")
    // Y sí las dos salidas que sí existen para él.
    expect(text).toContain("Ajustes")
    expect(text).toContain("su ficha")
  })

  it("un ADMIN recibe el mismo texto que el entrenador", async () => {
    fetchCurrentAthleteMock.mockResolvedValue(null)
    getCurrentProfileMock.mockResolvedValue({ role: "admin" })

    const text = collectText(await PerfilPage())
    expect(text).not.toContain("Contacta con tu entrenador")
  })

  it("llama a los fetchers con el athleteId resuelto", async () => {
    fetchCurrentAthleteMock.mockResolvedValue({ id: "athlete-123" })
    fetchOriginsMock.mockResolvedValue({
      athlete: { id: "athlete-123", modality: "triathlon" },
      field_origins: {},
    })
    fetchSelfPmcMock.mockResolvedValue({
      rows: 30,
      current: {
        global: { ctl: 50, atl: 45, tsb: 5, ramp_rate_7d: null },
        nat: { ctl: 10, atl: 8, tsb: 2, ramp_rate_7d: null },
        cic: { ctl: 25, atl: 22, tsb: 3, ramp_rate_7d: null },
        car: { ctl: 15, atl: 15, tsb: 0, ramp_rate_7d: null },
      },
    })

    await PerfilPage()

    expect(fetchOriginsMock).toHaveBeenCalledWith({ athleteId: "athlete-123" })
    expect(fetchSelfPmcMock).toHaveBeenCalledTimes(1)
    const args = fetchSelfPmcMock.mock.calls[0]
    expect(args[0]).toBe("athlete-123")
    expect(args[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/) // fromDate
    expect(args[2]).toMatch(/^\d{4}-\d{2}-\d{2}$/) // toDate
  })

  it("usa una ventana de 90 días entre fromDate y toDate", async () => {
    fetchCurrentAthleteMock.mockResolvedValue({ id: "athlete-1" })
    fetchOriginsMock.mockResolvedValue({ athlete: {}, field_origins: {} })
    fetchSelfPmcMock.mockResolvedValue({
      rows: 0,
      current: {
        global: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        nat: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        cic: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        car: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
      },
    })

    await PerfilPage()

    const args = fetchSelfPmcMock.mock.calls[0]
    const from = new Date(args[1] + "T00:00:00Z").getTime()
    const to = new Date(args[2] + "T00:00:00Z").getTime()
    const diffDays = (to - from) / (1000 * 60 * 60 * 24)
    expect(diffDays).toBe(90)
  })

  it("renderiza ProfileForm con el athleteId resuelto", async () => {
    fetchCurrentAthleteMock.mockResolvedValue({ id: "athlete-xyz" })
    fetchOriginsMock.mockResolvedValue({
      athlete: { id: "athlete-xyz", modality: "running_only" },
      field_origins: {},
    })
    fetchSelfPmcMock.mockResolvedValue({
      rows: 0,
      current: {
        global: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        nat: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        cic: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        car: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
      },
    })

    const rendered = await PerfilPage()
    const form = findByPropKey(rendered, "athleteId")
    expect(form).not.toBeNull()
    expect(form?.props.athleteId).toBe("athlete-xyz")
  })

  it("pasa null como initial si fetchAthleteWithFieldOrigins devuelve null", async () => {
    fetchCurrentAthleteMock.mockResolvedValue({ id: "athlete-rls-blocked" })
    fetchOriginsMock.mockResolvedValue(null)
    fetchSelfPmcMock.mockResolvedValue({
      rows: 0,
      current: {
        global: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        nat: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        cic: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
        car: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
      },
    })

    const rendered = await PerfilPage()
    const form = findByPropKey(rendered, "athleteId")
    expect(form).not.toBeNull()
    expect(form?.props.initial).toBeNull()
  })
})

/* -------------------------------------------------------------------------- */
/* Card de mensajes (F0 comunicación coach<->atleta)                           */
/* -------------------------------------------------------------------------- */

describe("PerfilPage — card de mensajes con el entrenador", () => {
  const emptyPmc = {
    rows: 0,
    current: {
      global: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
      nat: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
      cic: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
      car: { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null },
    },
  }

  beforeEach(() => {
    fetchCurrentAthleteMock.mockResolvedValue({ id: "athlete-msg" })
    fetchOriginsMock.mockResolvedValue({ athlete: {}, field_origins: {} })
    fetchSelfPmcMock.mockResolvedValue(emptyPmc)
  })

  it("pide el canal del atleta autenticado", async () => {
    await PerfilPage()
    expect(fetchSelfMessagesMock).toHaveBeenCalledWith("athlete-msg")
  })

  it("monta la card con hilos y no-leídos cuando la feature está disponible", async () => {
    fetchSelfMessagesMock.mockResolvedValue({
      available: true,
      threads: [
        {
          assignmentId: "asg-1",
          scheduledDate: "2026-08-04",
          messages: [],
          unread: 2,
        },
      ],
      unread: 2,
    })

    const rendered = await PerfilPage()
    const card = findByPropKey(rendered, "threads")
    expect(card).not.toBeNull()
    expect(card?.props.unread).toBe(2)
  })

  it("FAIL-SOFT: con la migración sin aplicar (available:false) la card NO se monta y el resto de /perfil sigue vivo", async () => {
    fetchSelfMessagesMock.mockResolvedValue({
      available: false,
      threads: [],
      unread: 0,
    })

    const rendered = await PerfilPage()
    expect(findByPropKey(rendered, "threads")).toBeNull()
    // El formulario de perfil sigue ahí: la feature ausente no arrastra nada.
    expect(findByPropKey(rendered, "athleteId")).not.toBeNull()
  })

  it("no consulta el canal si el user no tiene perfil de atleta", async () => {
    fetchCurrentAthleteMock.mockResolvedValue(null)
    await PerfilPage()
    expect(fetchSelfMessagesMock).not.toHaveBeenCalled()
  })
})
