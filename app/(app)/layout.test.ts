/**
 * Tests para el layout de la app del coach (layout.tsx) — aviso de rol
 * (review 3 §2.3).
 *
 * El layout es un Server Component async — no se renderiza con Testing
 * Library (mismo criterio que perfil/page.test.ts): se invoca la función y se
 * inspecciona el árbol React devuelto.
 *
 * Contrato del banner "cuenta de atleta" (BANNER, no redirect — /perfil
 * cuelga de este mismo layout y un redirect crearía un loop):
 *  - profile.role === "athlete" (explícito) → banner.
 *  - profile null + vínculo athletes.user_id (el caso REAL: handle_new_user
 *    no crea fila en profiles para atletas) → banner, vía fetchCurrentAthlete.
 *  - profile de coach/admin → sin banner y SIN consultar athletes.
 *  - profile null sin vínculo (cuenta rara/antigua) → sin banner.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const redirectMock = vi.fn((path: string) => {
  // Emula el control de flujo real de next/navigation: redirect() lanza.
  throw new Error(`REDIRECT:${path}`)
})
vi.mock("next/navigation", () => ({
  redirect: (path: string) => redirectMock(path),
}))

// Preferencia del lateral (cookie): sin cookie, estado `auto`.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}))

// CommandPalette entra por next/dynamic; con el stub no se importa nada.
vi.mock("next/dynamic", () => ({
  default: () => {
    const DynamicStub = () => null
    return DynamicStub
  },
}))

const getUserMock = vi.fn()
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: getUserMock } }),
}))

const getCurrentProfileMock = vi.fn()
// `getCurrentUser` (memoizado por request) hace la llamada a Supabase Auth: aquí
// la emula sobre el mismo `getUserMock`.
vi.mock("@/lib/auth", () => ({
  getCurrentProfile: () => getCurrentProfileMock(),
  getCurrentUser: async () => (await getUserMock()).data.user,
}))

const fetchCurrentAthleteMock = vi.fn()
vi.mock("@/lib/athletes/current-athlete", () => ({
  fetchCurrentAthlete: () => fetchCurrentAthleteMock(),
}))

// Componentes cliente (arrastran base-ui, providers, etc.): stubs
// server-friendly que conservan children en props para poder recorrerlos.
vi.mock("@/components/layout/app-shell", () => ({
  AppShell: (props: Record<string, unknown>) => ({ type: "AppShell", props }),
}))

/* -------------------------------------------------------------------------- */
/* Imports under test                                                          */
/* -------------------------------------------------------------------------- */

import AppLayout from "./layout"

const USER = { id: "user-1", email: "atleta.demo@entrenos.test" }

beforeEach(() => {
  vi.clearAllMocks()
  getUserMock.mockResolvedValue({ data: { user: USER } })
})

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/** Texto plano de un árbol React-like (mismo helper que perfil/page.test.ts). */
function collectText(node: unknown): string {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(collectText).join(" ")
  if (typeof node === "object") {
    const obj = node as { props?: { children?: unknown } }
    return collectText(obj.props?.children)
  }
  return ""
}

/** true si algún nodo del árbol lleva props.href === href (el Link del banner). */
function hasHref(node: unknown, href: string): boolean {
  if (node == null || typeof node !== "object") return false
  if (Array.isArray(node)) return node.some((n) => hasHref(n, href))
  const obj = node as { props?: { href?: unknown; children?: unknown } }
  if (obj.props?.href === href) return true
  return hasHref(obj.props?.children, href)
}

const BANNER_TEXT = "cuenta de atleta"

async function renderLayout() {
  return await AppLayout({ children: "CONTENIDO" })
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("AppLayout — aviso de cuenta de atleta", () => {
  it("perfil de coach: sin banner y sin consultar athletes", async () => {
    getCurrentProfileMock.mockResolvedValue({
      id: "user-1",
      display_name: "Miguel",
      role: "coach",
      voice_provider: "openai",
      created_at: "2026-01-01",
    })

    const tree = await renderLayout()

    expect(collectText(tree)).not.toContain(BANNER_TEXT)
    // Cortocircuito: con perfil presente no hace falta la query de athletes.
    expect(fetchCurrentAthleteMock).not.toHaveBeenCalled()
  })

  it("sin perfil pero con vínculo athletes.user_id (caso real del atleta): banner con enlace a /perfil", async () => {
    getCurrentProfileMock.mockResolvedValue(null)
    fetchCurrentAthleteMock.mockResolvedValue({ id: "athlete-1" })

    const tree = await renderLayout()
    const text = collectText(tree)

    expect(text).toContain(BANNER_TEXT)
    expect(text).toContain("Ir a mi perfil")
    expect(hasHref(tree, "/perfil")).toBe(true)
    // El contenido de la app sigue renderizándose debajo (banner, no redirect).
    expect(text).toContain("CONTENIDO")
    expect(redirectMock).not.toHaveBeenCalled()
  })

  it("rol explícito de atleta en el perfil (por si algún entorno lo siembra): banner", async () => {
    getCurrentProfileMock.mockResolvedValue({
      id: "user-1",
      display_name: "Atleta",
      role: "athlete",
      voice_provider: "openai",
      created_at: "2026-01-01",
    })

    const tree = await renderLayout()

    expect(collectText(tree)).toContain(BANNER_TEXT)
    expect(fetchCurrentAthleteMock).not.toHaveBeenCalled()
  })

  it("sin perfil y sin vínculo de atleta (cuenta rara/antigua): sin banner", async () => {
    getCurrentProfileMock.mockResolvedValue(null)
    fetchCurrentAthleteMock.mockResolvedValue(null)

    const tree = await renderLayout()

    expect(collectText(tree)).not.toContain(BANNER_TEXT)
  })
})
